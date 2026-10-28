using OrderManagement.Domain.Entities;

namespace OrderManagement.Application.Common.Interfaces;

public interface ITokenService
{
    (string Token, DateTime ExpiresAt) CreateToken(User user, int? customerId);
}
