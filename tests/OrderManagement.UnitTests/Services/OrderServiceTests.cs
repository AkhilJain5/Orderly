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

        _sut = new OrderService(_ctx.UnitOfWork.Object, _ctx.CurrentUser.Object, _ctx.Events.Object);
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

    // ---------- Timeline, notes, tracking ----------

    [Fact]
    public async Task CreateAsync_RecordsPlacedEntry_CopiesCustomerAddress_AndKeepsNotes()
    {
        _ctx.Customers.Items.Single(c => c.Id == 1).Address = "12 MG Road, Indore";
        _ctx.AsCustomer(1);

        var result = await _sut.CreateAsync(new CreateOrderRequest(null, new() { new(1, 1) }, Notes: "  Leave at the door  "));

        result.Notes.Should().Be("Leave at the door");
        result.ShippingAddress.Should().Be("12 MG Road, Indore");
        result.History.Should().ContainSingle();
        result.History![0].FromStatus.Should().BeNull();
        result.History[0].ToStatus.Should().Be(nameof(OrderStatus.Pending));
        result.History[0].ChangedBy.Should().Be("customer1@example.com");
    }

    [Fact]
    public async Task UpdateStatusAsync_WithNoteAndTracking_AddsTimelineEntry_AndStoresTrackingNumber()
    {
        _ctx.AsAdmin();
        var order = SeedOrder(customerId: 1, OrderStatus.Confirmed);

        var result = await _sut.UpdateStatusAsync(order.Id,
            new UpdateOrderStatusRequest(OrderStatus.Shipped, "Sent with BlueDart", "BD123456"));

        result.TrackingNumber.Should().Be("BD123456");
        var last = result.History!.Last();
        last.FromStatus.Should().Be(nameof(OrderStatus.Confirmed));
        last.ToStatus.Should().Be(nameof(OrderStatus.Shipped));
        last.Note.Should().Be("Sent with BlueDart");
        last.ChangedBy.Should().Be("admin@test.local");
    }

    [Fact]
    public async Task CancelAsync_WithReason_RecordsReasonOnTimeline()
    {
        _ctx.AsCustomer(1);
        var order = SeedOrder(customerId: 1, OrderStatus.Pending);

        var result = await _sut.CancelAsync(order.Id, "Ordered the wrong size");

        result.History!.Last().Note.Should().Be("Ordered the wrong size");
        result.History.Last().ToStatus.Should().Be(nameof(OrderStatus.Cancelled));
    }

    // ---------- Live events ----------

    [Fact]
    public async Task CreateAsync_PublishesOrderCreatedEvent()
    {
        _ctx.AsCustomer(1);

        var result = await _sut.CreateAsync(Request((1, 1)));

        _ctx.Events.Verify(e => e.Publish(It.Is<OrderEvent>(ev =>
            ev.Type == OrderEventTypes.Created && ev.OrderNumber == result.OrderNumber && ev.CustomerId == 1)), Times.Once());
    }

    [Fact]
    public async Task UpdateStatusAsync_InvalidTransition_PublishesNothing()
    {
        _ctx.AsAdmin();
        var order = SeedOrder(customerId: 1, OrderStatus.Delivered);

        var act = () => _sut.UpdateStatusAsync(order.Id, OrderStatus.Shipped);

        await act.Should().ThrowAsync<BusinessRuleException>();
        _ctx.Events.Verify(e => e.Publish(It.IsAny<OrderEvent>()), Times.Never());
    }

    // ---------- Idempotency ----------

    [Fact]
    public async Task CreateAsync_SameIdempotencyKeyTwice_ReturnsOriginalOrder_AndReservesStockOnce()
    {
        _ctx.AsCustomer(1);

        var first = await _sut.CreateAsync(Request((1, 2)), "checkout-abc");
        var second = await _sut.CreateAsync(Request((1, 2)), "checkout-abc");

        second.Id.Should().Be(first.Id);
        _ctx.Orders.Items.Should().ContainSingle();
        _ctx.Products.Items.Single(p => p.Id == 1).StockQuantity.Should().Be(8);
    }

    [Fact]
    public async Task CreateAsync_SameKeyForDifferentCustomers_CreatesTwoOrders()
    {
        _ctx.AsCustomer(1);
        await _sut.CreateAsync(Request((1, 1)), "same-key");
        _ctx.AsCustomer(2);
        await _sut.CreateAsync(Request((1, 1)), "same-key");

        _ctx.Orders.Items.Should().HaveCount(2);
    }

    // ---------- Search, counts, export ----------

    [Fact]
    public async Task GetPagedAsync_AsAdmin_SearchesByCustomerName()
    {
        SeedOrder(customerId: 1, OrderStatus.Pending);
        SeedOrder(customerId: 2, OrderStatus.Pending);
        _ctx.AsAdmin();

        var result = await _sut.GetPagedAsync(new OrderQuery { Search = "priya" });

        result.Items.Should().ContainSingle().Which.CustomerId.Should().Be(2);
    }

    [Fact]
    public async Task GetStatusCountsAsync_AsCustomer_CountsOnlyOwnOrders_ForEveryStatus()
    {
        SeedOrder(customerId: 1, OrderStatus.Pending);
        SeedOrder(customerId: 1, OrderStatus.Pending);
        SeedOrder(customerId: 1, OrderStatus.Delivered);
        SeedOrder(customerId: 2, OrderStatus.Pending);
        _ctx.AsCustomer(1);

        var result = await _sut.GetStatusCountsAsync(new OrderQuery { Status = OrderStatus.Delivered });

        result.All.Should().Be(3);
        result.ByStatus[nameof(OrderStatus.Pending)].Should().Be(2);
        result.ByStatus[nameof(OrderStatus.Delivered)].Should().Be(1);
        result.ByStatus[nameof(OrderStatus.Shipped)].Should().Be(0);
    }

    [Fact]
    public async Task ExportCsvAsync_WritesHeaderAndRows_AndNeutralisesFormulas()
    {
        _ctx.AsAdmin();
        var order = SeedOrder(customerId: 1, OrderStatus.Pending);
        order.Notes = "=HYPERLINK(\"http://evil\")";

        var csv = await _sut.ExportCsvAsync(new OrderQuery());

        var lines = csv.Split(Environment.NewLine, StringSplitOptions.RemoveEmptyEntries);
        lines[0].Should().StartWith("OrderNumber,OrderDateUtc,Customer,Status");
        lines.Should().HaveCount(2);
        lines[1].Should().Contain(order.OrderNumber).And.Contain("Rahul Sharma");
        lines[1].Should().Contain("\"'=HYPERLINK(\"\"http://evil\"\")\"");
    }
}
