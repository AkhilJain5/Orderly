using OrderManagement.Application.Common.Models;
using OrderManagement.Domain.Enums;

namespace OrderManagement.Application.DTOs;

public record OrderItemDto(
    int ProductId,
    string ProductName,
    int Quantity,
    decimal UnitPrice,
    decimal LineTotal);

/// <summary>One step in an order's timeline.</summary>
public record OrderStatusChangeDto(
    string? FromStatus,
    string ToStatus,
    DateTime ChangedAt,
    string? ChangedBy,
    string? Note);

public record OrderDto(
    int Id,
    string OrderNumber,
    int CustomerId,
    string CustomerName,
    DateTime OrderDate,
    string Status,
    decimal TotalAmount,
    IReadOnlyList<OrderItemDto> Items,
    string? ShippingAddress = null,
    string? Notes = null,
    string? TrackingNumber = null,
    IReadOnlyList<OrderStatusChangeDto>? History = null);

public record OrderItemRequest(int ProductId, int Quantity);

/// <param name="CustomerId">Required for admins. Ignored for customers (they always order for themselves).</param>
/// <param name="Items">Order lines. Duplicate products are merged.</param>
/// <param name="Notes">Optional delivery instructions or a note for the store.</param>
/// <param name="ShippingAddress">Optional. Defaults to the customer's saved address.</param>
public record CreateOrderRequest(
    int? CustomerId,
    List<OrderItemRequest> Items,
    string? Notes = null,
    string? ShippingAddress = null);

/// <param name="Status">The status to move to.</param>
/// <param name="Note">Optional note shown on the order timeline.</param>
/// <param name="TrackingNumber">Optional carrier tracking number, usually given when shipping.</param>
public record UpdateOrderStatusRequest(OrderStatus Status, string? Note = null, string? TrackingNumber = null);

/// <param name="Reason">Optional reason shown on the order timeline.</param>
public record CancelOrderRequest(string? Reason = null);

public class OrderQuery : PagingQuery
{
    public OrderStatus? Status { get; set; }

    /// <summary>Admin only. Customers always see their own orders.</summary>
    public int? CustomerId { get; set; }
    public DateTime? FromDate { get; set; }
    public DateTime? ToDate { get; set; }

    /// <summary>Matches the order number or (for admins) the customer's name.</summary>
    public string? Search { get; set; }
}

/// <summary>Number of orders in each status, for the filters on the orders screen.</summary>
public record OrderStatusCountsDto(int All, IReadOnlyDictionary<string, int> ByStatus);

/// <summary>Pushed to connected clients over the live event stream.</summary>
public record OrderEvent(
    string Type,
    int OrderId,
    string OrderNumber,
    int CustomerId,
    string CustomerName,
    string Status,
    decimal TotalAmount,
    DateTime OccurredAt);

public static class OrderEventTypes
{
    public const string Created = "order.created";
    public const string StatusChanged = "order.status_changed";
}
