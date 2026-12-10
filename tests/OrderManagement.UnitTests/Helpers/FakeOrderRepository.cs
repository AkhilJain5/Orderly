using System.Linq.Expressions;
using OrderManagement.Application.Common.Interfaces;
using OrderManagement.Domain.Entities;
using OrderManagement.Domain.Enums;

namespace OrderManagement.UnitTests.Helpers;

public class FakeOrderRepository : FakeRepository<Order>, IOrderRepository
{
    public Task<Order?> GetWithDetailsAsync(int id, CancellationToken ct = default) => GetByIdAsync(id, ct);

    public Task<(IReadOnlyList<Order> Items, int TotalCount)> GetPagedWithDetailsAsync(
        int page,
        int pageSize,
        Expression<Func<Order, bool>> predicate,
        CancellationToken ct = default) =>
        GetPagedAsync(page, pageSize, predicate, q => q.OrderByDescending(o => o.OrderDate), ct);

    public Task<IReadOnlyDictionary<OrderStatus, int>> CountByStatusAsync(
        Expression<Func<Order, bool>> predicate,
        CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyDictionary<OrderStatus, int>>(
            Items.AsQueryable().Where(predicate).GroupBy(o => o.Status).ToDictionary(g => g.Key, g => g.Count()));
}
