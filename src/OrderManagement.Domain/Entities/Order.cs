using OrderManagement.Domain.Common;
using OrderManagement.Domain.Enums;

namespace OrderManagement.Domain.Entities;

public class Order : BaseEntity
{
    public string OrderNumber { get; set; } = string.Empty;
    public int CustomerId { get; set; }
    public Customer? Customer { get; set; }

    public DateTime OrderDate { get; set; } = DateTime.UtcNow;
    public OrderStatus Status { get; set; } = OrderStatus.Pending;
    public decimal TotalAmount { get; set; }

    /// <summary>Delivery address copied from the customer when the order is placed.</summary>
    public string? ShippingAddress { get; set; }

    /// <summary>Optional note from the customer (e.g. delivery instructions).</summary>
    public string? Notes { get; set; }

    /// <summary>Carrier tracking number, set when the order is shipped.</summary>
    public string? TrackingNumber { get; set; }

    /// <summary>Client-supplied key that makes order placement safe to retry.</summary>
    public string? IdempotencyKey { get; set; }

    public ICollection<OrderItem> Items { get; set; } = new List<OrderItem>();

    public ICollection<OrderStatusChange> History { get; set; } = new List<OrderStatusChange>();

    private static readonly Dictionary<OrderStatus, OrderStatus[]> AllowedTransitions = new()
    {
        [OrderStatus.Pending] = new[] { OrderStatus.Confirmed, OrderStatus.Cancelled },
        [OrderStatus.Confirmed] = new[] { OrderStatus.Shipped, OrderStatus.Cancelled },
        [OrderStatus.Shipped] = new[] { OrderStatus.Delivered },
        [OrderStatus.Delivered] = Array.Empty<OrderStatus>(),
        [OrderStatus.Cancelled] = Array.Empty<OrderStatus>()
    };

    public bool CanTransitionTo(OrderStatus next) => AllowedTransitions[Status].Contains(next);

    public static IReadOnlyList<OrderStatus> NextStatuses(OrderStatus current) => AllowedTransitions[current];

    /// <summary>Moves the order to a new status and records the change in its history.</summary>
    public void TransitionTo(OrderStatus next, string? changedBy, string? note = null)
    {
        if (!CanTransitionTo(next))
            throw new InvalidOperationException($"Cannot change order status from {Status} to {next}.");

        History.Add(new OrderStatusChange
        {
            OrderId = Id,
            FromStatus = Status,
            ToStatus = next,
            ChangedAt = DateTime.UtcNow,
            ChangedBy = changedBy,
            Note = note
        });

        Status = next;
        UpdatedAt = DateTime.UtcNow;
    }

    /// <summary>Records the "placed" entry at the start of the timeline.</summary>
    public void RecordPlaced(string? placedBy, string? note = null) =>
        History.Add(new OrderStatusChange
        {
            FromStatus = null,
            ToStatus = Status,
            ChangedAt = OrderDate,
            ChangedBy = placedBy,
            Note = note
        });

    public void AddItem(Product product, int quantity)
    {
        Items.Add(new OrderItem
        {
            ProductId = product.Id,
            Product = product,
            ProductName = product.Name,
            Quantity = quantity,
            UnitPrice = product.Price
        });
        RecalculateTotal();
    }

    public void RecalculateTotal() => TotalAmount = Items.Sum(i => i.LineTotal);
}
