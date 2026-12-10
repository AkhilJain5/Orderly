using OrderManagement.Application.DTOs;

namespace OrderManagement.Application.Common.Interfaces;

/// <summary>Pushes order changes to connected clients (implemented in the API as a server-sent event stream).</summary>
public interface IOrderEventPublisher
{
    void Publish(OrderEvent orderEvent);
}
