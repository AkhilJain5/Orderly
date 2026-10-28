using FluentAssertions;
using OrderManagement.Infrastructure.Security;

namespace OrderManagement.UnitTests.Services;

public class PasswordHasherTests
{
    private readonly PasswordHasher _hasher = new();

    [Fact]
    public void Verify_ReturnsTrue_ForCorrectPassword()
    {
        var hash = _hasher.Hash("Secret@123");

        _hasher.Verify("Secret@123", hash).Should().BeTrue();
    }

    [Fact]
    public void Verify_ReturnsFalse_ForWrongPassword()
    {
        var hash = _hasher.Hash("Secret@123");

        _hasher.Verify("Secret@124", hash).Should().BeFalse();
    }

    [Fact]
    public void Hash_UsesRandomSalt_SoSamePasswordGivesDifferentHashes()
    {
        _hasher.Hash("Secret@123").Should().NotBe(_hasher.Hash("Secret@123"));
    }

    [Theory]
    [InlineData("")]
    [InlineData("not-a-valid-hash")]
    [InlineData("100000.@@@.@@@")]
    [InlineData("100000..")]
    [InlineData("0.c2FsdA==.aGFzaA==")]
    public void Verify_ReturnsFalse_ForMalformedHash(string storedHash)
    {
        _hasher.Verify("Secret@123", storedHash).Should().BeFalse();
    }
}
