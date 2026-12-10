using OrderManagement.Application.Common.Models;

namespace OrderManagement.Application.DTOs;

public record ProductDto(
    int Id,
    string Name,
    string? Description,
    string Sku,
    decimal Price,
    int StockQuantity,
    bool IsActive,
    DateTime CreatedAt,
    string? Category = null);

public record CreateProductRequest(
    string Name,
    string? Description,
    string Sku,
    decimal Price,
    int StockQuantity,
    string? Category = null);

public record UpdateProductRequest(
    string Name,
    string? Description,
    decimal Price,
    int StockQuantity,
    bool IsActive,
    string? Category = null);

/// <summary>A category and how many products are in it.</summary>
public record CategoryDto(string Name, int ProductCount);

public class ProductQuery : PagingQuery
{
    /// <summary>Matches product name or SKU.</summary>
    public string? Search { get; set; }
    public decimal? MinPrice { get; set; }
    public decimal? MaxPrice { get; set; }
    public bool InStockOnly { get; set; }

    /// <summary>Exact category name (case-insensitive).</summary>
    public string? Category { get; set; }

    /// <summary>Only products at or below <see cref="LowStockThreshold"/> units.</summary>
    public bool LowStockOnly { get; set; }
    public int LowStockThreshold { get; set; } = 10;

    /// <summary>name | price | price_desc | stock | newest (default)</summary>
    public string? SortBy { get; set; }
}
