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
    DateTime CreatedAt);

public record CreateProductRequest(
    string Name,
    string? Description,
    string Sku,
    decimal Price,
    int StockQuantity);

public record UpdateProductRequest(
    string Name,
    string? Description,
    decimal Price,
    int StockQuantity,
    bool IsActive);

public class ProductQuery : PagingQuery
{
    /// <summary>Matches product name or SKU.</summary>
    public string? Search { get; set; }
    public decimal? MinPrice { get; set; }
    public decimal? MaxPrice { get; set; }
    public bool InStockOnly { get; set; }

    /// <summary>name | price | price_desc | newest (default)</summary>
    public string? SortBy { get; set; }
}
