using Moq;
using OrderManagement.Application.Common.Interfaces;
using OrderManagement.Domain.Entities;

namespace OrderManagement.UnitTests.Helpers;

/// <summary>
/// Wires fake repositories into a mocked <see cref="IUnitOfWork"/> and a mocked <see cref="ICurrentUserService"/>.
/// </summary>
public class ServiceTestContext
{
    public FakeRepository<Product> Products { get; } = new();
    public FakeRepository<Customer> Customers { get; } = new();
    public FakeRepository<User> Users { get; } = new();
    public FakeOrderRepository Orders { get; } = new();

    public Mock<IUnitOfWork> UnitOfWork { get; } = new();
    public Mock<ICurrentUserService> CurrentUser { get; } = new();
    public Mock<IOrderEventPublisher> Events { get; } = new();

    public ServiceTestContext()
    {
        UnitOfWork.Setup(u => u.Products).Returns(Products);
        UnitOfWork.Setup(u => u.Customers).Returns(Customers);
        UnitOfWork.Setup(u => u.Users).Returns(Users);
        UnitOfWork.Setup(u => u.Orders).Returns(Orders);
        UnitOfWork.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
    }

    public ServiceTestContext AsAdmin()
    {
        CurrentUser.Setup(c => c.IsAdmin).Returns(true);
        CurrentUser.Setup(c => c.CustomerId).Returns((int?)null);
        CurrentUser.Setup(c => c.Email).Returns("admin@test.local");
        return this;
    }

    public ServiceTestContext AsCustomer(int customerId)
    {
        CurrentUser.Setup(c => c.IsAdmin).Returns(false);
        CurrentUser.Setup(c => c.CustomerId).Returns(customerId);
        CurrentUser.Setup(c => c.Email).Returns($"customer{customerId}@example.com");
        return this;
    }

    public void VerifySaved(Times times) =>
        UnitOfWork.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), times);
}
