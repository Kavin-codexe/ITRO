import { useNavigate, Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ShoppingCart, Trash2, Minus, Plus, Building2, Store } from "lucide-react";
import { fetchCart, updateCartItem, removeCartItem, checkoutCart } from "@/lib/queries";
import type { Order, ServiceOrder } from "@/lib/types";
import { money } from "@/lib/format";
import {
  PageHeader, Card, CardBody, Button, LoadingBlock, ErrorState, EmptyState, useToast,
} from "@/components/ui";

export default function BuyerCart() {
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();

  const { data: cart, isLoading, isError, error } = useQuery({
    queryKey: ["cart"],
    queryFn: fetchCart,
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["cart"] });
  };

  const setQty = useMutation({
    mutationFn: ({ lineId, quantity }: { lineId: string; quantity: number }) => updateCartItem(lineId, quantity),
    onSuccess: () => invalidate(),
    onError: (e: any) => toast.push("error", e?.response?.data?.message || "Could not update quantity."),
  });

  const remove = useMutation({
    mutationFn: (lineId: string) => removeCartItem(lineId),
    onSuccess: () => { toast.push("success", "Item removed."); invalidate(); },
    onError: (e: any) => toast.push("error", e?.response?.data?.message || "Could not remove item."),
  });

  const checkout = useMutation({
    mutationFn: () => checkoutCart(),
    onSuccess: (order: Order) => {
      toast.push("success", "Order placed.");
      qc.invalidateQueries({ queryKey: ["cart"] });
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: ["invoices"] });
      navigate(`/app/orders/${order.id}`);
    },
    onError: (e: any) => toast.push("error", e?.response?.data?.message || "Could not check out."),
  });

  if (isLoading) return <LoadingBlock />;
  if (isError) return <ErrorState error={error} />;

  const lines = cart?.lines ?? [];
  const currency = cart?.currency || "INR";

  if (lines.length === 0) {
    return (
      <div>
        <PageHeader title="Cart" subtitle="Build one order across multiple providers." />
        <Card>
          <CardBody>
            <EmptyState
              icon={<ShoppingCart className="h-6 w-6" />}
              title="Your cart is empty"
              description="Browse the exchange and add services to your order."
              action={<Link to="/app/exchange" className="btn-primary btn-sm"><Store className="h-4 w-4" /> Browse exchange</Link>}
            />
          </CardBody>
        </Card>
      </div>
    );
  }

  // Group lines by provider institution.
  const groups = new Map<string, { name: string; lines: ServiceOrder[] }>();
  for (const l of lines) {
    const key = l.institutionId;
    const name = l.institution?.name ?? "Provider";
    if (!groups.has(key)) groups.set(key, { name, lines: [] });
    groups.get(key)!.lines.push(l);
  }

  // Compute live totals from lines (fee-inclusive buyerAmount for FIXED; quotes excluded).
  const subtotal = lines.reduce((s, l) => s + (l.buyerAmount ?? 0), 0);
  const platformFee = lines.reduce((s, l) => s + (l.platformFeeAmount ?? 0), 0);
  const quoteCount = lines.filter((l) => (l.service?.pricingMode ?? "QUOTE") === "QUOTE" || l.buyerAmount == null).length;

  return (
    <div>
      <PageHeader
        title="Cart"
        subtitle="Build one order across multiple providers."
        actions={<Link to="/app/exchange" className="btn-secondary"><Store className="h-4 w-4" /> Add more</Link>}
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          {[...groups.entries()].map(([id, group]) => (
            <Card key={id}>
              <div className="flex items-center gap-2 border-b border-surface-border px-5 py-3">
                <Building2 className="h-4 w-4 text-ink-faint" />
                <span className="font-semibold text-ink">{group.name}</span>
                <span className="text-xs text-ink-muted">· {group.lines.length} item{group.lines.length === 1 ? "" : "s"}</span>
              </div>
              <div className="divide-y divide-surface-border">
                {group.lines.map((l) => {
                  const isFixed = (l.service?.pricingMode ?? "QUOTE") === "FIXED" && l.buyerAmount != null;
                  return (
                    <div key={l.id} className="flex items-start justify-between gap-4 px-5 py-4">
                      <div className="min-w-0">
                        <p className="font-medium text-ink">{l.service?.name ?? "Service"}</p>
                        <p className="text-xs text-ink-muted">{l.service?.category}</p>
                        <div className="mt-2 inline-flex items-center gap-1 rounded-lg border border-surface-border">
                          <button
                            className="px-2 py-1 text-ink-muted hover:text-ink disabled:opacity-40"
                            disabled={l.quantity <= 1 || setQty.isPending}
                            onClick={() => setQty.mutate({ lineId: l.id, quantity: l.quantity - 1 })}
                            aria-label="Decrease quantity"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-8 px-1 text-center text-sm font-medium text-ink">{l.quantity}</span>
                          <button
                            className="px-2 py-1 text-ink-muted hover:text-ink disabled:opacity-40"
                            disabled={setQty.isPending}
                            onClick={() => setQty.mutate({ lineId: l.id, quantity: l.quantity + 1 })}
                            aria-label="Increase quantity"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        {isFixed ? (
                          <p className="font-semibold text-ink">{money(l.buyerAmount, currency)}</p>
                        ) : (
                          <span className="badge-info">Quote on request</span>
                        )}
                        <button
                          className="text-ink-faint hover:text-danger"
                          onClick={() => remove.mutate(l.id)}
                          aria-label="Remove item"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          ))}
        </div>

        {/* Summary */}
        <div className="lg:sticky lg:top-24 lg:self-start">
          <Card>
            <CardBody>
              <h2 className="section-title mb-3">Order summary</h2>
              <div className="space-y-2 text-sm">
                <Row label="Subtotal" value={money(subtotal, currency)} />
                <Row label="Platform fee (incl.)" value={money(platformFee, currency)} />
                <Row label="Tax" value="At checkout" muted />
                <div className="border-t border-surface-border pt-2">
                  <Row label="Priced total" value={money(subtotal, currency)} strong />
                </div>
                {quoteCount > 0 && (
                  <p className="text-xs text-ink-muted">
                    {quoteCount} quote {quoteCount === 1 ? "line" : "lines"} will be sent as RFQs (priced by the provider).
                  </p>
                )}
              </div>
              <Button
                className="mt-4 w-full"
                loading={checkout.isPending}
                onClick={() => checkout.mutate()}
              >
                Checkout
              </Button>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, strong, muted }: { label: string; value: React.ReactNode; strong?: boolean; muted?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-ink-muted">{label}</span>
      <span className={strong ? "font-semibold text-ink" : muted ? "text-ink-faint" : "text-ink-soft"}>{value}</span>
    </div>
  );
}
