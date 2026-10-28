using OrderManagement.Domain.Entities;

namespace OrderManagement.UnitTests.Helpers;

public static class TestData
{
    public static Product Product(int id, string name = "Test Product", decimal price = 100m, int stock = 10, bool isActive = true) =>
        new()
        {
            Id = id,
            Name = name,
            Sku = $"SKU-{id}",
            Price = price,
            StockQuantity = stock,
            IsActive = isActive
        };

    public static Customer Customer(int id, string firstName = "Rahul", string lastName = "Sharma") =>
        new()
        {
            Id = id,
            FirstName = firstName,
            LastName = lastName,
            Email = $"customer{id}@example.com"
        };
}
