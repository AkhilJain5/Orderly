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
            db.Products.AddRange(
                new Product { Name = "Wireless Mouse", Sku = "ACC-MOUSE-01", Price = 799m, StockQuantity = 150, Description = "2.4 GHz ergonomic wireless mouse" },
                new Product { Name = "Mechanical Keyboard", Sku = "ACC-KEYB-01", Price = 3499m, StockQuantity = 60, Description = "Tenkeyless, blue switches" },
                new Product { Name = "27\" Monitor", Sku = "DSP-MON-27", Price = 15999m, StockQuantity = 25, Description = "27 inch QHD IPS monitor" },
                new Product { Name = "USB-C Hub", Sku = "ACC-HUB-07", Price = 1999m, StockQuantity = 80, Description = "7-in-1 USB-C hub with HDMI" },
                new Product { Name = "Laptop Stand", Sku = "ACC-STND-01", Price = 1299m, StockQuantity = 0, Description = "Aluminium adjustable stand" });
            logger.LogInformation("Seeded sample products");
        }

        await db.SaveChangesAsync();
    }
}
