using System.Globalization;
using System.Linq.Expressions;
using System.Text;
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
    /// <summary>Upper bound on rows in a CSV export, so one request can't pull the whole table.</summary>
    public const int MaxExportRows = 5000;

    private readonly IUnitOfWork _uow;
    private readonly ICurrentUserService _currentUser;
    private readonly IOrderEventPublisher _events;

    public OrderService(IUnitOfWork uow, ICurrentUserService currentUser, IOrderEventPublisher events)
    {
        _uow = uow;
        _currentUser = currentUser;
        _events = events;
    }

    public async Task<PagedResult<OrderDto>> GetPagedAsync(OrderQuery query, CancellationToken ct = default)
    {
        var filter = BuildFilter(query, includeStatus: true);
        var (items, total) = await _uow.Orders.GetPagedWithDetailsAsync(query.Page, query.PageSize, filter, ct);
        return new PagedResult<OrderDto>(items.Select(o => o.ToDto()).ToList(), query.Page, query.PageSize, total);
    }

    public async Task<OrderStatusCountsDto> GetStatusCountsAsync(OrderQuery query, CancellationToken ct = default)
    {
        // Same filters as the list, except status: the counts are what the status tabs show.
        var counts = await _uow.Orders.CountByStatusAsync(BuildFilter(query, includeStatus: false), ct);
        var byStatus = Enum.GetValues<OrderStatus>()
            .ToDictionary(s => s.ToString(), s => counts.TryGetValue(s, out var n) ? n : 0);
        return new OrderStatusCountsDto(byStatus.Values.Sum(), byStatus);
    }

    public async Task<OrderDto> GetByIdAsync(int id, CancellationToken ct = default)
    {
        var order = await GetOrderForCurrentUserAsync(id, ct);
        return order.ToDto();
    }

    public Task<OrderDto> CreateAsync(CreateOrderRequest request, CancellationToken ct = default) =>
        CreateAsync(request, idempotencyKey: null, ct);

    public async Task<OrderDto> CreateAsync(CreateOrderRequest request, string? idempotencyKey, CancellationToken ct = default)
    {
        var customerId = ResolveCustomerId(request);
        var key = string.IsNullOrWhiteSpace(idempotencyKey) ? null : idempotencyKey.Trim();

        // A retried request (double click, flaky network) returns the order that was already placed.
        if (key is not null)
        {
            var existing = await _uow.Orders.FirstOrDefaultAsync(o => o.CustomerId == customerId && o.IdempotencyKey == key, ct);
            if (existing is not null)
            {
                var full = await _uow.Orders.GetWithDetailsAsync(existing.Id, ct) ?? existing;
                return full.ToDto();
            }
        }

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
            Status = OrderStatus.Pending,
            Notes = Clean(request.Notes),
            ShippingAddress = Clean(request.ShippingAddress) ?? customer.Address,
            IdempotencyKey = key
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

        order.RecordPlaced(_currentUser.Email, _currentUser.IsAdmin ? "Placed by an administrator" : null);

        await _uow.Orders.AddAsync(order, ct);
        await _uow.SaveChangesAsync(ct); // single SaveChanges = one transaction for the order + stock updates

        _events.Publish(order.ToEvent(OrderEventTypes.Created));
        return order.ToDto();
    }

    public Task<OrderDto> UpdateStatusAsync(int id, OrderStatus newStatus, CancellationToken ct = default) =>
        UpdateStatusAsync(id, new UpdateOrderStatusRequest(newStatus), ct);

    public async Task<OrderDto> UpdateStatusAsync(int id, UpdateOrderStatusRequest request, CancellationToken ct = default)
    {
        if (!_currentUser.IsAdmin)
            throw new ForbiddenException("Only administrators can change order status.");

        var order = await _uow.Orders.GetWithDetailsAsync(id, ct)
                    ?? throw new NotFoundException(nameof(Order), id);

        var tracking = Clean(request.TrackingNumber);
        if (tracking is not null)
            order.TrackingNumber = tracking;

        ApplyStatusChange(order, request.Status, Clean(request.Note));
        await _uow.SaveChangesAsync(ct);

        _events.Publish(order.ToEvent(OrderEventTypes.StatusChanged));
        return order.ToDto();
    }

    public Task<OrderDto> CancelAsync(int id, CancellationToken ct = default) =>
        CancelAsync(id, reason: null, ct);

    public async Task<OrderDto> CancelAsync(int id, string? reason, CancellationToken ct = default)
    {
        var order = await GetOrderForCurrentUserAsync(id, ct);

        if (!_currentUser.IsAdmin && order.Status != OrderStatus.Pending)
            throw new BusinessRuleException("Only pending orders can be cancelled. Please contact support.");

        ApplyStatusChange(order, OrderStatus.Cancelled, Clean(reason));
        await _uow.SaveChangesAsync(ct);

        _events.Publish(order.ToEvent(OrderEventTypes.StatusChanged));
        return order.ToDto();
    }

    public async Task<string> ExportCsvAsync(OrderQuery query, CancellationToken ct = default)
    {
        var (orders, _) = await _uow.Orders.GetPagedWithDetailsAsync(1, MaxExportRows, BuildFilter(query, includeStatus: true), ct);

        var csv = new StringBuilder();
        csv.AppendLine("OrderNumber,OrderDateUtc,Customer,Status,Items,TotalAmount,TrackingNumber,ShippingAddress,Notes");
        foreach (var o in orders)
        {
            csv.AppendJoin(',',
                CsvField(o.OrderNumber),
                CsvField(o.OrderDate.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture)),
                CsvField(o.Customer?.FullName),
                CsvField(o.Status.ToString()),
                CsvField(o.Items.Sum(i => i.Quantity).ToString(CultureInfo.InvariantCulture)),
                CsvField(o.TotalAmount.ToString("0.00", CultureInfo.InvariantCulture)),
                CsvField(o.TrackingNumber),
                CsvField(o.ShippingAddress),
                CsvField(o.Notes));
            csv.AppendLine();
        }
        return csv.ToString();
    }

    private Expression<Func<Order, bool>> BuildFilter(OrderQuery query, bool includeStatus)
    {
        // Customers can only ever see their own orders, whatever filter they send.
        var customerId = _currentUser.IsAdmin
            ? query.CustomerId
            : _currentUser.CustomerId ?? throw new ForbiddenException();

        var status = includeStatus ? query.Status : null;
        var from = AsUtc(query.FromDate);
        var to = AsUtc(query.ToDate);
        var search = string.IsNullOrWhiteSpace(query.Search) ? null : query.Search.Trim().ToLower();
        var searchNames = _currentUser.IsAdmin;

        return o =>
            (customerId == null || o.CustomerId == customerId) &&
            (status == null || o.Status == status) &&
            (from == null || o.OrderDate >= from) &&
            (to == null || o.OrderDate <= to) &&
            (search == null ||
             o.OrderNumber.ToLower().Contains(search) ||
             (searchNames && o.Customer != null &&
              (o.Customer.FirstName.ToLower().Contains(search) || o.Customer.LastName.ToLower().Contains(search))));
    }

    private void ApplyStatusChange(Order order, OrderStatus newStatus, string? note)
    {
        if (!order.CanTransitionTo(newStatus))
            throw new BusinessRuleException($"Cannot change order status from {order.Status} to {newStatus}.");

        if (newStatus == OrderStatus.Cancelled)
        {
            // Put the stock back.
            foreach (var item in order.Items)
                item.Product?.IncreaseStock(item.Quantity);
        }

        order.TransitionTo(newStatus, _currentUser.Email, note);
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

    /// <summary>
    /// Dates in the query string arrive without a time zone. They're treated as UTC (as all stored dates are),
    /// which PostgreSQL's "timestamp with time zone" requires.
    /// </summary>
    private static DateTime? AsUtc(DateTime? value) => value switch
    {
        null => null,
        { Kind: DateTimeKind.Utc } v => v,
        { Kind: DateTimeKind.Local } v => v.ToUniversalTime(),
        var v => DateTime.SpecifyKind(v.Value, DateTimeKind.Utc)
    };

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    /// <summary>
    /// Quotes a CSV field and neutralises values that spreadsheet apps would run as formulas
    /// (cells starting with =, +, -, @), so exported customer text can't inject formulas.
    /// </summary>
    internal static string CsvField(string? value)
    {
        if (string.IsNullOrEmpty(value))
            return string.Empty;

        if (value[0] is '=' or '+' or '-' or '@' or '\t' or '\r')
            value = "'" + value;

        return value.IndexOfAny(new[] { ',', '"', '\n', '\r' }) >= 0 || value.StartsWith('\'')
            ? $"\"{value.Replace("\"", "\"\"")}\""
            : value;
    }

    private static string GenerateOrderNumber() =>
        $"ORD-{DateTime.UtcNow:yyyyMMdd}-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}";
}
