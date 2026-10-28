using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using OrderManagement.Application.Common.Exceptions;

namespace OrderManagement.API.Middleware;

/// <summary>Converts exceptions into RFC 7807 ProblemDetails responses with the right status code.</summary>
public class ExceptionHandlingMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<ExceptionHandlingMiddleware> _logger;
    private readonly IHostEnvironment _environment;

    public ExceptionHandlingMiddleware(
        RequestDelegate next,
        ILogger<ExceptionHandlingMiddleware> logger,
        IHostEnvironment environment)
    {
        _next = next;
        _logger = logger;
        _environment = environment;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await _next(context);
        }
        catch (Exception ex)
        {
            await HandleExceptionAsync(context, ex);
        }
    }

    private async Task HandleExceptionAsync(HttpContext context, Exception exception)
    {
        ProblemDetails problem = exception switch
        {
            ValidationException ve => new ValidationProblemDetails(
                ve.Errors
                    .GroupBy(e => e.PropertyName)
                    .ToDictionary(g => g.Key, g => g.Select(e => e.ErrorMessage).Distinct().ToArray()))
            {
                Status = StatusCodes.Status400BadRequest,
                Title = "One or more validation errors occurred."
            },
            NotFoundException => Create(StatusCodes.Status404NotFound, "Resource not found", exception.Message),
            ConflictException => Create(StatusCodes.Status409Conflict, "Conflict", exception.Message),
            BusinessRuleException => Create(StatusCodes.Status422UnprocessableEntity, "Business rule violation", exception.Message),
            UnauthorizedException => Create(StatusCodes.Status401Unauthorized, "Unauthorized", exception.Message),
            ForbiddenException => Create(StatusCodes.Status403Forbidden, "Forbidden", exception.Message),
            DbUpdateConcurrencyException => Create(StatusCodes.Status409Conflict, "Concurrency conflict",
                "The data was changed by another request. Please retry."),
            _ => Create(StatusCodes.Status500InternalServerError, "Internal server error",
                _environment.IsDevelopment() ? exception.ToString() : "An unexpected error occurred.")
        };

        if (problem.Status >= 500)
            _logger.LogError(exception, "Unhandled exception for {Method} {Path}", context.Request.Method, context.Request.Path);
        else
            _logger.LogInformation("Request {Method} {Path} failed with {Status}: {Message}",
                context.Request.Method, context.Request.Path, problem.Status, exception.Message);

        problem.Instance = context.Request.Path;
        problem.Extensions["traceId"] = context.TraceIdentifier;

        context.Response.Clear();
        context.Response.StatusCode = problem.Status ?? StatusCodes.Status500InternalServerError;
        await context.Response.WriteAsJsonAsync(problem, problem.GetType(), options: null, contentType: "application/problem+json");
    }

    private static ProblemDetails Create(int status, string title, string detail) =>
        new() { Status = status, Title = title, Detail = detail };
}
