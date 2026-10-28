namespace OrderManagement.Application.Common.Models;

public abstract class PagingQuery
{
    public int Page { get; set; } = 1;
    public int PageSize { get; set; } = 10;
}
