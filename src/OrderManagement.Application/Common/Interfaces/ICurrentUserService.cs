namespace OrderManagement.Application.Common.Interfaces;

public interface ICurrentUserService
{
    int? UserId { get; }
    int? CustomerId { get; }
    bool IsAdmin { get; }

    /// <summary>Email of the signed-in user, recorded on order timelines.</summary>
    string? Email { get; }
}
