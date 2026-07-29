import { Link, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Package, UserCog, ArrowRight, Boxes, TrendingDown, ShoppingCart, Building2 } from "lucide-react";
import ExchangeBrowser from "@/components/ExchangeBrowser";
import { fetchBrowseBundles, addBundleToCart } from "@/lib/bundles";
import { useAuth } from "@/lib/auth";
import { money } from "@/lib/format";
import { Button, Badge, useToast } from "@/components/ui";

function ExchangeBundles() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const { data: bundles } = useQuery({ queryKey: ["browse-bundles"], queryFn: () => fetchBrowseBundles() });
  const add = useMutation({
    mutationFn: (slug: string) => addBundleToCart(slug),
    onSuccess: () => { toast.push("success", "Bundle added to cart."); qc.invalidateQueries({ queryKey: ["cart"] }); navigate("/app/cart"); },
    onError: (e: any) => toast.push("error", e?.response?.data?.message || "Could not add bundle."),
  });
  if (!bundles || bundles.length === 0) return null;

  const onAdd = (slug: string) => user ? add.mutate(slug) : navigate("/login", { state: { from: "/exchange" } });

  return (
    <div className="mb-8">
      <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-ink"><Boxes className="h-5 w-5 text-brand-600" /> Bundles &amp; packages</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {bundles.slice(0, 6).map((b) => (
          <div key={b.id} className="rounded-xl border border-brand-200 bg-brand-50/40 p-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {b.industry && <Badge tone="gray">{b.industry.title}</Badge>}
              <Badge tone="brand"><TrendingDown className="mr-1 inline h-3 w-3" />{b.discountPct}% off</Badge>
            </div>
            <p className="mt-2 font-semibold text-ink">{b.name}</p>
            <Link to={`/institutions/${b.institution?.slug}`} className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-brand-700"><Building2 className="h-3 w-3" /> {b.institution?.name}</Link>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-lg font-bold text-ink">{money(b.quote.bundlePrice, b.institution?.currency)}</span>
              {b.quote.savings > 0 && <span className="text-xs text-ink-faint line-through">{money(b.quote.gross, b.institution?.currency)}</span>}
              <span className="text-xs text-ink-faint">· {b.quote.items.length} tests</span>
            </div>
            <Button className="mt-3 w-full btn-sm" loading={add.isPending && add.variables === b.slug} onClick={() => onAdd(b.slug)}>
              <ShoppingCart className="h-3.5 w-3.5" /> Add bundle to cart
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Exchange() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">Find testing &amp; analysis services</h1>
        <p className="mt-2 max-w-2xl text-ink-muted">
          Search accredited Indian labs by test, capability or standard. Compare price, turnaround and
          rating, then add to your order and ship your sample.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link to="/packages" className="inline-flex items-center gap-1.5 rounded-full border border-surface-border bg-white px-3 py-1.5 text-sm font-medium text-ink-soft transition hover:border-brand-300 hover:text-brand-700">
            <Package className="h-4 w-4 text-brand-600" /> Certification packages <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <Link to="/experts" className="inline-flex items-center gap-1.5 rounded-full border border-surface-border bg-white px-3 py-1.5 text-sm font-medium text-ink-soft transition hover:border-brand-300 hover:text-brand-700">
            <UserCog className="h-4 w-4 text-brand-600" /> Experts &amp; skilled resources <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
      <ExchangeBundles />
      <ExchangeBrowser />
    </div>
  );
}
