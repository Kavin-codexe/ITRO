# ITRO End-to-End Platform Report

## Scope and evidence

This report describes the active checkout at `E:\ITRO-main`, based on its application source, Prisma schema, deployment files, and checks performed for this report. The frontend workspace is `web/`; there is no `client/src` directory. Relevant evidence includes [App.tsx](../web/src/App.tsx), [schema.prisma](../server/prisma/schema.prisma), [server routes](../server/src/routes/index.ts), [docker-compose.yml](../docker-compose.yml), and [Jenkinsfile](../Jenkinsfile).

**Evidence snapshot:** the complete automated test command passed 25 backend and 8 frontend tests; Prisma schema validation passed; Prisma found 21 migrations and reported the live database up to date; a direct-database schema diff detected no differences. Local API health and the VersityGW health endpoint returned HTTP 200 on the final checks. An earlier API health probe returned HTTP 503 before subsequent successful checks; see the operational-health section. No secrets, passwords, API keys, connection strings, or stack traces are included.

> **Executive caveat:** the platform has substantial working application and infrastructure code, but this report is not a blanket production sign-off. The current public institutions endpoint returned an empty list, Razorpay reported not configured, production messaging credentials and domain/TLS deployment were not verified, and several business capabilities named in the request are not represented in the current data model or UI.

## 1. Executive Summary & Platform Readiness Matrix

ITRO is presented in the application as a multi-tenant Research Infrastructure Exchange: industry buyers discover testing, analysis, certification, and machine-booking capabilities offered by universities, laboratories, and other research institutions. Institutions are tenants; their facilities, instruments, services, catalog offers, users, and orders are associated with them.

### Platform Readiness & Delivery Status Matrix

| Area | Evidence-based status | Readiness note |
|---|---|---|
| Core web application and REST API | **Implemented; verified by test and health checks** | React/Vite frontend and Express API are present. The final local `/api/health` check returned 200 with database connectivity. One earlier check returned 503, so monitor for intermittent connectivity. |
| Neon PostgreSQL and Prisma | **Verified** | Both local env files contain pooled and direct Neon URLs with required SSL mode; `schema.prisma` uses `directUrl`; schema validation passed; 21 migrations are applied; direct schema diff reported no differences. |
| S3-compatible object storage | **VersityGW implemented and health-checked** | VersityGW health returned 200; host persistence folders exist and are ignored by Git. The storage driver supports custom S3 endpoints, including compatible services such as Cloudflare R2, but an R2 deployment was not verified. Bucket policies are runtime configuration, not provisioned by this repository. |
| Public/private file isolation | **Implemented; previously exercised in local setup** | Application keys are separated into `public/` and `private/`; order files require authorization and private S3 downloads use short-lived signed URLs. The external bucket policy must continue to grant anonymous reads only to the intended public prefix. |
| Seven-role access model and sessions | **Implemented; source verified** | The schema defines seven roles. Auth uses bcrypt password hashes, JWT verification, and an `HttpOnly`, `Secure`, `SameSite=Strict` session cookie. Some roles have limited or no dedicated frontend workspace; see section 5. |
| Automated tests | **Verified: 33 passing** | `npm test` passed 25 backend tests and 8 frontend tests. This is a focused suite, not evidence that every end-to-end business flow or external integration has been exercised. |
| SEO, sitemap, and prerendering | **Implemented; test coverage passed** | Web build scripts generate a sitemap and prerender public routes; SEO helpers emit canonical, Open Graph, and JSON-LD metadata. |
| Public marketplace supply | **Needs operational content** | `GET /api/institutions` returned HTTP 200 with `total: 0`. The endpoint only exposes published institutions; provider approval and catalog population are required for a useful live exchange. |
| Razorpay | **Ready for production key activation; currently not configured** | `GET /api/payments/status` returned `{"razorpay":false}`. Live merchant credentials, webhook configuration, and a production payment test remain go-live tasks. |
| SMTP and Twilio WhatsApp | **Ready for production credential activation** | SMTP and Twilio integration paths and an admin configuration page exist. Production credentials, sender verification, delivery tests, and policy checks remain external activation tasks. |
| Production domain, Nginx, and TLS | **Deployment scaffolding exists; cutover not verified** | Nginx route snippets and a Jenkins deployment pipeline exist, but this audit did not verify live DNS, production TLS certificates, the active Nginx virtual host, or end-to-end production traffic. |

## 2. End-to-End System Architecture & Tech Stack

### Architecture

```text
 Buyer / provider / public visitor
                 |
                 v
       React + Vite web application
       public pages + role-gated workspaces
                 |
           HTTPS / JSON
                 v
       Nginx reverse proxy (deployment)
          |                 |
          | /api/*          | SPA/static routes
          v                 v
    Express REST API     prerendered web/dist
          |
          +---- Prisma ---- Neon PostgreSQL
          |                  | pooled URL: app queries
          |                  | direct URL: Prisma migrations
          |
          +---- S3 SDK ---- S3-compatible object storage
          |                  public/*: public assets
          |                  private/*: authorized order files
          |                  VersityGW local; compatible endpoint configurable
          |
          +---- Razorpay REST API + signed webhook callbacks
          |
          +---- SMTP (Nodemailer) / Twilio WhatsApp REST API

 Jenkins pipeline: checkout -> build/tests -> staging -> approval
                  -> production deployment/health check
                  (PM2 + rsync on deployment hosts)
```

### Technology stack

| Layer | Repository evidence |
|---|---|
| Frontend | React 18, TypeScript, Vite 6, React Router 7, TanStack Query, React Hook Form, Zod, Tailwind CSS, Recharts, and Leaflet. |
| Backend | Node.js-targeted TypeScript, Express 4, Zod request validation, and an esbuild production bundle targeting Node 20. |
| Database and ORM | Neon-hosted PostgreSQL; Prisma Client/CLI 5.22; pooled `DATABASE_URL` for application traffic and unpooled `DIRECT_URL` for migrations. |
| Security and authentication | `jsonwebtoken`, bcryptjs, server-side token-version checks, `HttpOnly` cookies, CORS allow-listing, login rate limiting, and request validation. |
| Payments | Razorpay REST API integration, checkout signature verification, raw-body webhook signature verification, invoice/payment records, and settlement accounting. |
| Storage | AWS SDK for JavaScript S3 client and presigner; VersityGW is the local Docker S3-compatible gateway. `S3_ENDPOINT` enables path-style requests; an S3-compatible provider can be substituted by configuration. |
| Messaging | Nodemailer for SMTP and a direct Twilio REST API integration for WhatsApp. |
| DevOps and quality | Docker Compose for local PostgreSQL/VersityGW, Nginx deployment configuration, Jenkins pipeline, PM2/rsync deployment steps, Vitest tests, and Playwright-backed SEO prerendering. |

The Compose file does **not** containerize the Express or web application. It declares local PostgreSQL and VersityGW services. The Jenkins pipeline builds and tests the workspaces, transfers the server and generated web distribution, runs Prisma deployment migrations, and checks API health.

## 3. Database Schema & Core Domain Models

The Prisma schema is the source of truth for the relational model. It defines seven roles and domain enums for institution type, instrument and booking status, order status, pricing, invoices, payments, settlements, and provider catalog-test requests.

| Domain | Implemented models and relationships |
|---|---|
| Tenancy and identity | `Institution` is the tenant root. `User` may belong to an institution; platform super-admins and industry buyers can have no institution. `Accreditation` holds first-class certificate number, scope, validity dates, and verification URL. `PasswordResetToken` stores a unique token hash and expiry. |
| Facilities and equipment | `Facility` belongs to an institution and owns instruments, services, events, and holiday records. `Instrument` stores equipment, calibration, training, hourly pricing, capacity, and operational information. Related models include `InstrumentDocument`, `Training`, `MaintenanceLog`, `MaintenanceWindow`, `Holiday`, `Booking`, and `CapacityReservation`. |
| Catalog and services | `Industry`, `IndustryStandard`, `Technology`, `TestDefinition`, `TestProcedureStep`, `TestForm`, and `TestPackage` define searchable catalog content. `TestProvider` links a standardized test to a provider's `Service`. `ServiceBundle` groups services from a single institution; it differs from a cross-provider `TestPackage`. |
| Orders and delivery | `Order` is the buyer's multi-line basket; each `ServiceOrder` is a provider-specific order line. `OrderSample` records declared specimens. `OrderEvent`, `OrderMessage`, and `OrderDocument` provide an activity trail, party thread, and attachments. `Review` is attached to one completed service order. |
| Billing and settlement | `Invoice` and `Payment` are associated with each service order; `Settlement` stores gross, fee, net amount, status, and release time. `PlatformSetting` stores platform fee and integration configuration. |
| Discounts and governance | `Coupon` and `CouponRedemption` record discount rules and use. `CreditEntry` is the wallet ledger. `AuditLog` records actor, action, entity, optional metadata, and timestamp. |
| Events and community | `Event` belongs to an institution and optionally a facility; `EventRegistration` is unique per event and user. `Expert` stores institution-linked professional profiles. |

Important database-level uniqueness includes user email, institution slug, service-order code, basket-order code, invoice number, one invoice/payment/settlement per corresponding order relationship, `Payment.gatewayPaymentId`, one review per service order, catalog/test/package/technology/event/bundle slugs, and composite uniqueness for selected link and registration records. The applied schema diff found no differences between the live database and Prisma datamodel.

> **Name and scope corrections:** the schema does not define `QuoteRequest`, `Quote`, `NdaRecord`, `SampleShipment`, `InstrumentSlot`, `WalletTransaction`, or `DiscountCode`. Quote information is kept on `ServiceOrder`; reservations use `Booking` and `CapacityReservation`; NDA acceptance is represented by `ServiceOrder.ndaSigned` and `ndaSignedAt`; declared specimens use `OrderSample`; credits use `CreditEntry`; discount codes use `Coupon`. `TestRequest` is specifically a provider request for a new catalog test, not a buyer RFQ.

## 4. Security Hardening & Key Platform Upgrades

### Provider onboarding and catalog governance

- Provider self-registration creates an institution with `isApproved`, `isPublished`, and `onExchange` set to false, then creates its institution-admin user and an audit entry.
- Public institution detail requires all three listing controls to be true. Public services and related discovery queries also filter to approved, published, on-exchange providers.
- The Super Admin platform provider approval route updates approval/publication state and creates an `AuditLog` event. Provider catalog-test requests are separately reviewed by platform admins.
- The provider admin console manages profile data, facility/equipment catalog, services, bundles, events, and provider test enrollment; the code separates institutional services from platform-owned standardized catalog entries.

### Payment gateway and financial controls

- Invoice direct payment is disabled: `POST /api/invoices/:id/pay` returns HTTP 410. The order payment route rejects non-wire payment attempts so online payments use the gateway flow.
- Razorpay orders are created in integer paise. Checkout verification checks HMAC signatures, then confirms captured status, gateway order ID, amount, and currency against server-side expected values before marking invoices paid.
- Webhook verification uses the raw request body and constant-time HMAC comparison. The handler processes `payment.captured`, `payment.failed`, and `payment.refunded`; `Payment.gatewayPaymentId` is unique, and successful capture updates invoice state.
- Offline wire submissions create or retain a pending payment record and an activity note. **No manual wire reconciliation endpoint or UI was found**, so this should not be described as a completed reconciliation workflow.
- Settlement records can be released through a Super Admin endpoint; the API records a settlement status change, not a bank transfer or external payout.

### Confidential data and file privacy

- The storage service namespaces keys as `public/<key>` and `private/<key>`, validates object keys, and uses path-style requests whenever a custom S3 endpoint is configured.
- Public images are served through the public object path. Private order documents are stored as private references; the order-file controller checks buyer, provider-institution, or platform authorization and redirects S3 downloads to a presigned URL with a 300-second default expiry.
- The application does not expose private uploads as static files. S3 bucket policy is separate runtime state: retain a policy that grants anonymous `GetObject` only to `public/*`, and verify private access with an authenticated or signed request after any storage migration.
- VersityGW's health endpoint returned HTTP 200. Cloudflare R2 is compatible at the driver level through a custom endpoint, but no R2 deployment was verified.

### Authentication, authorization, and session protection

- Passwords are hashed with bcryptjs. Session tokens are JWTs, checked against the current active user and `authTokenVersion` on authenticated requests.
- The session cookie is named `rix_session` and is configured `HttpOnly`, `Secure`, and `SameSite=Strict`; logout and successful password reset increment the server-side token version to revoke existing sessions.
- Password reset tokens are random, persisted as SHA-256 hashes, expire after one hour, are consumed transactionally, and invalidate prior sessions. Authentication attempts are rate-limited.
- Role checks are enforced at frontend route boundaries and API middleware. Tenant-scoped handlers also check institution ownership. `SUPER_ADMIN` receives broad middleware access, with explicit Super Admin checks on platform-sensitive routes.
- Production startup validates database, JWT, and S3 configuration and refuses placeholder/invalid values. Demo-user seeding is opt-in and explicitly blocked outside development; the documented default is `SEED_DEMO_USERS=false`.

### Important capability boundaries

- NDA handling is an application acknowledgement flag/timestamp; no standalone legal-document or external e-signature record/provider was found.
- Sample shipment records do not include carrier, tracking number, or carrier event integration. `OrderSample` can represent a declared item and status, but the inspected sample-received action changes the service-order status rather than providing carrier tracking.
- No dispute model or dispute workflow was found. Admin and platform consoles provide order oversight, not a structured dispute-resolution system.

## 5. Complete Role-by-Role Portal & Feature Breakdown

The frontend route map is in [App.tsx](../web/src/App.tsx). “Portal” below means an actual route group in the frontend, not merely a role enum or API permission.

### 5.1 Public Marketplace — unauthenticated visitors

Public routes include `/`, `/exchange`, `/search`, `/industries/:slug`, `/technologies/:slug`, `/tests/:slug`, `/packages`, `/packages/:slug`, `/bundles/:slug`, `/providers`, `/institutions/:slug`, `/facilities/:id`, `/equipment`, `/instruments/:id`, `/services/:id`, `/experts`, `/experts/:id`, `/events`, and `/events/:slug`.

The landing page and discovery components expose test/service search, industry and technology browsing, standardized tests, test packages, provider service bundles, provider/institution profiles, facilities and instruments, experts, events, ratings, and accreditation information. SEO code emits page metadata, canonical URLs, and JSON-LD; release build scripts generate `sitemap.xml` and prerender sitemap routes. Search results are explicitly marked `noindex`.

The public cart route is in the public shell, but order/cart APIs require an authenticated `INDUSTRY_BUYER`. The current public institutions API returned 200 with an empty result set, so public provider discovery depends on actual approved and published listings.

### 5.2 Industry Buyer — `INDUSTRY_BUYER`

The buyer route group is `/app` with dashboard, orders, order detail, RFQ, and invoices; `/cart` is shared with the public shell. Buyers can browse offerings, build multi-provider carts, submit provider quotes or buy fixed-price services, select packages/bundles, enter sample/intake information, apply coupons, and redeem eligible credit ledger balances.

The order detail UI provides line status, quote/invoice summary, timeline, order thread, documents, report links, and review submission after completion. A buyer can accept a quote and record NDA acceptance before sample processing. Machine booking checkout is available through the booking API for configured instruments. Razorpay is the online payment route; wire submissions remain pending for manual verification outside the implemented API. There is no carrier tracking integration. Reviews are allowed once an order is completed.

### 5.3 Institution / Lab Admin — `INSTITUTION_ADMIN`

The `/admin` route group includes dashboard, analytics, testing orders, machine reservations, operator queue, facilities, instruments, services, experts, catalog enrollment, bundles, events, discounts/credits, invoices, users, and settings. The institution admin can manage the institution profile, address/map location, currency/tax configuration, exchange visibility, accreditation tags and certificate records, staff roles/active status, facilities and equipment, service pricing, and provider catalog participation.

The API enforces the acting institution boundary for most tenant changes. Institutional staff roles that can be assigned are `INSTITUTION_ADMIN`, `LAB_MANAGER`, `OPERATOR`, `FACULTY`, and `RESEARCHER`; this user-management flow cannot assign platform super-admin or industry-buyer roles.

### 5.4 Lab Manager — `LAB_MANAGER`

Lab managers can use the `/admin` and `/operator` workspaces. Their implemented activities include institution-level order oversight, quote issuance, facility/service/catalog management, machine reservation approval, and operational queue actions for sample receipt and report-link submission. The data model and handlers scope managers to an institution; there is no department identifier on `User` and no department-scoped authorization model. No operator task-assignment feature was found.

### 5.5 Faculty Principal Investigator (`FACULTY`) and Institutional Researcher (`RESEARCHER`)

Both roles exist in the schema and may request instrument bookings through the API. Booking creation checks that the instrument belongs to the user's institution, checks required instrument training, and checks booking/capacity conflicts. Authenticated users can view their own bookings.

There is **no dedicated faculty/researcher frontend route group** in `App.tsx`; the protected buyer/admin routes do not include these roles. The inspected code does not provide a technical-RFQ feasibility-review portal, sponsored R&D project workspace, or collaborative deliverable tracker. These should be treated as future scope, not as shipped capabilities.

### 5.6 Lab Operator — `OPERATOR`

The `/operator` portal is a single work queue. It lists institution-scoped orders awaiting samples or in progress, plus today's approved reservations. Operators can mark an awaited sample as received and submit a report URL for an in-progress order. Order file access is guarded by order-party checks.

The route does not provide task assignment, department-level queues, or carrier tracking. The report-upload modal accepts a URL; the separate order-document API supports private file attachments.

### 5.7 Super Admin — `SUPER_ADMIN`

The `/platform` console includes a platform dashboard, provider and buyer directories/details, global order oversight, settlements, catalog administration, fee settings, discounts/credits, and integration settings. Platform provider actions include creating institutions and users, approving/rejecting and publishing providers, reviewing catalog test requests, and writing audit logs. The platform admin can configure global fees and manage integration settings; secret values are not returned by the integration read API, which exposes only configured-state indicators for secrets.

Settlement controls update the platform's settlement record state; they are not proof of an external payout. No dedicated dispute case-management screen/model was found. `SUPER_ADMIN` is not a separate route for every one of the other roles, but backend middleware has a Super Admin bypass except where route handlers impose stricter checks.

## 6. End-to-End Business & Data Lifecycle Walkthrough

```text
Provider registration
  -> unapproved / unpublished / off exchange
  -> Super Admin approval + publication + audit record
  -> public catalog discovery
  -> buyer cart: DRAFT lines
       | fixed-price checkout             | quote-priced checkout
       v                                  v
  SAMPLE_AWAITED + invoice             QUOTE_REQUESTED
                                          -> QUOTED
                                          -> NDA_PENDING
                                               -> NDA acknowledgement
                                               -> SAMPLE_AWAITED
Both branches: SAMPLE_AWAITED -> IN_PROGRESS -> REPORT_READY -> COMPLETED
                                      |             |
                                      +-> cancel <--+
Private reports/documents -> authorized party check -> expiring signed download
```

1. **Provider onboarding and approval.** Self-registration creates the institution and its first institution admin in a non-public state. A Super Admin reviews it and toggles approval/publication/exchange visibility. The public institution handler rejects providers unless all relevant listing flags are enabled. Audit records are written for registration and platform approval changes.
2. **Buyer discovery and cart/RFQ.** The buyer discovers active offerings, adds services, packages, or provider bundles to an open `Order`, and creates `DRAFT` service-order lines. At checkout, fixed-price lines get invoice and settlement records and move to `SAMPLE_AWAITED`; quote-priced lines move to `QUOTE_REQUESTED`. The parent basket is changed to `PLACED`.
3. **Quote, acceptance, and NDA.** For quote-priced orders the provider can issue/update a quote, moving `QUOTE_REQUESTED` to `QUOTED`. Buyer acceptance creates an invoice and pending settlement and sets `NDA_PENDING`. The route records an NDA acknowledgement by setting `ndaSigned` and `ndaSignedAt`, then moves the order to `SAMPLE_AWAITED`. The `ACCEPTED` enum value exists but the inspected acceptance handler moves directly to `NDA_PENDING`.
4. **Sample receipt, work, and reporting.** Institution admin, lab manager, or operator can mark a `SAMPLE_AWAITED` order as received; it moves to `IN_PROGRESS` and receives a due date based on its SLA. Staff can record a report URL, moving it to `REPORT_READY`. `OrderSample` records buyer-declared specimens and shipping notes, but not a carrier shipment/tracking workflow.
5. **Payment, completion, and file release.** Razorpay payment verification/webhooks update payment and invoice state only after signature and amount/currency checks. Wire submissions remain `PENDING` until a verification process outside the current API. Provider completion moves `REPORT_READY` (or `IN_PROGRESS`) to `COMPLETED`, releases recorded capacity, and marks the settlement `RELEASED`. Order files are returned through authorized endpoints; private S3 downloads redirect to short-lived signed URLs.

## 7. Quality Assurance, API Surface & Operational Health

### API surface by route family

All routes below are mounted below `/api`. The main router is [routes/index.ts](../server/src/routes/index.ts); selected endpoint paths are listed for clarity.

| Route family | Representative endpoints and purpose |
|---|---|
| Health and configuration | `GET /health`; `GET /config`; database-backed readiness status. |
| Authentication | `/auth/register`, `/auth/register-provider`, `/auth/login`, `/auth/logout`, `/auth/me`, `/auth/forgot-password`, `/auth/reset-password`. |
| Public discovery/catalog | `/institutions`, `/facilities/public/:id`, `/instruments/browse`, `/instruments/:id/availability`, `/services/:id`, `/exchange/services`, `/exchange/categories`, `/search`, `/catalog/highlights`, `/industries`, `/tests/:slug`, `/packages`, `/technologies`, `/bundles`, `/events`, `/experts`. |
| Provider catalog and tenant management | `/provider/setup`, `/provider/catalog`, `/provider/tests/*`, `/provider/test-requests`; `/institutions`, `/facilities`, `/instruments`, `/services`, `/experts`, `/users`, `/analytics/summary`. |
| Buyer cart and orders | `/cart`, `/cart/items`, `/cart/package`, `/cart/bundle`, `/cart/preview-discount`, `/cart/checkout`; `/orders`, `/orders/:id/quote`, `/orders/:id/accept`, `/orders/:id/nda`, `/orders/:id/sample-received`, `/orders/:id/report`, `/orders/:id/complete`, `/orders/:id/documents`, `/orders/:id/messages`, `/orders/:id/review`. |
| Reservations and operations | `/bookings`, `/bookings/checkout`, `/bookings/:id/approve`, `/bookings/:id/reject`, `/bookings/:id/pay/verify`; `/operator/queue`. |
| Invoices, payments, and settlements | `/invoices`, `/payments/status`, `/payments/razorpay/order`, `/payments/razorpay/verify`, `/payments/razorpay/webhook`, `/settlements`, `/settlements/:id/release`. |
| Discounts, files, and platform governance | `/coupons`, `/credits/me`, `/credits/issue`, `/uploads`; `/platform/providers`, `/platform/buyers`, `/platform/orders`, `/platform/catalog`, `/platform/fee-config`, `/platform/integrations`, and catalog test-request approval/rejection routes. |

### Verification results

| Check | Result |
|---|---|
| Backend automated tests | **PASS** — 7 test files, 25 tests. |
| Frontend automated tests | **PASS** — 2 test files, 8 tests. |
| Combined test command (`npm test`) | **PASS** — 33 tests. |
| Prisma schema validation | **PASS** — schema valid. |
| Prisma migration status | **PASS** — 21 migrations found; database schema up to date. |
| Prisma live schema diff | **PASS** — no difference detected against the direct database URL. |
| Current API health | **PASS on final probes** — HTTP 200, database connected. One earlier probe returned HTTP 503; monitor before cutover. |
| Public institutions API | **HTTP 200; zero published institutions returned** at check time. This is a data-readiness gap, not an endpoint failure. |
| Public catalog highlights | **PASS** — HTTP 200 and catalog records returned. |
| Razorpay configuration status | **HTTP 200; not configured** at check time. |
| VersityGW `/_/health` | **PASS** — HTTP 200. |
| Production deployment, live TLS, outbound SMTP/Twilio, live Razorpay transaction | **Not verified by this repository check.** |

The frontend release build runs TypeScript/Vite compilation, sitemap generation, and Playwright-backed prerendering. This report verified the test suite and the build implementation, but did not run a new release build or a full browser-based buyer/provider transaction.

## 8. Production Go-Live Activation Checklist

| Step | Action before cutover | Verification/acceptance evidence |
|---|---|---|
| 1. Initial Super Admin | Confirm at least one active Super Admin is provisioned. If bootstrapping a new environment, supply `SUPERADMIN_INITIAL_PASSWORD` securely to the seed process; keep `SEED_DEMO_USERS=false`. The seed code does not overwrite an existing account's edited password. | Sign in with an individually managed admin credential; verify role and active state using a read-only check that does not expose password hashes. |
| 2. Razorpay | Configure live merchant ID/secret and webhook secret through the protected integration workflow or secret-management process; enable the gateway and configure required webhook events. Verify webhook URL reachability and production signature/currency configuration. | Run a low-value authorized production transaction and verify capture, failure, and refund reconciliation; confirm invoice and payment state. Current status endpoint reports the gateway as disabled/not configured. |
| 3. SMTP and Twilio | Configure production SMTP sender/credentials and Twilio WhatsApp account/sender credentials. Verify sender/domain authentication, recipient consent, templates, delivery logging, failure handling, and rate limits. | Exercise password reset and business notifications in an approved test path; confirm secret values remain masked in admin reads. |
| 4. S3 key rotation and privacy | Rotate local/bootstrap credentials before production. Select a durable S3-compatible backend (VersityGW or a configured R2-compatible endpoint), use least-privilege credentials where supported, set public base URL and HTTPS endpoint, and validate backup/versioning policy. | Test anonymous read only for `public/*`; verify anonymous access to `private/*` fails; verify an authorized order party can download private documents using an expiring URL. Restrict the VersityGW admin WebUI and S3 API ports to trusted networks. |
| 5. Nginx, DNS, and TLS | Configure production DNS, reverse proxy, static root, API forwarding, upload routing, secure headers, correct CORS origins, and valid TLS certificates/renewal. The repository has Nginx snippets but no verified live TLS configuration. | Confirm certificate chain and HTTPS behavior, SPA deep links, `/api/health`, cookie behavior behind the proxy, and asset/sitemap availability. |
| 6. Neon protection and recovery | In the Neon console, confirm production branch protection, role/credential separation, point-in-time restore retention, backup/recovery procedure, and compute sizing/autoscaling. Decide whether scale-to-zero is acceptable for expected cold-start latency. These console controls are not verifiable from repository files. | Document a restore drill and rollback owner; verify branch settings and restore window in the console without exposing connection strings. |
| 7. Provider supply and business operations | Onboard real providers; verify accreditation evidence; publish only approved offerings; test catalog-to-service enrollment, order privacy, sample handling, report delivery, fee configuration, and settlement approval. The public institutions endpoint was empty during this check. | Confirm a representative provider appears on public discovery and complete one end-to-end quote and one fixed-price order in a controlled environment. |
| 8. Wire and exception handling | Define an audited manual bank-transfer reconciliation procedure or implement a protected reconciliation workflow; the current wire submission creates a pending record but no completion/reconciliation endpoint was found. Define an operational dispute process because no dispute feature is represented in the schema/UI. | Demonstrate a pending wire can be reviewed and finalized with an audit trail, and publish an owner/SLA for disputes and payment exceptions. |

---

**Bottom line:** the codebase has a coherent marketplace foundation, verified Prisma schema/migration state, a passing 33-test suite, working local VersityGW health, S3-compatible private-file handling, and build-time SEO support. Production activation still depends on real provider inventory, live payment and messaging configuration, a production domain/TLS deployment, and documented operational paths for wire reconciliation and disputes.
