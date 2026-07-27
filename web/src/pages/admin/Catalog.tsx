import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, X, FlaskConical, ShieldCheck, Clock, CheckCircle2, XCircle, Hourglass } from "lucide-react";
import {
  fetchProviderCatalog, enrollService, unenrollService, offerTest, submitTestRequest, fetchMyTestRequests,
  type ProviderCatalog, type ProvTest, type TestRequestInput,
} from "@/lib/providerCatalog";
import { money } from "@/lib/format";
import {
  PageHeader, Card, CardBody, Button, Field, Input, Textarea, Select, Badge,
  Modal, LoadingBlock, ErrorState, EmptyState, useToast,
} from "@/components/ui";

// -------- Enroll control for one test --------
function EnrollRow({ test, cat }: { test: ProvTest; cat: ProviderCatalog }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [sel, setSel] = useState("");
  const [showOffer, setShowOffer] = useState(false);
  const [o, setO] = useState({ name: "", price: "", pricingMode: "FIXED", turnaroundDays: "7", instrumentId: "" });
  const enrolledIds = cat.enrollments.filter((e) => e.testId === test.id).map((e) => e.serviceId);
  const enrolled = cat.myServices.filter((s) => enrolledIds.includes(s.id));
  const available = cat.myServices.filter((s) => !enrolledIds.includes(s.id));
  const invalidate = () => qc.invalidateQueries({ queryKey: ["provider-catalog"] });

  const enroll = useMutation({
    mutationFn: (serviceId: string) => enrollService(test.id, serviceId),
    onSuccess: () => { toast.push("success", "Enrolled existing service."); setSel(""); invalidate(); },
    onError: (e: any) => toast.push("error", e?.response?.data?.message || "Could not enroll."),
  });
  const remove = useMutation({
    mutationFn: (serviceId: string) => unenrollService(test.id, serviceId),
    onSuccess: () => { toast.push("success", "Withdrawn."); invalidate(); },
    onError: (e: any) => toast.push("error", e?.response?.data?.message || "Could not withdraw."),
  });
  const offer = useMutation({
    mutationFn: () => offerTest(test.id, {
      name: o.name.trim() || undefined,
      priceIndustry: Number(o.price) || 0,
      pricingMode: o.pricingMode as "FIXED" | "QUOTE",
      turnaroundDays: Number(o.turnaroundDays) || 7,
      instrumentId: o.instrumentId || null,
    }),
    onSuccess: () => { toast.push("success", "Test offered — your testing service is live."); setShowOffer(false); setO({ name: "", price: "", pricingMode: "FIXED", turnaroundDays: "7", instrumentId: "" }); invalidate(); },
    onError: (e: any) => toast.push("error", e?.response?.data?.message || "Could not offer test."),
  });

  return (
    <div className="rounded-lg border border-surface-border p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">{test.name}</p>
          <p className="text-xs text-ink-faint">{test.category}{test.accreditation ? ` · ${test.accreditation}` : ""}</p>
        </div>
        {enrolled.length > 0 && <Badge tone="success">Offered</Badge>}
      </div>
      {enrolled.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {enrolled.map((s) => (
            <span key={s.id} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-xs text-brand-700">
              {s.name}
              <button onClick={() => remove.mutate(s.id)} className="hover:text-danger"><X className="h-3 w-3" /></button>
            </span>
          ))}
        </div>
      )}

      {showOffer ? (
        <div className="mt-3 rounded-lg border border-brand-200 bg-brand-50/40 p-3">
          <p className="mb-2 text-xs font-semibold text-ink">Offer this test — set your price &amp; turnaround</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Input value={o.name} onChange={(e) => setO({ ...o, name: e.target.value })} placeholder={`Service name (default: ${test.name})`} />
            <Select value={o.instrumentId} onChange={(e) => setO({ ...o, instrumentId: e.target.value })}>
              <option value="">Instrument (optional)</option>
              {cat.instruments.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.category})</option>)}
            </Select>
            <Select value={o.pricingMode} onChange={(e) => setO({ ...o, pricingMode: e.target.value })}>
              <option value="FIXED">Fixed price</option>
              <option value="QUOTE">Quote on request</option>
            </Select>
            <Input type="number" min={1} value={o.turnaroundDays} onChange={(e) => setO({ ...o, turnaroundDays: e.target.value })} placeholder="Turnaround (days)" />
            {o.pricingMode === "FIXED" && <Input type="number" min={0} value={o.price} onChange={(e) => setO({ ...o, price: e.target.value })} placeholder="Price (₹)" />}
          </div>
          <div className="mt-2 flex justify-end gap-2">
            <Button variant="secondary" className="btn-sm" onClick={() => setShowOffer(false)}>Cancel</Button>
            <Button className="btn-sm" loading={offer.isPending} disabled={o.pricingMode === "FIXED" && !o.price} onClick={() => offer.mutate()}>Offer this test</Button>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button className="btn-sm" onClick={() => setShowOffer(true)}><Plus className="h-3.5 w-3.5" /> Offer this test</Button>
          {available.length > 0 && (
            <>
              <span className="text-xs text-ink-faint">or</span>
              <Select value={sel} onChange={(e) => setSel(e.target.value)} className="text-sm"><option value="">use an existing service…</option>{available.map((s) => <option key={s.id} value={s.id}>{s.name} ({money(s.priceIndustry)})</option>)}</Select>
              <Button variant="secondary" className="btn-sm" disabled={!sel} loading={enroll.isPending} onClick={() => enroll.mutate(sel)}>Enrol</Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// -------- Request new test modal --------
function RequestModal({ cat, onClose }: { cat: ProviderCatalog; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [f, setF] = useState<TestRequestInput>({
    name: "", industrySlug: cat.industries[0]?.slug ?? "", category: "", summary: "",
    description: "", standardCodes: [], sampleRequirements: "", turnaroundDays: 7, serviceId: "",
  });
  const [codes, setCodes] = useState("");
  const cats = useMemo(() => Array.from(new Set(cat.myServices.map((s) => s.category))).sort(), [cat.myServices]);

  const submit = useMutation({
    mutationFn: () => submitTestRequest({ ...f, standardCodes: codes.split(",").map((s) => s.trim()).filter(Boolean), serviceId: f.serviceId || null }),
    onSuccess: () => { toast.push("success", "Request submitted for platform review."); qc.invalidateQueries({ queryKey: ["my-test-requests"] }); onClose(); },
    onError: (e: any) => toast.push("error", e?.response?.data?.message || "Could not submit."),
  });
  const set = (p: Partial<TestRequestInput>) => setF((c) => ({ ...c, ...p }));

  return (
    <Modal open onClose={onClose} wide title="Request a new test"
      footer={<div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={submit.isPending} disabled={!f.name || !f.category} onClick={() => submit.mutate()}>Submit for review</Button></div>}>
      <p className="text-sm text-ink-muted">Propose a test that isn't in the catalog yet. The platform reviews it; once approved it becomes available and your chosen service is enrolled automatically.</p>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <Field label="Test name"><Input value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Salt Spray Corrosion (ASTM B117)" /></Field>
        <Field label="Industry"><Select value={f.industrySlug} onChange={(e) => set({ industrySlug: e.target.value })}>{cat.industries.map((i) => <option key={i.slug} value={i.slug}>{i.title}</option>)}</Select></Field>
        <Field label="Category (machine type)"><Input list="prov-cats" value={f.category} onChange={(e) => set({ category: e.target.value })} placeholder="e.g. UTM" /><datalist id="prov-cats">{cats.map((c) => <option key={c} value={c} />)}</datalist></Field>
        <Field label="Turnaround (days)"><Input type="number" min={1} value={f.turnaroundDays} onChange={(e) => set({ turnaroundDays: Number(e.target.value) || 1 })} /></Field>
      </div>
      <Field label="Summary"><Input value={f.summary ?? ""} onChange={(e) => set({ summary: e.target.value })} /></Field>
      <Field label="Description"><Textarea rows={2} value={f.description ?? ""} onChange={(e) => set({ description: e.target.value })} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Standards (comma-separated)"><Input value={codes} onChange={(e) => setCodes(e.target.value)} placeholder="ASTM B117" /></Field>
        <Field label="Enrol my service (optional)"><Select value={f.serviceId ?? ""} onChange={(e) => set({ serviceId: e.target.value })}><option value="">None</option>{cat.myServices.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
      </div>
    </Modal>
  );
}

const REQ_TONE: Record<string, string> = { PENDING: "warning", APPROVED: "success", REJECTED: "danger" };
const REQ_ICON: Record<string, typeof Hourglass> = { PENDING: Hourglass, APPROVED: CheckCircle2, REJECTED: XCircle };

// -------- Page --------
export default function AdminCatalog() {
  const { data: cat, isLoading, isError, error } = useQuery({ queryKey: ["provider-catalog"], queryFn: fetchProviderCatalog });
  const { data: requests } = useQuery({ queryKey: ["my-test-requests"], queryFn: fetchMyTestRequests });
  const [industryFilter, setIndustryFilter] = useState("");
  const [requesting, setRequesting] = useState(false);

  if (isLoading) return <LoadingBlock />;
  if (isError) return <ErrorState error={error} />;
  if (!cat) return null;

  const industries = industryFilter ? cat.industries.filter((i) => i.slug === industryFilter) : cat.industries;
  const enrolledCount = new Set(cat.enrollments.map((e) => e.testId)).size;

  return (
    <div>
      <PageHeader
        title="Test catalog"
        subtitle="Offer your services against catalog tests so buyers can route to you. Request a new test if yours isn't listed."
        actions={<Button onClick={() => setRequesting(true)}><Plus className="h-4 w-4" /> Request new test</Button>}
      />

      {cat.myServices.length === 0 && (
        <Card><CardBody><EmptyState title="No services yet" description="Add services under Services first - then you can offer them against catalog tests." /></CardBody></Card>
      )}

      {/* My requests */}
      {requests && requests.length > 0 && (
        <Card>
          <CardBody>
            <h2 className="section-title mb-3">My test requests</h2>
            <div className="space-y-2">
              {requests.map((r) => {
                const Icon = REQ_ICON[r.status] ?? Hourglass;
                return (
                  <div key={r.id} className="flex items-center justify-between gap-3 rounded-lg border border-surface-border px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">{r.name}</p>
                      <p className="text-xs text-ink-faint">{r.industry?.title ?? "-"} · {r.category}{r.reviewNote ? ` · ${r.reviewNote}` : ""}</p>
                    </div>
                    <Badge tone={(REQ_TONE[r.status] ?? "gray") as any}><Icon className="mr-1 inline h-3 w-3" />{r.status}</Badge>
                  </div>
                );
              })}
            </div>
          </CardBody>
        </Card>
      )}

      {/* Browse & enroll */}
      <div className="mt-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="section-title flex items-center gap-2"><FlaskConical className="h-4 w-4 text-brand-600" /> Catalog tests <span className="text-xs font-normal text-ink-faint">· offering {enrolledCount}</span></h2>
          <Select className="w-56" value={industryFilter} onChange={(e) => setIndustryFilter(e.target.value)}>
            <option value="">All industries</option>
            {cat.industries.map((i) => <option key={i.slug} value={i.slug}>{i.title}</option>)}
          </Select>
        </div>
        <div className="space-y-4">
          {industries.map((ind) => (
            <Card key={ind.slug}>
              <CardBody>
                <p className="mb-3 font-semibold text-ink">{ind.title}</p>
                <div className="grid gap-2 lg:grid-cols-2">
                  {ind.tests.map((t) => <EnrollRow key={t.id} test={t} cat={cat} />)}
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      </div>

      {requesting && <RequestModal cat={cat} onClose={() => setRequesting(false)} />}
    </div>
  );
}
