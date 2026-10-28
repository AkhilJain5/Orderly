using System.Linq.Expressions;
using OrderManagement.Application.Common.Exceptions;
using OrderManagement.Application.Common.Interfaces;
using OrderManagement.Application.Common.Models;
using OrderManagement.Application.DTOs;
using OrderManagement.Application.Mappings;
using OrderManagement.Domain.Entities;
using OrderManagement.Domain.Enums;

namespace OrderManagement.Application.Services;

public class OrderService : IOrderService
{
    private readonly IUnitOfWork _uow;
    private readonly ICurrentUserService _currentUser;

    public OrderService(IUnitOfWork uow, ICurrentUserService currentUser)
    {
        _uow = uow;
        _currentUser = currentUser;
    }

    public async Task<PagedResult<OrderDto>> GetPagedAsync(OrderQuery query, CancellationToken ct = default)
    {
        // Customers can only ever see their own orders, whatever filter they send.
        var customerId = _currentUser.IsAdmin
            ? query.CustomerId
            : _currentUser.CustomerId ?? throw new ForbiddenException();

        var status = query.Status;
        var from = query.FromDate;
        var to = query.ToDate;

        Expression<Func<Order, bool>> filter = o =>
            (customerId == null || o.CustomerId == customerId) &&
            (status == null || o.Status == status) &&
            (from == null || o.OrderDate >= from) &&
            (to == null || o.OrderDate <= to);

        var (items, total) = await _uow.Orders.GetPagedWithDetailsAsync(query.Page, query.PageSize, filter, ct);
        return new PagedResult<OrderDto>(items.Select(o => o.ToDto()).ToList(), query.Page, query.PageSize, total);
    }

    public async Task<OrderDto> GetByIdAsync(int id, CancellationToken ct = default)
    {
        var order = await GetOrderForCurrentUserAsync(id, ct);
        return order.ToDto();
    }

    public async Task<OrderDto> CreateAsync(CreateOrderRequest request, CancellationToken ct = default)
    {
        var customerId = ResolveCustomerId(request);

        var customer = await _uow.Customers.GetByIdAsync(customerId, ct)
                       ?? throw new NotFoundException(nameof(Customer), customerId);

        // Merge duplicate lines, e.g. two lines for product 5 become one line with the summed quantity.
        var lines = request.Items
            .GroupBy(i => i.ProductId)
            .Select(g => new { ProductId = g.Key, Quantity = g.Sum(i => i.Quantity) })
            .ToList();

        var productIds = lines.Select(l => l.ProductId).ToList();
        var products = (await _uow.Products.ListAsync(p => productIds.Contains(p.Id), ct))
            .ToDictionary(p => p.Id);

        var order = new Order
        {
            OrderNumber = GenerateOrderNumber(),
            CustomerId = customer.Id,
            Customer = customer,
            OrderDate = DateTime.UtcNow,
            Status = OrderStatus.Pending
        };

        foreach (var line in lines)
        {
            if (!products.TryGetValue(line.ProductId, out var product))
                throw new NotFoundException(nameof(Product), line.ProductId);

            if (!product.IsActive)
                throw new BusinessRuleException($"Product '{product.Name}' is no longer available.");

            if (!product.HasStock(line.Quantity))
                throw new BusinessRuleException(
                    $"Insufficient stock for '{product.Name}'. Requested {line.Quantity}, available {product.StockQuantity}.");

            product.DecreaseStock(line.Quantity);
            order.AddItem(product, line.Quantity);
        }

        await _uow.Orders.AddAsync(order, ct);
        await _uow.SaveChangesAsync(ct); // single SaveChanges = one transaction for the order + stock updates

        return order.ToDto();
    }

    public async Task<OrderDto> UpdateStatusAsync(int id, OrderStatus newStatus, CancellationToken ct = default)
    {
        if (!_currentUser.IsAdmin)
            throw new ForbiddenException("Only administrators can change order status.");

        var order = await _uow.Orders.GetWithDetailsAsync(id, ct)
                    ?? throw new NotFoundException(nameof(Order), id);

        ApplyStatusChange(order, newStatus);
        await _uow.SaveChangesAsync(ct);
        return order.ToDto();
    }

    public async Task<OrderDto> CancelAsync(int id, CancellationToken ct = default)
    {
        var order = await GetOrderForCurrentUserAsync(id, ct);

        if (!_currentUser.IsAdmin && order.Status != OrderStatus.Pending)
            throw new BusinessRuleException("Only pending orders can be cancelled. Please contact support.");

        ApplyStatusChange(order, OrderStatus.Cancelled);
        await _uow.SaveChangesAsync(ct);
        return order.ToDto();
    }

    private void ApplyStatusChange(Order order, OrderStatus newStatus)
    {
        if (!order.CanTransitionTo(newStatus))
            throw new BusinessRuleException($"Cannot change order status from {order.Status} to {newStatus}.");

        if (newStatus == OrderStatus.Cancelled)
        {
            // Put the stock back.
            foreach (var item in order.Items)
                item.Product?.IncreaseStock(item.Quantity);
        }

        order.Status = newStatus;
        order.UpdatedAt = DateTime.UtcNow;
        _uow.Orders.Update(order);
    }

    private async Task<Order> GetOrderForCurrentUserAsync(int id, CancellationToken ct)
    {
        var order = await _uow.Orders.GetWithDetailsAsync(id, ct)
                    ?? throw new NotFoundException(nameof(Order), id);

        // Return 404 rather than 403 so customers can't probe which order ids exist.
        if (!_currentUser.IsAdmin && order.CustomerId != _currentUser.CustomerId)
            throw new NotFoundException(nameof(Order), id);

        return order;
    }

    private int ResolveCustomerId(CreateOrderRequest request)
    {
        if (_currentUser.IsAdmin)
            return request.CustomerId
                   ?? throw new BusinessRuleException("CustomerId is required when an administrator places an order.");

        return _currentUser.CustomerId
               ?? throw new ForbiddenException("Only customers can place orders for themselves.");
    }

    private static string GenerateOrderNumber() =>
        $"ORD-{DateTime.UtcNow:yyyyMMdd}-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}";
}
