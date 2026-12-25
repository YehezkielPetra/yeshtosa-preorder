import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  BarChart3,
  CalendarClock,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ReceiptText,
  X,
} from "lucide-react";
import { BrandMark } from "../BrandMark";
import { api, type AdminUserResponse } from "../../lib/api";

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
}

const OPERATIONAL_ITEMS: NavItem[] = [
  { to: "/admin", label: "Ringkasan", icon: LayoutDashboard, end: true },
  { to: "/admin/produk", label: "Produk", icon: Package },
  { to: "/admin/batch", label: "Batch dan kuota", icon: CalendarClock },
  { to: "/admin/pesanan", label: "Pesanan", icon: ReceiptText },
];

const REPORT_ITEMS: NavItem[] = [
  { to: "/admin/rekap", label: "Rekap produksi", icon: ClipboardList },
  { to: "/admin/laporan", label: "Laporan penjualan", icon: BarChart3 },
];

export function AdminLayout() {
  const navigate = useNavigate();
  const [admin, setAdmin] = useState<AdminUserResponse | null>(null);
  const [checkingAuth, setCheckingAuth] = useState<boolean>(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [loggingOut, setLoggingOut] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    api
      .adminMe()
      .then((user) => {
        if (!active) return;
        setAdmin(user);
        setCheckingAuth(false);
      })
      .catch(() => {
        if (!active) return;
        navigate("/admin/login", { replace: true });
      });
    return () => {
      active = false;
    };
  }, [navigate]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileMenuOpen]);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await api.adminLogout();
    } finally {
      navigate("/admin/login", { replace: true });
    }
  }

  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--color-admin-bg)] px-4 text-[14px] text-[var(--color-ink-secondary)]">
        Memuat sesi admin...
      </div>
    );
  }

  const renderNavSection = (title: string, items: NavItem[], first = false, touchFriendly = false) => (
    <div className={first ? "" : "mt-6"}>
      <p className="mb-2 px-2.5 text-[12px] leading-4 font-medium text-[var(--color-ink-muted)]">
        {title}
      </p>
      <nav className="space-y-1" aria-label={title}>
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-[8px] px-2.5 text-[14px] leading-5 transition-colors duration-150 ${
                  touchFriendly ? "min-h-11" : "h-9"
                } ${
                  isActive
                    ? "border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] font-medium text-[var(--color-ink)]"
                    : "border border-transparent text-[var(--color-ink-secondary)] hover:bg-[var(--color-admin-raised)] hover:text-[var(--color-ink)]"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? "text-[var(--color-maroon)]" : "text-[var(--color-ink-muted)]"
                    }`}
                    strokeWidth={1.5}
                  />
                  <span className="truncate">{item.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>
    </div>
  );

  return (
    <div className="flex min-h-screen overflow-x-clip bg-[var(--color-admin-bg)] text-[var(--color-ink)]">
      {/* Sidebar desktop 248px */}
      <aside className="hidden w-[248px] shrink-0 flex-col border-r border-[var(--color-hairline)] bg-[var(--color-admin-sidebar)] p-4 lg:flex">
        <div className="flex h-10 items-center px-2">
          <Link to="/admin" className="inline-flex min-h-10 items-center">
            <BrandMark />
          </Link>
        </div>

        <div className="mt-6 flex-1">
          {renderNavSection("Operasional", OPERATIONAL_ITEMS, true, false)}
          {renderNavSection("Produksi dan laporan", REPORT_ITEMS, false, false)}
        </div>

        <div className="border-t border-[var(--color-hairline)] pt-4">
          <p className="truncate px-2.5 text-[12px] leading-4 text-[var(--color-ink-muted)]">
            {admin?.email}
          </p>
          <button
            type="button"
            disabled={loggingOut}
            onClick={handleLogout}
            className="mt-2 flex h-9 w-full items-center gap-2.5 rounded-[8px] px-2.5 text-[14px] leading-5 text-[var(--color-ink-secondary)] transition-colors duration-150 hover:bg-[var(--color-admin-raised)] hover:text-[var(--color-ink)]"
          >
            <LogOut className="h-4 w-4 shrink-0 text-[var(--color-ink-muted)]" strokeWidth={1.5} />
            <span>{loggingOut ? "Keluar..." : "Keluar"}</span>
          </button>
        </div>
      </aside>

      {/* Mobile & tablet drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigasi admin">
          <button
            type="button"
            aria-label="Tutup menu navigasi"
            onClick={() => setMobileMenuOpen(false)}
            className="absolute inset-0 bg-[var(--color-ink)]/35"
          />
          <aside className="relative flex h-full w-[min(280px,85vw)] flex-col overflow-y-auto border-r border-[var(--color-hairline)] bg-[var(--color-admin-sidebar)] p-4">
            <div className="flex h-11 items-center justify-between px-2">
              <BrandMark />
              <button
                type="button"
                aria-label="Tutup menu"
                onClick={() => setMobileMenuOpen(false)}
                className="flex h-11 w-11 items-center justify-center rounded-[8px] text-[var(--color-ink-secondary)] hover:bg-[var(--color-admin-raised)]"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>
            <div className="mt-6 flex-1">
              {renderNavSection("Operasional", OPERATIONAL_ITEMS, true, true)}
              {renderNavSection("Produksi dan laporan", REPORT_ITEMS, false, true)}
            </div>
            <div className="border-t border-[var(--color-hairline)] pt-4">
              <p className="truncate px-2.5 text-[12px] leading-4 text-[var(--color-ink-muted)]">
                {admin?.email}
              </p>
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleLogout}
                className="mt-2 flex min-h-11 w-full items-center gap-2.5 rounded-[8px] px-2.5 text-[14px] leading-5 text-[var(--color-ink-secondary)] hover:bg-[var(--color-admin-raised)]"
              >
                <LogOut className="h-4 w-4 shrink-0 text-[var(--color-ink-muted)]" strokeWidth={1.5} />
                <span>{loggingOut ? "Keluar..." : "Keluar"}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Konten utama */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-[var(--color-hairline)] bg-[var(--color-admin-bg)]/95 px-4 backdrop-blur-[2px] sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              aria-label="Buka menu navigasi"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen(true)}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] text-[var(--color-ink-secondary)] hover:bg-[var(--color-admin-raised)] lg:hidden"
            >
              <Menu className="h-4 w-4" strokeWidth={1.5} />
            </button>
            <span className="truncate text-[14px] leading-5 text-[var(--color-ink-secondary)]">
              Panel pengelola Yeshtosa
            </span>
          </div>
          <Link
            to="/"
            className="inline-flex min-h-11 shrink-0 items-center px-1 text-[13px] leading-5 text-[var(--color-ink-secondary)] transition-colors duration-150 hover:text-[var(--color-ink)]"
          >
            Lihat katalog
          </Link>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
