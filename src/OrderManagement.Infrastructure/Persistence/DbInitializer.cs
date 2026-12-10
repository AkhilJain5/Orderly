using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using OrderManagement.Application.Common.Interfaces;
using OrderManagement.Domain.Entities;
using OrderManagement.Domain.Enums;

namespace OrderManagement.Infrastructure.Persistence;

public static class DbInitializer
{
    public static async Task InitialiseDatabaseAsync(this IServiceProvider services)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var config = scope.ServiceProvider.GetRequiredService<IConfiguration>();
        var hasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher>();
        var logger = scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger("DbInitializer");

        // Use migrations when they exist; fall back to EnsureCreated so the app also runs before the first migration.
        if (db.Database.GetMigrations().Any())
            await db.Database.MigrateAsync();
        else
            await db.Database.EnsureCreatedAsync();

        var adminEmail = (config["Seed:AdminEmail"] ?? "admin@ordermanagement.local").ToLowerInvariant();
        var adminPassword = config["Seed:AdminPassword"];

        if (!string.IsNullOrWhiteSpace(adminPassword) && !await db.Users.AnyAsync(u => u.Email == adminEmail))
        {
            db.Users.Add(new User
            {
                Email = adminEmail,
                PasswordHash = hasher.Hash(adminPassword),
                Role = Roles.Admin
            });
            logger.LogInformation("Seeded admin user {Email}", adminEmail);
        }

        if (!await db.Products.AnyAsync())
        {
            db.Products.AddRange(SampleProducts());
            logger.LogInformation("Seeded sample products");
        }

        await db.SaveChangesAsync();

        // Optional demo customers and a month of orders, so the dashboard has something to show.
        if (config.GetValue<bool>("Seed:DemoData") && !await db.Orders.AnyAsync())
        {
            await SeedDemoOrdersAsync(db, hasher);
            logger.LogInformation("Seeded demo customers and orders");
        }
    }

    private static IEnumerable<Product> SampleProducts() => new[]
    {
        new Product { Name = "Wireless Mouse", Sku = "ACC-MOUSE-01", Category = "Accessories", Price = 799m, StockQuantity = 150, Description = "2.4 GHz ergonomic wireless mouse" },
        new Product { Name = "Mechanical Keyboard", Sku = "ACC-KEYB-01", Category = "Accessories", Price = 3499m, StockQuantity = 60, Description = "Tenkeyless, blue switches" },
        new Product { Name = "27\" Monitor", Sku = "DSP-MON-27", Category = "Displays", Price = 15999m, StockQuantity = 25, Description = "27 inch QHD IPS monitor" },
        new Product { Name = "34\" Ultrawide Monitor", Sku = "DSP-MON-34", Category = "Displays", Price = 32999m, StockQuantity = 8, Description = "34 inch curved WQHD, 144 Hz" },
        new Product { Name = "USB-C Hub", Sku = "ACC-HUB-07", Category = "Connectivity", Price = 1999m, StockQuantity = 80, Description = "7-in-1 USB-C hub with HDMI" },
        new Product { Name = "Thunderbolt Dock", Sku = "CON-DOCK-TB4", Category = "Connectivity", Price = 18499m, StockQuantity = 6, Description = "Thunderbolt 4 dock, dual 4K output" },
        new Product { Name = "Laptop Stand", Sku = "ACC-STND-01", Category = "Workspace", Price = 1299m, StockQuantity = 0, Description = "Aluminium adjustable stand" },
        new Product { Name = "Desk Mat", Sku = "WRK-MAT-90", Category = "Workspace", Price = 899m, StockQuantity = 120, Description = "90 × 40 cm felt desk mat" },
        new Product { Name = "Noise-cancelling Headphones", Sku = "AUD-HP-ANC", Category = "Audio", Price = 12999m, StockQuantity = 30, Description = "Over-ear, 30 h battery" },
        new Product { Name = "USB Microphone", Sku = "AUD-MIC-USB", Category = "Audio", Price = 5499m, StockQuantity = 4, Description = "Cardioid condenser mic with stand" },
        new Product { Name = "1080p Webcam", Sku = "VID-CAM-1080", Category = "Video", Price = 2999m, StockQuantity = 45, Description = "Full HD webcam with privacy shutter" }
    };

    private static async Task SeedDemoOrdersAsync(AppDbContext db, IPasswordHasher hasher)
    {
        var random = new Random(2026); // fixed seed: the same demo data every time
        var names = new[]
        {
            ("Aarav", "Mehta"), ("Diya", "Kapoor"), ("Kabir", "Singh"), ("Ananya", "Iyer"),
            ("Vihaan", "Rao"), ("Isha", "Nair"), ("Arjun", "Malhotra"), ("Meera", "Joshi")
        };
        var cities = new[] { "Mumbai", "Bengaluru", "Pune", "Indore", "Delhi", "Chennai", "Hyderabad", "Jaipur" };

        var customers = names.Select((n, i) =>
        {
            var email = $"{n.Item1}.{n.Item2}@example.com".ToLowerInvariant();
            return new Customer
            {
                FirstName = n.Item1,
                LastName = n.Item2,
                Email = email,
                Phone = $"98{random.Next(10000000, 99999999)}",
                Address = $"{random.Next(1, 200)} MG Road, {cities[i % cities.Length]}",
                CreatedAt = DateTime.UtcNow.AddDays(-random.Next(5, 90)),
                User = new User { Email = email, PasswordHash = hasher.Hash("Customer@123"), Role = Roles.Customer }
            };
        }).ToList();
        var joined = customers.ToDictionary(c => c, c => c.CreatedAt);
        db.Customers.AddRange(customers);

        var products = await db.Products.Where(p => p.IsActive && p.StockQuantity > 0).ToListAsync();
        if (products.Count == 0)
        {
            await db.SaveChangesAsync();
            return;
        }

        for (var i = 0; i < 48; i++)
        {
            var customer = customers[random.Next(customers.Count)];
            var placed = DateTime.UtcNow.AddDays(-random.Next(0, 30)).AddMinutes(-random.Next(0, 600));
            var order = new Order
            {
                OrderNumber = $"ORD-{placed:yyyyMMdd}-{random.Next(0x100000, 0xFFFFFF):X6}",
                Customer = customer,
                OrderDate = placed,
                Status = OrderStatus.Pending,
                ShippingAddress = customer.Address
            };

            foreach (var product in products.OrderBy(_ => random.Next()).Take(random.Next(1, 4)))
            {
                var quantity = Math.Min(product.StockQuantity, random.Next(1, 3));
                if (quantity <= 0) continue;
                product.DecreaseStock(quantity);
                order.AddItem(product, quantity);
            }
            if (order.Items.Count == 0) continue;

            order.RecordPlaced(customer.Email);

            // Older orders are further along; a few get cancelled.
            var age = (DateTime.UtcNow - placed).TotalDays;
            var target = age switch
            {
                > 10 => OrderStatus.Delivered,
                > 5 => OrderStatus.Shipped,
                > 2 => OrderStatus.Confirmed,
                _ => OrderStatus.Pending
            };
            if (random.NextDouble() < 0.08) target = OrderStatus.Cancelled;

            var step = placed;
            foreach (var next in new[] { OrderStatus.Confirmed, OrderStatus.Shipped, OrderStatus.Delivered })
            {
                if (target == OrderStatus.Cancelled || order.Status == target) break;
                step = step.AddHours(random.Next(4, 30));
                if (next == OrderStatus.Shipped) order.TrackingNumber = $"DLV{random.Next(100000000, 999999999)}";
                order.TransitionTo(next, "admin@ordermanagement.local");
                order.History.Last().ChangedAt = step;
            }
            if (target == OrderStatus.Cancelled)
            {
                foreach (var item in order.Items) item.Product?.IncreaseStock(item.Quantity);
                order.TransitionTo(OrderStatus.Cancelled, customer.Email, "Changed my mind");
                order.History.Last().ChangedAt = placed.AddHours(1);
            }

            db.Orders.Add(order);
        }

        await db.SaveChangesAsync();

        // SaveChanges stamps CreatedAt with "now"; put the demo dates back so the charts look real.
        foreach (var order in db.Orders.Local)
            order.CreatedAt = order.OrderDate;
        foreach (var (customer, createdAt) in joined)
            customer.CreatedAt = createdAt;
        await db.SaveChangesAsync();
    }
}
