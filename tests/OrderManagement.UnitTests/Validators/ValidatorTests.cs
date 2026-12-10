using FluentValidation.TestHelper;
using OrderManagement.Application.DTOs;
using OrderManagement.Application.Validators;

namespace OrderManagement.UnitTests.Validators;

public class CreateOrderRequestValidatorTests
{
    private readonly CreateOrderRequestValidator _validator = new();

    [Fact]
    public void Valid_request_passes()
    {
        var request = new CreateOrderRequest(null, new List<OrderItemRequest> { new(1, 2) });

        _validator.TestValidate(request).ShouldNotHaveAnyValidationErrors();
    }

    [Fact]
    public void Empty_items_fails()
    {
        var request = new CreateOrderRequest(null, new List<OrderItemRequest>());

        _validator.TestValidate(request).ShouldHaveValidationErrorFor(x => x.Items);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    [InlineData(101)]
    public void Quantity_out_of_range_fails(int quantity)
    {
        var request = new CreateOrderRequest(null, new List<OrderItemRequest> { new(1, quantity) });

        _validator.TestValidate(request).ShouldHaveValidationErrorFor("Items[0].Quantity");
    }
}

public class RegisterRequestValidatorTests
{
    private readonly RegisterRequestValidator _validator = new();

    private static RegisterRequest WithPassword(string password) =>
        new("Rahul", "Sharma", "rahul@example.com", password, null, null);

    [Fact]
    public void Strong_password_passes()
    {
        _validator.TestValidate(WithPassword("Secret@123")).ShouldNotHaveAnyValidationErrors();
    }

    [Theory]
    [InlineData("short1A")]       // too short
    [InlineData("alllowercase1")] // no uppercase
    [InlineData("ALLUPPERCASE1")] // no lowercase
    [InlineData("NoDigitsHere")]  // no digit
    public void Weak_password_fails(string password)
    {
        _validator.TestValidate(WithPassword(password)).ShouldHaveValidationErrorFor(x => x.Password);
    }

    [Fact]
    public void Invalid_email_fails()
    {
        var request = new RegisterRequest("Rahul", "Sharma", "not-an-email", "Secret@123", null, null);

        _validator.TestValidate(request).ShouldHaveValidationErrorFor(x => x.Email);
    }
}

public class CreateProductRequestValidatorTests
{
    private readonly CreateProductRequestValidator _validator = new();

    [Theory]
    [InlineData(0)]
    [InlineData(-10)]
    public void Non_positive_price_fails(int price)
    {
        var request = new CreateProductRequest("Mouse", null, "MOUSE-1", price, 5);

        _validator.TestValidate(request).ShouldHaveValidationErrorFor(x => x.Price);
    }

    [Fact]
    public void Sku_with_invalid_characters_fails()
    {
        var request = new CreateProductRequest("Mouse", null, "MOUSE 1!", 100m, 5);

        _validator.TestValidate(request).ShouldHaveValidationErrorFor(x => x.Sku);
    }
}

public class ChangePasswordRequestValidatorTests
{
    private readonly ChangePasswordRequestValidator _validator = new();

    [Fact]
    public void Strong_new_password_passes()
    {
        _validator.TestValidate(new ChangePasswordRequest("Old@12345", "New@12345")).ShouldNotHaveAnyValidationErrors();
    }

    [Fact]
    public void Same_password_fails()
    {
        _validator.TestValidate(new ChangePasswordRequest("Same@12345", "Same@12345"))
            .ShouldHaveValidationErrorFor(x => x.NewPassword);
    }

    [Fact]
    public void Weak_new_password_fails()
    {
        _validator.TestValidate(new ChangePasswordRequest("Old@12345", "short"))
            .ShouldHaveValidationErrorFor(x => x.NewPassword);
    }
}

public class UpdateOrderStatusRequestValidatorTests
{
    private readonly UpdateOrderStatusRequestValidator _validator = new();

    [Fact]
    public void Tracking_number_with_symbols_fails()
    {
        _validator.TestValidate(new UpdateOrderStatusRequest(OrderManagement.Domain.Enums.OrderStatus.Shipped, null, "<script>"))
            .ShouldHaveValidationErrorFor(x => x.TrackingNumber);
    }

    [Fact]
    public void Note_and_tracking_number_pass()
    {
        _validator.TestValidate(new UpdateOrderStatusRequest(OrderManagement.Domain.Enums.OrderStatus.Shipped, "Packed", "BD-12345"))
            .ShouldNotHaveAnyValidationErrors();
    }
}
