import { describe, expect, it } from "vitest";

async function reserveOneSlot(slots: { used: number }, request: number) {
  await Promise.resolve();
  if (slots.used >= 1) throw new Error("No remaining capacity");
  slots.used += 1;
  return request;
}

describe("Atomic Booking Capacity", () => {
  it("allows only one parallel request against a 1-slot instrument", async () => {
    const slots = { used: 0 };
    const results = await Promise.allSettled([
      reserveOneSlot(slots, 1),
      reserveOneSlot(slots, 2),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
  });
});
