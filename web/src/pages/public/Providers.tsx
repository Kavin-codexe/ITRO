import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Building2, MapPin, ShieldCheck, ArrowRight, Microscope } from "lucide-react";
import { fetchInstitutions } from "@/lib/queries";
import { Card, LoadingBlock, ErrorState, EmptyState } from "@/components/ui";

const TYPE_LABEL: Record<string, string> = {
  UNIVERSITY: "University",
  ENGINEERING_COLLEGE: "Engineering College",
  MEDICAL_COLLEGE: "Medical College",
  NATIONAL_LAB: "National Laboratory",
  PRIVATE_RND: "Private R&D",
  INCUBATOR: "Incubator",
  INDUSTRY: "Industry",
};

export default function Providers() {
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["providers"],
    queryFn: fetchInstitutions,
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-8 max-w-2xl">
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">Providers</h1>
        <p className="mt-2 text-ink-muted">
          Accredited research institutions, national labs and R&amp;D centres on the network. Browse a
          provider to see its facilities, instruments and services.
        </p>
      </div>

      {isLoading ? (
        <LoadingBlock />
      ) : isError ? (
        <ErrorState error={error} />
      ) : !data || data.length === 0 ? (
        <Card><EmptyState title="No providers yet" description="Providers will appear here once onboarded." /></Card>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((inst) => (
            <Link key={inst.id} to={`/institutions/${inst.slug}`}
              className="group card p-6 transition hover:border-brand-300 hover:shadow-pop">
              <div className="flex items-start justify-between">
                <span className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl bg-brand-50 text-brand-600 ring-1 ring-inset ring-brand-100">
                  {inst.logoUrl
                    ? <img src={inst.logoUrl} alt={inst.name} className="h-full w-full object-contain" />
                    : <Building2 className="h-6 w-6" strokeWidth={1.5} />}
                </span>
                <span className="badge-gray">{TYPE_LABEL[inst.type] ?? inst.type}</span>
              </div>
              <h3 className="mt-4 font-semibold text-ink group-hover:text-brand-700">{inst.name}</h3>
              {(inst.city || inst.state) && (
                <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-ink-muted">
                  <MapPin className="h-3.5 w-3.5" /> {[inst.city, inst.state].filter(Boolean).join(", ")}
                </p>
              )}
              {inst.accreditations?.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {inst.accreditations.map((a) => (
                    <span key={a} className="inline-flex items-center gap-1 rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-ink-soft">
                      <ShieldCheck className="h-3 w-3 text-brand-600" /> {a}
                    </span>
                  ))}
                </div>
              )}
              <div className="mt-4 flex items-center justify-between border-t border-surface-border pt-3 text-sm">
                <span className="inline-flex items-center gap-1.5 text-ink-muted">
                  <Microscope className="h-4 w-4" strokeWidth={1.5} />
                  {inst._count?.services != null ? `${inst._count.services} services` : "View facilities"}
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-brand-700">
                  View <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
