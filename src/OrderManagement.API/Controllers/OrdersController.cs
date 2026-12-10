using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using OrderManagement.Application.Common.Models;
using OrderManagement.Application.DTOs;
using OrderManagement.Application.Services;
using OrderManagement.Domain.Enums;

namespace OrderManagement.API.Controllers;

[ApiController]
[Route("api/orders")]
[Authorize]
[Produces("application/json")]
public class OrdersController : ControllerBase
{
    private const string IdempotencyHeader = "Idempotency-Key";

    private readonly IOrderService _orderService;

    public OrdersController(IOrderService orderService) => _orderService = orderService;

    /// <summary>Lists orders. Admins see all orders; customers see only their own.</summary>
    [HttpGet]
    [ProducesResponseType(typeof(PagedResult<OrderDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<PagedResult<OrderDto>>> GetAll([FromQuery] OrderQuery query, CancellationToken ct) =>
        Ok(await _orderService.GetPagedAsync(query, ct));

    /// <summary>Counts orders per status for the same filters as the list (status itself is ignored).</summary>
    [HttpGet("stats")]
    [ProducesResponseType(typeof(OrderStatusCountsDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<OrderStatusCountsDto>> Stats([FromQuery] OrderQuery query, CancellationToken ct) =>
        Ok(await _orderService.GetStatusCountsAsync(query, ct));

    /// <summary>Downloads the orders matching the filters as a CSV file (up to 5,000 rows).</summary>
    [HttpGet("export")]
    [Produces("text/csv")]
    [ProducesResponseType(typeof(FileContentResult), StatusCodes.Status200OK)]
    public async Task<IActionResult> Export([FromQuery] OrderQuery query, CancellationToken ct)
    {
        var csv = await _orderService.ExportCsvAsync(query, ct);
        var bytes = Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(csv)).ToArray(); // BOM so Excel reads UTF-8
        return File(bytes, "text/csv; charset=utf-8", $"orders-{DateTime.UtcNow:yyyyMMdd-HHmm}.csv");
    }

    /// <summary>Gets a single order with its items and status timeline.</summary>
    [HttpGet("{id:int}")]
    [ProducesResponseType(typeof(OrderDto), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<ActionResult<OrderDto>> GetById(int id, CancellationToken ct) =>
        Ok(await _orderService.GetByIdAsync(id, ct));

    /// <summary>
    /// Places an order. Checks stock and reserves it in the same transaction.
    /// Send an <c>Idempotency-Key</c> header (any unique string, max 64 chars) to make retries safe:
    /// repeating the request with the same key returns the original order instead of placing a second one.
    /// </summary>
    [HttpPost]
    [ProducesResponseType(typeof(OrderDto), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ValidationProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<OrderDto>> Create(
        CreateOrderRequest request,
        [FromHeader(Name = IdempotencyHeader)] string? idempotencyKey,
        CancellationToken ct)
    {
        if (idempotencyKey is { Length: > 64 })
        {
            ModelState.AddModelError(IdempotencyHeader, "The Idempotency-Key header can be at most 64 characters.");
            return ValidationProblem(ModelState);
        }

        var order = await _orderService.CreateAsync(request, idempotencyKey, ct);
        return CreatedAtAction(nameof(GetById), new { id = order.Id }, order);
    }

    /// <summary>
    /// Moves an order through its lifecycle (Pending → Confirmed → Shipped → Delivered). Admin only.
    /// Optionally records a note on the timeline and a tracking number.
    /// </summary>
    [HttpPatch("{id:int}/status")]
    [Authorize(Roles = Roles.Admin)]
    [ProducesResponseType(typeof(OrderDto), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<OrderDto>> UpdateStatus(int id, UpdateOrderStatusRequest request, CancellationToken ct) =>
        Ok(await _orderService.UpdateStatusAsync(id, request, ct));

    /// <summary>Cancels an order and returns its items to stock. The body (with an optional reason) can be omitted.</summary>
    [HttpPost("{id:int}/cancel")]
    [ProducesResponseType(typeof(OrderDto), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<OrderDto>> Cancel(
        int id,
        [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] CancelOrderRequest? request,
        CancellationToken ct) =>
        Ok(await _orderService.CancelAsync(id, request?.Reason, ct));
}
