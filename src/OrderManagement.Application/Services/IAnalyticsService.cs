using OrderManagement.Application.DTOs;

namespace OrderManagement.Application.Services;

/// <summary>Aggregated numbers for the admin overview. Implemented in Infrastructure with database-side queries.</summary>
public interface IAnalyticsService
{
    /// <param name="days">Length of the reporting window, 7–365 days, ending today (UTC).</param>
    /// <param name="lowStockThreshold">Products at or below this stock level are listed as low stock.</param>
    Task<DashboardSummaryDto> GetSummaryAsync(int days = 30, int lowStockThreshold = 10, CancellationToken ct = default);
}
