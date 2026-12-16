import "express-async-errors";
import express from "express";
import cors from "cors";
import crypto from "node:crypto";
import helmet from "helmet";
import path from "node:path";
import { env } from "./env";
import { databaseFailureReason, probeDatabase } from "./db";
import { apiRouter } from "./routes/index";
import { errorHandler } from "./middleware/error";
import { publicObjectUrl } from "./lib/storage";
import { log } from "./lib/logger";

const app = express();
app.set("trust proxy", 1);

if (env.nodeEnv === "production" && env.corsOrigin === "*") {
  throw new Error("CORS_ORIGIN=* is not allowed in production.");
}

app.disable("x-powered-by");
app.use((req, res, next) => {
  const requestIdHeader = req.headers["x-request-id"];
  const requestId = typeof requestIdHeader === "string" && requestIdHeader.trim()
    ? requestIdHeader.trim()
    : crypto.randomUUID();
  res.setHeader("X-Request-ID", requestId);
  (req as express.Request & { requestId?: string }).requestId = requestId;
  const started = process.hrtime.bigint();
  res.on("finish", () => {
    const durationMs = Number(process.hrtime.bigint() - started) / 1_000_000;
    log("info", "HTTP request completed", {
      requestId,
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      durationMs: Math.round(durationMs * 100) / 100,
    });
  });
  next();
});
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  contentSecurityPolicy: {
    directives: {
      "default-src": ["'self'"],
      "base-uri": ["'self'"],
      "frame-ancestors": ["'self'"],
      "img-src": ["'self'", "data:", "blob:", "https:"],
      "script-src": ["'self'"],
      "style-src": ["'self'", "'unsafe-inline'"],
      "connect-src": ["'self'", "https:"],
    },
  },
}));

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "interest-cohort=()");
  if (env.nodeEnv === "production") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});

app.use(express.json({
  limit: "2mb",
  verify: (req, _res, buf) => {
    (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
  },
}));

// Only the separate public image directory is exposed; private files are never static.
if (env.storageDriver === "local") {
  app.use(
    "/uploads",
    express.static(path.join(env.storageLocalRoot, "public-uploads"), {
      index: false,
      setHeaders: (res) => {
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
      },
    }),
  );
} else {
  app.use("/uploads", (req, res, next) => {
    let key: string;
    try {
      key = decodeURIComponent(req.path.replace(/^\/+/, ""));
    } catch (error) {
      next(error);
      return;
    }
    if (!key || key.split("/").includes("pending")) {
      res.status(404).end();
      return;
    }
    try {
      res.redirect(302, publicObjectUrl(key));
    } catch (error) {
      next(error);
    }
  });
}

const allowedOrigins = env.corsOrigin.split(",").map((s) => s.trim());
app.use(
  cors({
    origin: (origin, cb) => {
      // Allow non-browser clients (curl, server-to-server) with no Origin header.
      if (!origin) return cb(null, true);
      if (env.corsOrigin === "*") return cb(null, true);
      // Dev convenience: allow any localhost / 127.0.0.1 port (Vite may fall back to 5174+).
      if (env.nodeEnv === "development" && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)) {
        return cb(null, true);
      }
      if (allowedOrigins.includes(origin)) return cb(null, true);
      return cb(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
  })
);
app.use("/api", apiRouter);

app.use((_req, res) => {
  res.status(404).json({ message: "Not found" });
});

app.use(errorHandler);

async function startServer() {
  if (env.databaseConfigurationError) {
    log("error", "Database configuration is invalid", { reason: env.databaseConfigurationError });
    if (env.nodeEnv === "production") {
      log("error", "Production startup blocked: DATABASE_URL is invalid or missing");
      return;
    }
    log("warn", "Development startup degraded: database is not configured");
  } else {
    const result = await probeDatabase();
    if (result.connected) {
      log("info", "PostgreSQL connectivity check passed");
    } else {
      const reason = databaseFailureReason(result.code);
      log("error", "PostgreSQL startup connectivity check failed", { code: result.code, reason });
      if (env.nodeEnv === "production") {
        log("error", "Production startup blocked: PostgreSQL is unreachable");
        return;
      }
      log("warn", "Development startup degraded: PostgreSQL is unavailable");
    }
  }

  const server = app.listen(env.port, () => {
    log("info", "API server listening", { port: env.port, path: "/api" });
  });
  let shuttingDown = false;
  const shutdown = (signal: string, error?: unknown) => {
    if (shuttingDown) return;
    shuttingDown = true;
    log(error ? "error" : "info", "API server shutting down", {
      signal,
      ...(error instanceof Error ? { error: error.message, stack: error.stack } : {}),
    });
    server.close((closeError) => {
      if (closeError) log("error", "HTTP server close failed", { error: closeError.message });
      process.exit(error || closeError ? 1 : 0);
    });
  };
  process.once("SIGTERM", () => shutdown("SIGTERM"));
  process.once("SIGINT", () => shutdown("SIGINT"));
  process.on("unhandledRejection", (reason) => shutdown("unhandledRejection", reason));
  process.on("uncaughtException", (error) => shutdown("uncaughtException", error));
}

void startServer();
