# ITRO Repository Audit

**Review date:** 2026-11-27  
**Scope:** Repository source, API routes, Prisma schema/migrations, environment examples, package manifests/lockfile, deployment configuration, plus local runtime and test/build checks.

## 1. Project Overview & Tech Stack

**For a non-technical client:** ITRO is a marketplace where research institutions can list laboratory equipment and testing services for industry customers to discover. Buyers can request quotes or place orders, while providers manage bookings, samples, reports, invoices, and settlements.

| Area | Finding |
|---|---|
| Frontend | React 18 + TypeScript, Vite 6, Tailwind CSS 3, React Router 7, TanStack Query 5 |
| Backend | Node.js, TypeScript, Express 4 |
| Database | PostgreSQL; local Compose configuration specifies PostgreSQL 16 |
| ORM | Prisma 5 |
| Hosting/deployment | Vercel SPA rewrite config, Nginx reverse-proxy examples, and a Jenkins SSH/rsync + PM2 pipeline. Compose is for local PostgreSQL, not the production app. Deployment docs also discuss Render/Railway/Azure; there is no single clearly canonical hosting target. |
| Other notable libraries | Zod, Axios, bcryptjs, jsonwebtoken, express-rate-limit, Multer, AWS SDK S3/R2, Nodemailer, Twilio REST calls, Leaflet, Recharts, Playwright, Vitest |

These are lock-resolved versions; manifests declare semver ranges.

- **Server:** Prisma/client 5.22.0, Express 4.22.3, Zod 4.6.7, bcryptjs 2.4.3, jsonwebtoken 9.0.3, express-rate-limit 7.5.1, Multer 2.5.0, Nodemailer 10.3.1, AWS S3 SDK 3.1163.0.
- **Web:** React/React DOM 18.3.1, React Router 7.18.5, TanStack Query 5.101.2, Axios 1.21.0, Vite 6.4.5, TypeScript 5.9.3, Tailwind 3.4.19, Recharts 2.15.4, Vitest 4.1.12.
- There is no `requirements.txt`.

Sources: [root package.json](package.json), [server/package.json](server/package.json), [web/package.json](web/package.json), [package-lock.json](package-lock.json), [docker-compose.yml](docker-compose.yml), [Vercel config](web/vercel.json), [Nginx routes](deployment/nginx/itro-static-routes.conf), [Jenkinsfile](Jenkinsfile), [deployment guide](DEPLOYMENT.md).

## 2. End-to-End Application Flow

### User journey

Visitors browse the landing page, exchange, providers, tests, and packages; buyers or providers register and log in; buyers add services to a cart and submit sample/intake information, coupons, and credits. Checkout creates a placed order and invoices for fixed-price items, while quote-based items enter an RFQ workflow. The buyer then sees the order detail page, where payment can be initiated if Razorpay is configured; providers quote, process samples, upload reports, and complete orders.

Cart checkout navigates to the order detail page; checkout itself does not open Razorpay. See [frontend routes](web/src/App.tsx), [cart checkout](server/src/routes/cart.ts#L466), and [buyer order detail](web/src/pages/buyer/OrderDetail.tsx#L54).

### API endpoint inventory

There are 175 declared route registrations. Paths below are under `/api`. “Working” means the handler is implemented and generally Prisma-backed; it is **not** a claim of live end-to-end verification. Most routes require PostgreSQL, which is currently unconfigured. Platform routes are protected by a super-admin guard. Full registration is in [server/src/routes/index.ts](server/src/routes/index.ts).

#### [Working] Implemented handlers

- **Auth:** `POST /auth/register`, `/auth/register-provider`, `/auth/login`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/logout`; `GET /auth/me`.
- **Config:** `GET /config/`.
- **Institutions:** `GET /institutions`, `/institutions/:slug`, `/institutions/:id/accreditations`; `POST /institutions`, `/institutions/:id/accreditations`; `PATCH /institutions/:id`, `/institutions/accreditations/:accId`; `DELETE /institutions/accreditations/:accId`.
- **Facilities:** `GET /facilities`, `/facilities/public/:id`; `POST /facilities`, `/facilities/:id/holidays`; `PATCH /facilities/:id`; `DELETE /facilities/:id`, `/facilities/:id/holidays/:hid`.
- **Instruments:** `GET /instruments`, `/instruments/public/:id`, `/instruments/browse`, `/instruments/:id`, `/instruments/:id/availability`; `POST /instruments`, `/instruments/:id/documents`, `/instruments/:id/maintenance`; `PATCH /instruments/:id`; `DELETE /instruments/:id`, `/instruments/:id/documents/:docId`, `/instruments/:id/maintenance/:mwId`.
- **Services:** `GET /services`, `/services/:id`, `/services/:id/availability`, `/services/:id/similar`, `/services/:id/recommended`, `/services/:id/reviews`, `/services/:id/insights`; `POST /services`; `PATCH /services/:id`; `DELETE /services/:id`.
- **Experts:** `GET /experts`, `/experts/public/:id`, `/experts/:id`; `POST /experts`; `PATCH /experts/:id`; `DELETE /experts/:id`.
- **Exchange:** `GET /exchange/services`, `/exchange/categories`, `/exchange/facets`, `/exchange/experts`.
- **Search/catalog:** `GET /search`, `/catalog/highlights`, `/industries`, `/industries/:slug`, `/tests/:slug`, `/packages`, `/packages/:slug`, `/technologies`, `/technologies/:slug`.
- **Bundles:** `GET /bundles`, `/bundles/browse`, `/bundles/lab/:slug`, `/bundles/public/:slug`; `POST /bundles`; `PATCH /bundles/:id`; `DELETE /bundles/:id`.
- **Events:** `GET /events`, `/events/manage`, `/events/:slug`, `/events/:id/registrations`; `POST /events`, `/events/:id/cancel`; `PATCH /events/:id`; `DELETE /events/:id`.
- **Buyer cart:** `GET /cart`, `/cart/requirements`; `POST /cart/intake-files`, `/cart/items`, `/cart/package`, `/cart/bundle`, `/cart/preview-discount`, `/cart/checkout`; `PATCH /cart/items/:lineId`; `DELETE /cart/items/:lineId`.
- **Orders:** `GET /orders`, `/orders/:id`, `/orders/:id/files/:filename`; `POST /orders`, `/orders/:id/messages`, `/orders/:id/documents`, `/orders/:id/quote`, `/orders/:id/accept`, `/orders/:id/nda`, `/orders/:id/sample-received`, `/orders/:id/report`, `/orders/:id/complete`, `/orders/:id/cancel`, `/orders/:id/review`; `DELETE /orders/:id/documents/:docId`.
- **Invoices:** `GET /invoices`, `/invoices/:id`.
- **Bookings:** `GET /bookings`; `POST /bookings`, `/bookings/:id/approve`, `/bookings/:id/reject`, `/bookings/:id/cancel`.
- **Users/admin:** `GET /users`, `POST /users`, `PATCH /users/:id`; `GET /analytics/summary`, `/analytics/platform`; `GET /operator/queue`; `GET /settlements`, `POST /settlements/:id/release`; `POST /uploads`.
- **Provider catalog:** `GET /provider/setup`, `/provider/catalog`, `/provider/test-requests`; `POST /provider/tests/:testId/enroll`, `/provider/tests/:testId/offer`, `/provider/tests/create-and-offer`, `/provider/test-requests`; `DELETE /provider/tests/:testId/enroll/:serviceId`.
- **Discounts/credits:** `GET /coupons`, `/credits/me`, `/credits/issued`; `POST /coupons`, `/credits/issue`; `PATCH /coupons/:id`; `DELETE /coupons/:id`.
- **Platform console:** `GET /platform/fee-config`, `/platform/integrations`, `/platform/providers`, `/platform/providers/:id`, `/platform/buyers`, `/platform/buyers/:id`, `/platform/orders`, `/platform/orders/:id`, `/platform/catalog`, `/platform/packages/:id`, `/platform/packages/:id/insights`, `/platform/tests/:id`, `/platform/tests/:id/insights`, `/platform/test-requests`; `POST /platform/providers/:id/users`, `/platform/packages`, `/platform/tests/:id/providers`, `/platform/tests`, `/platform/technologies`, `/platform/test-requests/:id/approve`, `/platform/test-requests/:id/reject`; `PATCH /platform/integrations`, `/platform/fee-config`, `/platform/packages/:id`, `/platform/tests/:id`, `/platform/technologies/:id`; `DELETE /platform/packages/:id`, `/platform/tests/:testId/providers/:serviceId`, `/platform/tests/:id`, `/platform/technologies/:id`.

#### [Mocked/Hardcoded] or simulated behavior

- `POST /exchange/ai-search` uses an in-process deterministic keyword/category/rating scorer; it is not an AI/LLM integration.
- `POST /invoices/:id/pay` records a successful payment and marks the invoice paid without contacting a payment provider.
- `POST /orders/:id/pay` simulates card success in development. In production, non-wire buyers are blocked; wire submissions remain pending.
- Platform branding defaults are hard-coded fallbacks when environment settings are absent; that is configuration behavior, not a live tenant setting.

#### [Incomplete/Broken] or not production-complete

- `GET /health` currently returns **503**. The running API reports `DATABASE_URL is not set`; therefore the database-backed routes above are not currently demonstrable end to end.
- `GET /payments/status`, `POST /payments/razorpay/order`, and `POST /payments/razorpay/verify` exist, but the payment lifecycle is incomplete (section 5).
- `POST /bookings/checkout` and `POST /bookings/:id/pay/verify` have no webhook/capture reconciliation; verification does not check the expected amount or currency.
- `POST /events/:id/register` registers the user without charging `Event.price`; paid events therefore do not have a payment gate. Also, `GET /events/:slug` checks only a Bearer token for the optional “registered” flag, despite the app using cookies.
- Password reset depends on configured email delivery. Without SMTP, the API can create a reset token but does not give the user a usable link.
- Public `GET /institutions/:slug` and `GET /services/:id` do not consistently require `isPublished`/`isActive`, so known slugs or IDs may reveal records intended to be hidden.

## 3. Database & Authentication Architecture

The Prisma schema defines **44 models and 11 enums**, with PostgreSQL migrations under `server/prisma/migrations`. Full definitions and relations are in [schema.prisma](server/prisma/schema.prisma).

- **Tenancy/identity:** `Institution`, `Accreditation`, `User`, `PasswordResetToken`.
- **Facilities/assets/events:** `Facility`, `Holiday`, `MaintenanceWindow`, `Instrument`, `InstrumentDocument`, `Training`, `MaintenanceLog`, `Expert`, `Event`, `EventRegistration`.
- **Bookings/capacity:** `Booking`, `CapacityReservation`.
- **Orders:** `Order` (buyer basket), `OrderSample`, `ServiceOrder` (provider-specific line), `OrderDocument`, `OrderMessage`, `OrderEvent`, `Review`.
- **Billing:** `Invoice`, `Payment`, `Settlement`, `PlatformSetting`.
- **Catalog:** `Industry`, `IndustryStandard`, `TestDefinition`, `TestProcedureStep`, `TestForm`, `TestProvider`, `TestPackage`, `TestPackageItem`, `Technology`, `TestRequest`.
- **Operations/discounts:** `AuditLog`, `Coupon`, `CouponRedemption`, `ServiceBundle`, `ServiceBundleItem`, `CreditEntry`.

Key relationships: institutions own users, facilities, services, events, invoices and provider orders; facilities contain instruments; instruments link to bookings, training, maintenance, documents and capacity reservations. A buyer `Order` groups `ServiceOrder` lines and samples; each line references a service, provider institution and buyer, and may have one invoice, payment, settlement, review, events, documents, messages and reservations. Catalog tests connect to providers via `TestProvider` and to packages via `TestPackageItem`. Coupons/credits have ledger-like models, but some order references are plain string fields rather than foreign-key relations.

**Auth:** There is no OAuth or server-side session store. Passwords are bcrypt-hashed (cost 10); JWTs are set in an HttpOnly, Secure, SameSite=Strict cookie, and the API also accepts Bearer tokens. Middleware validates the JWT, reloads the user and checks `isActive` and `authTokenVersion`; role checks and per-institution ownership checks are implemented. See [auth routes](server/src/routes/auth.ts#L24), [token helpers](server/src/lib/tokens.ts), and [auth middleware](server/src/middleware/auth.ts).

**Auth/data concerns:**

- Public provider registration creates an institution with `isPublished: true` and `onExchange: true`; there is no email verification or platform approval gate. This permits unverified listings and should be fixed before client-facing onboarding. See [auth.ts](server/src/routes/auth.ts#L126).
- Self-registration uses a stronger password policy than admin-created users, which allow six-character passwords.
- Cookie-based auth may fail when frontend and API are on different *sites*: `SameSite=Strict` plus `Secure` is incompatible with some documented Vercel/Render cross-domain layouts. CORS and `withCredentials` alone do not override browser SameSite rules.
- Most route inputs use Zod; Prisma’s structured queries protect normal database access, and the only raw query found is a tagged `SELECT 1`. Some text inputs lack length limits.
- Money is stored as `Float`; financial values should use fixed-precision decimals/minor units. A multi-provider cart also aggregates totals under the currency selected when the cart was first created, while line invoices use each institution’s currency.

## 4. Security Audit

**Positive controls:** production boot rejects missing/weak `JWT_SECRET`, missing/invalid `DATABASE_URL`, and incomplete production S3 configuration. JSON bodies are capped at 2 MB; upload handlers cap files at 15 MB; security headers include `nosniff` and frame protection. Auth attempts are rate-limited to 10 per 15 minutes. See [environment validation](server/src/env.ts), [HTTP setup](server/src/index.ts), and [auth.ts](server/src/routes/auth.ts#L14).

**Blockers/risks:**

1. **Critical — fake invoice payment:** an authenticated buyer can call `POST /invoices/:id/pay`; the handler creates a `SUCCESS` payment and marks the invoice `PAID` without gateway verification. This can provide services without payment. Remove this path or restrict it to a reviewed, audited offline-payment process. See [invoices.ts](server/src/routes/invoices.ts#L70).
2. **High — unverified public provider onboarding:** provider self-registration immediately publishes a tenant (section 3).
3. **High — secrets stored in plaintext:** Razorpay, SMTP and Twilio secrets are plain nullable columns in `PlatformSetting`; the integration route avoids returning them but does not encrypt them. The deployment guide says they are encrypted, which is inconsistent with the schema and implementation. Use a secret manager/KMS or application-level envelope encryption, and correct the documentation. See [schema.prisma](server/prisma/schema.prisma#L667), [platform integrations](server/src/routes/platform.ts#L39), and [deployment guide claim](DEPLOYMENT.md#L93).
4. **High — public visibility checks:** direct institution/service detail lookups can expose unpublished/inactive records (section 2).
5. **Medium — broad rate-limit coverage is absent:** rate limiting is applied to auth attempts, not general API traffic or expensive search/upload endpoints.
6. **Medium — upload validation is weak:** MIME/extension checks rely on client-provided metadata; there is no file-signature verification or malware scanning.
7. **Medium — CORS wildcard is permitted by code:** production documentation says not to use `*`, but runtime configuration does not reject it. Add a production startup guard.
8. **Operational concern — deployment endpoints are embedded in Jenkins config:** production host and an HTTP SonarQube URL are in the [Jenkinsfile](Jenkinsfile#L55). They are not credentials, but should be environment-managed and transport secured.

Only example environment files were present; no actual `.env` file was found in the root, server, or web directories. Examples contain placeholders, not actual credentials. Dependency audit reported **0 known vulnerabilities** at review time (`npm audit --omit=dev`; the install audit also reported zero); this is not a substitute for application testing or future rescans.

## 5. Razorpay Integration & Payment Status

### a) Keys currently configured

**Cannot establish Test vs Live from this workspace.** There are no Razorpay keys in the environment examples, and the settings live in the database, which is currently unreachable. The schema defaults `razorpayEnabled` to false; no `rzp_test_` or `rzp_live_` key is hard-coded. Current local runtime is therefore **unconfigured/not operational**, with simulated development payment paths present. See [schema.prisma](server/prisma/schema.prisma#L673) and [payments helper](server/src/lib/payments.ts#L6).

### b) Implemented vs missing

- **Implemented:** backend creates Razorpay orders via REST using Basic auth; frontend loads Razorpay Checkout JS; backend computes HMAC-SHA256 and uses timing-safe comparison. See [payments helper](server/src/lib/payments.ts#L10), [payment routes](server/src/routes/payments.ts#L26), and [buyer checkout UI](web/src/pages/buyer/OrderDetail.tsx#L54). There is no Razorpay npm SDK dependency; the frontend loads the hosted Checkout script.
- **Critical missing checks:** aggregator-order verification checks the supplied signature but does not bind the Razorpay order ID to a persisted internal payment attempt, or compare paid amount/currency to the outstanding invoices. Booking verification stores an order ID but does not verify expected amount/currency or independently confirm captured status. See [payment verification route](server/src/routes/payments.ts#L36) and [booking verification](server/src/routes/bookings.ts#L318).
- **No webhook handler**, webhook secret, event deduplication, or asynchronous reconciliation. A browser callback is the main confirmation path.
- **No refund flow** or refund model/status synchronization.
- **Settlement is internal bookkeeping:** completion/release updates internal status; there is no demonstrated Razorpay Route/provider payout integration. This does not constitute escrow, despite the landing page’s “escrowed settlement” claim.
- **Retries/idempotency need work:** duplicate payment callbacks, existing pending payment rows, gateway failure after booking creation, and unreleased booking holds need explicit handling.
- **The normal invoice-pay route bypasses Razorpay entirely** (critical finding above). In production, the order-page fallback tries a card path that the backend rejects when Razorpay is unavailable, leaving no usable buyer-facing offline confirmation flow.
- **Production currency issue:** a single parent Razorpay order may aggregate invoices across providers while using one parent currency.

### c) Minimum production-ready gaps

1. Disable/remove simulated invoice payment and development-success paths from production builds.
2. Persist an internal payment attempt with expected invoice IDs, gateway order ID, amount, and currency. Verify the callback’s order ID matches it and confirm captured payment status/amount with Razorpay.
3. Add a signed webhook endpoint using raw request bytes, a webhook secret, idempotent event processing, and reconciliation for success/failure/refund.
4. Make invoice/payment updates transactional and idempotent; correctly update existing pending rows and prevent payment-ID reuse across invoices.
5. Define reviewed offline payment confirmation, booking expiry/release, refunds, and actual provider payout/settlement behavior.
6. Separate test/live credentials and environments, encrypt stored secrets, and test with the client’s actual merchant account before representing payments as live.

## 6. Production Readiness Score & Client Meet Briefing

| Readiness | Score | Reason |
|---|---:|---|
| Demoing to a client today | **20%** | The frontend can build and display UI, but the running API health check is **503** because `DATABASE_URL` is unset. Login, catalog data, cart, and transactional flows are not verifiable in this workspace. |
| Going live with real users | **15%** | Broad feature surface and tests exist, but payment bypasses, absent webhook/refunds, unverified provider publishing, plaintext integration secrets, currency/precision concerns, and unverified production database/deployment remain blockers. |

### Prioritized blockers

- **P0:** Configure a disposable demo PostgreSQL database, apply migrations, seed safe demo data, and verify frontend/API/auth/order flows end to end.
- **P0:** Remove the direct fake invoice payment path; correct payment binding, amount/currency/capture checks, webhook reconciliation, and idempotency before accepting real payments.
- **P0:** Keep provider listings unpublished until verified/approved; add tenant visibility filters to public detail endpoints.
- **P1:** Replace plaintext integration secrets with managed secrets/encryption; correct the deployment guide’s encryption claim and rotate any credentials already saved.
- **P1:** Use decimal/minor-unit money values, handle mixed-currency carts explicitly, and make booking capacity reservations concurrency-safe.
- **P1:** Verify deployment-domain cookie behavior, SMTP reset flow, backup/restore, monitoring, and staging-to-production migration on the actual hosting target.
- **P2:** Add general API rate limits, file content scanning, stricter input limits, and production CORS enforcement.

### Three client talking points

1. “The product is designed to connect multiple research providers to industry buyers, with discovery, quote-to-report workflows, bookings, and provider operations.”
2. “The main application surfaces compile, and the current automated tests pass; the live workflow demo still needs a configured database and seeded demo environment.”
3. “We are treating real payments and provider settlements as a release gate: checkout UI exists, but reconciliation, refunds, and payout operations need production validation before we call it live-ready.”

### Validation performed

29 tests passed (21 server, 8 web); server typecheck passed; frontend compile/build passed with non-fatal dependency comment warnings; production dependency audit reported zero known vulnerabilities. No database-backed end-to-end test was possible because the API has no configured PostgreSQL connection.
