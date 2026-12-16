// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  user: null as { id: string; name: string; email: string } | null,
  queries: {} as Record<string, unknown>,
  registerProvider: vi.fn(),
  toastPush: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: { queryKey?: unknown[] }) => ({
    data: state.queries[String(options.queryKey?.[0] ?? "")],
    isLoading: false,
    isError: false,
    error: undefined,
  }),
  useMutation: (options: { mutationFn?: (value?: unknown) => unknown } = {}) => ({
    mutate: vi.fn((value?: unknown) => options.mutationFn?.(value)),
    isPending: false,
  }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: state.user, registerProvider: state.registerProvider }),
}));
vi.mock("@/lib/useConfig", () => ({ useConfig: () => ({ config: {} }) }));
vi.mock("@/lib/queries", () => ({
  fetchExchangeCategories: vi.fn(),
  fetchExchangeServices: vi.fn(),
  fetchInstitutions: vi.fn(),
  fetchCatalogHighlights: vi.fn(),
  asList: (value: unknown) => Array.isArray(value) ? value : [],
  fetchCart: vi.fn(),
  updateCartItem: vi.fn(),
  removeCartItem: vi.fn(),
  checkoutCart: vi.fn(),
  fetchCartRequirements: vi.fn(),
  uploadCartIntakeFile: vi.fn(),
  fetchOrder: vi.fn(),
  payOrder: vi.fn(),
  fetchPaymentStatus: vi.fn(),
  createRazorpayOrder: vi.fn(),
  verifyRazorpayPayment: vi.fn(),
}));
vi.mock("@/lib/discounts", () => ({
  previewCartDiscount: vi.fn(),
  fetchMyWallet: vi.fn(),
}));
vi.mock("@/components/ui", () => ({
  Card: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  CardBody: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
  Button: ({ children, loading: _loading, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }) =>
    <button {...props}>{children}</button>,
  Field: ({ label, children }: React.PropsWithChildren<{ label: string }>) =>
    <label>{label}{children}</label>,
  Input: (props: React.InputHTMLAttributes<HTMLInputElement>) => <input {...props} />,
  Select: (props: React.SelectHTMLAttributes<HTMLSelectElement>) => <select {...props} />,
  Textarea: (props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...props} />,
  LoadingBlock: () => <div>Loading</div>,
  ErrorState: () => <div role="alert">Could not load content</div>,
  EmptyState: ({ title, action }: { title: string; action?: React.ReactNode }) => <div>{title}{action}</div>,
  StatusBadge: ({ label, status }: { label?: string; status: string }) => <span>{label ?? status}</span>,
  useToast: () => ({ push: state.toastPush }),
}));
vi.mock("@/components/HeroSlideshow", () => ({ default: () => <div>Hero slideshow</div> }));
vi.mock("@/components/GlobalSearch", () => ({ default: () => <div>Catalog search</div> }));
vi.mock("@/components/ExchangeBrowser", () => ({ default: () => <div>Service browser</div> }));
vi.mock("@/components/BundleBrowser", () => ({ default: () => <div>Bundle browser</div> }));
vi.mock("@/components/EquipmentBrowser", () => ({ default: () => <div>Equipment browser</div> }));
vi.mock("@/components/OrderTimeline", () => ({ default: () => <div>Order timeline</div> }));
vi.mock("@/components/OrderThread", () => ({ default: () => <div>Order thread</div> }));
vi.mock("@/components/ReviewBlock", () => ({ default: () => <div>Order review</div> }));
vi.mock("@/pages/auth/AuthShell", () => ({
  default: ({ title, children }: React.PropsWithChildren<{ title: string }>) =>
    <main><h1>{title}</h1>{children}</main>,
}));

function renderPage(element: React.ReactElement, route = "/") {
  return render(<MemoryRouter initialEntries={[route]}>{element}</MemoryRouter>);
}

beforeEach(() => {
  cleanup();
  state.user = null;
  state.queries = {};
  state.registerProvider.mockReset();
  state.toastPush.mockReset();
});

describe("public and buyer pages", () => {
  it("renders the public landing discovery experience", async () => {
    const Landing = (await import("../src/pages/public/Landing")).default;
    state.queries["ex-categories"] = [{ category: "CNC", count: 2 }];
    state.queries["ex-featured"] = [{
      id: "s1", name: "Tensile test", category: "Materials", priceIndustry: 100,
      turnaroundDays: 5, institution: { name: "Research Lab", city: "Pune", currency: "INR" },
    }];
    state.queries["institutions-pub"] = [{ id: "i1", name: "Research Lab", slug: "research-lab" }];
    state.queries["catalog-highlights"] = {
      standards: ["ISO 17025"],
      tests: [{
        id: "test-1", slug: "tensile", name: "Tensile testing",
        industryTitle: "Manufacturing", providerCount: 1, standardCodes: ["ASTM E8"],
      }],
    };
    renderPage(<Landing />);
    expect(screen.getByRole("heading", { name: /test, validate & certify/i })).toBeInTheDocument();
    expect(screen.getByText("Catalog search")).toBeInTheDocument();
    expect(screen.getByText("One catalog, every capability")).toBeInTheDocument();
    expect(screen.getByText("Tensile testing")).toBeInTheDocument();
    expect(screen.getAllByText("Research Lab").length).toBeGreaterThan(0);
  }, 20000);

  it("switches catalog tabs and honors a tab query parameter", async () => {
    const Catalog = (await import("../src/pages/public/Exchange")).default;
    renderPage(<Catalog />, "/exchange?tab=bundles&category=materials");
    expect(screen.getByText("Bundle browser")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /equipment & machines/i }));
    expect(screen.getByText("Equipment browser")).toBeInTheDocument();
  });

  it("prompts anonymous visitors to sign in and shows an empty signed-in cart", async () => {
    const BuyerCart = (await import("../src/pages/buyer/Cart")).default;
    renderPage(<BuyerCart />);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    state.user = { id: "buyer", name: "Buyer", email: "buyer@example.test" };
    state.queries.cart = { lines: [] };
    renderPage(<BuyerCart />);
    expect(screen.getByText("Your cart is empty")).toBeInTheDocument();
  });

  it("renders a populated cart, seeds sample rows, and validates required intake", async () => {
    const BuyerCart = (await import("../src/pages/buyer/Cart")).default;
    state.user = { id: "buyer", name: "Buyer", email: "buyer@example.test" };
    state.queries.cart = {
      currency: "INR",
      lines: [{
        id: "line-1", institutionId: "inst-1", quantity: 1, buyerAmount: 100,
        platformFeeAmount: 10, listPrice: 120,
        institution: { name: "Research Lab" },
        service: { name: "Tensile test", category: "Materials", pricingMode: "FIXED" },
      }],
    };
    state.queries["cart-requirements"] = {
      totalSamples: 1,
      items: [{
        lineId: "line-1", service: "Tensile test", provider: "Research Lab",
        samplesRequired: 1, sampleSpec: "Coupons", destructive: true, returned: true,
        deliverables: ["Report"],
        intakeForms: [{ name: "Alloy grade", type: "TEXT", required: true }],
      }],
    };
    renderPage(<BuyerCart />);
    expect(screen.getAllByText("Tensile test").length).toBeGreaterThan(0);
    expect(screen.getByText("Samples & requirements")).toBeInTheDocument();
    expect(screen.getByText("Information the labs need")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Checkout" }));
    expect(state.toastPush).toHaveBeenCalledWith("error", 'Please provide "Alloy grade" for Tensile test.');
    const intakeInput = screen.getByText("Alloy grade", { exact: false }).parentElement?.parentElement?.querySelector("input");
    expect(intakeInput).not.toBeNull();
    fireEvent.change(intakeInput!, { target: { value: "Steel" } });
    fireEvent.click(screen.getByRole("button", { name: "Checkout" }));
    fireEvent.click(screen.getByRole("button", { name: "Add sample" }));
    expect(screen.getByDisplayValue("Sample 2")).toBeInTheDocument();
  });

  it("renders the order summary and payment state", async () => {
    const BuyerOrderDetail = (await import("../src/pages/buyer/OrderDetail")).default;
    state.queries.order = {
      id: "order-1", code: "ITRO-100", status: "PLACED", currency: "INR",
      lines: [], subtotal: 100, platformFee: 5, taxAmount: 0, total: 105,
    };
    renderPage(<BuyerOrderDetail />, "/app/orders/order-1");
    expect(screen.getByText("ITRO-100")).toBeInTheDocument();
    expect(screen.getByText("Paid in full")).toBeInTheDocument();
  });

  it("renders order line, pending invoice, samples, and shipping instructions", async () => {
    const BuyerOrderDetail = (await import("../src/pages/buyer/OrderDetail")).default;
    state.queries.order = {
      id: "order-2", code: "ITRO-200", status: "IN_PROGRESS", currency: "INR",
      subtotal: 100, platformFee: 10, taxAmount: 0, total: 110,
      shippingNote: "Use insulated packaging",
      samples: [{ id: "sample-1", label: "Coupon A", quantity: 2, status: "RECEIVED", condition: "Dry" }],
      lines: [{
        id: "line-2", institutionId: "inst-1", quantity: 1, status: "COMPLETED",
        buyerAmount: 100, providerAmount: 90, platformFeeAmount: 10,
        institution: { name: "Research Lab" },
        service: { name: "Thermal test", category: "Materials", pricingMode: "FIXED" },
        invoice: { number: "INV-2", status: "PENDING", total: 100, currency: "INR" },
        intakeAnswers: [{ name: "Data", type: "TEXT", answer: "steel" }],
        documents: [], messages: [], events: [],
        review: null,
      }],
    };
    renderPage(<BuyerOrderDetail />, "/app/orders/order-2");
    expect(screen.getByText("Thermal test")).toBeInTheDocument();
    expect(screen.getByText("Coupon A ×2")).toBeInTheDocument();
    expect(screen.getByText("Use insulated packaging")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Pay/ })).toHaveLength(2);
  });

  it("validates provider registration before submitting", async () => {
    const RegisterProvider = (await import("../src/pages/auth/RegisterProvider")).default;
    renderPage(<RegisterProvider />);
    fireEvent.click(screen.getByRole("button", { name: "Create provider account" }));
    expect(screen.getByText(/Complete all required fields/)).toBeInTheDocument();
    expect(state.registerProvider).not.toHaveBeenCalled();
  });

  it("renders public legal and support pages", async () => {
    const Terms = (await import("../src/pages/public/Terms")).default;
    const Privacy = (await import("../src/pages/public/Privacy")).default;
    const Support = (await import("../src/pages/public/Support")).default;
    for (const [Page, heading] of [[Terms, "Terms of Use"], [Privacy, "Privacy Policy"], [Support, "Support"]] as const) {
      const { unmount } = renderPage(<Page />);
      expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
      unmount();
    }
  });
});
