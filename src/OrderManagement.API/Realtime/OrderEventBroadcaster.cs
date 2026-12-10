using System.Collections.Concurrent;
using System.Threading.Channels;
using OrderManagement.Application.Common.Interfaces;
using OrderManagement.Application.DTOs;

namespace OrderManagement.API.Realtime;

/// <summary>
/// In-process fan-out of order events to every open event stream. Each subscriber gets a small
/// bounded queue; a slow client drops its oldest events instead of holding up the publisher.
/// For more than one API instance, swap this for a Redis or Azure SignalR backplane.
/// </summary>
public sealed class OrderEventBroadcaster : IOrderEventPublisher
{
    private readonly ConcurrentDictionary<Guid, Subscription> _subscriptions = new();

    public int SubscriberCount => _subscriptions.Count;

    public void Publish(OrderEvent orderEvent)
    {
        foreach (var subscription in _subscriptions.Values)
        {
            if (subscription.Accepts(orderEvent))
                subscription.Writer.TryWrite(orderEvent);
        }
    }

    /// <param name="filter">Decides which events this subscriber may see (e.g. only its own orders).</param>
    public Subscription Subscribe(Func<OrderEvent, bool> filter)
    {
        var subscription = new Subscription(this, filter);
        _subscriptions[subscription.Id] = subscription;
        return subscription;
    }

    public sealed class Subscription : IDisposable
    {
        private readonly OrderEventBroadcaster _owner;
        private readonly Func<OrderEvent, bool> _filter;
        private readonly Channel<OrderEvent> _channel = Channel.CreateBounded<OrderEvent>(
            new BoundedChannelOptions(100) { FullMode = BoundedChannelFullMode.DropOldest, SingleReader = true });

        internal Subscription(OrderEventBroadcaster owner, Func<OrderEvent, bool> filter)
        {
            _owner = owner;
            _filter = filter;
        }

        public Guid Id { get; } = Guid.NewGuid();
        public ChannelReader<OrderEvent> Reader => _channel.Reader;
        internal ChannelWriter<OrderEvent> Writer => _channel.Writer;
        internal bool Accepts(OrderEvent e) => _filter(e);

        public void Dispose()
        {
            _owner._subscriptions.TryRemove(Id, out _);
            _channel.Writer.TryComplete();
        }
    }
}
