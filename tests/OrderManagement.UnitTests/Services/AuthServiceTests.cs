using FluentAssertions;
using Moq;
using OrderManagement.Application.Common.Exceptions;
using OrderManagement.Application.Common.Interfaces;
using OrderManagement.Application.DTOs;
using OrderManagement.Application.Services;
using OrderManagement.Domain.Entities;
using OrderManagement.Domain.Enums;
using OrderManagement.UnitTests.Helpers;

namespace OrderManagement.UnitTests.Services;

public class AuthServiceTests
{
    private readonly ServiceTestContext _ctx = new();
    private readonly Mock<IPasswordHasher> _hasher = new();
    private readonly Mock<ITokenService> _tokenService = new();
    private readonly AuthService _sut;

    public AuthServiceTests()
    {
        _hasher.Setup(h => h.Hash(It.IsAny<string>())).Returns<string>(p => $"hashed:{p}");
        _hasher.Setup(h => h.Verify(It.IsAny<string>(), It.IsAny<string>()))
               .Returns<string, string>((password, hash) => hash == $"hashed:{password}");

        _tokenService.Setup(t => t.CreateToken(It.IsAny<User>(), It.IsAny<int?>()))
                     .Returns(("jwt-token", DateTime.UtcNow.AddHours(1)));

        _sut = new AuthService(_ctx.UnitOfWork.Object, _hasher.Object, _tokenService.Object);
    }

    [Fact]
    public async Task RegisterAsync_NewEmail_CreatesCustomerUser_AndReturnsToken()
    {
        var request = new RegisterRequest("Rahul", "Sharma", "  Rahul@Example.com ", "Secret@123", null, null);

        var result = await _sut.RegisterAsync(request);

        result.Token.Should().Be("jwt-token");
        result.Role.Should().Be(Roles.Customer);
        result.Email.Should().Be("rahul@example.com");

        var user = _ctx.Users.Items.Should().ContainSingle().Subject;
        user.PasswordHash.Should().Be("hashed:Secret@123");
        _ctx.Customers.Items.Should().ContainSingle().Which.Email.Should().Be("rahul@example.com");

        _tokenService.Verify(t => t.CreateToken(user, It.Is<int?>(id => id.HasValue)), Times.Once);
        _ctx.VerifySaved(Times.Once());
    }

    [Fact]
    public async Task RegisterAsync_ExistingEmail_ThrowsConflictException()
    {
        _ctx.Users.Seed(new User { Email = "rahul@example.com", PasswordHash = "x", Role = Roles.Customer });

        var act = () => _sut.RegisterAsync(new RegisterRequest("Rahul", "Sharma", "RAHUL@example.com", "Secret@123", null, null));

        await act.Should().ThrowAsync<ConflictException>();
        _ctx.VerifySaved(Times.Never());
    }

    [Fact]
    public async Task LoginAsync_ValidCredentials_ReturnsTokenWithCustomerId()
    {
        var user = new User { Id = 7, Email = "rahul@example.com", PasswordHash = "hashed:Secret@123", Role = Roles.Customer };
        _ctx.Users.Seed(user);
        _ctx.Customers.Seed(new Customer { Id = 3, FirstName = "Rahul", LastName = "Sharma", Email = user.Email, UserId = 7 });

        var result = await _sut.LoginAsync(new LoginRequest("rahul@example.com", "Secret@123"));

        result.Token.Should().Be("jwt-token");
        _tokenService.Verify(t => t.CreateToken(user, 3), Times.Once);
    }

    [Theory]
    [InlineData("rahul@example.com", "WrongPassword1")]
    [InlineData("nobody@example.com", "Secret@123")]
    public async Task LoginAsync_InvalidCredentials_ThrowsUnauthorizedException(string email, string password)
    {
        _ctx.Users.Seed(new User { Email = "rahul@example.com", PasswordHash = "hashed:Secret@123", Role = Roles.Customer });

        var act = () => _sut.LoginAsync(new LoginRequest(email, password));

        await act.Should().ThrowAsync<UnauthorizedException>().WithMessage("Invalid email or password.");
    }

    [Fact]
    public async Task ChangePasswordAsync_WithCorrectCurrentPassword_StoresNewHash()
    {
        var user = new User { Email = "a@b.c", PasswordHash = "hashed:Old@12345", Role = Roles.Customer };
        _ctx.Users.Seed(user);

        await _sut.ChangePasswordAsync(user.Id, new ChangePasswordRequest("Old@12345", "New@12345"));

        user.PasswordHash.Should().Be("hashed:New@12345");
        _ctx.VerifySaved(Times.Once());
    }

    [Fact]
    public async Task ChangePasswordAsync_WithWrongCurrentPassword_ThrowsBusinessRuleException()
    {
        var user = new User { Email = "a@b.c", PasswordHash = "hashed:Old@12345", Role = Roles.Customer };
        _ctx.Users.Seed(user);

        var act = () => _sut.ChangePasswordAsync(user.Id, new ChangePasswordRequest("Wrong@12345", "New@12345"));

        await act.Should().ThrowAsync<BusinessRuleException>();
        user.PasswordHash.Should().Be("hashed:Old@12345");
    }
}
