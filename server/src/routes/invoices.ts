import { Router } from "express";
import { prisma } from "../db";
import { AppError, paginate, pageResult, strParam } from "../http";
import { requireAuth, currentUser, type AuthUser } from "../middleware/auth";
import { isProviderRole } from "../lib/tenant";

export const invoicesRouter = Router();

async function loadInvoiceForActor(id: string, u: AuthUser) {
  const invoice = await prisma.invoice.findUnique({
    where: { id },
    include: { order: true, payment: true, institution: { select: { id: true, name: true, slug: true } } },
  });
  if (!invoice) throw new AppError(404, "Invoice not found");
  const isBuyer = invoice.order.buyerId === u.id;
  const isInstitution = isProviderRole(u.role) && invoice.institutionId === u.institutionId;
  if (u.role !== "SUPER_ADMIN" && !isBuyer && !isInstitution) {
    throw new AppError(403, "Cannot access this invoice");
  }
  return { invoice, isBuyer };
}

// GET /invoices — buyer(own) / admin(institution)
invoicesRouter.get("/", requireAuth, async (req, res) => {
  const u = currentUser(req);
  const p = paginate(req.query);
  const where: any = {};
  if (u.role === "SUPER_ADMIN") {
    // no scope
  } else if (u.role === "INDUSTRY_BUYER") {
    where.order = { buyerId: u.id };
  } else if (isProviderRole(u.role)) {
    if (!u.institutionId) throw new AppError(403, "User is not associated with an institution");
    where.institutionId = u.institutionId;
  } else {
    throw new AppError(403, "Insufficient permissions");
  }
  const status = strParam(req.query, "status");
  if (status) where.status = status;
  if (p.q) where.number = { contains: p.q, mode: "insensitive" };

  const [data, total] = await Promise.all([
    prisma.invoice.findMany({
      where,
      orderBy: { issuedAt: "desc" },
      skip: p.skip,
      take: p.take,
      include: {
        payment: true,
        order: { select: { id: true, code: true, buyerId: true } },
        institution: { select: { id: true, name: true, slug: true } },
      },
    }),
    prisma.invoice.count({ where }),
  ]);
  res.json(pageResult(data, total, p));
});

// GET /invoices/:id — owner (+order, +payment)
invoicesRouter.get("/:id", requireAuth, async (req, res) => {
  const u = currentUser(req);
  const { invoice } = await loadInvoiceForActor(req.params.id, u);
  res.json(invoice);
});

// Payment is provider-gateway/administrator controlled; this endpoint never marks an invoice paid.
invoicesRouter.post("/:id/pay", requireAuth, async (req, res) => {
  throw new AppError(410, "Direct invoice payment is disabled. Use the secure Razorpay or offline payment flow.");
});
