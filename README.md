# Order Management System – RESTful Web API

A production-style **ASP.NET Core 8 Web API** for managing products, customers and orders. It is built with **Clean Architecture**, **Entity Framework Core + SQL Server**, **JWT authentication with role-based authorization**, **FluentValidation**, **Swagger**, **xUnit/Moq unit tests**, **Docker**, and an **Azure DevOps CI/CD pipeline** that deploys to **Azure App Service**.

![.NET 8](https://img.shields.io/badge/.NET-8.0-512BD4) ![EF Core](https://img.shields.io/badge/EF%20Core-8-blue) ![SQL Server](https://img.shields.io/badge/SQL%20Server-2022-red) ![Docker](https://img.shields.io/badge/Docker-ready-2496ED)

> **Live demo:** _add your Azure App Service URL here_ · **Swagger:** `/swagger`

---

## Features

- **Products:** CRUD, search by name/SKU, price filters, sorting, pagination. Soft-delete for products that appear in past orders.
- **Customers:** admin management plus a self-service profile (`/api/customers/me`).
- **Orders:** place orders with stock checks, automatic price snapshot and total calculation, duplicate-line merging, order status lifecycle (`Pending → Confirmed → Shipped → Delivered`, or `Cancelled` with stock restored).
- **Security:** JWT bearer tokens, PBKDF2 password hashing, `Admin` / `Customer` roles. Customers can only see and change their own data.
- **Data integrity:** a `RowVersion` concurrency token on products prevents two simultaneous orders from overselling stock.
- **Consistent errors:** global exception-handling middleware returns RFC 7807 `ProblemDetails` (400, 401, 403, 404, 409, 422, 500).
- **Validation:** FluentValidation for every request body and query object, applied automatically by an action filter.
- **Web UI:** a built-in browser app (served from `wwwroot`) for admins and customers; see [Web UI](#web-ui).
- **Ops:** `/health` endpoint (includes a database check), Dockerfile, docker-compose with SQL Server, Azure DevOps YAML pipeline.

## Tech stack

| Area | Technology |
|---|---|
| Framework | .NET 8, ASP.NET Core Web API |
| Data | Entity Framework Core 8, SQL Server, LINQ |
| Architecture | Clean Architecture, Repository + Unit of Work, Dependency Injection |
| Security | JWT Bearer authentication, role-based authorization, PBKDF2 hashing |
| Validation | FluentValidation |
| Docs | Swagger / OpenAPI (Swashbuckle) |
| Testing | xUnit, Moq, FluentAssertions |
| DevOps | Docker, docker-compose, Azure DevOps Pipelines, Azure App Service |

## Architecture

```mermaid
flowchart LR
    Client -->|HTTP + JWT| API
    subgraph API[OrderManagement.API]
      Controllers --> Filters[Validation filter]
      Middleware[Exception middleware]
    end
    API --> Application
    subgraph Application[OrderManagement.Application]
      Services --> Interfaces[IUnitOfWork / IRepository]
      Validators
    end
    Application --> Domain[OrderManagement.Domain<br/>Entities and business rules]
    Infrastructure[OrderManagement.Infrastructure<br/>EF Core, Repositories, JWT, Hashing] --> Application
    Infrastructure --> DB[(SQL Server)]
```

Dependencies point inward: **Domain** has no dependencies, **Application** depends only on Domain and defines interfaces, and **Infrastructure** implements those interfaces. **API** wires everything together with DI.

```
OrderManagement/
├── src/
│   ├── OrderManagement.Domain/          # Entities, enums, domain rules (no dependencies)
│   ├── OrderManagement.Application/     # Services, DTOs, interfaces, validators, mapping
│   ├── OrderManagement.Infrastructure/  # EF Core DbContext, configurations, repositories, JWT, hashing
│   └── OrderManagement.API/             # Controllers, middleware, filters, Program.cs
├── tests/
│   └── OrderManagement.UnitTests/       # xUnit + Moq tests for services, validators, hashing
├── Dockerfile
├── docker-compose.yml
└── azure-pipelines.yml
```

## Getting started

### Prerequisites
- [.NET 8 SDK](https://dotnet.microsoft.com/download/dotnet/8.0)
- SQL Server: LocalDB (comes with Visual Studio on Windows) **or** Docker
- EF Core CLI: `dotnet tool install --global dotnet-ef --version 8.0.8`

### 1. Create the database migration (first time only)

```bash
dotnet ef migrations add InitialCreate \
  --project src/OrderManagement.Infrastructure \
  --startup-project src/OrderManagement.API \
  --output-dir Persistence/Migrations \
  -- --environment Development
```

The app applies migrations automatically on startup and seeds an admin user and sample products.

### 2a. Run with Visual Studio / `dotnet run` (Windows + LocalDB)

```bash
dotnet run --project src/OrderManagement.API
```

Open http://localhost:5080 for the web UI, or http://localhost:5080/swagger for the API reference.

> On macOS/Linux there is no LocalDB. Start just the database with `docker compose up -d sqlserver`, then set the connection string once:
> ```bash
> dotnet user-secrets set "ConnectionStrings:DefaultConnection" "Server=localhost,1433;Database=OrderManagementDb;User Id=sa;Password=OrderMgmt_Dev#2026;TrustServerCertificate=True" --project src/OrderManagement.API
> ```

### 2b. Run everything with Docker

```bash
docker compose up --build
```

Open http://localhost:8080 for the web UI, or http://localhost:8080/swagger for the API reference.

### Web UI

Open the root URL (http://localhost:5080 or http://localhost:8080 with Docker) and sign in. The UI is plain HTML, CSS and JavaScript in `src/OrderManagement.API/wwwroot`, served by the API itself (`UseDefaultFiles` + `UseStaticFiles` in `Program.cs`), so there is no Node, build step or CORS setup. It uses hash routes (`#/orders`), so no server fallback route is needed.

| Signed in as | Screens |
|---|---|
| Admin | **Overview** (orders per status, pending orders to confirm, low stock), **Orders** (filter, open an order, move it to the next status or cancel it), **New order** (order for a customer), **Products** (add, edit, hide, delete), **Customers** (add, edit, delete, see their orders) |
| Customer | **Shop** (browse products, cart kept in the browser), **My orders** (view, cancel pending orders), **Profile** |

```
wwwroot/
├── index.html
├── css/app.css            # design tokens, light and dark mode, responsive layout
└── js/
    ├── app.js             # side rail and hash router; screens per role
    ├── api.js             # fetch wrapper; turns ProblemDetails into ApiError
    ├── session.js         # stores the JWT and reads role / customer_id claims
    ├── cart.js            # customer cart (localStorage)
    ├── ui.js              # DOM helpers, dialogs, toasts, form errors, status track
    └── pages/             # login, overview, orders, order-builder, products, customers, profile
```

Validation errors from the API appear under the matching form fields, and an expired token signs the user out. The UI only reads the JWT for display; every rule (roles, ownership, stock, status transitions) is still enforced by the API.

### Try it

1. `POST /api/auth/login` with the seeded admin: `admin@ordermanagement.local` / `Admin@12345`.
2. Click **Authorize** in Swagger and paste the token.
3. Register a customer with `POST /api/auth/register`, log in as them, and place an order with `POST /api/orders`.

You can also use `src/OrderManagement.API/OrderManagement.API.http` in Visual Studio or VS Code (REST Client).

## API endpoints

| Method | Endpoint | Access | Description |
|---|---|---|---|
| POST | `/api/auth/register` | Public | Register a customer and get a JWT |
| POST | `/api/auth/login` | Public | Log in and get a JWT |
| GET | `/api/products` | Public | Search, filter, sort and page products |
| GET | `/api/products/{id}` | Public | Get a product |
| POST | `/api/products` | Admin | Create a product |
| PUT | `/api/products/{id}` | Admin | Update a product |
| DELETE | `/api/products/{id}` | Admin | Delete (or soft-delete) a product |
| GET | `/api/customers` | Admin | Search and page customers |
| GET | `/api/customers/me` | Customer | Get own profile |
| GET | `/api/customers/{id}` | Admin / owner | Get a customer |
| POST | `/api/customers` | Admin | Create a customer |
| PUT | `/api/customers/{id}` | Admin / owner | Update a customer |
| DELETE | `/api/customers/{id}` | Admin | Delete a customer without orders |
| GET | `/api/orders` | Authenticated | Admin: all orders. Customer: own orders. Filter by status/date |
| GET | `/api/orders/{id}` | Admin / owner | Get an order with items |
| POST | `/api/orders` | Authenticated | Place an order |
| PATCH | `/api/orders/{id}/status` | Admin | Change order status |
| POST | `/api/orders/{id}/cancel` | Admin / owner | Cancel an order and restock items |
| GET | `/health` | Public | Health check (API + database) |

**Example error (422):**

```json
{
  "title": "Business rule violation",
  "status": 422,
  "detail": "Insufficient stock for 'Mechanical Keyboard'. Requested 100, available 60.",
  "instance": "/api/orders",
  "traceId": "0HN6..."
}
```

## Running tests

```bash
dotnet test
```

The tests cover order placement, stock handling, status transitions, ownership rules, product search/paging, registration and login, validators, and password hashing. Services are tested against in-memory fake repositories, with Moq used for the Unit of Work, current user, token service and password hasher.

## Deploying to Azure

1. Create an **Azure SQL Database** and a **Linux App Service** (.NET 8).
2. In the App Service **Configuration**, set:
   - `ConnectionStrings__DefaultConnection`
   - `Jwt__Key` (a random string of at least 32 characters)
   - `Seed__AdminPassword`
3. In **Azure DevOps**, create a service connection and a `production` environment, then update `azureSubscription` and `webAppName` in `azure-pipelines.yml`.
4. Push to `main`. The pipeline builds, runs the tests, publishes code coverage, and deploys.

## Design decisions

- **Unit of Work with a single `SaveChanges`:** creating an order and reducing stock are saved together, so they succeed or fail as one transaction.
- **Price snapshot on order items:** changing a product price later doesn't change totals of existing orders.
- **Optimistic concurrency (`RowVersion`):** if two orders race for the last items, one gets a `409 Conflict` instead of overselling.
- **404 instead of 403 for other customers' orders:** this avoids revealing which order IDs exist.
- **Soft delete for products used in orders:** order history stays intact.
- **Same error for unknown email and wrong password:** this prevents user enumeration.
