import { AppNavbar } from "@/components/AppNavbar";
import { useState, useMemo } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  TrendingUp, BarChart3, Package, Users, X,
  ChevronRight, DollarSign,
  Clock, CheckCircle2, AlertTriangle, ShoppingCart,
  Layers, Building2
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  MOCK_PURCHASE_ORDERS,
  MOCK_USER_APPROVAL_REQUESTS,
} from "@/lib/mockData";

export interface ExecutiveLayoutProps {
  children: React.ReactNode;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}

export default function ExecutiveLayout({
  children,
  title,
  subtitle,
  actions,
}: ExecutiveLayoutProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Dynamic counts for badges
  const pendingPO = useMemo(
    () => MOCK_PURCHASE_ORDERS.filter((p) => p.status === "pending").length,
    []
  );
  const pendingUserApproval = useMemo(
    () => MOCK_USER_APPROVAL_REQUESTS.filter((a) => a.status === "pending").length,
    []
  );

  const NAV_ITEMS = [
    {
      key: "dashboard",
      label: "ภาพรวมสำหรับผู้บริหาร",
      sublabel: "Executive KPIs & Trends",
      icon: <TrendingUp className="h-5 w-5" />,
      path: "/executive/dashboard",
    },
    {
      key: "purchase-approval",
      label: "อนุมัติการสั่งซื้ออะไหล่",
      sublabel: "Purchase Orders (PO)",
      icon: <Package className="h-5 w-5" />,
      path: "/executive/purchase-approval",
      badge: pendingPO,
      badgeColor: "bg-amber-500",
    },
    {
      key: "user-approval",
      label: "อนุมัติสิทธิ์ผู้ใช้งาน",
      sublabel: "User Access Requests",
      icon: <Users className="h-5 w-5" />,
      path: "/executive/user-approval",
      badge: pendingUserApproval,
      badgeColor: "bg-blue-500",
    },
  ];

  return (
    <div className="h-screen flex flex-col bg-background text-slate-800 overflow-hidden">
      {/* ─── Topbar ────────────────────────────────────────────────────────── */}
      <AppNavbar
        role="executive"
        profileSummary={[
          { label: "OEE / Uptime", value: "94.8%", dot: "bg-emerald-500" },
          { label: "PO รออนุมัติ", value: `${pendingPO} ใบ`, dot: pendingPO > 0 ? "bg-amber-500" : "bg-slate-400" },
          { label: "สิทธิ์รออนุมัติ", value: `${pendingUserApproval} คน`, dot: pendingUserApproval > 0 ? "bg-blue-500" : "bg-slate-400" },
          { label: "งบอะไหล่เดือนนี้", value: "฿21,000", dot: "bg-violet-500" },
        ]}
        subtitle="Executive Portal"
        title="ศูนย์ผู้บริหาร"
        menu={{ open: sidebarOpen, toggle: () => setSidebarOpen((open) => !open) }}
        actionsClassName="hidden sm:flex"
        actions={
          <div className="flex items-center gap-2">
            {pendingPO > 0 && (
              <span
                onClick={() => navigate("/executive/purchase-approval")}
                className="hidden sm:inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-400/40 px-3 py-1 text-xs font-semibold cursor-pointer hover:bg-amber-500/30 transition-colors"
              >
                PO รออนุมัติ: {pendingPO}
              </span>
            )}
            {pendingUserApproval > 0 && (
              <span
                onClick={() => navigate("/executive/user-approval")}
                className="hidden md:inline-flex items-center gap-1 rounded-full bg-blue-500/20 border border-blue-400/40 px-3 py-1 text-xs font-semibold cursor-pointer hover:bg-blue-500/30 transition-colors"
              >
                สิทธิ์รออนุมัติ: {pendingUserApproval}
              </span>
            )}
          </div>
        }
      />

      {/* ─── Body: Sidebar + Main Content ──────────────────────────────────── */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Mobile backdrop */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-30 bg-black/40 lg:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* ── Sidebar ── */}
        <aside
          className={cn(
            "fixed inset-y-0 left-0 z-40 lg:static lg:z-auto",
            "w-64 h-full shrink-0 flex flex-col bg-sidebar border-r border-sidebar-border shadow-2xl lg:shadow-none",
            "transition-transform duration-300 ease-in-out",
            sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
          )}
        >
          <div className="flex shrink-0 justify-end border-b border-sidebar-border p-2 lg:hidden">
            <button
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden text-sidebar-foreground/60 hover:text-sidebar-foreground p-1 shrink-0"
              aria-label="ปิดเมนู"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Navigation Items */}
          <nav className="flex-1 min-h-0 p-3 space-y-1 overflow-y-auto">
            <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-sidebar-foreground/40 px-3 py-2">
              เมนูผู้บริหาร
            </p>
            {NAV_ITEMS.map((item) => {
              const isActive = location.pathname === item.path;
              return (
                <button
                  key={item.key}
                  onClick={() => {
                    navigate(item.path);
                    setSidebarOpen(false);
                  }}
                  className={cn(
                    "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-all duration-150",
                    isActive
                      ? "bg-sidebar-primary text-sidebar-primary-foreground ring-1 ring-inset ring-brand/50 shadow-sm font-bold"
                      : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                  )}
                >
                  <span className={cn("shrink-0", isActive ? "text-sidebar-primary-foreground" : "text-sidebar-foreground/60")}>
                    {item.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-medium">{item.label}</p>
                      {item.badge !== undefined && item.badge > 0 && (
                        <span
                          className={cn(
                            "min-w-5 h-5 px-1 rounded-full text-[11px] font-bold font-sans leading-none pb-0.5 pl-px flex items-center justify-center select-none tabular-nums shadow-sm transition-all",
                            isActive
                              ? "bg-red-500 text-white ring-2 ring-white"
                              : cn("text-white ring-1 ring-white/20", item.badgeColor || "bg-red-500")
                          )}
                        >
                          {item.badge}
                        </span>
                      )}
                    </div>
                    <p className={cn("text-[11px] truncate", isActive ? "text-sidebar-primary-foreground/80" : "text-sidebar-foreground/50")}>
                      {item.sublabel}
                    </p>
                  </div>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* ── Main Content Area ── */}
        <main className="flex-1 min-w-0 min-h-0 overflow-y-auto">
          {/* Sub Header */}
          <div className="sticky top-0 z-10 bg-background/90 backdrop-blur border-b px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-foreground">{title}</h2>
              {subtitle && <p className="text-xs text-muted-foreground hidden sm:block">{subtitle}</p>}
            </div>
            {actions && <div className="flex items-center gap-2">{actions}</div>}
          </div>

          <div className="p-4 sm:p-6 w-full animate-slide-up">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
