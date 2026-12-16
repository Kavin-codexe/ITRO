import { Router } from "express";
import type { Request } from "express";
import crypto from "node:crypto";
import { z } from "zod";
import { prisma } from "../db";
import { AppError } from "../http";
import { requireAuth, requireRole, currentUser } from "../middleware/auth";
import { createRazorpayOrder, verifyRazorpaySignature, razorpayConfigured } from "../lib/payments";
import { notify } from "../lib/integrations";
import { getIntegrationConfig } from "../lib/integrations";
import { fetchWithRetry } from "../lib/httpClient";

export const paymentsRouter = Router();

// Razorpay webhook reconciliation. Signature uses the raw request body.
paymentsRouter.post("/payments/razorpay/webhook", async (req, res) => {
  const config = await getIntegrationConfig();
  if (!config.razorpayWebhookSecret) {
    throw new AppError(503, "Razorpay webhook secret is not configured");
  }
  const signature = req.header("x-razorpay-signature");
  const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
  if (!signature || !rawBody) throw new AppError(400, "Invalid webhook payload");
  const expected = crypto.createHmac("sha256", config.razorpayWebhookSecret).update(rawBody).digest("hex");
  const expectedBuffer = Buffer.from(expected);
  const signatureBuffer = Buffer.from(signature);
  if (
    expectedBuffer.length !== signatureBuffer.length ||
    !crypto.timingSafeEqual(expectedBuffer, signatureBuffer)
  ) {
    throw new AppError(400, "Invalid webhook signature");
  }

  const event = JSON.parse(rawBody.toString("utf8")) as {
    event?: string;
    payload?: { payment?: { entity?: { id?: string; order_id?: string; amount?: number; currency?: string; status?: string } } };
  };
  const entity = event.payload?.payment?.entity;
  if (event.event === "payment.captured" && entity?.order_id && entity.id) {
    await prisma.$transaction(async (tx) => {
      const attempts = await tx.payment.findMany({
        where: { gatewayOrderId: entity.order_id },
        include: { invoice: true },
      });
      if (attempts.length === 0) {
        throw new AppError(404, "No payment attempts match this webhook");
      }
      const expectedAmount = attempts.reduce((sum, attempt) => sum + Math.round(attempt.invoice.total * 100), 0);
      if (
        entity.amount !== expectedAmount ||
        entity.currency !== attempts[0].currency
      ) {
        throw new AppError(400, "Webhook payment amount or currency does not match");
      }
      for (const attempt of attempts) {
        if (attempt.status === "SUCCESS" && attempt.gatewayPaymentId === entity.id) continue;
        await tx.payment.update({
          where: { id: attempt.id },
          data: {
            gatewayPaymentId: entity.id,
            currency: entity.currency ?? attempt.currency,
            rawStatus: entity.status ?? "captured",
            status: "SUCCESS",
            paidAt: new Date(),
          },
        });
        await tx.invoice.update({ where: { id: attempt.invoiceId }, data: { status: "PAID" } });
      }
    });
  }
  if (event.event === "payment.failed" && entity?.order_id && entity.id) {
    await prisma.payment.updateMany({
      where: { gatewayOrderId: entity.order_id },
      data: {
        gatewayPaymentId: entity.id,
        rawStatus: entity.status ?? "failed",
        status: "FAILED",
      },
    });
  }
  if (event.event === "payment.refunded" && entity?.order_id && entity.id) {
    await prisma.payment.updateMany({
      where: { gatewayOrderId: entity.order_id },
      data: {
        gatewayPaymentId: entity.id,
        rawStatus: entity.status ?? "refunded",
        status: "REFUNDED",
      },
    });
  }
  res.json({ received: true });
});

// GET /payments/status — is the online gateway configured? (frontend decides the flow)
paymentsRouter.get("/payments/status", async (_req, res) => {
  res.json({ razorpay: await razorpayConfigured() });
});

async function loadPayable(orderId: string, buyerId: string, role: string) {
  const parent = await prisma.order.findUnique({ where: { id: orderId }, include: { lines: { include: { invoice: true } } } });
  if (!parent) throw new AppError(404, "Order not found");
  if (role !== "SUPER_ADMIN" && parent.buyerId !== buyerId) throw new AppError(403, "Not your order");
  const payable = parent.lines.map((l) => l.invoice).filter((inv): inv is NonNullable<typeof inv> => !!inv && inv.status !== "PAID" && inv.status !== "VOID");
  const total = payable.reduce((n, inv) => n + inv.total, 0);
  return { parent, payable, total };
}

// POST /payments/razorpay/order — create a gateway order for an aggregator Order's unpaid invoices
paymentsRouter.post("/payments/razorpay/order", requireAuth, requireRole("INDUSTRY_BUYER"), async (req, res) => {
  const u = currentUser(req);
  const { orderId } = z.object({ orderId: z.string().min(1) }).parse(req.body);
  const { parent, total } = await loadPayable(orderId, u.id, u.role);
  if (total <= 0) throw new AppError(409, "Nothing to pay on this order");
  const rp = await createRazorpayOrder(Math.round(total * 100), parent.currency || "INR", parent.code);
  await prisma.$transaction(async (tx) => {
    const payable = (await tx.order.findUnique({
      where: { id: parent.id },
      include: { lines: { include: { invoice: true } } },
    }))?.lines.map((line) => line.invoice).filter((invoice): invoice is NonNullable<typeof invoice> => !!invoice && invoice.status !== "PAID" && invoice.status !== "VOID") ?? [];
    for (const invoice of payable) {
      await tx.payment.upsert({
        where: { invoiceId: invoice.id },
        update: {
          gatewayOrderId: rp.orderId,
          currency: parent.currency || "INR",
          amount: invoice.total,
          method: "razorpay",
          status: "PENDING",
          reference: rp.orderId,
        },
        create: {
          invoiceId: invoice.id,
          gatewayOrderId: rp.orderId,
          currency: parent.currency || "INR",
          amount: invoice.total,
          method: "razorpay",
          status: "PENDING",
          reference: rp.orderId,
        },
      });
    }
  });
  res.json(rp);
});

// POST /payments/razorpay/verify — verify the signature and mark invoices paid
paymentsRouter.post("/payments/razorpay/verify", requireAuth, requireRole("INDUSTRY_BUYER"), async (req, res) => {
  const u = currentUser(req);
  const b = z.object({
    orderId: z.string().min(1),
    razorpay_order_id: z.string(), razorpay_payment_id: z.string(), razorpay_signature: z.string(),
  }).parse(req.body);

  const ok = await verifyRazorpaySignature(b.razorpay_order_id, b.razorpay_payment_id, b.razorpay_signature);
  if (!ok) throw new AppError(400, "Payment verification failed");

  const { parent, payable } = await loadPayable(b.orderId, u.id, u.role);
  for (const inv of payable) {
    const attempt = await prisma.payment.findUnique({ where: { invoiceId: inv.id } });
    if (
      !attempt ||
      attempt.gatewayOrderId !== b.razorpay_order_id ||
      attempt.currency !== (parent.currency || "INR") ||
      Math.round(attempt.amount * 100) < 1
    ) {
      throw new AppError(409, "Payment attempt does not match this order");
    }
  }
  const expectedCurrency = parent.currency || "INR";
  const expectedTotalPaise = payable.reduce((sum, inv) => sum + Math.round(inv.total * 100), 0);
  const gatewayConfig = await getIntegrationConfig();
  if (!gatewayConfig.razorpayEnabled) throw new AppError(409, "Razorpay is not configured");
  if (!gatewayConfig.razorpayKeyId || !gatewayConfig.razorpayKeySecret) {
    throw new AppError(409, "Razorpay credentials are incomplete");
  }
  const captured = await fetchWithRetry(`https://api.razorpay.com/v1/payments/${b.razorpay_payment_id}`, {
    headers: {
      Authorization: "Basic " + Buffer.from(`${gatewayConfig.razorpayKeyId}:${gatewayConfig.razorpayKeySecret}`).toString("base64"),
    },
  });
  if (!captured.ok) throw new AppError(400, "Could not verify payment capture");
  const capture = await captured.json() as { status?: string; amount?: number; currency?: string; order_id?: string };
  if (
    capture.status !== "captured" ||
    capture.order_id !== b.razorpay_order_id ||
    capture.amount !== expectedTotalPaise ||
    capture.currency !== expectedCurrency
  ) {
    throw new AppError(400, "Payment capture amount, currency, or order does not match");
  }

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    for (const inv of payable) {
      const existing = await tx.payment.findUnique({ where: { invoiceId: inv.id } });
      if (existing?.gatewayPaymentId === b.razorpay_payment_id && existing.status === "SUCCESS") continue;
      await tx.payment.update({
        where: { invoiceId: inv.id },
        data: {
          gatewayPaymentId: b.razorpay_payment_id,
          gatewayOrderId: b.razorpay_order_id,
          currency: expectedCurrency,
          amount: inv.total,
          method: "razorpay",
          reference: b.razorpay_payment_id,
          status: "SUCCESS",
          rawStatus: "captured",
          paidAt: now,
        },
      });
      await tx.invoice.update({ where: { id: inv.id }, data: { status: "PAID" } });
      await tx.orderEvent.create({ data: { orderId: inv.orderId, type: "note", message: `Invoice ${inv.number} paid via Razorpay`, actor: u.id } });
    }
  });
  await prisma.auditLog.create({ data: { userId: u.id, action: "pay-razorpay", entity: "Order", entityId: parent.id, meta: { payment: b.razorpay_payment_id } } });

  const buyer = await prisma.user.findUnique({ where: { id: u.id }, select: { email: true, phone: true, name: true } });
  await notify({
    email: buyer?.email, phone: buyer?.phone,
    subject: `Payment received — ${parent.code}`,
    message: `Hi ${buyer?.name ?? "there"}, we've received your payment for order ${parent.code}. Your testing is now confirmed. — ITRO`,
  });
  res.json({ ok: true });
});
