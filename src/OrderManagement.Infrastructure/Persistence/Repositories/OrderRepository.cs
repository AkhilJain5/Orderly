using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using OrderManagement.Application.Common.Interfaces;
using OrderManagement.Domain.Entities;
using OrderManagement.Domain.Enums;

namespace OrderManagement.Infrastructure.Persistence.Repositories;

public class OrderRepository : Repository<Order>, IOrderRepository
{
    public OrderRepository(AppDbContext context) : base(context) { }

    public Task<Order?> GetWithDetailsAsync(int id, CancellationToken ct = default) =>
        Set.Include(o => o.Customer)
           .Include(o => o.Items)
               .ThenInclude(i => i.Product)
           .Include(o => o.History)
           .AsSplitQuery()
           .FirstOrDefaultAsync(o => o.Id == id, ct);

    public async Task<(IReadOnlyList<Order> Items, int TotalCount)> GetPagedWithDetailsAsync(
        int page,
        int pageSize,
        Expression<Func<Order, bool>> predicate,
        CancellationToken ct = default)
    {
        var query = Set.AsNoTracking().Where(predicate);

        var total = await query.CountAsync(ct);

        var items = await query
            .Include(o => o.Customer)
            .Include(o => o.Items)
            .OrderByDescending(o => o.OrderDate)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .AsSplitQuery()
            .ToListAsync(ct);

        return (items, total);
    }

    public async Task<IReadOnlyDictionary<OrderStatus, int>> CountByStatusAsync(
        Expression<Func<Order, bool>> predicate,
        CancellationToken ct = default)
    {
        var rows = await Set.AsNoTracking()
            .Where(predicate)
            .GroupBy(o => o.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToListAsync(ct);

        return rows.ToDictionary(r => r.Status, r => r.Count);
    }
}
