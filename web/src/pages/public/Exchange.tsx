import ExchangeBrowser from "@/components/ExchangeBrowser";
import AiSearch from "@/components/AiSearch";

export default function Exchange() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">Research Exchange</h1>
        <p className="mt-2 text-ink-muted">
          Discover accredited instruments and testing services from institutions across the network.
        </p>
      </div>
      <AiSearch />
      <div className="mb-4 mt-2 border-t border-surface-border pt-6">
        <h2 className="text-lg font-semibold text-ink">Browse all services</h2>
      </div>
      <ExchangeBrowser />
    </div>
  );
}
