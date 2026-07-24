import { get, post, patch, del } from "@/lib/api";

// Platform-admin catalog configuration (SUPER_ADMIN). All under /platform.

export interface AdminTest {
  id: string; slug: string; name: string; category: string;
  providerCount: number; providerServiceIds: string[];
}
export interface AdminIndustry {
  id: string; slug: string; title: string;
  testCount: number; packageCount: number; tests: AdminTest[];
}
export interface AdminService {
  id: string; name: string; category: string; priceIndustry: number;
  institution: { name: string };
}
export interface AdminPackage {
  id: string; slug: string; name: string; summary: string | null; description: string | null;
  pricingMode: string; fixedPrice: number | null; discountPct: number;
  accreditation: string | null; isActive: boolean; sampleFlow: "SHARED" | "PER_TEST";
  industry: { slug: string; title: string } | null;
  testIds: string[]; tests: { id: string; name: string; slug: string; sequence?: number; dependsOnTestId?: string | null }[];
}
export interface AdminTechnology {
  id: string; slug: string; title: string; icon: string | null; blurb: string | null;
  categories: string[]; isActive: boolean;
}
export interface AdminCatalog {
  industries: AdminIndustry[];
  packages: AdminPackage[];
  technologies: AdminTechnology[];
  categoryOptions: string[];
  services: AdminService[];
}
export interface TechnologyInput {
  title: string; icon?: string | null; blurb?: string | null; categories: string[]; isActive?: boolean;
}

export interface PackageInput {
  name: string;
  industrySlug?: string;
  summary?: string | null;
  description?: string | null;
  pricingMode: "DYNAMIC" | "FIXED";
  fixedPrice?: number | null;
  discountPct: number;
  accreditation?: string | null;
  sampleFlow?: "SHARED" | "PER_TEST";
  isActive?: boolean;
  testIds: string[];
}

export interface TestProcedureInput { title: string; detail?: string | null; }
export interface TestFormInput { name: string; description?: string | null; required?: boolean; }
export interface TestFull {
  id: string; slug: string; name: string; category: string; industrySlug: string;
  summary: string | null; description: string | null; standardCodes: string[];
  sampleRequirements: string | null; samplesRequired: number; sampleDestructive: boolean;
  sampleReturned: boolean; deliverables: string[];
  turnaroundDays: number; accreditation: string | null; isActive: boolean;
  procedures: TestProcedureInput[]; forms: TestFormInput[]; providerServiceIds: string[];
}
export interface TestInput {
  name: string; industrySlug: string; category: string;
  summary?: string | null; description?: string | null; standardCodes: string[];
  sampleRequirements?: string | null; samplesRequired?: number; sampleDestructive?: boolean;
  sampleReturned?: boolean; deliverables?: string[];
  turnaroundDays: number; accreditation?: string | null; isActive?: boolean;
  procedures?: TestProcedureInput[]; forms?: TestFormInput[]; providerServiceIds?: string[];
}

export const fetchAdminCatalog = () => get<AdminCatalog>("/platform/catalog");
export const fetchTestFull = (id: string) => get<TestFull>(`/platform/tests/${id}`);
export const createTest = (body: TestInput) => post<{ id: string }>("/platform/tests", body);
export const updateTest = (id: string, body: Partial<TestInput>) => patch<{ id: string }>(`/platform/tests/${id}`, body);
export const deleteTest = (id: string) => del<{ ok: boolean }>(`/platform/tests/${id}`);
export const createPackage = (body: PackageInput) => post<{ id: string }>("/platform/packages", body);
export const updatePackage = (id: string, body: Partial<PackageInput>) => patch<{ id: string }>(`/platform/packages/${id}`, body);
export const deletePackage = (id: string) => del<{ ok: boolean }>(`/platform/packages/${id}`);
export const attachProvider = (testId: string, serviceId: string) => post(`/platform/tests/${testId}/providers`, { serviceId });
export const detachProvider = (testId: string, serviceId: string) => del(`/platform/tests/${testId}/providers/${serviceId}`);

export const createTechnology = (body: TechnologyInput) => post<{ id: string }>("/platform/technologies", body);
export const updateTechnology = (id: string, body: Partial<TechnologyInput>) => patch<{ id: string }>(`/platform/technologies/${id}`, body);
export const deleteTechnology = (id: string) => del<{ ok: boolean }>(`/platform/technologies/${id}`);
