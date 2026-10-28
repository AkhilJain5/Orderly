namespace OrderManagement.Application.Common.Interfaces;

public interface ICurrentUserService
{
    int? UserId { get; }
    int? CustomerId { get; }
    bool IsAdmin { get; }
}
