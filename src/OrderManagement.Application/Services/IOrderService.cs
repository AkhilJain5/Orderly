using OrderManagement.Application.Common.Models;
using OrderManagement.Application.DTOs;
using OrderManagement.Domain.Enums;

namespace OrderManagement.Application.Services;

public interface IOrderService
{
    Task<PagedResult<OrderDto>> GetPagedAsync(OrderQuery query, CancellationToken ct = default);
    Task<OrderDto> GetByIdAsync(int id, CancellationToken ct = default);
    Task<OrderDto> CreateAsync(CreateOrderRequest request, CancellationToken ct = default);
    Task<OrderDto> UpdateStatusAsync(int id, OrderStatus newStatus, CancellationToken ct = default);
    Task<OrderDto> CancelAsync(int id, CancellationToken ct = default);
}
