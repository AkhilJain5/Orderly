using OrderManagement.Application.Common.Interfaces;
using OrderManagement.Domain.Entities;
using OrderManagement.Infrastructure.Persistence.Repositories;

namespace OrderManagement.Infrastructure.Persistence;

public class UnitOfWork : IUnitOfWork
{
    private readonly AppDbContext _context;

    private IRepository<Product>? _products;
    private IRepository<Customer>? _customers;
    private IRepository<User>? _users;
    private IOrderRepository? _orders;

    public UnitOfWork(AppDbContext context) => _context = context;

    public IRepository<Product> Products => _products ??= new Repository<Product>(_context);
    public IRepository<Customer> Customers => _customers ??= new Repository<Customer>(_context);
    public IRepository<User> Users => _users ??= new Repository<User>(_context);
    public IOrderRepository Orders => _orders ??= new OrderRepository(_context);

    public Task<int> SaveChangesAsync(CancellationToken ct = default) => _context.SaveChangesAsync(ct);
}
