using FluentAssertions;
using OrderManagement.Application.Common.Exceptions;
using OrderManagement.Application.DTOs;
using OrderManagement.Application.Services;
using OrderManagement.Domain.Entities;
using OrderManagement.UnitTests.Helpers;

namespace OrderManagement.UnitTests.Services;

public class CustomerServiceTests
{
    private readonly ServiceTestContext _ctx = new();
    private readonly CustomerService _sut;

    public CustomerServiceTests()
    {
        _ctx.Customers.Seed(TestData.Customer(1), TestData.Customer(2, "Priya", "Verma"));
        _sut = new CustomerService(_ctx.UnitOfWork.Object, _ctx.CurrentUser.Object);
    }

    [Fact]
    public async Task GetByIdAsync_AsCustomer_ForAnotherCustomer_ThrowsForbiddenException()
    {
        _ctx.AsCustomer(1);

        var act = () => _sut.GetByIdAsync(2);

        await act.Should().ThrowAsync<ForbiddenException>();
    }

    [Fact]
    public async Task UpdateAsync_AsCustomer_OwnProfile_UpdatesFields()
    {
        _ctx.AsCustomer(1);

        var result = await _sut.UpdateAsync(1, new UpdateCustomerRequest("Rahul", "Jain", "9999999999", "Indore"));

        result.LastName.Should().Be("Jain");
        result.Phone.Should().Be("9999999999");
    }

    [Fact]
    public async Task DeleteAsync_CustomerWithOrders_ThrowsConflictException()
    {
        _ctx.AsAdmin();
        _ctx.Orders.Seed(new Order { CustomerId = 1 });

        var act = () => _sut.DeleteAsync(1);

        await act.Should().ThrowAsync<ConflictException>();
        _ctx.Customers.Items.Should().HaveCount(2);
    }
}
