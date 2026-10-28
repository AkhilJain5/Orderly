using System.Linq.Expressions;
using OrderManagement.Domain.Entities;

namespace OrderManagement.Application.Common.Interfaces;

public interface IOrderRepository : IRepository<Order>
{
    /// <summary>Loads an order together with its customer, items and the items' products.</summary>
    Task<Order?> GetWithDetailsAsync(int id, CancellationToken ct = default);

    Task<(IReadOnlyList<Order> Items, int TotalCount)> GetPagedWithDetailsAsync(
        int page,
        int pageSize,
        Expression<Func<Order, bool>> predicate,
        CancellationToken ct = default);
}
