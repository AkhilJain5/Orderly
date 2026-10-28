using System.Linq.Expressions;
using OrderManagement.Application.Common.Interfaces;
using OrderManagement.Domain.Common;

namespace OrderManagement.UnitTests.Helpers;

/// <summary>Simple in-memory repository so service tests can exercise real query logic without a database.</summary>
public class FakeRepository<T> : IRepository<T> where T : BaseEntity
{
    private int _nextId = 1;

    public List<T> Items { get; } = new();

    public void Seed(params T[] entities)
    {
        foreach (var entity in entities)
        {
            if (entity.Id == 0)
                entity.Id = _nextId++;
            else
                _nextId = Math.Max(_nextId, entity.Id + 1);

            Items.Add(entity);
        }
    }

    public Task<T?> GetByIdAsync(int id, CancellationToken ct = default) =>
        Task.FromResult(Items.FirstOrDefault(e => e.Id == id));

    public Task<T?> FirstOrDefaultAsync(Expression<Func<T, bool>> predicate, CancellationToken ct = default) =>
        Task.FromResult(Items.AsQueryable().FirstOrDefault(predicate));

    public Task<IReadOnlyList<T>> ListAsync(Expression<Func<T, bool>>? predicate = null, CancellationToken ct = default)
    {
        var query = Items.AsQueryable();
        if (predicate is not null)
            query = query.Where(predicate);

        return Task.FromResult<IReadOnlyList<T>>(query.ToList());
    }

    public Task<bool> AnyAsync(Expression<Func<T, bool>> predicate, CancellationToken ct = default) =>
        Task.FromResult(Items.AsQueryable().Any(predicate));

    public Task<(IReadOnlyList<T> Items, int TotalCount)> GetPagedAsync(
        int page,
        int pageSize,
        Expression<Func<T, bool>>? predicate = null,
        Func<IQueryable<T>, IOrderedQueryable<T>>? orderBy = null,
        CancellationToken ct = default)
    {
        var query = Items.AsQueryable();
        if (predicate is not null)
            query = query.Where(predicate);

        var total = query.Count();
        query = orderBy is not null ? orderBy(query) : query.OrderBy(e => e.Id);

        IReadOnlyList<T> pageItems = query.Skip((page - 1) * pageSize).Take(pageSize).ToList();
        return Task.FromResult((pageItems, total));
    }

    public Task AddAsync(T entity, CancellationToken ct = default)
    {
        Seed(entity);
        return Task.CompletedTask;
    }

    public void Update(T entity) { }

    public void Remove(T entity) => Items.Remove(entity);
}
