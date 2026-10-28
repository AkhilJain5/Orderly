using OrderManagement.Application.Common.Models;
using OrderManagement.Domain.Enums;

namespace OrderManagement.Application.DTOs;

public record OrderItemDto(
    int ProductId,
    string ProductName,
    int Quantity,
    decimal UnitPrice,
    decimal LineTotal);

public record OrderDto(
    int Id,
    string OrderNumber,
    int CustomerId,
    string CustomerName,
    DateTime OrderDate,
    string Status,
    decimal TotalAmount,
    IReadOnlyList<OrderItemDto> Items);

public record OrderItemRequest(int ProductId, int Quantity);

/// <param name="CustomerId">Required for admins. Ignored for customers (they always order for themselves).</param>
public record CreateOrderRequest(int? CustomerId, List<OrderItemRequest> Items);

public record UpdateOrderStatusRequest(OrderStatus Status);

public class OrderQuery : PagingQuery
{
    public OrderStatus? Status { get; set; }

    /// <summary>Admin only. Customers always see their own orders.</summary>
    public int? CustomerId { get; set; }
    public DateTime? FromDate { get; set; }
    public DateTime? ToDate { get; set; }
}
