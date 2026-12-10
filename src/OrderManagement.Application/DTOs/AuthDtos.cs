namespace OrderManagement.Application.DTOs;

public record RegisterRequest(
    string FirstName,
    string LastName,
    string Email,
    string Password,
    string? Phone,
    string? Address);

public record LoginRequest(string Email, string Password);

public record AuthResponse(string Token, DateTime ExpiresAt, string Email, string Role);

public record ChangePasswordRequest(string CurrentPassword, string NewPassword);
