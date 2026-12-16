import "express-async-errors";
import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  const ratings = new Map<string, { avg: number; count: number }>();
  const delegates = new Map<string, ReturnType<typeof vi.fn>>();
  const delegate = (key: string) => {
    if (!delegates.has(key)) {
      const method = key.split(".")[1];
      const value = method === "findMany" || method === "groupBy"
        ? []
        : method === "findUnique" || method === "findFirst"
          ? null
          : method === "count"
            ? 0
            : method === "aggregate"
              ? { _sum: {}, _count: { _all: 0 } }
              : {};
      delegates.set(key, vi.fn().mockResolvedValue(value));
    }
    return delegates.get(key)!;
  };
  const models = [
    "service", "expert", "testDefinition", "testPackage", "institution", "facility",
    "instrument", "event", "eventRegistration", "user", "testProvider", "industry", "review",
    "platformSetting", "settlement", "invoice", "serviceOrder", "booking", "auditLog",
    "holiday", "technology",
  ];
  const prisma = Object.fromEntries(models.map((model) => [
    model,
    new Proxy({}, { get: (_target, method) => delegate(`${model}.${String(method)}`) }),
  ]));
  return { prisma, delegates, ratings };
});

it("registers an authenticated user for an event", async () => {
  setResult("event", "findUnique", {
    id: "event-1", title: "Lab open day", isPublished: true, capacity: 5,
    _count: { registrations: 0 },
  });
  setResult("user", "findUnique", { name: "Visitor", email: "visitor@example.test", phone: null });
  setResult("eventRegistration", "create", { id: "registration-1", status: "REGISTERED" });
  const response = await request(appWith("/events", eventsRouter))
    .post("/events/event-1/register");
  expect(response.status).toBe(201);
  expect(response.body.registration.id).toBe("registration-1");
});

vi.mock("../src/db", () => ({ prisma: db.prisma }));
vi.mock("../src/middleware/auth", () => ({
  requireAuth: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.user = {
      id: req.header("x-user-id") ?? "test-user",
      role: (req.header("x-role") ?? "INSTITUTION_ADMIN") as never,
      institutionId: req.header("x-institution-id") ?? "test-institution",
    };
    next();
  },
  requireRole: (...roles: string[]) => (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    if (req.user?.role === "SUPER_ADMIN" || roles.includes(req.user?.role ?? "")) next();
    else next(Object.assign(new Error("Insufficient permissions"), { status: 403 }));
  },
  currentUser: (req: express.Request) => req.user!,
}));
vi.mock("../src/lib/matching", () => ({
  interpretRequirement: (requirement: string) => ({ categories: [], keywords: requirement.toLowerCase().split(/\s+/) }),
  distanceKmOrNull: () => null,
  ratingsForServices: vi.fn().mockImplementation(async () => new Map(db.ratings)),
  ratingForService: vi.fn().mockResolvedValue({ avg: 0, count: 0 }),
  ratingsForInstitutions: vi.fn().mockResolvedValue(new Map()),
}));
vi.mock("../src/lib/pricing", () => ({
  attachBuyerPrices: vi.fn(async (rows: unknown[]) => rows),
  resolveFee: vi.fn().mockResolvedValue({ feeMode: "FIXED_FEE", feeValue: 0 }),
  computeBreakdown: vi.fn((amount: number) => ({ buyerAmount: amount })),
  getGlobalSetting: vi.fn().mockResolvedValue({ feeMode: "FIXED_FEE", feeValue: 0 }),
}));
vi.mock("../src/lib/scheduling", () => ({
  estimateSchedule: vi.fn().mockResolvedValue({ availableFrom: null, estimatedCompletion: null, queueLength: 0 }),
  instrumentAvailability: vi.fn().mockResolvedValue({ days: [] }),
}));
vi.mock("../src/lib/integrations", () => ({
  notify: vi.fn().mockResolvedValue(undefined),
  getIntegrationConfig: vi.fn().mockResolvedValue({}),
}));
vi.mock("../src/lib/tokens", () => ({
  verifyJwt: vi.fn(() => ({ id: "test-user" })),
  hashPassword: vi.fn().mockResolvedValue("hashed"),
}));
vi.mock("../src/lib/routing", () => ({ quotePackage: vi.fn() }));
vi.mock("../src/lib/secretEncryption", () => ({ encryptSecret: vi.fn((v: string) => `encrypted:${v}`) }));

import { exchangeRouter } from "../src/routes/exchange";
import { searchRouter } from "../src/routes/search";
import { facilitiesRouter } from "../src/routes/facilities";
import { servicesRouter } from "../src/routes/services";
import { eventsRouter } from "../src/routes/events";
import { expertsRouter } from "../src/routes/experts";
import { providerCatalogRouter } from "../src/routes/providerCatalog";
import { platformRouter } from "../src/routes/platform";
import { settlementsRouter } from "../src/routes/settlements";
import { analyticsRouter } from "../src/routes/analytics";
import { downloadOrderFile, secureOrderFileUrls } from "../src/controllers/orderDocuments";

function appWith(path: string, router: express.Router) {
  const app = express();
  app.use(express.json());
  app.use(path, router);
  app.use((err: Error & { status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(err.status ?? 500).json({ message: err.message });
  });
  return app;
}

function setResult(model: string, method: string, result: unknown) {
  const key = `${model}.${method}`;
  let mock = db.delegates.get(key);
  if (!mock) {
    const modelDelegate = db.prisma[model as keyof typeof db.prisma] as Record<string, ReturnType<typeof vi.fn>>;
    mock = modelDelegate[method];
  }
  mock.mockResolvedValue(result);
}

beforeEach(() => {
  db.ratings.clear();
  for (const [key, mock] of db.delegates) {
    const method = key.split(".")[1];
    const value = method === "findMany" || method === "groupBy"
      ? []
      : method === "findUnique" || method === "findFirst"
        ? null
        : method === "count"
          ? 0
          : method === "aggregate"
            ? { _sum: {}, _count: { _all: 0 } }
            : {};
    mock.mockReset().mockResolvedValue(value);
  }
});

describe("discovery route behavior", () => {
  it("filters and returns public exchange services", async () => {
    const response = await request(appWith("/exchange", exchangeRouter))
      .get("/exchange/services?category=Materials&maxPrice=200&sort=price_asc&q=steel");
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(db.delegates.get("service.findMany")).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ category: "Materials", priceIndustry: { lte: 200 } }),
    }));
  });

  it("returns interpreted deterministic search matches", async () => {
    const response = await request(appWith("/exchange", exchangeRouter))
      .post("/exchange/ai-search").send({ requirement: "unknown alloy", maxPrice: 10 });
    expect(response.status).toBe(200);
    expect(response.body.interpreted.keywords).toEqual(["unknown", "alloy"]);
    expect(response.body.results).toEqual([]);
  });

  it("scores deterministic search results by keywords, rating, price, and turnaround", async () => {
    setResult("service", "findMany", [{
      id: "s1", name: "Alloy tensile test", category: "Materials",
      description: "Alloy strength measurement", deliverable: "Report",
      priceIndustry: 100, turnaroundDays: 12, institutionId: "inst-1",
      institution: { id: "inst-1", name: "Lab", slug: "lab", latitude: null, longitude: null },
      instrument: null,
    }]);
    db.ratings.set("s1", { avg: 4, count: 1 });
    const response = await request(appWith("/exchange", exchangeRouter))
      .post("/exchange/ai-search").send({ requirement: "alloy tensile", maxPrice: 20, maxTurnaround: 3 });
    expect(response.status).toBe(200);
    expect(response.body.results[0].matchReasons).toContain("Above budget");
    expect(response.body.results[0].matchReasons).toContain("Slower turnaround");
  });

  it("builds category and filter facets from public services", async () => {
    setResult("service", "groupBy", [
      { category: "Materials", accreditation: "NABL", _count: { _all: 3 } },
      { category: "Mechanical", accreditation: null, _count: { _all: 2 } },
    ]);
    setResult("service", "count", 5);
    const app = appWith("/exchange", exchangeRouter);
    expect((await request(app).get("/exchange/categories")).body).toHaveLength(2);
    expect((await request(app).get("/exchange/facets")).body).toMatchObject({
      total: 5, accreditations: [{ accreditation: "NABL", count: 3 }],
    });
  });

  it("short-circuits short unified searches and serves catalog highlights", async () => {
    const app = appWith("/", searchRouter);
    const short = await request(app).get("/search?q=a");
    expect(short.body).toEqual({ q: "a", tests: [], packages: [], labs: [], experts: [], standards: [] });
    const highlights = await request(app).get("/catalog/highlights");
    expect(highlights.status).toBe(200);
    expect(highlights.body).toEqual({ tests: [], standards: [] });
  });

  it("merges public discovery results and standard matches", async () => {
    setResult("testDefinition", "findMany", [{
      id: "t1", slug: "tensile", name: "Tensile", category: "Materials",
      standardCodes: ["ISO 17025"], industry: { slug: "industry" },
    }]);
    setResult("institution", "findMany", [{
      id: "i1", slug: "lab", name: "Research Lab", city: "Pune", state: "MH",
      accreditations: ["ISO 17025"],
    }]);
    setResult("expert", "findMany", [{
      id: "e1", name: "Ada", title: "Scientist", institution: { name: "Research Lab" },
    }]);
    const response = await request(appWith("/", searchRouter)).get("/search?q=ISO");
    expect(response.status).toBe(200);
    expect(response.body.tests[0].industrySlug).toBe("industry");
    expect(response.body.labs[0].name).toBe("Research Lab");
    expect(response.body.standards).toContain("ISO 17025");
  });
});

describe("provider and event routes", () => {
  it("returns only published public facilities and handles missing facilities", async () => {
    const app = appWith("/facilities", facilitiesRouter);
    setResult("facility", "findUnique", null);
    expect((await request(app).get("/facilities/public/missing")).status).toBe(404);
    setResult("facility", "findUnique", {
      id: "f1", institution: { isPublished: true }, services: [], events: [],
    });
    const response = await request(app).get("/facilities/public/f1");
    expect(response.status).toBe(200);
    expect(response.body.events).toEqual([]);
  });

  it("returns provider onboarding counts for the authenticated institution", async () => {
    const response = await request(appWith("/", providerCatalogRouter))
      .get("/provider/setup").set("x-institution-id", "inst-1");
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ facilities: 0, services: 0, profileComplete: false, isPublished: false });
  });

  it("lists upcoming events and shapes capacity fields", async () => {
    setResult("event", "findMany", [{
      id: "e1", capacity: 2, _count: { registrations: 2 }, startAt: new Date(),
    }]);
    const response = await request(appWith("/events", eventsRouter)).get("/events?scope=all");
    expect(response.status).toBe(200);
    expect(response.body.data[0]).toMatchObject({ registeredCount: 2, spotsLeft: 0, isFull: true });
  });

  it("rejects unpublished experts and returns scoped expert lists", async () => {
    const app = appWith("/experts", expertsRouter);
    setResult("expert", "findUnique", { isActive: true, institution: { isPublished: false, onExchange: true } });
    expect((await request(app).get("/experts/public/e1")).status).toBe(404);
    const listed = await request(app).get("/experts?expertise=materials&q=ana");
    expect(listed.status).toBe(200);
    expect(listed.body.data).toEqual([]);
  });

  it("returns public service availability errors for missing services", async () => {
    const response = await request(appWith("/services", servicesRouter)).get("/services/s1/availability?days=90");
    expect(response.status).toBe(404);
  });

  it("serves enriched public service details and reviews", async () => {
    const app = appWith("/services", servicesRouter);
    setResult("service", "findUnique", {
      id: "s1", institutionId: "test-institution", instrumentId: null, isActive: true,
      name: "Tensile test", category: "Materials", priceIndustry: 100, priceAcademic: 80,
      priceInternal: 50, turnaroundDays: 5, discountPct: 0, accreditation: "NABL",
      institution: {
        id: "test-institution", name: "Lab", slug: "lab", isApproved: true,
        isPublished: true, onExchange: true, accreditations: ["ISO 17025"],
      },
      instrument: null,
    });
    const detail = await request(app).get("/services/s1");
    expect(detail.status).toBe(200);
    expect(detail.body.certifications).toEqual(["NABL", "ISO 17025"]);
    setResult("review", "findMany", [{
      id: "r1", rating: 5, comment: "Good", createdAt: new Date("2026-01-01"),
      order: { code: "ORD-1", buyer: { orgName: null } },
    }]);
    const reviews = await request(app).get("/services/s1/reviews");
    expect(reviews.body).toMatchObject({ avg: 5, count: 1, items: [{ author: "Verified buyer" }] });
  });

  it("creates institution facilities and experts through validated routes", async () => {
    setResult("facility", "create", { id: "facility-1", name: "Materials lab" });
    const facilityResponse = await request(appWith("/facilities", facilitiesRouter))
      .post("/facilities").send({ name: "Materials lab" });
    expect(facilityResponse.status).toBe(201);
    setResult("expert", "create", { id: "expert-1", name: "Ada", institutionId: "test-institution" });
    const expertResponse = await request(appWith("/experts", expertsRouter))
      .post("/experts").send({ name: "Ada", title: "Scientist" });
    expect(expertResponse.status).toBe(201);
    expect(expertResponse.body.name).toBe("Ada");
  });
});

describe("platform, settlement, analytics, and order document routes", () => {
  it("returns masked integration state and persists only encrypted secrets", async () => {
    const app = appWith("/platform", platformRouter);
    const response = await request(app).get("/platform/integrations").set("x-role", "SUPER_ADMIN");
    expect(response.status).toBe(200);
    expect(response.body).not.toHaveProperty("razorpayKeySecret");
    const saved = await request(app).patch("/platform/integrations")
      .set("x-role", "SUPER_ADMIN")
      .send({ razorpayKeySecret: "private-value", smtpPass: "mail-password" });
    expect(saved.status).toBe(200);
    expect(db.delegates.get("platformSetting.upsert")).toHaveBeenCalledWith(expect.objectContaining({
      update: expect.objectContaining({ razorpayKeySecret: "encrypted:private-value", smtpPass: "encrypted:mail-password" }),
    }));
  });

  it("lists settlements and returns institution analytics totals", async () => {
    const settlementResponse = await request(appWith("/settlements", settlementsRouter))
      .get("/settlements?status=PENDING").set("x-role", "SUPER_ADMIN");
    expect(settlementResponse.status).toBe(200);
    const analyticsResponse = await request(appWith("/analytics", analyticsRouter))
      .get("/analytics/summary").set("x-role", "INSTITUTION_ADMIN");
    expect(analyticsResponse.status).toBe(200);
    expect(analyticsResponse.body).toMatchObject({ revenue: 0, totalOrders: 0, utilizationPct: 0 });
  });

  it("rewrites referenced private document links without changing external links", () => {
    const secure = secureOrderFileUrls({
      id: "order/1",
      reportUrl: "/uploads/" + "a".repeat(32) + ".pdf",
      documents: [{ id: "doc", url: "https://example.test/public.pdf" }],
      intakeAnswers: [{ name: "file", answer: "not-an-upload" }],
    });
    expect(secure.reportUrl).toContain("/api/orders/order%2F1/files/");
    expect(secure.documents?.[0].url).toBe("https://example.test/public.pdf");
    expect(secure.intakeAnswers).toEqual([{ name: "file", answer: "not-an-upload" }]);
  });

  it("returns controlled errors for missing or unauthorized order file requests", async () => {
    setResult("serviceOrder", "findUnique", null);
    const missing: any = { params: { id: "missing", filename: "invalid" }, user: { id: "buyer", role: "INDUSTRY_BUYER" } };
    await expect(downloadOrderFile(missing, {} as any, vi.fn())).rejects.toMatchObject({ status: 404 });
    setResult("serviceOrder", "findUnique", {
      buyerId: "other-buyer", institutionId: "other-inst", reportUrl: null,
      intakeAnswers: [], documents: [],
    });
    const denied: any = { ...missing, params: { id: "order-1", filename: "invalid" } };
    await expect(downloadOrderFile(denied, {} as any, vi.fn())).rejects.toMatchObject({ status: 403 });
  });
});
