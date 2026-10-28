using FluentAssertions;
using Moq;
using OrderManagement.Application.Common.Exceptions;
using OrderManagement.Application.DTOs;
using OrderManagement.Application.Services;
using OrderManagement.Domain.Entities;
using OrderManagement.Domain.Enums;
using OrderManagement.UnitTests.Helpers;

namespace OrderManagement.UnitTests.Services;

public class OrderServiceTests
{
    private readonly ServiceTestContext _ctx = new();
    private readonly OrderService _sut;

    public OrderServiceTests()
    {
        _ctx.Customers.Seed(TestData.Customer(1), TestData.Customer(2, "Priya", "Verma"));
        _ctx.Products.Seed(
            TestData.Product(1, "Mouse", price: 500m, stock: 10),
            TestData.Product(2, "Keyboard", price: 1500m, stock: 5),
            TestData.Product(3, "Old Cable", price: 100m, stock: 50, isActive: false));

        _sut = new OrderService(_ctx.UnitOfWork.Object, _ctx.CurrentUser.Object);
    }

    private static CreateOrderRequest Request(params (int productId, int qty)[] items) =>
        new(null, items.Select(i => new OrderItemRequest(i.productId, i.qty)).ToList());

    private Order SeedOrder(int customerId, OrderStatus status, int productId = 1, int quantity = 2)
    {
        var product = _ctx.Products.Items.Single(p => p.Id == productId);
        var order = new Order
        {
            OrderNumber = $"ORD-TEST-{_ctx.Orders.Items.Count + 1}",
            CustomerId = customerId,
            Customer = _ctx.Customers.Items.Single(c => c.Id == customerId),
            Status = status
        };
        order.AddItem(product, quantity);
        _ctx.Orders.Seed(order);
        return order;
    }

    [Fact]
    public async Task CreateAsync_WithValidItems_CreatesPendingOrder_CalculatesTotal_AndReducesStock()
    {
        _ctx.AsCustomer(1);

        var result = await _sut.CreateAsync(Request((1, 2), (2, 1)));

        result.Status.Should().Be(nameof(OrderStatus.Pending));
        result.CustomerId.Should().Be(1);
        result.TotalAmount.Should().Be(2 * 500m + 1 * 1500m);
        result.Items.Should().HaveCount(2);
        result.OrderNumber.Should().StartWith("ORD-");

        _ctx.Products.Items.Single(p => p.Id == 1).StockQuantity.Should().Be(8);
        _ctx.Products.Items.Single(p => p.Id == 2).StockQuantity.Should().Be(4);
        _ctx.VerifySaved(Times.Once());
    }

    [Fact]
    public async Task CreateAsync_WithDuplicateProductLines_MergesThemIntoOneLine()
    {
        _ctx.AsCustomer(1);

        var result = await _sut.CreateAsync(Request((1, 2), (1, 3)));

        result.Items.Should().ContainSingle()
            .Which.Quantity.Should().Be(5);
        _ctx.Products.Items.Single(p => p.Id == 1).StockQuantity.Should().Be(5);
    }

    [Fact]
    public async Task CreateAsync_WhenStockIsInsufficient_ThrowsBusinessRuleException_AndDoesNotSave()
    {
        _ctx.AsCustomer(1);

        var act = () => _sut.CreateAsync(Request((2, 6)));

        await act.Should().ThrowAsync<BusinessRuleException>().WithMessage("*Insufficient stock*");
        _ctx.VerifySaved(Times.Never());
    }

    [Fact]
    public async Task CreateAsync_WhenProductDoesNotExist_ThrowsNotFoundException()
    {
        _ctx.AsCustomer(1);

        var act = () => _sut.CreateAsync(Request((99, 1)));

        await act.Should().ThrowAsync<NotFoundException>();
    }

    [Fact]
    public async Task CreateAsync_WhenProductIsInactive_ThrowsBusinessRuleException()
    {
        _ctx.AsCustomer(1);

        var act = () => _sut.CreateAsync(Request((3, 1)));

        await act.Should().ThrowAsync<BusinessRuleException>().WithMessage("*no longer available*");
    }

    [Fact]
    public async Task CreateAsync_AsCustomer_AlwaysUsesOwnCustomerId_EvenIfRequestSaysOtherwise()
    {
        _ctx.AsCustomer(1);
        var request = new CreateOrderRequest(2, new List<OrderItemRequest> { new(1, 1) });

        var result = await _sut.CreateAsync(request);

        result.CustomerId.Should().Be(1);
    }

    [Fact]
    public async Task CreateAsync_AsAdmin_WithoutCustomerId_ThrowsBusinessRuleException()
    {
        _ctx.AsAdmin();

        var act = () => _sut.CreateAsync(Request((1, 1)));

        await act.Should().ThrowAsync<BusinessRuleException>().WithMessage("*CustomerId is required*");
    }

    [Fact]
    public async Task CreateAsync_AsAdmin_ForGivenCustomer_CreatesOrder()
    {
        _ctx.AsAdmin();
        var request = new CreateOrderRequest(2, new List<OrderItemRequest> { new(1, 1) });

        var result = await _sut.CreateAsync(request);

        result.CustomerId.Should().Be(2);
        result.CustomerName.Should().Be("Priya Verma");
    }

    [Fact]
    public async Task CancelAsync_PendingOrderOfCurrentCustomer_CancelsAndRestoresStock()
    {
        _ctx.AsCustomer(1);
        var order = SeedOrder(customerId: 1, OrderStatus.Pending, productId: 1, quantity: 2);
        var stockBefore = _ctx.Products.Items.Single(p => p.Id == 1).StockQuantity;

        var result = await _sut.CancelAsync(order.Id);

        result.Status.Should().Be(nameof(OrderStatus.Cancelled));
        _ctx.Products.Items.Single(p => p.Id == 1).StockQuantity.Should().Be(stockBefore + 2);
        _ctx.VerifySaved(Times.Once());
    }

    [Fact]
    public async Task CancelAsync_AsCustomer_WhenOrderAlreadyShipped_ThrowsBusinessRuleException()
    {
        _ctx.AsCustomer(1);
        var order = SeedOrder(customerId: 1, OrderStatus.Shipped);

        var act = () => _sut.CancelAsync(order.Id);

        await act.Should().ThrowAsync<BusinessRuleException>();
        order.Status.Should().Be(OrderStatus.Shipped);
    }

    [Fact]
    public async Task GetByIdAsync_OrderOfAnotherCustomer_ThrowsNotFoundException()
    {
        _ctx.AsCustomer(1);
        var otherCustomersOrder = SeedOrder(customerId: 2, OrderStatus.Pending);

        var act = () => _sut.GetByIdAsync(otherCustomersOrder.Id);

        await act.Should().ThrowAsync<NotFoundException>();
    }

    [Theory]
    [InlineData(OrderStatus.Pending, OrderStatus.Confirmed)]
    [InlineData(OrderStatus.Confirmed, OrderStatus.Shipped)]
    [InlineData(OrderStatus.Shipped, OrderStatus.Delivered)]
    public async Task UpdateStatusAsync_AsAdmin_ValidTransition_UpdatesStatus(OrderStatus from, OrderStatus to)
    {
        _ctx.AsAdmin();
        var order = SeedOrder(customerId: 1, from);

        var result = await _sut.UpdateStatusAsync(order.Id, to);

        result.Status.Should().Be(to.ToString());
    }

    [Theory]
    [InlineData(OrderStatus.Pending, OrderStatus.Delivered)]
    [InlineData(OrderStatus.Delivered, OrderStatus.Pending)]
    [InlineData(OrderStatus.Cancelled, OrderStatus.Confirmed)]
    [InlineData(OrderStatus.Shipped, OrderStatus.Cancelled)]
    public async Task UpdateStatusAsync_AsAdmin_InvalidTransition_ThrowsBusinessRuleException(OrderStatus from, OrderStatus to)
    {
        _ctx.AsAdmin();
        var order = SeedOrder(customerId: 1, from);

        var act = () => _sut.UpdateStatusAsync(order.Id, to);

        await act.Should().ThrowAsync<BusinessRuleException>();
        _ctx.VerifySaved(Times.Never());
    }

    [Fact]
    public async Task UpdateStatusAsync_AsCustomer_ThrowsForbiddenException()
    {
        _ctx.AsCustomer(1);
        var order = SeedOrder(customerId: 1, OrderStatus.Pending);

        var act = () => _sut.UpdateStatusAsync(order.Id, OrderStatus.Confirmed);

        await act.Should().ThrowAsync<ForbiddenException>();
    }

    [Fact]
    public async Task GetPagedAsync_AsCustomer_ReturnsOnlyOwnOrders()
    {
        SeedOrder(customerId: 1, OrderStatus.Pending);
        SeedOrder(customerId: 1, OrderStatus.Delivered);
        SeedOrder(customerId: 2, OrderStatus.Pending);
        _ctx.AsCustomer(1);

        var result = await _sut.GetPagedAsync(new OrderQuery { CustomerId = 2 });

        result.TotalCount.Should().Be(2);
        result.Items.Should().OnlyContain(o => o.CustomerId == 1);
    }

    [Fact]
    public async Task GetPagedAsync_AsAdmin_FiltersByStatus()
    {
        SeedOrder(customerId: 1, OrderStatus.Pending);
        SeedOrder(customerId: 2, OrderStatus.Pending);
        SeedOrder(customerId: 2, OrderStatus.Delivered);
        _ctx.AsAdmin();

        var result = await _sut.GetPagedAsync(new OrderQuery { Status = OrderStatus.Pending });

        result.TotalCount.Should().Be(2);
        result.Items.Should().OnlyContain(o => o.Status == nameof(OrderStatus.Pending));
    }
}
