using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc;
using OrderManagement.API.Realtime;
using OrderManagement.Application.Common.Interfaces;

namespace OrderManagement.API.Controllers;

[ApiController]
[Route("api/events")]
[Authorize]
public class EventsController : ControllerBase
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly TimeSpan Heartbeat = TimeSpan.FromSeconds(20);

    private readonly OrderEventBroadcaster _broadcaster;
    private readonly ICurrentUserService _currentUser;

    public EventsController(OrderEventBroadcaster broadcaster, ICurrentUserService currentUser)
    {
        _broadcaster = broadcaster;
        _currentUser = currentUser;
    }

    /// <summary>
    /// Server-sent event stream of order changes (<c>order.created</c>, <c>order.status_changed</c>).
    /// Admins receive every order; customers only their own. Send the JWT in the Authorization header
    /// (e.g. with fetch and a stream reader); a comment line is sent every 20 seconds to keep proxies open.
    /// </summary>
    [HttpGet]
    [Produces("text/event-stream")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task Stream(CancellationToken ct)
    {
        var isAdmin = _currentUser.IsAdmin;
        var customerId = _currentUser.CustomerId;

        Response.ContentType = "text/event-stream";
        Response.Headers.CacheControl = "no-cache, no-transform";
        Response.Headers["X-Accel-Buffering"] = "no"; // nginx: don't buffer the stream
        HttpContext.Features.Get<IHttpResponseBodyFeature>()?.DisableBuffering();

        using var subscription = _broadcaster.Subscribe(e => isAdmin || e.CustomerId == customerId);

        try
        {
            await Response.WriteAsync("retry: 5000\n: connected\n\n", ct);
            await Response.Body.FlushAsync(ct);

            while (!ct.IsCancellationRequested)
            {
                using var wait = CancellationTokenSource.CreateLinkedTokenSource(ct);
                wait.CancelAfter(Heartbeat);
                try
                {
                    var e = await subscription.Reader.ReadAsync(wait.Token);
                    await Response.WriteAsync($"event: {e.Type}\ndata: {JsonSerializer.Serialize(e, Json)}\n\n", ct);
                }
                catch (OperationCanceledException) when (!ct.IsCancellationRequested)
                {
                    await Response.WriteAsync(": ping\n\n", ct);
                }
                await Response.Body.FlushAsync(ct);
            }
        }
        catch (OperationCanceledException)
        {
            // Client disconnected.
        }
    }
}
