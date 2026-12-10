using System.Linq.Expressions;
using OrderManagement.Application.Common.Exceptions;
using OrderManagement.Application.Common.Interfaces;
using OrderManagement.Application.Common.Models;
using OrderManagement.Application.DTOs;
using OrderManagement.Application.Mappings;
using OrderManagement.Domain.Entities;

namespace OrderManagement.Application.Services;

public class ProductService : IProductService
{
    private readonly IUnitOfWork _uow;
    private readonly ICurrentUserService _currentUser;

    public ProductService(IUnitOfWork uow, ICurrentUserService currentUser)
    {
        _uow = uow;
        _currentUser = currentUser;
    }

    public async Task<PagedResult<ProductDto>> GetPagedAsync(ProductQuery query, CancellationToken ct = default)
    {
        var search = string.IsNullOrWhiteSpace(query.Search) ? null : query.Search.Trim().ToLower();
        var minPrice = query.MinPrice;
        var maxPrice = query.MaxPrice;
        var inStockOnly = query.InStockOnly;
        var category = string.IsNullOrWhiteSpace(query.Category) ? null : query.Category.Trim().ToLower();
        var lowStockOnly = query.LowStockOnly;
        var lowStockThreshold = query.LowStockThreshold;
        var includeInactive = _currentUser.IsAdmin; // customers never see inactive products

        Expression<Func<Product, bool>> filter = p =>
            (includeInactive || p.IsActive) &&
            (search == null || p.Name.ToLower().Contains(search) || p.Sku.ToLower().Contains(search)) &&
            (minPrice == null || p.Price >= minPrice) &&
            (maxPrice == null || p.Price <= maxPrice) &&
            (!inStockOnly || p.StockQuantity > 0) &&
            (category == null || (p.Category != null && p.Category.ToLower() == category)) &&
            (!lowStockOnly || p.StockQuantity <= lowStockThreshold);

        Func<IQueryable<Product>, IOrderedQueryable<Product>> orderBy = query.SortBy?.ToLower() switch
        {
            "name" => q => q.OrderBy(p => p.Name),
            "price" => q => q.OrderBy(p => p.Price),
            "price_desc" => q => q.OrderByDescending(p => p.Price),
            "stock" => q => q.OrderBy(p => p.StockQuantity).ThenBy(p => p.Name),
            _ => q => q.OrderByDescending(p => p.CreatedAt)
        };

        var (items, total) = await _uow.Products.GetPagedAsync(query.Page, query.PageSize, filter, orderBy, ct);
        return new PagedResult<ProductDto>(items.Select(p => p.ToDto()).ToList(), query.Page, query.PageSize, total);
    }

    public async Task<IReadOnlyList<CategoryDto>> GetCategoriesAsync(CancellationToken ct = default)
    {
        var includeInactive = _currentUser.IsAdmin;
        var products = await _uow.Products.ListAsync(p => p.Category != null && (includeInactive || p.IsActive), ct);

        return products
            .GroupBy(p => p.Category!.Trim(), StringComparer.OrdinalIgnoreCase)
            .Select(g => new CategoryDto(g.Key, g.Count()))
            .OrderBy(c => c.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    public async Task<ProductDto> GetByIdAsync(int id, CancellationToken ct = default)
    {
        var product = await _uow.Products.GetByIdAsync(id, ct);
        if (product is null || (!product.IsActive && !_currentUser.IsAdmin))
            throw new NotFoundException(nameof(Product), id);

        return product.ToDto();
    }

    public async Task<ProductDto> CreateAsync(CreateProductRequest request, CancellationToken ct = default)
    {
        var sku = request.Sku.Trim().ToUpperInvariant();
        if (await _uow.Products.AnyAsync(p => p.Sku == sku, ct))
            throw new ConflictException($"A product with SKU '{sku}' already exists.");

        var product = new Product
        {
            Name = request.Name.Trim(),
            Description = request.Description?.Trim(),
            Sku = sku,
            Category = CleanCategory(request.Category),
            Price = request.Price,
            StockQuantity = request.StockQuantity
        };

        await _uow.Products.AddAsync(product, ct);
        await _uow.SaveChangesAsync(ct);
        return product.ToDto();
    }

    public async Task<ProductDto> UpdateAsync(int id, UpdateProductRequest request, CancellationToken ct = default)
    {
        var product = await _uow.Products.GetByIdAsync(id, ct)
                      ?? throw new NotFoundException(nameof(Product), id);

        product.Name = request.Name.Trim();
        product.Description = request.Description?.Trim();
        product.Price = request.Price;
        product.StockQuantity = request.StockQuantity;
        product.IsActive = request.IsActive;
        product.Category = CleanCategory(request.Category);
        product.UpdatedAt = DateTime.UtcNow;

        _uow.Products.Update(product);
        await _uow.SaveChangesAsync(ct);
        return product.ToDto();
    }

    public async Task DeleteAsync(int id, CancellationToken ct = default)
    {
        var product = await _uow.Products.GetByIdAsync(id, ct)
                      ?? throw new NotFoundException(nameof(Product), id);

        // Products that appear in past orders are soft-deleted so order history stays intact.
        var usedInOrders = await _uow.Orders.AnyAsync(o => o.Items.Any(i => i.ProductId == id), ct);
        if (usedInOrders)
        {
            product.IsActive = false;
            product.UpdatedAt = DateTime.UtcNow;
            _uow.Products.Update(product);
        }
        else
        {
            _uow.Products.Remove(product);
        }

        await _uow.SaveChangesAsync(ct);
    }

    private static string? CleanCategory(string? category) =>
        string.IsNullOrWhiteSpace(category) ? null : category.Trim();
}
