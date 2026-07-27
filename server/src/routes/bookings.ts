import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db";
import { AppError, paginate, pageResult, strParam } from "../http";
import { requireAuth, requireRole, currentUser, type AuthUser } from "../middleware/auth";

export const bookingsRouter = Router();

function isAdminRole(role: string): boolean {
  return role === "INSTITUTION_ADMIN" || role === "LAB_MANAGER" || role === "OPERATOR" || role === "SUPER_ADMIN";
}

// GET /bookings — admin roles see institution's; faculty/researcher see own
bookingsRouter.get("/", requireAuth, async (req, res) => {
  const u = currentUser(req);
  const p = paginate(req.query);
  const where: any = {};

  if (u.role === "SUPER_ADMIN") {
    // no scope
  } else if (isAdminRole(u.role)) {
    if (!u.institutionId) throw new AppError(403, "User is not associated with an institution");
    where.instrument = { facility: { institutionId: u.institutionId } };
  } else {
    where.userId = u.id;
  }

  const instrumentId = strParam(req.query, "instrumentId");
  const status = strParam(req.query, "status");
  if (instrumentId) where.instrumentId = instrumentId;
  if (status) where.status = status;

  const [data, total] = await Promise.all([
    prisma.booking.findMany({
      where,
      orderBy: { startAt: "desc" },
      skip: p.skip,
      take: p.take,
      include: {
        instrument: { select: { id: true, name: true, category: true, facilityId: true } },
        user: { select: { id: true, name: true, email: true } },
      },
    }),
    prisma.booking.count({ where }),
  ]);
  res.json(pageResult(data, total, p));
});

const createSchema = z.object({
  instrumentId: z.string().min(1),
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),
  purpose: z.string().optional(),
});

// POST /bookings — FACULTY, RESEARCHER, LAB_MANAGER; checks training + conflict
bookingsRouter.post(
  "/",
  requireAuth,
  requireRole("FACULTY", "RESEARCHER", "LAB_MANAGER"),
  async (req, res) => {
    const u = currentUser(req);
    const body = createSchema.parse(req.body);
    const startAt = new Date(body.startAt);
    const endAt = new Date(body.endAt);
    if (endAt <= startAt) throw new AppError(400, "endAt must be after startAt");

    const instrument = await prisma.instrument.findUnique({
      where: { id: body.instrumentId },
      include: { facility: true },
    });
    if (!instrument) throw new AppError(404, "Instrument not found");
    if (u.role !== "SUPER_ADMIN" && instrument.facility.institutionId !== u.institutionId) {
      throw new AppError(403, "Instrument belongs to another institution");
    }

    // Training gating
    if (instrument.trainingRequired) {
      const training = await prisma.training.findUnique({
        where: { userId_instrumentId: { userId: u.id, instrumentId: instrument.id } },
      });
      if (!training) {
        throw new AppError(403, "Training required for this instrument");
      }
    }

    // Capacity check against the shared pool: overlapping APPROVED/PENDING bookings
    // + HELD time-slot reservations must stay under the instrument's concurrency.
    const [overlapBookings, overlapReservations] = await Promise.all([
      prisma.booking.count({
        where: {
          instrumentId: instrument.id,
          status: { in: ["APPROVED", "PENDING"] },
          startAt: { lt: endAt },
          endAt: { gt: startAt },
        },
      }),
      prisma.capacityReservation.count({
        where: {
          instrumentId: instrument.id,
          status: "HELD",
          startAt: { lt: endAt },
          endAt: { gt: startAt },
        },
      }),
    ]);
    const used = overlapBookings + overlapReservations;
    if (used >= Math.max(1, instrument.concurrency)) {
      throw new AppError(409, "No remaining capacity for this time window");
    }

    const booking = await prisma.booking.create({
      data: {
        instrumentId: instrument.id,
        userId: u.id,
        startAt,
        endAt,
        purpose: body.purpose,
        status: "PENDING",
      },
    });
    // Draw from the same capacity pool as orders via a HELD reservation.
    await prisma.capacityReservation.create({
      data: {
        instrumentId: instrument.id,
        bookingId: booking.id,
        startAt,
        endAt,
        units: 1,
        status: "HELD",
      },
    });
    await prisma.auditLog.create({
      data: { userId: u.id, action: "create", entity: "Booking", entityId: booking.id },
    });
    res.status(201).json(booking);
  }
);

async function loadBookingInInstitution(id: string, u: AuthUser) {
  const booking = await prisma.booking.findUnique({
    where: { id },
    include: { instrument: { include: { facility: true } } },
  });
  if (!booking) throw new AppError(404, "Booking not found");
  if (u.role !== "SUPER_ADMIN" && booking.instrument.facility.institutionId !== u.institutionId) {
    throw new AppError(403, "Booking belongs to another institution");
  }
  return booking;
}

// POST /bookings/:id/approve — LAB_MANAGER, OPERATOR
bookingsRouter.post(
  "/:id/approve",
  requireAuth,
  requireRole("INSTITUTION_ADMIN", "LAB_MANAGER", "OPERATOR"),
  async (req, res) => {
    const u = currentUser(req);
    const booking = await loadBookingInInstitution(req.params.id, u);
    if (booking.status !== "PENDING") throw new AppError(409, `Cannot approve a ${booking.status} booking`);
    const updated = await prisma.booking.update({ where: { id: booking.id }, data: { status: "APPROVED" } });
    await prisma.auditLog.create({
      data: { userId: u.id, action: "approve", entity: "Booking", entityId: booking.id },
    });
    res.json(updated);
  }
);

// POST /bookings/:id/reject — LAB_MANAGER, OPERATOR
bookingsRouter.post(
  "/:id/reject",
  requireAuth,
  requireRole("INSTITUTION_ADMIN", "LAB_MANAGER", "OPERATOR"),
  async (req, res) => {
    const u = currentUser(req);
    const booking = await loadBookingInInstitution(req.params.id, u);
    if (booking.status !== "PENDING") throw new AppError(409, `Cannot reject a ${booking.status} booking`);
    const updated = await prisma.booking.update({ where: { id: booking.id }, data: { status: "REJECTED" } });
    await prisma.capacityReservation.updateMany({ where: { bookingId: booking.id, status: "HELD" }, data: { status: "RELEASED" } });
    await prisma.auditLog.create({
      data: { userId: u.id, action: "reject", entity: "Booking", entityId: booking.id },
    });
    res.json(updated);
  }
);

// POST /bookings/:id/cancel — owner
bookingsRouter.post("/:id/cancel", requireAuth, async (req, res) => {
  const u = currentUser(req);
  const booking = await prisma.booking.findUnique({ where: { id: req.params.id } });
  if (!booking) throw new AppError(404, "Booking not found");
  if (u.role !== "SUPER_ADMIN" && booking.userId !== u.id) {
    throw new AppError(403, "Only the owner can cancel this booking");
  }
  if (["CANCELLED", "COMPLETED", "REJECTED"].includes(booking.status)) {
    throw new AppError(409, `Cannot cancel a ${booking.status} booking`);
  }
  const updated = await prisma.booking.update({ where: { id: booking.id }, data: { status: "CANCELLED" } });
  await prisma.capacityReservation.updateMany({ where: { bookingId: booking.id, status: "HELD" }, data: { status: "RELEASED" } });
  await prisma.auditLog.create({
    data: { userId: u.id, action: "cancel", entity: "Booking", entityId: booking.id },
  });
  res.json(updated);
});
