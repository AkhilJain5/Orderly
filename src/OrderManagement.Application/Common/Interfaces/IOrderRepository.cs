using System.Linq.Expressions;
using OrderManagement.Domain.Entities;
using OrderManagement.Domain.Enums;

namespace OrderManagement.Application.Common.Interfaces;

public interface IOrderRepository : IRepository<Order>
{
    /// <summary>Loads an order together with its customer, items, the items' products and its history.</summary>
    Task<Order?> GetWithDetailsAsync(int id, CancellationToken ct = default);

    Task<(IReadOnlyList<Order> Items, int TotalCount)> GetPagedWithDetailsAsync(
        int page,
        int pageSize,
        Expression<Func<Order, bool>> predicate,
        CancellationToken ct = default);

    /// <summary>Counts matching orders per status in a single query.</summary>
    Task<IReadOnlyDictionary<OrderStatus, int>> CountByStatusAsync(
        Expression<Func<Order, bool>> predicate,
        CancellationToken ct = default);
}
