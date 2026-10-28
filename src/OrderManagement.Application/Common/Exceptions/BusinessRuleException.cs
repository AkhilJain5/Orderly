namespace OrderManagement.Application.Common.Exceptions;

/// <summary>Thrown when a request is well-formed but breaks a business rule (e.g. not enough stock).</summary>
public class BusinessRuleException : Exception
{
    public BusinessRuleException(string message) : base(message) { }
}
