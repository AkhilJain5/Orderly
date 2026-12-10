using System.Security.Claims;
using OrderManagement.Application.Common.Interfaces;
using OrderManagement.Domain.Enums;
using OrderManagement.Infrastructure.Security;

namespace OrderManagement.API.Services;

public class CurrentUserService : ICurrentUserService
{
    private readonly IHttpContextAccessor _httpContextAccessor;

    public CurrentUserService(IHttpContextAccessor httpContextAccessor) => _httpContextAccessor = httpContextAccessor;

    private ClaimsPrincipal? User => _httpContextAccessor.HttpContext?.User;

    public int? UserId => GetIntClaim(AppClaimTypes.UserId);
    public int? CustomerId => GetIntClaim(AppClaimTypes.CustomerId);
    public bool IsAdmin => User?.IsInRole(Roles.Admin) ?? false;
    public string? Email => User?.FindFirst(AppClaimTypes.Email)?.Value;

    private int? GetIntClaim(string claimType) =>
        int.TryParse(User?.FindFirst(claimType)?.Value, out var value) ? value : null;
}
