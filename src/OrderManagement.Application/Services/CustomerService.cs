using System.Linq.Expressions;
using OrderManagement.Application.Common.Exceptions;
using OrderManagement.Application.Common.Interfaces;
using OrderManagement.Application.Common.Models;
using OrderManagement.Application.DTOs;
using OrderManagement.Application.Mappings;
using OrderManagement.Domain.Entities;

namespace OrderManagement.Application.Services;

public class CustomerService : ICustomerService
{
    private readonly IUnitOfWork _uow;
    private readonly ICurrentUserService _currentUser;

    public CustomerService(IUnitOfWork uow, ICurrentUserService currentUser)
    {
        _uow = uow;
        _currentUser = currentUser;
    }

    public async Task<PagedResult<CustomerDto>> GetPagedAsync(CustomerQuery query, CancellationToken ct = default)
    {
        var search = string.IsNullOrWhiteSpace(query.Search) ? null : query.Search.Trim().ToLower();

        Expression<Func<Customer, bool>> filter = c =>
            search == null ||
            c.FirstName.ToLower().Contains(search) ||
            c.LastName.ToLower().Contains(search) ||
            c.Email.ToLower().Contains(search);

        var (items, total) = await _uow.Customers.GetPagedAsync(
            query.Page, query.PageSize, filter, q => q.OrderBy(c => c.LastName).ThenBy(c => c.FirstName), ct);

        return new PagedResult<CustomerDto>(items.Select(c => c.ToDto()).ToList(), query.Page, query.PageSize, total);
    }

    public async Task<CustomerDto> GetByIdAsync(int id, CancellationToken ct = default)
    {
        EnsureCanAccess(id);
        var customer = await _uow.Customers.GetByIdAsync(id, ct)
                       ?? throw new NotFoundException(nameof(Customer), id);
        return customer.ToDto();
    }

    public Task<CustomerDto> GetCurrentAsync(CancellationToken ct = default)
    {
        var customerId = _currentUser.CustomerId
                         ?? throw new NotFoundException(nameof(Customer), "current user");
        return GetByIdAsync(customerId, ct);
    }

    public async Task<CustomerDto> CreateAsync(CreateCustomerRequest request, CancellationToken ct = default)
    {
        var email = request.Email.Trim().ToLowerInvariant();
        if (await _uow.Customers.AnyAsync(c => c.Email == email, ct))
            throw new ConflictException($"A customer with email '{email}' already exists.");

        var customer = new Customer
        {
            FirstName = request.FirstName.Trim(),
            LastName = request.LastName.Trim(),
            Email = email,
            Phone = request.Phone?.Trim(),
            Address = request.Address?.Trim()
        };

        await _uow.Customers.AddAsync(customer, ct);
        await _uow.SaveChangesAsync(ct);
        return customer.ToDto();
    }

    public async Task<CustomerDto> UpdateAsync(int id, UpdateCustomerRequest request, CancellationToken ct = default)
    {
        EnsureCanAccess(id);
        var customer = await _uow.Customers.GetByIdAsync(id, ct)
                       ?? throw new NotFoundException(nameof(Customer), id);

        customer.FirstName = request.FirstName.Trim();
        customer.LastName = request.LastName.Trim();
        customer.Phone = request.Phone?.Trim();
        customer.Address = request.Address?.Trim();
        customer.UpdatedAt = DateTime.UtcNow;

        _uow.Customers.Update(customer);
        await _uow.SaveChangesAsync(ct);
        return customer.ToDto();
    }

    public async Task DeleteAsync(int id, CancellationToken ct = default)
    {
        var customer = await _uow.Customers.GetByIdAsync(id, ct)
                       ?? throw new NotFoundException(nameof(Customer), id);

        if (await _uow.Orders.AnyAsync(o => o.CustomerId == id, ct))
            throw new ConflictException("Customers with existing orders cannot be deleted.");

        _uow.Customers.Remove(customer);
        await _uow.SaveChangesAsync(ct);
    }

    private void EnsureCanAccess(int customerId)
    {
        if (!_currentUser.IsAdmin && _currentUser.CustomerId != customerId)
            throw new ForbiddenException();
    }
}
