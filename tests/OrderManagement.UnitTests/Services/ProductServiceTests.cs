using FluentAssertions;
using Moq;
using OrderManagement.Application.Common.Exceptions;
using OrderManagement.Application.DTOs;
using OrderManagement.Application.Services;
using OrderManagement.Domain.Entities;
using OrderManagement.UnitTests.Helpers;

namespace OrderManagement.UnitTests.Services;

public class ProductServiceTests
{
    private readonly ServiceTestContext _ctx = new();
    private readonly ProductService _sut;

    public ProductServiceTests()
    {
        _sut = new ProductService(_ctx.UnitOfWork.Object, _ctx.CurrentUser.Object);
    }

    [Fact]
    public async Task CreateAsync_WithNewSku_SavesProduct_AndNormalizesSku()
    {
        _ctx.AsAdmin();
        var request = new CreateProductRequest("  Webcam ", "1080p", " cam-01 ", 2499m, 20);

        var result = await _sut.CreateAsync(request);

        result.Name.Should().Be("Webcam");
        result.Sku.Should().Be("CAM-01");
        _ctx.Products.Items.Should().ContainSingle();
        _ctx.VerifySaved(Times.Once());
    }

    [Fact]
    public async Task CreateAsync_WithDuplicateSku_ThrowsConflictException()
    {
        _ctx.AsAdmin();
        _ctx.Products.Seed(new Product { Name = "Existing", Sku = "CAM-01", Price = 10m });

        var act = () => _sut.CreateAsync(new CreateProductRequest("Webcam", null, "cam-01", 2499m, 20));

        await act.Should().ThrowAsync<ConflictException>();
        _ctx.VerifySaved(Times.Never());
    }

    [Fact]
    public async Task UpdateAsync_WhenProductMissing_ThrowsNotFoundException()
    {
        _ctx.AsAdmin();

        var act = () => _sut.UpdateAsync(42, new UpdateProductRequest("X", null, 10m, 1, true));

        await act.Should().ThrowAsync<NotFoundException>();
    }

    [Fact]
    public async Task DeleteAsync_ProductUsedInOrders_IsSoftDeleted()
    {
        _ctx.AsAdmin();
        var product = TestData.Product(1);
        _ctx.Products.Seed(product);
        var order = new Order { CustomerId = 1 };
        order.AddItem(product, 1);
        _ctx.Orders.Seed(order);

        await _sut.DeleteAsync(1);

        _ctx.Products.Items.Should().ContainSingle().Which.IsActive.Should().BeFalse();
    }

    [Fact]
    public async Task DeleteAsync_UnusedProduct_IsRemoved()
    {
        _ctx.AsAdmin();
        _ctx.Products.Seed(TestData.Product(1));

        await _sut.DeleteAsync(1);

        _ctx.Products.Items.Should().BeEmpty();
    }

    [Fact]
    public async Task GetByIdAsync_InactiveProduct_AsCustomer_ThrowsNotFoundException()
    {
        _ctx.AsCustomer(1);
        _ctx.Products.Seed(TestData.Product(1, isActive: false));

        var act = () => _sut.GetByIdAsync(1);

        await act.Should().ThrowAsync<NotFoundException>();
    }

    [Fact]
    public async Task GetPagedAsync_AppliesSearchPriceFilterSortingAndPaging()
    {
        _ctx.AsCustomer(1);
        _ctx.Products.Seed(
            TestData.Product(1, "Gaming Mouse", price: 1500m),
            TestData.Product(2, "Office Mouse", price: 400m),
            TestData.Product(3, "Travel Mouse", price: 900m),
            TestData.Product(4, "Keyboard", price: 1200m),
            TestData.Product(5, "Hidden Mouse", price: 300m, isActive: false));

        var result = await _sut.GetPagedAsync(new ProductQuery
        {
            Search = "mouse",
            MinPrice = 500m,
            SortBy = "price",
            Page = 1,
            PageSize = 1
        });

        result.TotalCount.Should().Be(2);           // Gaming + Travel (Office too cheap, Hidden inactive)
        result.TotalPages.Should().Be(2);
        result.Items.Should().ContainSingle().Which.Name.Should().Be("Travel Mouse");
    }
}
