import { useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import clsx from "clsx";
import { Menu, X, ChevronDown, Mail, Building2, LifeBuoy, Boxes, UserCog, ShoppingBag, ShoppingCart, Package } from "lucide-react";
import { useConfig } from "@/lib/useConfig";
import { useAuth, isBuyer, isPlatform, isOperator, isAdmin } from "@/lib/auth";
import { useQuery } from "@tanstack/react-query";
import { INDUSTRIES } from "@/lib/taxonomy";
import { fetchTechnologies } from "@/lib/catalog";
import { fetchCart } from "@/lib/queries";
import { iconFor } from "@/lib/industryIcons";
import { Logo } from "@/components/Logo";

export default function PublicLayout() {
  const { config } = useConfig();
  const { user } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menu, setMenu] = useState<"tech" | "ind" | "catalog" | "contact" | "signup" | null>(null);
  const [mobileSection, setMobileSection] = useState<"tech" | "ind" | null>(null);
  const navTrigger = (active: boolean) => clsx(
    "flex items-center gap-1 rounded-lg px-3 py-2 text-[15px] font-semibold transition",
    active ? "text-brand-600" : "text-ink hover:text-brand-600"
  );

  const dashHome = user
    ? isPlatform(user) ? "/platform"
      : isOperator(user) ? "/operator"
        : isBuyer(user) ? "/app"
          : isAdmin(user) ? "/admin" : "/app"
    : null;

  const techs = useQuery({ queryKey: ["technologies-menu"], queryFn: fetchTechnologies }).data ?? [];
  const isBuyerUser = !!user && isBuyer(user);
  const cartCount = useQuery({ queryKey: ["cart"], queryFn: fetchCart, enabled: isBuyerUser }).data?.lines?.length ?? 0;
  const techHref = (slug: string) => `/technologies/${slug}`;
  const indHref = (slug: string) => `/industries/${slug}`;

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-40 border-b border-surface-border bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          {/* Brand */}
          <Link to="/" className="flex items-center">
            <Logo height={42} />
          </Link>

          {/* Desktop nav */}
          <nav className="hidden items-center gap-1 md:flex" onMouseLeave={() => setMenu(null)}>
            {/* Technologies */}
            <div className="relative" onMouseEnter={() => setMenu("tech")}>
              <button className={navTrigger(menu === "tech")}>
                Technologies <ChevronDown className={clsx("h-4 w-4 transition", menu === "tech" && "rotate-180")} />
              </button>
              {menu === "tech" && (
                <div className="absolute left-0 top-full w-[560px] pt-2">
                  <div className="card p-3 shadow-pop animate-fade-in">
                    <div className="grid grid-cols-2 gap-1">
                      {techs.map((t) => {
                        const TIcon = iconFor(t.icon);
                        return (
                          <Link key={t.slug} to={techHref(t.slug)} onClick={() => setMenu(null)}
                            className="flex items-start gap-3 rounded-lg p-3 hover:bg-surface-muted transition">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><TIcon className="h-5 w-5" /></span>
                            <span>
                              <span className="block text-sm font-semibold text-ink">{t.title}</span>
                              <span className="block text-xs text-ink-muted">{t.blurb}</span>
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                    <Link to="/exchange" onClick={() => setMenu(null)} className="mt-1 block rounded-lg bg-surface-subtle px-3 py-2.5 text-center text-sm font-semibold text-brand-700 hover:bg-brand-50">
                      Browse all services →
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* Industries */}
            <div className="relative" onMouseEnter={() => setMenu("ind")}>
              <button className={navTrigger(menu === "ind")}>
                Industries <ChevronDown className={clsx("h-4 w-4 transition", menu === "ind" && "rotate-180")} />
              </button>
              {menu === "ind" && (
                <div className="absolute left-0 top-full w-[560px] pt-2">
                  <div className="card p-3 shadow-pop animate-fade-in">
                    <div className="grid grid-cols-2 gap-1">
                      {INDUSTRIES.map((ind) => (
                        <Link key={ind.title} to={indHref(ind.slug)} onClick={() => setMenu(null)}
                          className="flex items-start gap-3 rounded-lg p-3 hover:bg-surface-muted transition">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><ind.icon className="h-5 w-5" /></span>
                          <span>
                            <span className="block text-sm font-semibold text-ink">{ind.title}</span>
                            <span className="block text-xs text-ink-muted">{ind.blurb}</span>
                          </span>
                        </Link>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Catalog (Services + Experts merged) */}
            <div className="relative" onMouseEnter={() => setMenu("catalog")}>
              <button className={navTrigger(menu === "catalog")}>
                Catalog <ChevronDown className={clsx("h-4 w-4 transition", menu === "catalog" && "rotate-180")} />
              </button>
              {menu === "catalog" && (
                <div className="absolute left-0 top-full w-80 pt-2">
                  <div className="card p-2 shadow-pop animate-fade-in">
                    <Link to="/exchange" onClick={() => setMenu(null)} className="flex items-start gap-3 rounded-lg p-3 hover:bg-surface-muted transition">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><Boxes className="h-5 w-5" /></span>
                      <span><span className="block text-sm font-semibold text-ink">Services &amp; Testing</span><span className="block text-xs text-ink-muted">Instruments, testing &amp; analysis services</span></span>
                    </Link>
                    <Link to="/packages" onClick={() => setMenu(null)} className="flex items-start gap-3 rounded-lg p-3 hover:bg-surface-muted transition">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><Package className="h-5 w-5" /></span>
                      <span><span className="block text-sm font-semibold text-ink">Certification Packages</span><span className="block text-xs text-ink-muted">Bundled test programs, routed &amp; priced live</span></span>
                    </Link>
                    <Link to="/experts" onClick={() => setMenu(null)} className="flex items-start gap-3 rounded-lg p-3 hover:bg-surface-muted transition">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><UserCog className="h-5 w-5" /></span>
                      <span><span className="block text-sm font-semibold text-ink">Skilled Resources</span><span className="block text-xs text-ink-muted">Experts &amp; specialist manpower</span></span>
                    </Link>
                  </div>
                </div>
              )}
            </div>
            <NavLink to="/providers" onMouseEnter={() => setMenu(null)} className={({ isActive }) =>
              clsx("rounded-lg px-3 py-2 text-[15px] font-semibold transition", isActive ? "text-brand-600" : "text-ink hover:text-brand-600")}>
              Providers
            </NavLink>

            {/* Contact Us */}
            <div className="relative" onMouseEnter={() => setMenu("contact")}>
              <button className={navTrigger(menu === "contact")}>
                Contact Us <ChevronDown className={clsx("h-4 w-4 transition", menu === "contact" && "rotate-180")} />
              </button>
              {menu === "contact" && (
                <div className="absolute right-0 top-full w-72 pt-2">
                  <div className="card p-2 shadow-pop animate-fade-in">
                    <a href="mailto:hello@rix.exchange" className="flex items-start gap-3 rounded-lg p-3 hover:bg-surface-muted transition">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><Mail className="h-5 w-5" /></span>
                      <span><span className="block text-sm font-semibold text-ink">Email our team</span><span className="block text-xs text-ink-muted">Sales, support & partnerships</span></span>
                    </a>
                    <Link to="/register-provider" onClick={() => setMenu(null)} className="flex items-start gap-3 rounded-lg p-3 hover:bg-surface-muted transition">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><Building2 className="h-5 w-5" /></span>
                      <span><span className="block text-sm font-semibold text-ink">List your facility</span><span className="block text-xs text-ink-muted">Onboard your lab to the exchange</span></span>
                    </Link>
                    <Link to="/exchange" onClick={() => setMenu(null)} className="flex items-start gap-3 rounded-lg p-3 hover:bg-surface-muted transition">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><LifeBuoy className="h-5 w-5" /></span>
                      <span><span className="block text-sm font-semibold text-ink">Talk to an expert</span><span className="block text-xs text-ink-muted">Get help scoping your requirement</span></span>
                    </Link>
                  </div>
                </div>
              )}
            </div>

            <div className="mx-2 h-5 w-px bg-surface-border" />
            {user ? (
              <div className="flex items-center gap-2">
                {isBuyerUser && (
                  <Link to="/app/cart" onMouseEnter={() => setMenu(null)} aria-label="Cart"
                    className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-soft transition hover:bg-surface-muted hover:text-brand-600">
                    <ShoppingCart className="h-5 w-5" />
                    {cartCount > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-600 px-1 text-[10px] font-semibold text-white">{cartCount}</span>}
                  </Link>
                )}
                <Link to={dashHome!} className="btn-primary btn-sm" onMouseEnter={() => setMenu(null)}>Dashboard</Link>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <NavLink to="/login" onMouseEnter={() => setMenu(null)} className="rounded-lg px-3 py-2 text-sm font-medium text-ink-muted hover:text-ink">Login</NavLink>
                <div className="relative" onMouseEnter={() => setMenu("signup")}>
                  <button className="btn-primary btn-sm">
                    Sign up <ChevronDown className={clsx("h-4 w-4 transition", menu === "signup" && "rotate-180")} />
                  </button>
                  {menu === "signup" && (
                    <div className="absolute right-0 top-full w-72 pt-2">
                      <div className="card p-2 shadow-pop animate-fade-in">
                        <Link to="/register" onClick={() => setMenu(null)} className="flex items-start gap-3 rounded-lg p-3 hover:bg-surface-muted transition">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><ShoppingBag className="h-5 w-5" /></span>
                          <span><span className="block text-sm font-semibold text-ink">As a buyer</span><span className="block text-xs text-ink-muted">Procure testing, analysis &amp; experts</span></span>
                        </Link>
                        <Link to="/register-provider" onClick={() => setMenu(null)} className="flex items-start gap-3 rounded-lg p-3 hover:bg-surface-muted transition">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><Building2 className="h-5 w-5" /></span>
                          <span><span className="block text-sm font-semibold text-ink">As a provider</span><span className="block text-xs text-ink-muted">List your facility on the network</span></span>
                        </Link>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </nav>

          <button onClick={() => setMobileOpen((o) => !o)} className="md:hidden text-ink-soft">
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {/* Mobile menu */}
        {mobileOpen && (
          <div className="border-t border-surface-border bg-white px-4 py-3 md:hidden">
            <MobileSection title="Technologies" open={mobileSection === "tech"} onToggle={() => setMobileSection((s) => s === "tech" ? null : "tech")}>
              {techs.map((t) => (
                <Link key={t.slug} to={techHref(t.slug)} onClick={() => setMobileOpen(false)} className="block rounded-lg px-3 py-2 text-sm text-ink-soft hover:bg-surface-muted">{t.title}</Link>
              ))}
            </MobileSection>
            <MobileSection title="Industries" open={mobileSection === "ind"} onToggle={() => setMobileSection((s) => s === "ind" ? null : "ind")}>
              {INDUSTRIES.map((ind) => (
                <Link key={ind.title} to={indHref(ind.slug)} onClick={() => setMobileOpen(false)} className="block rounded-lg px-3 py-2 text-sm text-ink-soft hover:bg-surface-muted">{ind.title}</Link>
              ))}
            </MobileSection>
            <p className="px-3 pt-2 text-xs font-semibold uppercase tracking-wide text-ink-faint">Catalog</p>
            <Link to="/exchange" onClick={() => setMobileOpen(false)} className="block rounded-lg px-3 py-2 text-sm text-ink-soft hover:bg-surface-muted">Services &amp; Testing</Link>
            <Link to="/packages" onClick={() => setMobileOpen(false)} className="block rounded-lg px-3 py-2 text-sm text-ink-soft hover:bg-surface-muted">Certification Packages</Link>
            <Link to="/experts" onClick={() => setMobileOpen(false)} className="block rounded-lg px-3 py-2 text-sm text-ink-soft hover:bg-surface-muted">Skilled Resources</Link>
            <Link to="/providers" onClick={() => setMobileOpen(false)} className="mt-1 block px-3 py-2.5 text-sm font-medium text-ink">Providers</Link>
            <div className="mt-2 flex flex-col gap-2 border-t border-surface-border pt-3">
              {user ? (
                <>
                  {isBuyerUser && <Link to="/app/cart" onClick={() => setMobileOpen(false)} className="btn-secondary btn-sm inline-flex items-center justify-center gap-2"><ShoppingCart className="h-4 w-4" /> Cart{cartCount > 0 ? ` (${cartCount})` : ""}</Link>}
                  <Link to={dashHome!} className="btn-primary btn-sm" onClick={() => setMobileOpen(false)}>Dashboard</Link>
                </>
              ) : (
                <>
                  <Link to="/login" onClick={() => setMobileOpen(false)} className="btn-secondary btn-sm">Login</Link>
                  <Link to="/register" onClick={() => setMobileOpen(false)} className="btn-primary btn-sm">Sign up as buyer</Link>
                  <Link to="/register-provider" onClick={() => setMobileOpen(false)} className="btn-secondary btn-sm">List your facility (provider)</Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1"><Outlet /></main>

      <footer className="border-t border-surface-border bg-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-4 lg:px-8">
          <div className="lg:col-span-1">
            <Logo height={32} />
            <p className="mt-3 text-sm text-ink-muted">{config.tagline}</p>
          </div>
          <FooterCol title="Technologies" items={techs.map((t) => ({ label: t.title, to: techHref(t.slug) }))} />
          <FooterCol title="Industries" items={INDUSTRIES.slice(0, 6).map((i) => ({ label: i.title, to: indHref(i.slug) }))} />
          <FooterCol title="Platform" items={[{ label: "Exchange", to: "/exchange" }, { label: "Sign up (buyer)", to: "/register" }, { label: "List a facility", to: "/register-provider" }, { label: "Sign in", to: "/login" }]} />
        </div>
        <div className="border-t border-surface-border">
          <div className="mx-auto max-w-7xl px-4 py-5 text-xs text-ink-faint sm:px-6 lg:px-8">
            <p>© {new Date().getFullYear()} {config.platformName}. {config.tagline}</p>
            <p className="mt-1">
              Facility imagery: ISRO / Department of Space (GODL-India); HAL Tejas by Rahuldevnath (CC BY 3.0).
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}

function MobileSection({ title, open, onToggle, children }: { title: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <div className="border-b border-surface-border last:border-0">
      <button onClick={onToggle} className="flex w-full items-center justify-between px-3 py-2.5 text-sm font-medium text-ink">
        {title} <ChevronDown className={clsx("h-4 w-4 transition", open && "rotate-180")} />
      </button>
      {open && <div className="pb-2">{children}</div>}
    </div>
  );
}

function FooterCol({ title, items }: { title: string; items: { label: string; to: string }[] }) {
  return (
    <div>
      <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-faint">{title}</h4>
      <ul className="mt-3 space-y-2">
        {items.map((it) => (
          <li key={it.label}><Link to={it.to} className="text-sm text-ink-muted hover:text-ink">{it.label}</Link></li>
        ))}
      </ul>
    </div>
  );
}
