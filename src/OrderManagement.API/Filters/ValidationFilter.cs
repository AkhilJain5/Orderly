using FluentValidation;
using Microsoft.AspNetCore.Mvc.Filters;

namespace OrderManagement.API.Filters;

/// <summary>
/// Runs the matching FluentValidation validator for every action argument (request bodies and query objects).
/// Failures are thrown as <see cref="ValidationException"/> and turned into a 400 response by the exception middleware.
/// </summary>
public class ValidationFilter : IAsyncActionFilter
{
    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        foreach (var argument in context.ActionArguments.Values)
        {
            if (argument is null)
                continue;

            var validatorType = typeof(IValidator<>).MakeGenericType(argument.GetType());
            if (context.HttpContext.RequestServices.GetService(validatorType) is not IValidator validator)
                continue;

            var result = await validator.ValidateAsync(
                new ValidationContext<object>(argument),
                context.HttpContext.RequestAborted);

            if (!result.IsValid)
                throw new ValidationException(result.Errors);
        }

        await next();
    }
}
