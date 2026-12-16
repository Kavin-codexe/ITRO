# ITRO Production Operations Runbook

## 1. VersityGW HTTPS Reverse Proxy

Use an HTTPS reverse proxy in front of VersityGW. The proxy must preserve the original `Host` header because AWS S3 Signature Version 4 validates the signed host.

Example Nginx configuration:

```nginx
location / {
    proxy_pass http://127.0.0.1:7070;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-Proto https;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_http_version 1.1;
}
```

Set `S3_ENDPOINT` to the backend HTTPS/public endpoint and `S3_PUBLIC_ENDPOINT` to the browser-reachable HTTPS endpoint. Use a valid TLS certificate and set `STORAGE_PUBLIC_BASE_URL` to the bucket URL exposed by the proxy.

Verify:

```bash
curl -I https://objects.example.com/
```

## 2. Cloudflare API Proxy and Cookies

Configure Cloudflare to proxy the frontend and route `/api/*` to the API origin. A same-site `/api` path avoids cross-site cookie behavior when the session cookie is `SameSite=Strict`.

In Cloudflare:

1. Create a proxied DNS record for the application origin.
2. Add `/api/*` forwarding to the API origin or configure the application origin route to expose `/api`.
3. Enable HTTPS redirects and TLS minimum 1.2.
4. Disable caching for `/api/*`.
5. Preserve the `Host`, `X-Forwarded-For`, and `X-Forwarded-Proto` headers.

The API should receive `CORS_ORIGIN` for the frontend origin, but wildcard CORS is rejected in production.

Verify in the browser developer tools that `rix_session` is `Secure`, `HttpOnly`, and `SameSite=Strict`.

## 3. Neon Database Migration

Before deployment, set `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, and `DIRECT_URL`. Apply migrations from a controlled deployment job:

```bash
npm --workspace server run prisma:generate
npm --workspace server run prisma:migrate deploy
```

For Prisma migrations, `prisma migrate deploy` is the production command; do not use `prisma migrate dev` in production.

Verify database health:

```bash
curl -f https://api.example.com/api/health
curl -f https://api.example.com/api/ready
```

## 4. Automated Backup and PITR Verification

For Neon:

1. Confirm the project retention and point-in-time restore window in the Neon console.
2. Schedule or verify a tested restore point at least once per quarter.
3. Record restore target, start time, end time, and application verification results.
4. Restore to an isolated branch or temporary project, never directly over production.
5. Run migrations and smoke tests against the restore.

Minimum smoke checks:

- Health and readiness return 200.
- A buyer can authenticate.
- Institution and buyer records remain isolated.
- One read-only order and invoice lookup succeeds.
- Upload/download connectivity succeeds.

## 5. Rollback

1. Freeze deployments and identify the last known healthy release.
2. Roll back application artifacts and PM2/container process to the previous immutable version.
3. Do not roll back database migrations unless explicitly tested and reversible.
4. Restore environment variables and integration secrets from the secret manager.
5. Verify `/api/health` and `/api/ready`.
6. Verify login, catalog search, cart, checkout, order detail, and upload/download.

Database rollback procedure:

```bash
npm --workspace server run prisma:generate
npm --workspace server run prisma:migrate deploy
```

If a migration is destructive, restore a Neon branch or PITR snapshot instead of running ad hoc SQL.

## 6. Incident Response

1. Classify impact: availability, integrity, confidentiality, or fraud.
2. Enable maintenance mode or stop accepting new writes if integrity is at risk.
3. Rotate affected JWT, database, S3, SMTP, Razorpay, Twilio, and webhook secrets.
4. Preserve logs and request IDs from `/api/ready` failures and HTTP error logs.
5. Check database, storage, payment gateway, and mail provider status.
6. Validate affected tenant isolation and audit logs.
7. Restore service with the smallest safe rollback.
8. Record the timeline, root cause, impacted records, remediation, and follow-up owner.
