import { useEffect, useMemo, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import {
  ArrowLeft, Wallet, Clock, Activity, CheckCircle2, Cpu, FlaskConical, ClipboardList,
  Users, Star, Zap, Package, Image as ImageIcon, ExternalLink,
} from "lucide-react";
import { fetchService, fetchServiceInsights, fetchServiceReviews, updateService } from "@/lib/queries";
import { imageForCategory } from "@/lib/imagery";
import { money, dateShort } from "@/lib/format";
import { RatingStars } from "@/components/RatingStars";
import { ImageUploader } from "@/components/ImageUploader";
import { Card, CardBody, Field, Input, Select, Textarea, Button, Badge, LoadingBlock, useToast } from "@/components/ui";

type Tab = "overview" | "pricing" | "requirements" | "demand";
const TABS: { key: Tab; label: string }[] = [
  { key: "overview", label: "Overview" }, { key: "pricing", label: "Pricing & turnaround" },
  { key: "requirements", label: "Buyer requirements" }, { key: "demand", label: "Demand & reviews" },
];
const s = (v: number | null | undefined) => (v == null ? "" : String(v));

export default function AdminServiceDetail() {
  const { id } = useParams<{ id: string }>();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("overview");

  const svcQ = useQuery({ queryKey: ["service", id], queryFn: () => fetchService(id!), enabled: !!id });
  const insQ = useQuery({ queryKey: ["service-insights", id], queryFn: () => fetchServiceInsights(id!), enabled: !!id });
  const revQ = useQuery({ queryKey: ["reviews", id], queryFn: () => fetchServiceReviews(id!), enabled: !!id });

  const [f, setF] = useState<Record<string, string> | null>(null);
  const [isActive, setIsActive] = useState(true);
  const [pricingMode, setPricingMode] = useState("FIXED");
  const [images, setImages] = useState<string[]>([]);

  useEffect(() => {
    const d = svcQ.data as any;
    if (d && !f) {
      setF({
        name: d.name ?? "", description: d.description ?? "",
        priceIndustry: s(d.priceIndustry), priceAcademic: s(d.priceAcademic), priceInternal: s(d.priceInternal),
        unitLabel: d.unitLabel ?? "", setupFee: s(d.setupFee), minCharge: s(d.minCharge),
        turnaroundDays: s(d.turnaroundDays), rushDays: s(d.rushDays), rushSurchargePct: s(d.rushSurchargePct),
      });
      setIsActive(d.isActive ?? true);
      setPricingMode(d.pricingMode ?? "FIXED");
      setImages(d.images ?? []);
    }
  }, [svcQ.data, f]);

  const save = useMutation({
    mutationFn: () => updateService(id!, {
      name: f!.name, description: f!.description, pricingMode, isActive, images,
      priceIndustry: Number(f!.priceIndustry) || 0, priceAcademic: Number(f!.priceAcademic) || 0, priceInternal: Number(f!.priceInternal) || 0,
      unitLabel: f!.unitLabel || null, setupFee: Number(f!.setupFee) || 0, minCharge: Number(f!.minCharge) || 0,
      turnaroundDays: Number(f!.turnaroundDays) || 1,
      rushDays: f!.rushDays ? Number(f!.rushDays) : null,
      rushSurchargePct: f!.rushSurchargePct ? Number(f!.rushSurchargePct) : null,
    }),
    onSuccess: () => { toast.push("success", "Service saved."); qc.invalidateQueries({ queryKey: ["service", id] }); qc.invalidateQueries({ queryKey: ["admin-services"] }); },
    onError: (e: any) => toast.push("error", e?.response?.data?.message || "Could not save."),
  });

  const data = svcQ.data as any;
  const ins = insQ.data;
  const rev = revQ.data;
  const reqAgg = useMemo(() => {
    const t = ins?.fulfilledTests ?? [];
    return {
      maxSamples: t.reduce((n, x) => Math.max(n, x.samplesRequired ?? 0), 0),
      destructive: t.some((x) => x.sampleDestructive),
      returned: t.some((x) => x.sampleReturned),
      forms: Array.from(new Set(t.flatMap((x) => x.forms.filter((fm) => fm.required).map((fm) => fm.name)))),
      deliverables: Array.from(new Set(t.flatMap((x) => x.deliverables ?? []))),
    };
  }, [ins]);

  if (!data || !f) return <div className="mx-auto max-w-6xl px-4 py-8"><LoadingBlock /></div>;
  const price = data.buyerPrice ?? data.priceIndustry;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <Link to="/admin/services" className="mb-4 inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="h-4 w-4" /> Back to testing services</Link>

      <Card className="overflow-hidden">
        <div className="relative h-36 sm:h-44">
          <img src={images[0] ?? imageForCategory(data.category || "testing", 1200)} alt="" className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-r from-ink/80 via-ink/50 to-transparent" />
          <div className="absolute inset-0 flex flex-col justify-end p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-semibold text-ink">{data.category}</span>
              <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-medium text-white backdrop-blur">{pricingMode === "FIXED" ? "Fixed price" : "Quote on request"}</span>
              {!isActive && <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-medium text-white backdrop-blur">Inactive</span>}
            </div>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white">{data.name}</h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-surface-border p-4">
          <Metric icon={<Wallet className="h-4 w-4" />} label="Price" value={pricingMode === "FIXED" ? money(price, data.institution?.currency) : "Quote"} />
          <Metric icon={<Clock className="h-4 w-4" />} label="Turnaround" value={`${f.turnaroundDays} d`} />
          <Metric icon={<Activity className="h-4 w-4" />} label="Active" value={String(ins?.orders.active ?? 0)} />
          <Metric icon={<CheckCircle2 className="h-4 w-4" />} label="Completed" value={String(ins?.orders.completed ?? 0)} />
          <Metric icon={<Star className="h-4 w-4" />} label="Rating" value={data.rating?.count ? `${data.rating.avg.toFixed(1)} (${data.rating.count})` : "—"} />
          <div className="ml-auto"><Button loading={save.isPending} onClick={() => save.mutate()}>Save changes</Button></div>
        </div>
      </Card>

      <div className="mt-6 border-b border-surface-border">
        <div className="-mb-px flex flex-wrap gap-1">
          {TABS.map((t) => (
            <button key={t.key} onClick={() => setTab(t.key)} className={clsx("border-b-2 px-4 py-2.5 text-sm font-semibold transition", tab === t.key ? "border-brand-600 text-brand-700" : "border-transparent text-ink-muted hover:text-ink")}>{t.label}</button>
          ))}
        </div>
      </div>

      <div className="mt-6">
        {tab === "overview" && (
          <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
            <Card><CardBody className="space-y-3">
              <Section icon={<FlaskConical className="h-4 w-4" />} title="About this service" />
              {data.description ? <p className="whitespace-pre-line text-sm text-ink-soft">{data.description}</p> : <p className="text-sm text-ink-faint">No description.</p>}
              {data.instrument && (
                <div className="pt-1">
                  <p className="text-xs uppercase tracking-wide text-ink-faint">Equipment</p>
                  <Link to={`/instruments/${data.instrument.id}`} className="inline-flex items-center gap-1.5 font-medium text-brand-700 hover:underline"><Cpu className="h-4 w-4" /> {data.instrument.name}</Link>
                </div>
              )}
            </CardBody></Card>
            <Card><CardBody className="space-y-2">
              <Section icon={<Package className="h-4 w-4" />} title={`Fulfils tests (${ins?.fulfilledTests.length ?? 0})`} />
              {(ins?.fulfilledTests ?? []).length === 0 ? <p className="text-sm text-ink-muted">Not enrolled in any catalog test.</p> : ins!.fulfilledTests.map((t) => (
                <Link key={t.id} to={`/tests/${t.slug}`} className="flex items-center justify-between rounded-lg border border-surface-border p-2 text-sm hover:border-brand-300"><span className="font-medium text-ink">{t.name}</span><Badge tone="gray">{t.category}</Badge></Link>
              ))}
            </CardBody></Card>
            <Card className="lg:col-span-2"><CardBody className="space-y-3">
              <Section icon={<ImageIcon className="h-4 w-4" />} title="Service photos" />
              <p className="text-sm text-ink-muted">Shown on the public service page and as the banner above. The first image is the primary photo. Click <span className="font-medium text-ink">Save changes</span> after editing.</p>
              <ImageUploader images={images} onChange={setImages} label="" hint="Upload one or more photos of the setup, samples or reports. First image is primary." />
            </CardBody></Card>
          </div>
        )}

        {tab === "pricing" && (
          <Card><CardBody className="space-y-4">
            <Section icon={<Wallet className="h-4 w-4" />} title="Pricing & turnaround" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Service name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
              <Field label="Pricing mode"><Select value={pricingMode} onChange={(e) => setPricingMode(e.target.value)}><option value="FIXED">Fixed price</option><option value="QUOTE">Quote on request</option></Select></Field>
            </div>
            <Field label="Description"><Textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Industry price (₹)"><Input type="number" value={f.priceIndustry} onChange={(e) => setF({ ...f, priceIndustry: e.target.value })} /></Field>
              <Field label="Academic price (₹)"><Input type="number" value={f.priceAcademic} onChange={(e) => setF({ ...f, priceAcademic: e.target.value })} /></Field>
              <Field label="Internal price (₹)"><Input type="number" value={f.priceInternal} onChange={(e) => setF({ ...f, priceInternal: e.target.value })} /></Field>
              <Field label="Unit label"><Input value={f.unitLabel} onChange={(e) => setF({ ...f, unitLabel: e.target.value })} placeholder="per sample" /></Field>
              <Field label="Setup fee (₹)"><Input type="number" value={f.setupFee} onChange={(e) => setF({ ...f, setupFee: e.target.value })} /></Field>
              <Field label="Minimum charge (₹)"><Input type="number" value={f.minCharge} onChange={(e) => setF({ ...f, minCharge: e.target.value })} /></Field>
            </div>
            <div className="rounded-lg border border-surface-border p-4">
              <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink"><Clock className="h-4 w-4 text-brand-600" /> Turnaround tiers</p>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Standard (days)"><Input type="number" min={1} value={f.turnaroundDays} onChange={(e) => setF({ ...f, turnaroundDays: e.target.value })} /></Field>
                <Field label="Expedited (days)" hint="Leave blank for no rush option"><Input type="number" min={1} value={f.rushDays} onChange={(e) => setF({ ...f, rushDays: e.target.value })} /></Field>
                <Field label="Expedited surcharge (%)"><Input type="number" min={0} value={f.rushSurchargePct} onChange={(e) => setF({ ...f, rushSurchargePct: e.target.value })} placeholder="e.g. 40" /></Field>
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm text-ink-soft"><input type="checkbox" className="h-4 w-4 accent-brand-600" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> Service is active &amp; listed</label>
          </CardBody></Card>
        )}

        {tab === "requirements" && (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card><CardBody className="space-y-3">
              <Section icon={<ClipboardList className="h-4 w-4" />} title="What you need from the buyer" />
              <p className="text-sm text-ink-muted">Derived from the catalog tests this service fulfils, so every lab offering the same test asks buyers for the same thing. To change these, edit the catalog test.</p>
              <Fact label="Samples required" value={`${reqAgg.maxSamples}${reqAgg.destructive ? " · destructive" : ""}${reqAgg.returned ? " · returned" : ""}`} />
              <Fact label="Required intake forms" value={reqAgg.forms.length ? reqAgg.forms.join(", ") : "None"} />
              <div>
                <p className="text-xs uppercase tracking-wide text-ink-faint">Sample notes per test</p>
                {(ins?.fulfilledTests ?? []).filter((t) => t.sampleRequirements).map((t) => (
                  <p key={t.id} className="mt-1 text-sm text-ink-soft"><span className="font-medium">{t.name}:</span> {t.sampleRequirements}</p>
                ))}
                {(ins?.fulfilledTests ?? []).every((t) => !t.sampleRequirements) && <p className="mt-1 text-sm text-ink-faint">No sample notes.</p>}
              </div>
              {(ins?.fulfilledTests ?? []).length > 0 && (
                <div className="border-t border-surface-border pt-3">
                  <p className="mb-1.5 text-xs uppercase tracking-wide text-ink-faint">Edit requirements on the catalog test</p>
                  <div className="flex flex-wrap gap-1.5">
                    {ins!.fulfilledTests.map((t) => (
                      <Link key={t.id} to={`/platform/catalog/tests/${t.id}`} className="inline-flex items-center gap-1 rounded-full border border-surface-border px-2.5 py-0.5 text-xs font-medium text-brand-700 hover:border-brand-300">{t.name} <ExternalLink className="h-3 w-3" /></Link>
                    ))}
                  </div>
                </div>
              )}
            </CardBody></Card>
            <Card><CardBody className="space-y-2">
              <Section icon={<Package className="h-4 w-4" />} title="Deliverables you provide" />
              {reqAgg.deliverables.length === 0 ? <p className="text-sm text-ink-muted">Set on the catalog tests.</p> : <div className="flex flex-wrap gap-1.5">{reqAgg.deliverables.map((d) => <span key={d} className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-700">{d}</span>)}</div>}
            </CardBody></Card>
          </div>
        )}

        {tab === "demand" && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-3">
              <StatCard label="All-time orders" value={ins?.orders.total ?? 0} icon={<Activity className="h-5 w-5" />} />
              <StatCard label="Active" value={ins?.orders.active ?? 0} icon={<Clock className="h-5 w-5" />} />
              <StatCard label="Completed" value={ins?.orders.completed ?? 0} icon={<CheckCircle2 className="h-5 w-5" />} />
            </div>
            <Card><CardBody className="space-y-3">
              <Section icon={<Users className="h-4 w-4" />} title="Recent orders" />
              {(ins?.recentOrders ?? []).length === 0 ? <p className="text-sm text-ink-muted">No orders yet.</p> : (
                <div className="table-wrap"><table className="w-full text-sm">
                  <thead><tr><th className="th">Order</th><th className="th">Buyer</th><th className="th">Amount</th><th className="th">Status</th><th className="th">Date</th></tr></thead>
                  <tbody>{ins!.recentOrders.map((o) => (
                    <tr key={o.id}><td className="td font-medium">{o.code}</td><td className="td">{o.buyer.orgName || o.buyer.name}</td><td className="td whitespace-nowrap">{o.amount != null ? money(o.amount) : "—"}</td><td className="td"><Badge tone="gray">{o.status}</Badge></td><td className="td whitespace-nowrap text-ink-muted">{dateShort(o.createdAt)}</td></tr>
                  ))}</tbody>
                </table></div>
              )}
            </CardBody></Card>
            {rev && rev.count > 0 && (
              <Card><CardBody className="space-y-3">
                <Section icon={<Star className="h-4 w-4" />} title={`Reviews (${rev.count})`} />
                <div className="flex items-center gap-3"><span className="text-3xl font-bold text-ink">{rev.avg.toFixed(1)}</span><RatingStars value={rev.avg} /></div>
                <div className="space-y-2">{rev.items.slice(0, 5).map((r) => (
                  <div key={r.id} className="rounded-lg border border-surface-border p-3"><div className="flex items-center justify-between"><span className="text-sm font-medium text-ink">{r.author}</span><RatingStars value={r.rating} size={13} /></div>{r.comment && <p className="mt-1 text-sm text-ink-soft">“{r.comment}”</p>}</div>
                ))}</div>
              </CardBody></Card>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return <div className="flex items-center gap-2 rounded-lg border border-surface-border px-3 py-1.5"><span className="text-brand-600">{icon}</span><div className="leading-tight"><p className="text-sm font-bold text-ink">{value}</p><p className="text-[10px] uppercase tracking-wide text-ink-faint">{label}</p></div></div>;
}
function Section({ icon, title }: { icon: React.ReactNode; title: string }) {
  return <h2 className="section-title flex items-center gap-2"><span className="text-brand-600">{icon}</span> {title}</h2>;
}
function Fact({ label, value }: { label: string; value: string }) {
  return <div><p className="text-xs uppercase tracking-wide text-ink-faint">{label}</p><p className="text-sm text-ink-soft">{value}</p></div>;
}
function StatCard({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) {
  return <Card><CardBody className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-600">{icon}</span><div><p className="text-2xl font-bold text-ink">{value}</p><p className="text-xs text-ink-muted">{label}</p></div></CardBody></Card>;
}
