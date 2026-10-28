using OrderManagement.Application.Common.Models;

namespace OrderManagement.Application.DTOs;

public record CustomerDto(
    int Id,
    string FirstName,
    string LastName,
    string Email,
    string? Phone,
    string? Address,
    DateTime CreatedAt);

public record CreateCustomerRequest(
    string FirstName,
    string LastName,
    string Email,
    string? Phone,
    string? Address);

public record UpdateCustomerRequest(
    string FirstName,
    string LastName,
    string? Phone,
    string? Address);

public class CustomerQuery : PagingQuery
{
    /// <summary>Matches first name, last name or email.</summary>
    public string? Search { get; set; }
}
