using OrderManagement.Application.Common.Models;
using OrderManagement.Application.DTOs;
using OrderManagement.Domain.Enums;

namespace OrderManagement.Application.Services;

public interface IOrderService
{
    Task<PagedResult<OrderDto>> GetPagedAsync(OrderQuery query, CancellationToken ct = default);
    Task<OrderStatusCountsDto> GetStatusCountsAsync(OrderQuery query, CancellationToken ct = default);
    Task<OrderDto> GetByIdAsync(int id, CancellationToken ct = default);

    Task<OrderDto> CreateAsync(CreateOrderRequest request, CancellationToken ct = default);

    /// <summary>
    /// Places an order. When <paramref name="idempotencyKey"/> is given and the same customer already
    /// placed an order with that key, the existing order is returned instead of creating a duplicate.
    /// </summary>
    Task<OrderDto> CreateAsync(CreateOrderRequest request, string? idempotencyKey, CancellationToken ct = default);

    Task<OrderDto> UpdateStatusAsync(int id, OrderStatus newStatus, CancellationToken ct = default);
    Task<OrderDto> UpdateStatusAsync(int id, UpdateOrderStatusRequest request, CancellationToken ct = default);

    Task<OrderDto> CancelAsync(int id, CancellationToken ct = default);
    Task<OrderDto> CancelAsync(int id, string? reason, CancellationToken ct = default);

    /// <summary>Orders matching the query as CSV (UTF-8, max <see cref="OrderService.MaxExportRows"/> rows).</summary>
    Task<string> ExportCsvAsync(OrderQuery query, CancellationToken ct = default);
}
