import { Link } from "react-router-dom";
import { Package, UserCog, ArrowRight } from "lucide-react";
import ExchangeBrowser from "@/components/ExchangeBrowser";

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
      <ExchangeBrowser />
    </div>
  );
}
