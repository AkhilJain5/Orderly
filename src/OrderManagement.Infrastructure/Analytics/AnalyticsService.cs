using Microsoft.EntityFrameworkCore;
using OrderManagement.Application.DTOs;
using OrderManagement.Application.Services;
using OrderManagement.Domain.Enums;
using OrderManagement.Infrastructure.Persistence;

namespace OrderManagement.Infrastructure.Analytics;

/// <summary>
/// Builds the admin overview with a handful of aggregate queries instead of paging through orders.
/// Only small projections (date + total) are read for the revenue series; grouping by day happens
/// in memory so the result is the same on every database provider.
/// </summary>
public class AnalyticsService : IAnalyticsService
{
    private readonly AppDbContext _db;

    public AnalyticsService(AppDbContext db) => _db = db;

    public async Task<DashboardSummaryDto> GetSummaryAsync(int days = 30, int lowStockThreshold = 10, CancellationToken ct = default)
    {
        days = Math.Clamp(days, 7, 365);
        lowStockThreshold = Math.Clamp(lowStockThreshold, 0, 10_000);

        var now = DateTime.UtcNow;
        var from = now.Date.AddDays(-(days - 1));
        var previousFrom = from.AddDays(-days);

        var orders = await _db.Orders.AsNoTracking()
            .Where(o => o.OrderDate >= previousFrom && o.Status != OrderStatus.Cancelled)
            .Select(o => new { o.OrderDate, o.TotalAmount })
            .ToListAsync(ct);

        var current = orders.Where(o => o.OrderDate >= from).ToList();
        var previous = orders.Where(o => o.OrderDate < from).ToList();

        var revenue = current.Sum(o => o.TotalAmount);
        var previousRevenue = previous.Sum(o => o.TotalAmount);

        var byDay = current
            .GroupBy(o => o.OrderDate.Date)
            .ToDictionary(g => g.Key, g => (Revenue: g.Sum(o => o.TotalAmount), Orders: g.Count()));

        var series = Enumerable.Range(0, days)
            .Select(i => from.AddDays(i))
            .Select(d => byDay.TryGetValue(d, out var v)
                ? new DailyRevenuePointDto(d, v.Revenue, v.Orders)
                : new DailyRevenuePointDto(d, 0m, 0))
            .ToList();

        var statusRows = await _db.Orders.AsNoTracking()
            .GroupBy(o => o.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToListAsync(ct);
        var byStatus = Enum.GetValues<OrderStatus>().ToDictionary(
            s => s.ToString(),
            s => statusRows.FirstOrDefault(r => r.Status == s)?.Count ?? 0);

        var topProducts = await _db.OrderItems.AsNoTracking()
            .Where(i => i.Order!.OrderDate >= from && i.Order.Status != OrderStatus.Cancelled)
            .GroupBy(i => i.ProductId)
            .Select(g => new
            {
                ProductId = g.Key,
                ProductName = g.Max(i => i.ProductName) ?? string.Empty,
                Quantity = g.Sum(i => i.Quantity),
                Revenue = g.Sum(i => i.UnitPrice * i.Quantity)
            })
            .OrderByDescending(x => x.Revenue)
            .Take(5)
            .ToListAsync(ct);

        var lowStock = await _db.Products.AsNoTracking()
            .Where(p => p.IsActive && p.StockQuantity <= lowStockThreshold)
            .OrderBy(p => p.StockQuantity).ThenBy(p => p.Name)
            .Take(8)
            .Select(p => new LowStockProductDto(p.Id, p.Name, p.Sku, p.StockQuantity))
            .ToListAsync(ct);

        var newCustomers = await _db.Customers.CountAsync(c => c.CreatedAt >= from, ct);
        var previousNewCustomers = await _db.Customers.CountAsync(c => c.CreatedAt >= previousFrom && c.CreatedAt < from, ct);

        return new DashboardSummaryDto(
            days,
            from,
            now,
            revenue,
            previousRevenue,
            current.Count,
            previous.Count,
            current.Count == 0 ? 0m : Math.Round(revenue / current.Count, 2),
            previous.Count == 0 ? 0m : Math.Round(previousRevenue / previous.Count, 2),
            newCustomers,
            previousNewCustomers,
            byStatus,
            series,
            topProducts.Select(t => new TopProductDto(t.ProductId, t.ProductName, t.Quantity, t.Revenue)).ToList(),
            lowStock);
    }
}
