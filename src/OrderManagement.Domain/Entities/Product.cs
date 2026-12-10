using OrderManagement.Domain.Common;

namespace OrderManagement.Domain.Entities;

public class Product : BaseEntity
{
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string Sku { get; set; } = string.Empty;

    /// <summary>Free-text category used for browsing and filtering, e.g. "Accessories".</summary>
    public string? Category { get; set; }
    public decimal Price { get; set; }
    public int StockQuantity { get; set; }
    public bool IsActive { get; set; } = true;

    /// <summary>Concurrency token so two simultaneous orders cannot oversell the same stock.</summary>
    /// <summary>Concurrency token. Mapped to PostgreSQL's built-in xmin column, so it needs no column of its own.</summary>
    public uint RowVersion { get; set; }

    public bool HasStock(int quantity) => StockQuantity >= quantity;

    public void DecreaseStock(int quantity)
    {
        if (quantity <= 0)
            throw new ArgumentOutOfRangeException(nameof(quantity), "Quantity must be positive.");
        if (!HasStock(quantity))
            throw new InvalidOperationException($"Insufficient stock for product '{Name}'.");

        StockQuantity -= quantity;
        UpdatedAt = DateTime.UtcNow;
    }

    public void IncreaseStock(int quantity)
    {
        if (quantity <= 0)
            throw new ArgumentOutOfRangeException(nameof(quantity), "Quantity must be positive.");

        StockQuantity += quantity;
        UpdatedAt = DateTime.UtcNow;
    }
}
