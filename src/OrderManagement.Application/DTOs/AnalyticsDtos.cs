namespace OrderManagement.Application.DTOs;

public record DailyRevenuePointDto(DateTime Date, decimal Revenue, int Orders);

public record TopProductDto(int ProductId, string ProductName, int Quantity, decimal Revenue);

public record LowStockProductDto(int Id, string Name, string Sku, int StockQuantity);

/// <summary>
/// Everything the admin overview needs in one response. "Previous" values cover the
/// same number of days immediately before the current window, so the UI can show trends.
/// Revenue and order counts exclude cancelled orders.
/// </summary>
public record DashboardSummaryDto(
    int Days,
    DateTime From,
    DateTime To,
    decimal Revenue,
    decimal PreviousRevenue,
    int Orders,
    int PreviousOrders,
    decimal AverageOrderValue,
    decimal PreviousAverageOrderValue,
    int NewCustomers,
    int PreviousNewCustomers,
    IReadOnlyDictionary<string, int> OrdersByStatus,
    IReadOnlyList<DailyRevenuePointDto> RevenueByDay,
    IReadOnlyList<TopProductDto> TopProducts,
    IReadOnlyList<LowStockProductDto> LowStock);
