import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db";
import { AppError } from "../http";
import { requireAuth, requireRole, currentUser } from "../middleware/auth";
import { generateOrderCode, generateBasketCode } from "../lib/tokens";
import { resolveFee, computeBreakdown } from "../lib/pricing";
import { reserveForOrder } from "../lib/scheduling";
import { quotePackage, type Strategy } from "../lib/routing";

export const cartRouter = Router();

const lineInclude = {
  service: { include: { institution: true } },
  institution: true,
};

const cartInclude = {
  lines: {
    orderBy: { createdAt: "asc" as const },
    include: lineInclude,
  },
  samples: { orderBy: { createdAt: "asc" as const } },
};

/** Find the buyer's OPEN parent Order (the cart), if any. */
async function findOpenCart(buyerId: string) {
  return prisma.order.findFirst({
    where: { buyerId, status: "OPEN" },
    include: cartInclude,
  });
}

/**
 * Config-driven sample requirements for a cart: maps each line's Service to its
 * linked TestDefinition (via TestProvider) and reads the provider-configured
 * sample rules. Falls back to 1 generic sample for non-test services.
 */
async function cartSampleRequirements(cart: NonNullable<Awaited<ReturnType<typeof findOpenCart>>>) {
  const serviceIds = [...new Set(cart.lines.map((l) => l.serviceId))];
  const links = serviceIds.length
    ? await prisma.testProvider.findMany({ where: { serviceId: { in: serviceIds } }, include: { test: true } })
    : [];
  const testByService = new Map<string, (typeof links)[number]["test"]>();
  for (const lk of links) if (!testByService.has(lk.serviceId)) testByService.set(lk.serviceId, lk.test);

  const items = cart.lines.map((l) => {
    const t = testByService.get(l.serviceId);
    return {
      lineId: l.id,
      service: l.service.name,
      provider: l.institution.name,
      samplesRequired: t?.samplesRequired ?? 1,
      sampleSpec: t?.sampleRequirements ?? l.sampleDetails ?? null,
      destructive: t?.sampleDestructive ?? false,
      returned: t?.sampleReturned ?? false,
      deliverables: t?.deliverables ?? [],
    };
  });
  const totalSamples = items.reduce((n, i) => n + (i.samplesRequired || 0), 0);
  return { items, totalSamples };
}

// Every cart endpoint is buyer-scoped (applied per-route: this router is mounted at "/").
const buyerOnly = [requireAuth, requireRole("INDUSTRY_BUYER")] as const;

// GET /cart — the buyer's OPEN order + its lines (or an empty shell)
cartRouter.get("/cart", ...buyerOnly, async (req, res) => {
  const u = currentUser(req);
  const cart = await findOpenCart(u.id);
  res.json(cart ?? { id: null, code: null, status: "OPEN", lines: [], subtotal: 0, platformFee: 0, taxAmount: 0, total: 0, currency: "INR" });
});

// GET /cart/requirements — what samples/deliverables the current cart needs
cartRouter.get("/cart/requirements", ...buyerOnly, async (req, res) => {
  const u = currentUser(req);
  const cart = await findOpenCart(u.id);
  if (!cart || cart.lines.length === 0) return res.json({ items: [], totalSamples: 0 });
  res.json(await cartSampleRequirements(cart));
});

const addSchema = z.object({
  serviceId: z.string().min(1),
  quantity: z.number().int().positive().optional(),
  expedited: z.boolean().optional(),
  sampleDetails: z.string().optional(),
  requirements: z.string().optional(),
});

// POST /cart/items — add a service as a line (create the OPEN order if needed)
cartRouter.post("/cart/items", ...buyerOnly, async (req, res) => {
  const u = currentUser(req);
  const body = addSchema.parse(req.body);

  const service = await prisma.service.findUnique({
    where: { id: body.serviceId },
    include: { institution: true },
  });
  if (!service) throw new AppError(404, "Service not found");
  if (!service.isActive) throw new AppError(400, "Service is not available");

  const quantity = body.quantity ?? 1;
  // Expedited tier: only when the buyer opted in and the service offers a rush option.
  const expedited = !!body.expedited && service.rushDays != null && service.rushSurchargePct != null;
  const rushFactor = expedited ? 1 + (service.rushSurchargePct as number) / 100 : 1;

  // Ensure an OPEN cart exists.
  let cart = await prisma.order.findFirst({ where: { buyerId: u.id, status: "OPEN" } });
  if (!cart) {
    cart = await prisma.order.create({
      data: {
        code: await generateBasketCode(),
        buyerId: u.id,
        status: "OPEN",
        currency: service.institution.currency,
      },
    });
  }

  // Compute line breakdown for FIXED services; leave null for QUOTE.
  let providerAmount: number | null = null;
  let platformFeeAmount: number | null = null;
  let buyerAmount: number | null = null;
  if (service.pricingMode === "FIXED") {
    const fee = await resolveFee(service.institution);
    const bd = computeBreakdown(service.priceIndustry * quantity * rushFactor, fee);
    providerAmount = bd.providerAmount;
    platformFeeAmount = bd.platformFeeAmount;
    buyerAmount = bd.buyerAmount;
  }

  const line = await prisma.serviceOrder.create({
    data: {
      code: await generateOrderCode(),
      orderId: cart.id,
      serviceId: service.id,
      institutionId: service.institutionId,
      buyerId: u.id,
      status: "DRAFT",
      tier: "INDUSTRY",
      quantity,
      expedited,
      sampleDetails: body.sampleDetails,
      requirements: body.requirements,
      providerAmount,
      platformFeeAmount,
      buyerAmount,
    },
    include: lineInclude,
  });

  await prisma.auditLog.create({
    data: { userId: u.id, action: "cart-add", entity: "ServiceOrder", entityId: line.id },
  });

  const full = await findOpenCart(u.id);
  res.status(201).json(full);
});

const addPackageSchema = z.object({
  packageSlug: z.string().min(1),
  strategy: z.string().optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
});

// POST /cart/package — route a package with the chosen strategy and add one line per test
// (each test → its recommended provider). DYNAMIC packages apply the bundle discount to FIXED lines.
cartRouter.post("/cart/package", ...buyerOnly, async (req, res) => {
  const u = currentUser(req);
  const body = addPackageSchema.parse(req.body);

  const quote = await quotePackage(body.packageSlug, {
    strategy: body.strategy as Strategy | undefined,
    lat: body.lat,
    lng: body.lng,
  });
  if (!quote) throw new AppError(404, "Package not found");
  const chosen = quote.items.map((i) => i.recommended).filter((r): r is NonNullable<typeof r> => !!r);
  if (chosen.length === 0) throw new AppError(400, "No available providers for this package");

  const pkg = await prisma.testPackage.findUnique({ where: { slug: body.packageSlug }, select: { name: true } });
  const discountFactor = quote.pricingMode === "DYNAMIC" ? 1 - quote.discountPct / 100 : 1;

  let cart = await prisma.order.findFirst({ where: { buyerId: u.id, status: "OPEN" } });
  if (!cart) {
    cart = await prisma.order.create({
      data: { code: await generateBasketCode(), buyerId: u.id, status: "OPEN", currency: quote.currency },
    });
  }

  for (const r of chosen) {
    const service = await prisma.service.findUnique({ where: { id: r.serviceId }, include: { institution: true } });
    if (!service || !service.isActive) continue;

    let providerAmount: number | null = null;
    let platformFeeAmount: number | null = null;
    let buyerAmount: number | null = null;
    if (service.pricingMode === "FIXED") {
      const fee = await resolveFee(service.institution);
      const bd = computeBreakdown(service.priceIndustry * discountFactor, fee);
      providerAmount = bd.providerAmount;
      platformFeeAmount = bd.platformFeeAmount;
      buyerAmount = bd.buyerAmount;
    }

    await prisma.serviceOrder.create({
      data: {
        code: await generateOrderCode(),
        orderId: cart.id,
        serviceId: service.id,
        institutionId: service.institutionId,
        buyerId: u.id,
        status: "DRAFT",
        tier: "INDUSTRY",
        quantity: 1,
        requirements: `Part of package: ${pkg?.name ?? body.packageSlug}`,
        providerAmount,
        platformFeeAmount,
        buyerAmount,
      },
    });
  }

  await prisma.auditLog.create({
    data: { userId: u.id, action: "cart-add-package", entity: "TestPackage", entityId: body.packageSlug, meta: { lines: chosen.length } },
  });

  const full = await findOpenCart(u.id);
  res.status(201).json(full);
});

const qtySchema = z.object({ quantity: z.number().int().positive() });

// PATCH /cart/items/:lineId — change quantity (recomputes FIXED breakdown)
cartRouter.patch("/cart/items/:lineId", ...buyerOnly, async (req, res) => {
  const u = currentUser(req);
  const body = qtySchema.parse(req.body);

  const line = await prisma.serviceOrder.findUnique({
    where: { id: req.params.lineId },
    include: { service: { include: { institution: true } }, order: true },
  });
  if (!line || !line.order) throw new AppError(404, "Cart item not found");
  if (line.buyerId !== u.id) throw new AppError(403, "Not your cart item");
  if (line.order.status !== "OPEN") throw new AppError(409, "Cart already checked out");

  const data: Record<string, unknown> = { quantity: body.quantity };
  if (line.service.pricingMode === "FIXED") {
    const fee = await resolveFee(line.service.institution);
    const rushFactor = line.expedited && line.service.rushSurchargePct != null ? 1 + line.service.rushSurchargePct / 100 : 1;
    const bd = computeBreakdown(line.service.priceIndustry * body.quantity * rushFactor, fee);
    data.providerAmount = bd.providerAmount;
    data.platformFeeAmount = bd.platformFeeAmount;
    data.buyerAmount = bd.buyerAmount;
  }
  await prisma.serviceOrder.update({ where: { id: line.id }, data });

  const full = await findOpenCart(u.id);
  res.json(full);
});

// DELETE /cart/items/:lineId — remove a line
cartRouter.delete("/cart/items/:lineId", ...buyerOnly, async (req, res) => {
  const u = currentUser(req);
  const line = await prisma.serviceOrder.findUnique({
    where: { id: req.params.lineId },
    include: { order: true },
  });
  if (!line || !line.order) throw new AppError(404, "Cart item not found");
  if (line.buyerId !== u.id) throw new AppError(403, "Not your cart item");
  if (line.order.status !== "OPEN") throw new AppError(409, "Cart already checked out");

  await prisma.serviceOrder.delete({ where: { id: line.id } });

  const full = await findOpenCart(u.id);
  res.json(full ?? { id: null, code: null, status: "OPEN", lines: [], subtotal: 0, platformFee: 0, taxAmount: 0, total: 0, currency: "INR" });
});

const checkoutSchema = z.object({
  samples: z.array(z.object({
    label: z.string().min(1),
    description: z.string().optional(),
    quantity: z.number().int().positive().optional(),
    condition: z.string().optional(),
  })).optional(),
  shippingNote: z.string().optional(),
});

// POST /cart/checkout — finalize the OPEN order into a placed Order
cartRouter.post("/cart/checkout", ...buyerOnly, async (req, res) => {
  const u = currentUser(req);
  const body = checkoutSchema.parse(req.body ?? {});
  const cart = await findOpenCart(u.id);
  if (!cart || cart.lines.length === 0) throw new AppError(400, "Cart is empty");

  const committedLineIds: string[] = [];
  const result = await prisma.$transaction(async (tx) => {
    let subtotal = 0;
    let platformFee = 0;
    let taxAmount = 0;

    // Allocate invoice numbers uniquely within the transaction (multiple FIXED lines).
    const year = new Date().getFullYear();
    const invPrefix = `INV-${year}-`;
    let invSeq = await tx.invoice.count({ where: { number: { startsWith: invPrefix } } });

    for (const line of cart.lines) {
      const inst = line.institution;
      if (line.service.pricingMode === "FIXED" && line.buyerAmount != null) {
        // FIXED line: create Invoice + Settlement, move to SAMPLE_AWAITED (invoice issued, awaiting sample).
        const lineSubtotal = line.buyerAmount;
        const lineTax = Math.round(lineSubtotal * inst.taxRate);
        const lineTotal = lineSubtotal + lineTax;
        subtotal += lineSubtotal;
        platformFee += line.platformFeeAmount ?? 0;
        taxAmount += lineTax;

        invSeq += 1;
        const invoiceNumber = `${invPrefix}${String(invSeq).padStart(4, "0")}`;
        await tx.invoice.create({
          data: {
            number: invoiceNumber,
            orderId: line.id,
            institutionId: line.institutionId,
            subtotal: lineSubtotal,
            taxRate: inst.taxRate,
            taxAmount: lineTax,
            total: lineTotal,
            currency: inst.currency,
            status: "ISSUED",
          },
        });
        await tx.settlement.create({
          data: {
            orderId: line.id,
            grossAmount: lineTotal,
            takeRate: lineSubtotal > 0 ? (line.platformFeeAmount ?? 0) / lineSubtotal : 0,
            platformFee: line.platformFeeAmount ?? 0,
            netToProvider: line.providerAmount ?? 0,
            status: "PENDING",
          },
        });
        await tx.serviceOrder.update({
          where: { id: line.id },
          data: { status: "SAMPLE_AWAITED", quotedPrice: line.buyerAmount },
        });
        await tx.orderEvent.create({
          data: { orderId: line.id, type: "status", message: "Order placed (fixed price); invoice issued", actor: u.id },
        });
        committedLineIds.push(line.id);
      } else {
        // QUOTE line: becomes an RFQ awaiting the provider's quote.
        await tx.serviceOrder.update({
          where: { id: line.id },
          data: { status: "QUOTE_REQUESTED" },
        });
        await tx.orderEvent.create({
          data: { orderId: line.id, type: "status", message: "Quote requested", actor: u.id },
        });
      }
    }

    // Persist the buyer's declared samples (structured, config-driven at the UI).
    if (body.samples && body.samples.length > 0) {
      await tx.orderSample.createMany({
        data: body.samples.map((s) => ({
          orderId: cart.id,
          label: s.label,
          description: s.description ?? null,
          quantity: s.quantity ?? 1,
          condition: s.condition ?? null,
        })),
      });
    }

    const total = subtotal + taxAmount;
    const placed = await tx.order.update({
      where: { id: cart.id },
      data: { status: "PLACED", subtotal, platformFee, taxAmount, total, shippingNote: body.shippingNote ?? null },
      include: cartInclude,
    });
    return placed;
  });

  // FIXED lines are now committed → consume instrument capacity for each.
  for (const lineId of committedLineIds) {
    await reserveForOrder(lineId);
  }

  await prisma.auditLog.create({
    data: { userId: u.id, action: "checkout", entity: "Order", entityId: cart.id, meta: { lines: cart.lines.length } },
  });
  res.json(result);
});
