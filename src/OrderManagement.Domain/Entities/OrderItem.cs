using OrderManagement.Domain.Common;

namespace OrderManagement.Domain.Entities;

public class OrderItem : BaseEntity
{
    public int OrderId { get; set; }
    public Order? Order { get; set; }

    public int ProductId { get; set; }
    public Product? Product { get; set; }

    /// <summary>Snapshot of the product name when the order was placed.</summary>
    public string ProductName { get; set; } = string.Empty;
    public int Quantity { get; set; }

    /// <summary>Snapshot of the price when the order was placed, so later price changes don't affect old orders.</summary>
    public decimal UnitPrice { get; set; }

    public decimal LineTotal => UnitPrice * Quantity;
}
