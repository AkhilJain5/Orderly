# Orderly – Order Management API and web app

A production-style **ASP.NET Core 8 Web API** for managing products, customers and orders. It is built with **Clean Architecture**, **Entity Framework Core + PostgreSQL**, **JWT authentication with role-based authorization**, **FluentValidation**, **Swagger**, **xUnit/Moq unit tests**, **Docker**, and an **Azure DevOps CI/CD pipeline** that deploys to **Azure App Service**.

![.NET 8](https://img.shields.io/badge/.NET-8.0-512BD4) ![EF Core](https://img.shields.io/badge/EF%20Core-8-blue) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-336791) ![Docker](https://img.shields.io/badge/Docker-ready-2496ED)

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
- **Order timeline:** every status change is stored with who made it, when, and an optional note. Orders also keep a shipping address snapshot, a customer note and a tracking number.
- **Live updates:** a server-sent event stream (`GET /api/events`) pushes new orders and status changes to the UI as they happen. Admins get every order; customers only their own.
- **Safe retries:** `POST /api/orders` accepts an `Idempotency-Key` header, so a double click or a retried request can't place the same order twice.
- **Analytics:** one call (`GET /api/analytics/summary`) returns revenue, orders, average order value and new customers with the previous period for comparison, daily revenue, orders by status, best sellers and low stock.
- **Catalogue:** product categories with counts, category and low-stock filters, sort by stock.
- **CSV export:** `GET /api/orders/export` with the same filters as the list. Cells that a spreadsheet would run as formulas are neutralised.
- **Accounts:** change password (`POST /api/auth/change-password`).
- **Hardening:** built-in ASP.NET Core rate limiting on sign-in, registration and password changes (429 with `Retry-After`), security headers, Brotli/Gzip response compression.
- **Web UI:** a built-in browser app (served from `wwwroot`) for admins and customers; see [Web UI](#web-ui).
- **Ops:** `/health`, `/health/live` (liveness) and `/health/ready` (database) endpoints, Dockerfile, docker-compose with PostgreSQL, Azure DevOps YAML pipeline. Optional demo data (`Seed:DemoData`, on in Development) adds customers and a month of orders so the dashboard has something to show.

## Tech stack

| Area | Technology |
|---|---|
| Framework | .NET 8, ASP.NET Core Web API |
| Data | Entity Framework Core 8, PostgreSQL (Npgsql), LINQ |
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
    Infrastructure --> DB[(PostgreSQL)]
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
- PostgreSQL: Docker (easiest), a local install, or a free hosted database such as [Neon](https://neon.com)
- EF Core CLI: `dotnet tool install --global dotnet-ef --version 8.0.11`

### 1. Create the database migration (first time only)

```bash
dotnet ef migrations add InitialCreate \
  --project src/OrderManagement.Infrastructure \
  --startup-project src/OrderManagement.API \
  --output-dir Persistence/Migrations \
  -- --environment Development
```

The app applies migrations automatically on startup and seeds an admin user and sample products. In Development it also seeds demo customers (password `Customer@123`) and about 50 orders from the last 30 days.

> **Upgrading an existing database:** this version adds the `OrderStatusChanges` table and new columns on `Orders` (`ShippingAddress`, `Notes`, `TrackingNumber`, `IdempotencyKey`) and `Products` (`Category`). If your database was created before this version without migrations (through `EnsureCreated`), drop it once (`docker compose down -v`) so it is recreated. If you use migrations, add one: `dotnet ef migrations add OrderTimelineAndCategories --project src/OrderManagement.Infrastructure --startup-project src/OrderManagement.API --output-dir Persistence/Migrations`.

### 2a. Run with Visual Studio / `dotnet run`

Start just the database in Docker, then run the API:

```bash
docker compose up -d db
dotnet run --project src/OrderManagement.API
```

Open http://localhost:5080 for the web UI, or http://localhost:5080/swagger for the API reference.

The default connection string in `appsettings.json` points at that container (`Host=localhost;Database=orderly;Username=postgres;Password=postgres`). To use a hosted database instead, set it once with user secrets. Both the `Host=...` form and the `postgresql://...` URL that hosts like Neon show are accepted:

```bash
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "postgresql://user:password@host/dbname?sslmode=require" --project src/OrderManagement.API
```

### 2b. Run everything with Docker

```bash
docker compose up --build
```

Open http://localhost:8080 for the web UI, or http://localhost:8080/swagger for the API reference.

### Web UI

Open the root URL (http://localhost:5080 or http://localhost:8080 with Docker) and sign in. The UI is plain HTML, CSS and JavaScript modules in `src/OrderManagement.API/wwwroot`, served by the API itself (`UseDefaultFiles` + `UseStaticFiles` in `Program.cs`), so there is no Node, build step or CORS setup. It uses hash routes (`#/orders`), so no server fallback route is needed.

| Signed in as | Screens |
|---|---|
| Admin | **Overview** (order pipeline, revenue / orders / average order / new customers against the previous period, daily revenue chart, best sellers, orders to confirm, low stock), **Orders** (status tabs with counts, search, date filters, CSV export, order drawer with timeline, ship with tracking number, cancel with reason), **New order**, **Products** (category chips, low-stock filter), **Customers**, **Account** (password, theme) |
| Customer | **Shop** (product grid by category, cart kept in the browser, delivery address and note at checkout), **My orders** (timeline and tracking, cancel pending orders), **Profile** (details, password, theme) |

Across the app:

- **Command palette:** press <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>K</kbd> or <kbd>/</kbd> to jump to a screen, run an action, or search orders, products and customers.
- **Live updates:** new orders (admins) and status changes (customers) appear as toasts with an Open button, and the open screen refreshes itself. The dot in the top bar shows the connection state.
- **Light and dark themes**, following the system by default.
- **Responsive:** on phones the side rail becomes a bottom tab bar, and order details open full screen.
- **Accessible:** keyboard focus is always visible, the chart can be read with arrow keys and has a table for screen readers, and motion is reduced when the system asks for it.

```
wwwroot/
├── index.html
├── css/app.css            # design tokens (light/dark), shell, route, tables, sheets, palette, charts
└── js/
    ├── app.js             # shell (rail, top bar), hash router, live toasts, shortcuts
    ├── api.js             # fetch wrapper; ProblemDetails → ApiError; file download; event stream
    ├── live.js            # server-sent events over fetch, with reconnect
    ├── palette.js         # command palette
    ├── theme.js           # light / dark / system
    ├── session.js         # stores the JWT and reads role / customer_id claims
    ├── cart.js            # customer cart (localStorage)
    ├── ui.js              # DOM helpers, icons, sheets and drawers, toasts, forms, route, timeline, charts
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
| POST | `/api/auth/change-password` | Authenticated | Change the signed-in user's password |
| GET | `/api/products` | Public | Search, filter, sort and page products |
| GET | `/api/products/categories` | Public | Categories with product counts |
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
| GET | `/api/orders/stats` | Authenticated | Order counts per status for the same filters |
| GET | `/api/orders/export` | Authenticated | Orders as CSV (up to 5,000 rows) |
| GET | `/api/orders/{id}` | Admin / owner | Get an order with items and its timeline |
| POST | `/api/orders` | Authenticated | Place an order (optional `Idempotency-Key` header, notes, shipping address) |
| PATCH | `/api/orders/{id}/status` | Admin | Change order status, with an optional note and tracking number |
| POST | `/api/orders/{id}/cancel` | Admin / owner | Cancel an order (optional reason) and restock items |
| GET | `/api/analytics/summary?days=30` | Admin | Dashboard figures, series, best sellers, low stock |
| GET | `/api/events` | Authenticated | Server-sent event stream of order changes |
| GET | `/health` | Public | Health check (API + database) |
| GET | `/health/live` | Public | Liveness probe (process only) |
| GET | `/health/ready` | Public | Readiness probe (database) |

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

The tests cover order placement, stock handling, status transitions, the order timeline, tracking numbers, idempotent retries, live events, status counts, CSV export (including formula neutralisation), ownership rules, product search/paging/categories/low stock, registration, login and password changes, validators, and password hashing. Services are tested against in-memory fake repositories, with Moq used for the Unit of Work, current user, token service and password hasher.

## Deploying to Vercel with a free Neon database

Vercel can run the repository's `Dockerfile` as a container (Container runtime, beta), so the API and the web UI deploy together. [Neon](https://neon.com) provides a free PostgreSQL database with no credit card.

1. **Create the database.** Sign up at neon.com (GitHub or Google sign-in works), create a project (pick the AWS US East region, close to Vercel's default `iad1`), and click **Connect**. Leave **Connection pooling** on and copy the connection string. It looks like `postgresql://user:password@ep-xxx-pooler.us-east-1.aws.neon.tech/neondb?sslmode=require`; the app accepts it as-is.
2. **Import the repository in Vercel.** Add New → Project → choose the repo. Vercel detects the root `Dockerfile` and uses the Container preset.
3. **Set environment variables** (Project → Settings → Environment Variables):

   | Name | Value |
   |---|---|
   | `PORT` | `8080` (the container listens on 8080 as a non-root user) |
   | `ConnectionStrings__DefaultConnection` | the Neon connection string |
   | `Jwt__Key` | a random string of at least 32 characters |
   | `Seed__AdminPassword` | the admin password to create on first start |
   | `Seed__DemoData` | `true` for sample customers and orders (optional) |

4. **Deploy.** On first start the app creates the tables, the admin user and the sample products. Sign in as `admin@ordermanagement.local`.

Things to know: instances scale to zero when idle, so the first request after a quiet period is slower; the live event stream is closed at the function's maximum duration and the UI reconnects on its own; with more than one instance running, live events only reach clients connected to the same instance.

## Deploying to Azure

1. Create an **Azure Database for PostgreSQL** (or use Neon) and a **Linux App Service** (.NET 8).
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
- **Idempotency key stored on the order:** a unique index on (customer, key) means a retry returns the first order instead of reserving stock twice.
- **Events published after `SaveChanges`:** clients are only told about changes that were committed. The broadcaster is in-process; with several API instances, put a backplane (Redis, Azure SignalR) behind `IOrderEventPublisher`.
- **Analytics in Infrastructure:** aggregate queries run in the database through `AppDbContext`, behind `IAnalyticsService`, instead of paging through orders in the UI.
