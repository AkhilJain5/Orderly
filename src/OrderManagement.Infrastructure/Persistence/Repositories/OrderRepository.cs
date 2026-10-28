using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using OrderManagement.Application.Common.Interfaces;
using OrderManagement.Domain.Entities;

namespace OrderManagement.Infrastructure.Persistence.Repositories;

public class OrderRepository : Repository<Order>, IOrderRepository
{
    public OrderRepository(AppDbContext context) : base(context) { }

    public Task<Order?> GetWithDetailsAsync(int id, CancellationToken ct = default) =>
        Set.Include(o => o.Customer)
           .Include(o => o.Items)
               .ThenInclude(i => i.Product)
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
}
