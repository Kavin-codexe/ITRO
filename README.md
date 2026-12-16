# RIX — Research Infrastructure Exchange (Platform)

A generic, **multi-tenant, white-label** enterprise SaaS that lets any research institution run its labs **and** sell certified testing / R&D services to industry through a managed, cross-institution exchange. Every institution is just a **tenant** — nothing about any single customer is hardcoded.

> No mock data, no fallbacks. Real REST API + PostgreSQL persistence + real JWT auth. The frontend renders only data returned by the API. Platform name, logos, colors and every tenant are configurable at runtime.

## Monorepo layout

```
rix-platform/
  server/   # Node + TypeScript + Express + Prisma + PostgreSQL  (REST API, JWT auth, RBAC, multi-tenant)
  web/      # React + TypeScript + Vite + Tailwind + TanStack Query  (public site, buyer portal, admin console, operator app)
```

## Surfaces

| Surface | Audience | Route prefix |
|---|---|---|
| **Public site + Exchange discovery** | Anyone / industry buyers | `/` , `/exchange` |
| **Buyer portal** | Industry / external buyers | `/app` |
| **Admin console** | Institution admins, lab managers | `/admin` |
| **Operator queue** | Instrument operators | `/operator` |
| **Platform console** | Platform (network) operator | `/platform` |

## Roles (RBAC) — generic, no customer names

`SUPER_ADMIN` · `INSTITUTION_ADMIN` · `LAB_MANAGER` · `OPERATOR` · `FACULTY` · `RESEARCHER` · `INDUSTRY_BUYER`

## Configurability (enterprise white-label)

- **Platform branding** via env (`PLATFORM_NAME`, `PLATFORM_PRIMARY_COLOR`, logo URL) — no name baked into code.
- **Per-tenant branding** (name, logo, theme color, subdomain, accreditations, currency, locale, GST/tax profile) stored on the `Institution` record.
- **Configurable pricing tiers, currencies, tax rules, SLA policies** per tenant.

## Quick start

Local standard ports are:
- API: http://localhost:4000
- Web: http://localhost:5000

```bash
docker compose up -d                       # PostgreSQL
cd server && cp ../.env.example .env
npm install && npx prisma migrate dev --name init
# Set SUPERADMIN_INITIAL_PASSWORD in server/.env before running the seed.
npm run seed                               # platform admin + reference catalog
npm run dev                                # http://localhost:4000
cd ../web && npm install && npm run dev    # http://localhost:5000
```

Set `SUPERADMIN_INITIAL_PASSWORD` in `server/.env` before running the seed. To create local demo logins, also set `NODE_ENV=development`, `SEED_DEMO_USERS=true`, and `DEMO_USERS_PASSWORD`, then run `npm run seed` from the repository root. The demo password must be at least 10 characters and contain an uppercase letter and a number. This option is development-only; never enable it in production. Existing accounts at these demo email addresses have their password and demo role restored when this opt-in seed runs. The super-admin email defaults to `super@rix.local` and can be changed with `SEED_SUPERADMIN_EMAIL`.

## Development demo logins

These accounts are created only when demo seeding is explicitly enabled in development
(`SEED_DEMO_USERS=true`). No default demo password is provided. Set
`DEMO_USERS_PASSWORD` to a password that meets the policy above, or set the corresponding
per-account password variables (`SUPERADMIN_INITIAL_PASSWORD`,
`DEMO_INSTITUTION_ADMIN_PASSWORD`, `DEMO_LAB_MANAGER_PASSWORD`,
`DEMO_OPERATOR_PASSWORD`, and `DEMO_INDUSTRY_BUYER_PASSWORD`) in `server/.env`.
The configured password is shared only when a per-account value is not provided.

| Role | Email | Password source |
|---|---|---|
| Platform super admin | super@rix.local | `SUPERADMIN_INITIAL_PASSWORD` or `DEMO_USERS_PASSWORD` |
| Institution admin | admin@northgate.rix.local | `DEMO_INSTITUTION_ADMIN_PASSWORD` or `DEMO_USERS_PASSWORD` |
| Lab manager | labmgr@northgate.rix.local | `DEMO_LAB_MANAGER_PASSWORD` or `DEMO_USERS_PASSWORD` |
| Operator | operator@northgate.rix.local | `DEMO_OPERATOR_PASSWORD` or `DEMO_USERS_PASSWORD` |
| Industry buyer | buyer@meridian.rix.local | `DEMO_INDUSTRY_BUYER_PASSWORD` or `DEMO_USERS_PASSWORD` |

## Core modules

Facilities & Assets · Booking & Access (training-gated) · Service Orders (RFQ→Quote→Order→Sample→Report) · Quoting & Tiered Pricing · Billing & Tax Invoicing · Payments · NDA / Accreditation / Trust · Cross-institution Exchange & Settlement · Analytics.
