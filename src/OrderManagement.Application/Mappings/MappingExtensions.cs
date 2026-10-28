using OrderManagement.Application.DTOs;
using OrderManagement.Domain.Entities;

namespace OrderManagement.Application.Mappings;

public static class MappingExtensions
{
    public static ProductDto ToDto(this Product p) =>
        new(p.Id, p.Name, p.Description, p.Sku, p.Price, p.StockQuantity, p.IsActive, p.CreatedAt);

    public static CustomerDto ToDto(this Customer c) =>
        new(c.Id, c.FirstName, c.LastName, c.Email, c.Phone, c.Address, c.CreatedAt);

    public static OrderItemDto ToDto(this OrderItem i) =>
        new(i.ProductId, i.ProductName, i.Quantity, i.UnitPrice, i.LineTotal);

    public static OrderDto ToDto(this Order o) =>
        new(
            o.Id,
            o.OrderNumber,
            o.CustomerId,
            o.Customer?.FullName ?? string.Empty,
            o.OrderDate,
            o.Status.ToString(),
            o.TotalAmount,
            o.Items.Select(i => i.ToDto()).ToList());
}
