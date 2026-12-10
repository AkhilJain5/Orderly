using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using OrderManagement.Application.DTOs;
using OrderManagement.Application.Services;
using OrderManagement.Domain.Enums;

namespace OrderManagement.API.Controllers;

[ApiController]
[Route("api/analytics")]
[Authorize(Roles = Roles.Admin)]
[Produces("application/json")]
public class AnalyticsController : ControllerBase
{
    private readonly IAnalyticsService _analytics;

    public AnalyticsController(IAnalyticsService analytics) => _analytics = analytics;

    /// <summary>
    /// KPIs with the previous period for comparison, daily revenue, orders by status,
    /// best-selling products and low-stock products, in one call. Admin only.
    /// </summary>
    /// <param name="days">Reporting window in days (7–365, default 30).</param>
    /// <param name="lowStockThreshold">Stock level at or below which a product counts as low (default 10).</param>
    [HttpGet("summary")]
    [ProducesResponseType(typeof(DashboardSummaryDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<DashboardSummaryDto>> Summary(
        [FromQuery] int days = 30,
        [FromQuery] int lowStockThreshold = 10,
        CancellationToken ct = default) =>
        Ok(await _analytics.GetSummaryAsync(days, lowStockThreshold, ct));
}
