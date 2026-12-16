# ITRO repository readiness audit

**Audit date:** 2026-12-16  
**Verdict:** **Not ready for production go-live.** The repository contains substantial, database-backed product flows, but deployment connectivity, role coverage, and operational controls still need attention.

## Scope and method

This was a **read-only source audit**. No files were changed during the audit, no migrations or deployments were run, and no live database was queried. Builds and tests were not run. “Complete” below means that a frontend-to-API-to-database path is present in source; it does not mean that the flow was verified in a deployed environment.

## 1. Executive project overview

ITRO is a multi-tenant research-infrastructure exchange: institutions publish facilities, equipment and services; buyers discover offerings, request work, book equipment, pay invoices, and receive reports. The role enum includes `SUPER_ADMIN`, `INSTITUTION_ADMIN`, `LAB_MANAGER`, `OPERATOR`, `FACULTY`, `RESEARCHER`, and `INDUSTRY_BUYER` ([schema.prisma](server/prisma/schema.prisma#L17)).

The root npm workspaces are `server` and `web` ([package.json](package.json#L6)). The backend uses Express, Prisma and PostgreSQL; the frontend uses React, Vite and TanStack Query ([server/package.json](server/package.json#L15), [web/package.json](web/package.json#L8)). S3-compatible storage is implemented using the AWS SDK ([storage.ts](server/src/lib/storage.ts#L1)).

### Database models and relationships

The Prisma schema defines 44 models:

- **Tenancy and identity:** `Institution`, `Accreditation`, `User`, `PasswordResetToken`.
- **Facilities and operations:** `Facility`, `Holiday`, `MaintenanceWindow`, `Event`, `EventRegistration`, `Instrument`, `InstrumentDocument`, `Training`, `MaintenanceLog`, `Expert`, `Booking`, `CapacityReservation`.
- **Commerce and delivery:** `Service`, `Order`, `OrderSample`, `ServiceOrder`, `OrderDocument`, `OrderMessage`, `OrderEvent`, `Review`, `Invoice`, `Payment`, `Settlement`, `PlatformSetting`.
- **Catalog and platform features:** `Industry`, `IndustryStandard`, `TestDefinition`, `TestProcedureStep`, `TestForm`, `TestProvider`, `TestPackage`, `TestPackageItem`, `Technology`, `TestRequest`, `AuditLog`, `Coupon`, `CouponRedemption`, `ServiceBundle`, `ServiceBundleItem`, `CreditEntry`.

The schema is centered on institution tenancy: institutions relate to users, facilities and services; facilities contain instruments; users create bookings and buyer orders; service orders connect buyer, institution and service, then relate to documents, messages, invoices, payments and settlements. Catalog tests connect to providers, packages and services ([schema.prisma](server/prisma/schema.prisma#L106), [schema.prisma](server/prisma/schema.prisma#L163), [schema.prisma](server/prisma/schema.prisma#L206), [schema.prisma](server/prisma/schema.prisma#L295), [schema.prisma](server/prisma/schema.prisma#L397), [schema.prisma](server/prisma/schema.prisma#L444), [schema.prisma](server/prisma/schema.prisma#L489), [schema.prisma](server/prisma/schema.prisma#L524), [schema.prisma](server/prisma/schema.prisma#L620), [schema.prisma](server/prisma/schema.prisma#L704), [schema.prisma](server/prisma/schema.prisma#L790)).

### Workspace and deployment configuration

Deployment files describe different layers: Wrangler serves static `web/dist` assets; Jenkins deploys a Node API to a VPS; Docker Compose provides local PostgreSQL and VersityGW; Vercel has an SPA rewrite ([wrangler.jsonc](wrangler.jsonc#L3), [Jenkinsfile](Jenkinsfile#L48), [docker-compose.yml](docker-compose.yml#L1), [web/vercel.json](web/vercel.json#L1)).

## 2. Feature inventory and implementation status

| Module | Target roles | Frontend / backend evidence | Status | Verification notes |
|---|---|---|---|---|
| Login, registration, password reset | Buyers, institution admins | [App.tsx](web/src/App.tsx#L119), [auth.tsx](web/src/lib/auth.tsx#L41), [auth.ts](server/src/routes/auth.ts#L69) | **Partial** | Real Prisma writes, Zod validation, hashed passwords and rate limiting are present. Reset email depends on SMTP configuration; delivery failure is logged while the endpoint still returns a generic response ([auth.ts](server/src/routes/auth.ts#L206)). Cross-site cookie behavior may block a separate `workers.dev` frontend and Render API. |
| Public discovery and search | Public, buyers | [App.tsx](web/src/App.tsx#L95), [exchange.ts](server/src/routes/exchange.ts#L12), [search.ts](server/src/routes/search.ts#L14) | **Complete (End-to-End)** | Public results are database-backed and filtered to approved/published institutions. The endpoint called `ai-search` is a deterministic matcher, not an LLM integration ([exchange.ts](server/src/routes/exchange.ts#L149)). |
| Institution onboarding and platform approval | Institution admins, super admin | [RegisterProvider.tsx](web/src/pages/auth/RegisterProvider.tsx#L1), [auth.ts](server/src/routes/auth.ts#L122), [platform.ts](server/src/routes/platform.ts#L15) | **Complete (End-to-End)** | Institution and admin are persisted; new providers start unpublished/unapproved. Platform endpoints are guarded server-side. |
| Facilities, instruments, services and images | Institution admins, lab managers, operators | [App.tsx](web/src/App.tsx#L160), [facilities.ts](server/src/routes/facilities.ts#L39), [services.ts](server/src/routes/services.ts#L261), [uploads.ts](server/src/routes/uploads.ts#L38) | **Complete (End-to-End)** | CRUD routes persist to Prisma and include tenant checks. Image upload writes public objects; production bucket policy and delivery have not been verified. |
| Test catalog, packages, bundles and provider requests | Providers, platform admins, buyers | [Catalog.tsx](web/src/pages/platform/Catalog.tsx#L13), [providerCatalog.ts](server/src/routes/providerCatalog.ts#L22), [platform.ts](server/src/routes/platform.ts#L1028) | **Complete (End-to-End)** | Database-backed provider submissions and platform approval/rejection are wired to the UI. |
| Cart, quote and order lifecycle | Buyers, providers, operators | [Cart.tsx](web/src/pages/buyer/Cart.tsx#L1), [OrderDetail.tsx](web/src/pages/admin/OrderDetail.tsx#L1), [orders.ts](server/src/routes/orders.ts#L266) | **Complete (End-to-End)** | Persists order states, documents, events and invoices. Role/tenant checks exist, with a notable overbroad institution-member access gap below. |
| Equipment booking and scheduling | Buyers, faculty, researchers, lab staff | [InstrumentProfile.tsx](web/src/pages/public/InstrumentProfile.tsx#L598), [bookings.ts](server/src/routes/bookings.ts#L83) | **Partial** | Booking, capacity, training and payment paths exist. Faculty/researcher UI routing is incomplete; the capacity check and reservation writes are not atomic. |
| Reports and private documents | Buyers, providers, operators | [OrderDetail.tsx](web/src/pages/admin/OrderDetail.tsx#L56), [orders.ts](server/src/routes/orders.ts#L95), [orderDocuments.ts](server/src/controllers/orderDocuments.ts#L70) | **Partial** | Private prefixes and authorized download flow are implemented; PDFs get a signature check. Real S3/VersityGW endpoint, bucket policy and browser-reachable presigned downloads remain unverified. |
| Razorpay, invoices and settlements | Buyers, super admin, providers | [queries.ts](web/src/lib/queries.ts#L68), [payments.ts](server/src/routes/payments.ts#L108), [settlements.ts](server/src/routes/settlements.ts#L9) | **Partial** | Payment verification and webhook reconciliation are implemented but require configured credentials and live verification. Settlement release changes database state; no payout transfer integration is evident. Direct invoice payment intentionally returns 410 ([invoices.ts](server/src/routes/invoices.ts#L64)). |
| Admin and platform dashboards, analytics, users | Institution admins, platform admins | [App.tsx](web/src/App.tsx#L146), [analytics.ts](server/src/routes/analytics.ts#L13), [users.ts](server/src/routes/users.ts#L27) | **Complete (End-to-End)** | Database-backed pages and APIs are present with role guards; test coverage does not demonstrate full workflows. |
| Events and experts | Public, institution admins, lab managers | [App.tsx](web/src/App.tsx#L111), [events.ts](server/src/routes/events.ts#L42), [experts.ts](server/src/routes/experts.ts#L18) | **Complete (End-to-End)** | Public listings and protected management routes are present. |
| Operational health and integrations | Platform admins, operators | [index.ts](server/src/routes/index.ts#L32), [platform.ts](server/src/routes/platform.ts#L36) | **Partial** | Health checks PostgreSQL only. Email, WhatsApp and payment integrations depend on configuration stored in the database. |

## 3. End-to-end flow health

- **Authentication:** Login/register persist users and set an HttpOnly, Secure, `SameSite=Strict` cookie; the frontend uses credentialed Axios requests ([auth.ts](server/src/routes/auth.ts#L24), [api.ts](web/src/lib/api.ts#L3)). Password reset uses hashed, expiring tokens, but SMTP may be disabled or fail without telling the user that delivery failed ([auth.ts](server/src/routes/auth.ts#L206), [integrations.ts](server/src/lib/integrations.ts#L13)).
- **Discovery:** Public catalog endpoints query the database and restrict listings to approved/published providers. The “AI” matcher is deterministic keyword/category/rating scoring, not model-backed ([exchange.ts](server/src/routes/exchange.ts#L149)).
- **Orders:** The code implements buyer cart/checkout, quotes, acceptance, NDA, sample receipt, report delivery and completion. One mismatch: order creation checks that the service is active, while public service detail also checks institution approval/publication/exchange status; direct API calls could bypass those visibility checks ([orders.ts](server/src/routes/orders.ts#L266), [services.ts](server/src/routes/services.ts#L261)).
- **Reports:** Private documents are stored separately and downloads check order participation before signing a URL. However, the production storage endpoint and bucket policy are external configuration, not verified here ([storage.ts](server/src/lib/storage.ts#L62), [orderDocuments.ts](server/src/controllers/orderDocuments.ts#L104)).
- **Admin:** Platform routes have a router-wide authentication/role guard; institution-scoped routes generally compare resource institution IDs against the signed-in user ([platform.ts](server/src/routes/platform.ts#L15), [tenant.ts](server/src/lib/tenant.ts#L6)).

## 4. Production-readiness blockers

| Domain | Severity | Finding |
|---|---|---|
| Hosting and API connectivity | **Critical Blocker** | Wrangler deploys static assets only—no API worker/proxy. Frontend defaults to `/api`, so Cloudflare must either build with a reachable `VITE_API_URL` or proxy `/api` to the backend ([wrangler.jsonc](wrangler.jsonc#L3), [api.ts](web/src/lib/api.ts#L3)). With a `workers.dev` frontend and unrelated Render API domain, `SameSite=Strict` cookies are a likely login blocker unless the topology is same-site or proxied ([auth.ts](server/src/routes/auth.ts#L26)). |
| CI/CD source correctness | **Critical Blocker** | Jenkins checks out `git@github.com:BOSTONHANA/ITRO.git` ([Jenkinsfile](Jenkinsfile#L48)), while this workspace is `codexetechnologies-svg/ITRO`. Confirm and correct the source before relying on that pipeline; otherwise it may deploy a different repository. |
| Role coverage | **Critical Blocker for those roles** | `FACULTY` and `RESEARCHER` are valid database roles, but `homeForRole` falls back to `/app`, which only allows `INDUSTRY_BUYER`. Their booking API exists, but the UI has no corresponding protected workspace ([schema.prisma](server/prisma/schema.prisma#L17), [ProtectedRoute.tsx](web/src/components/layouts/ProtectedRoute.tsx#L7), [App.tsx](web/src/App.tsx#L127)). |
| Authentication and tenant isolation | **High-Risk Gap** | Order and invoice loaders classify **any non-buyer** with the matching institution ID as an institution participant. This is broader than an explicit provider-role allowlist and can expose institution orders/invoices to roles such as faculty or researchers ([orders.ts](server/src/routes/orders.ts#L36), [invoices.ts](server/src/routes/invoices.ts#L15)). Admin-created passwords accept six characters, weaker than public registration’s shared password schema ([users.ts](server/src/routes/users.ts#L53), [password.ts](server/src/lib/password.ts#L3)). |
| Authentication operations | **High-Risk Gap** | Login/register/reset are rate-limited to 10 attempts per 15 minutes, but the code uses the default limiter store; distributed instances need a shared store and proxy/IP configuration. Registration has no email verification path. Password reset returns a generic response even when email sending is skipped or fails ([auth.ts](server/src/routes/auth.ts#L15), [auth.ts](server/src/routes/auth.ts#L231)). |
| Storage and media | **High-Risk Gap** | The code separates `public/` and `private/` objects and signs private downloads, which is a good foundation. But the server example uses a localhost VersityGW endpoint, and the repository does not provision or verify the production bucket policy/public media domain ([server/.env.example](server/.env.example#L31), [storage.ts](server/src/lib/storage.ts#L182), [DEPLOYMENT.md](DEPLOYMENT.md#L576)). Public image uploads validate declared MIME type but no image signature/antivirus scanning is evident ([uploads.ts](server/src/routes/uploads.ts#L38)). |
| Database safety | **High-Risk Gap** | Good: migration history is committed, `DIRECT_URL` is configured for Prisma, and Jenkins uses `prisma migrate deploy` in staging and production ([schema.prisma](server/prisma/schema.prisma#L11), [Jenkinsfile](Jenkinsfile#L200), [Jenkinsfile](Jenkinsfile#L279)). Not verified: live migration status, separate Neon branch enforcement, production demo/test rows, backup schedule or restore drill. The seed code guards demo users, but this cannot prove the current production data is clean ([seedDemoUsers.ts](server/src/seedDemoUsers.ts#L57)). |
| Booking reliability | **High-Risk Gap** | Capacity is counted, then booking and reservation are created in separate operations. Concurrent checkouts can exceed capacity without a transaction/locking or database constraint ([bookings.ts](server/src/routes/bookings.ts#L119), [bookings.ts](server/src/routes/bookings.ts#L138)). |
| Integration secrets | **High-Risk Gap** | The deployment guide says payment/SMTP/Twilio secrets are stored encrypted in the DB, but Prisma models them as nullable strings and the integration update route writes the supplied values directly. Application-level encryption is not evidenced; reconcile this claim and use managed secrets/encryption before storing production credentials ([DEPLOYMENT.md](DEPLOYMENT.md#L93), [schema.prisma](server/prisma/schema.prisma#L680), [platform.ts](server/src/routes/platform.ts#L56)). |
| Observability and reliability | **High-Risk Gap** | `/api/health` probes the database only; request logs use Morgan and errors use `console.error`. No process-level unhandled error/rejection handlers or frontend error boundary were found. External calls have no consistent timeout/retry policy ([routes/index.ts](server/src/routes/index.ts#L32), [index.ts](server/src/index.ts#L84), [error.ts](server/src/middleware/error.ts#L7), [main.tsx](web/src/main.tsx#L11)). |
| CORS, HTTPS and legal | **High-Risk Gap** | Production CORS accepts `CORS_ORIGIN="*"` in code despite deployment guidance saying not to; disallow it at startup. Staging Jenkins accepts HTTP URLs. Terms, Privacy and Support routes/pages are not present in the SPA route configuration ([index.ts](server/src/index.ts#L73), [Jenkinsfile](Jenkinsfile#L89), [App.tsx](web/src/App.tsx#L119)). |

### Infrastructure and build notes

Jenkins provides a VPS/PM2 staging-first deployment with an approval gate and health checks; it is not a Render/Fly configuration and does not provision the host itself. The production host/path are fixed in the pipeline ([Jenkinsfile](Jenkinsfile#L50), [Jenkinsfile](Jenkinsfile#L224)). Docker Compose is local infrastructure with host-bound ports and local storage volumes, not a durable production deployment ([docker-compose.yml](docker-compose.yml#L10)).

The current web build is `tsc -b && vite build`; no `scripts/build.mjs` is present ([web/package.json](web/package.json#L8)). Cloudflare config has no custom domain, API service binding, or API proxy ([wrangler.jsonc](wrangler.jsonc#L3)).

## 5. Prioritized remaining work

### P0 — before go-live

1. Decide and configure the frontend/API topology: same-site API domain or Cloudflare API proxy; set build-time `VITE_API_URL`; verify login, reload, logout and reset in a real browser.
2. Correct Jenkins’ Git remote, confirm the deploy target, and prove that the pipeline deploys the intended commit to staging before production.
3. Add a supported Faculty/Researcher frontend flow or remove/disable those roles until one exists.
4. Restrict order/invoice access to intended provider roles and enforce institution approval/publication before accepting orders.

### P1 — harden core operations

1. Make booking capacity reservation atomic and test simultaneous requests.
2. Configure and smoke-test production S3/VersityGW endpoints, public media delivery, private bucket denial and presigned download from an external browser.
3. Verify staging/production database separation, migration status, demo/test rows, automated backups and a restore drill using read-only checks first.
4. Configure and test SMTP, Razorpay credentials/webhooks and notification failure handling; move integration secrets to a protected secret store or implement encryption.
5. Add route-level RBAC/tenant tests and E2E tests for auth, booking, checkout/payment and report delivery.

### P2 — operational and product polish

1. Add structured logs, error monitoring, process failure handling and readiness checks for storage/payment/email.
2. Add upload content verification, malware scanning/quarantine and storage limits.
3. Add Terms, Privacy and Support pages; clarify that the current “AI search” is deterministic.
4. Add external-service timeouts/retries and review operational runbooks for recovery.

## 6. Environment-variable and configuration audit

### Build-time frontend variable

- `VITE_API_URL` is the only frontend variable read in the inspected runtime/build source; the API client defaults to `/api`, and Vite uses the same variable for its development proxy ([api.ts](web/src/lib/api.ts#L3), [vite.config.ts](web/vite.config.ts#L6)). It must be set before building the Cloudflare assets.
- `VITE_PLATFORM_NAME` is in the example/type declaration but no runtime use was found ([.env.example](.env.example#L29), [vite-env.d.ts](web/src/vite-env.d.ts#L5)).

### Backend runtime configuration

`server/src/env.ts` reads: `NODE_ENV`, `PORT`, `DATABASE_URL`, `JWT_SECRET`, `STORAGE_DRIVER`, `S3_BUCKET_NAME`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_ENDPOINT`, `S3_PUBLIC_ENDPOINT`, `STORAGE_PUBLIC_BASE_URL`, `JWT_EXPIRES_IN`, `CORS_ORIGIN`, `PUBLIC_API_URL`, `PUBLIC_WEB_URL`, `STORAGE_LOCAL_ROOT`, `PLATFORM_NAME`, `PLATFORM_TAGLINE`, `PLATFORM_PRIMARY_COLOR`, `PLATFORM_DEFAULT_CURRENCY`, `PLATFORM_DEFAULT_TAX_RATE`, and `PLATFORM_TAKE_RATE` ([env.ts](server/src/env.ts#L30)).

Additional server/operations variables:

- **Seed/bootstrap:** `SUPERADMIN_INITIAL_PASSWORD`, `SEED_SUPERADMIN_EMAIL`, `SEED_DEMO_USERS`, `NEON_BRANCH`, `DEMO_USERS_PASSWORD`, and the per-role demo password variables ([seed.ts](server/src/seed.ts#L24), [seedDemoUsers.ts](server/src/seedDemoUsers.ts#L57)).
- **Prisma migrations:** `DIRECT_URL` is used by the Prisma datasource ([schema.prisma](server/prisma/schema.prisma#L11)).
- **Compose/setup only:** `VGW_ROOT_ACCESS_KEY` and `VGW_ROOT_SECRET_KEY` are infrastructure variables, not normal application runtime settings ([docker-compose.yml](docker-compose.yml#L28)).
- The examples also list `DATABASE_URL_UNPOOLED`, `NEON_BRANCH_ID`, and `NEON_FUNCTION_HOST_SUFFIX`; no application-code use was found for those names. `NEON_BRANCH` is used by the demo-seed guard.
- The root example has `PLATFORM_*` values, but `server/.env.example` does not list them; the server example has a commented `STORAGE_LOCAL_ROOT`. Payment, SMTP and Twilio credentials are stored in `PlatformSetting`, not environment variables, which is also why their storage protection needs clarification ([.env.example](.env.example#L21), [server/.env.example](server/.env.example#L28), [schema.prisma](server/prisma/schema.prisma#L672)).

## 7. Sequential go-live roadmap

1. **Fix deployment source and routing:** correct Jenkins’ Git URL; select same-site API hosting or an explicit Cloudflare API proxy; set `VITE_API_URL` and test auth in the deployed browser.
2. **Close role/access gaps:** fix Faculty/Researcher routing, narrow order/invoice access, and enforce provider approval at order creation.
3. **Set production secrets and integrations:** use a managed secret store, configure email/payment credentials, then test password reset and Razorpay webhook/capture flows.
4. **Prove storage:** configure browser-reachable production endpoints and bucket policy; run the documented storage setup checks and verify that private files cannot be fetched anonymously ([DEPLOYMENT.md](DEPLOYMENT.md#L576)).
5. **Prove database safety:** verify staging and production point to distinct intended databases/branches; run migration status and schema-diff checks; confirm backup/PITR and restore capability. Production demo/test rows remain **unknown** from this source-only audit.
6. **Fix concurrency and transaction boundaries:** make booking/reservation writes atomic; exercise overlapping and repeated booking/payment requests.
7. **Add operational gates:** run build and tests in CI, add RBAC/E2E coverage, external-service timeouts, monitoring, and storage-aware readiness checks.
8. **Complete launch requirements:** publish Terms/Privacy/Support pages, validate HTTPS/CORS/custom domains, then promote only after staging smoke tests pass.

### Validation note

The repository contains seven server test files and one web formatting test, but they were not executed as part of this read-only audit. The source shows a solid foundation; the deployment/API connection, role gaps, live storage configuration and operational controls prevent a production-ready verdict today.
