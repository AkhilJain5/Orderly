using OrderManagement.Domain.Common;
using OrderManagement.Domain.Enums;

namespace OrderManagement.Domain.Entities;

/// <summary>One entry in an order's timeline: who moved it to which status, when, and why.</summary>
public class OrderStatusChange : BaseEntity
{
    public int OrderId { get; set; }
    public Order? Order { get; set; }

    /// <summary>Null for the first entry, written when the order is placed.</summary>
    public OrderStatus? FromStatus { get; set; }
    public OrderStatus ToStatus { get; set; }

    public DateTime ChangedAt { get; set; } = DateTime.UtcNow;

    /// <summary>Email of the user who made the change, or null for system changes.</summary>
    public string? ChangedBy { get; set; }
    public string? Note { get; set; }
}
