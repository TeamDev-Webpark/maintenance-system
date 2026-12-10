import { readInventory } from "@/lib/inventoryStorage";
import { AppNavbar } from "@/components/AppNavbar";
import { useMemo, useState, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  LayoutDashboard, Users, Wrench, Package,
  ClipboardCheck, ShieldCheck, Settings, FileText, X,
  ChevronRight, ChevronDown, BarChart3, AlertTriangle, Clock,
  TrendingUp, Activity, DollarSign, Target,
  UserCheck, ShoppingCart, Eye, Pencil, PanelLeftClose, PanelLeftOpen, KeyRound,
} from "lucide-react";
import {
  XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, LineChart, Line, PieChart, Pie, Cell, Legend,
} from "recharts";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  CATEGORY_LABEL,
  STATUS_LABEL,
  PRIORITY_LABEL,
  TECHNICIAN_MAP,
  isBelowMinimum,
  stockValue,
  formatStockPrice,
  MOCK_QC_SCHEDULES,
  MOCK_CHECKSHEET_TEMPLATES,
  MOCK_CHECKSHEET_RECORDS,
  MOCK_PURCHASE_ORDERS,
  MOCK_SPARE_PART_REQUESTS,
  MOCK_USER_APPROVAL_REQUESTS,
  MOCK_SYSTEM_USERS,
  WorkRequest,
  timeAgo,
} from "@/lib/mockData";
import { useRequests } from "@/lib/requestStore";
import WorkOrderManagementUnified from "./WorkOrderManagementUnified";
import { WorkRequestsSection } from "@/components/superadmin/WorkRequestsSection";
import { SparePartsSection } from "@/components/superadmin/SparePartsSection";
import { ApprovalsSection } from "@/components/superadmin/ApprovalsSection";
import { SettingsSection } from "@/components/superadmin/SettingsSection";
import { KpiCard, KpiIcon } from "@/components/KpiCard";
import { AuditLogSection } from "@/components/superadmin/AuditLogSection";
import { PMPlanner } from "@/features/maintenance/PMChecksheets";
import { usePlans } from "@/features/maintenance/data";
import SuperadminUserManagement from "./SuperadminUserManagement";
import DispatchSection from "@/components/superadmin/DispatchSection";
import { TrialKeysSection } from "@/components/superadmin/TrialKeysSection";
import { trialApi, useServerTrial } from "@/lib/trialApi";
import { QCSection } from "@/components/superadmin/QCSection";

// ─── Design tokens ────────────────────────────────────────────────────────────
const PRIORITY_COLORS: Record<string, string> = {
  critical: "hsl(var(--priority-critical))",
  high: "hsl(var(--priority-high))",
  medium: "hsl(var(--priority-medium))",
  low: "hsl(var(--priority-low))",
};

const STATUS_BAR_COLOR: Record<string, string> = {
  open: "#475569",
  assess: "#4338ca",
  waiting: "#92400e",
  doing: "hsl(var(--status-doing))",
  done: "#0f766e",
  qc1: "#6d28d9",
  qc2: "#a21caf",
  complete: "hsl(var(--status-done))",
};

// ─── Monthly Trend ─────────────────────────────────────────────────────────────
const MONTHLY_TREND = [
  { month: "พ.ค.", requests: 42, completed: 38, cost: 45000 },
  { month: "มิ.ย.", requests: 38, completed: 35, cost: 38000 },
  { month: "ก.ค.", requests: 55, completed: 48, cost: 62000 },
  { month: "ส.ค.", requests: 47, completed: 42, cost: 51000 },
  { month: "ก.ย.", requests: 63, completed: 55, cost: 72000 },
  { month: "ต.ค. (MTD)", requests: 18, completed: 12, cost: 21000 },
];
const BUDGET = 80000;

// ─── Nav items grouped by category ──────────────────────────────────────────
type NavKey = "overview" | "users" | "work-requests" | "work-orders-unified" | "dispatch" | "spare-parts" | "pm" | "qc" | "approvals" | "trial-keys" | "settings" | "audit-log";

type NavSubItem = {
  key: NavKey;
  label: string;
  sublabel?: string;
  icon?: React.ReactNode;
};

type NavItem = {
  key: NavKey;
  label: string;
  sublabel: string;
  icon: React.ReactNode;
  href?: string;
  children?: NavSubItem[];
};

const NAV_GROUPS: {
  title: string;
  icon: React.ReactNode;
  items: NavItem[];
}[] = [
  {
    title: "ภาพรวม & งานซ่อม",
    icon: <Wrench className="h-3 w-3 text-amber-400" />,
    items: [
      { key: "overview",      label: "ภาพรวมระบบ",        sublabel: "System Overview",       icon: <LayoutDashboard className="h-5 w-5" /> },
      {
        key: "work-requests",
        label: "จัดการงานซ่อมบำรุง",
        sublabel: "มอบหมาย & ปรับสถานะ",
        icon: <Wrench className="h-5 w-5" />,
        children: [
          {
            key: "dispatch",
            label: "กระดานมอบหมายงาน",
            sublabel: "Dispatch Board",
            icon: <UserCheck className="h-4 w-4" />,
          },
        ],
      },
      { key: "spare-parts",   label: "จัดการอะไหล่",       sublabel: "Spare Parts & Stock",   icon: <Package className="h-5 w-5" /> },
      { key: "pm",            label: "แผนบำรุงรักษา PM",            sublabel: "Preventive Maintenance",       icon: <ClipboardCheck className="h-5 w-5" /> },
      { key: "qc", label: "ระบบ QC", sublabel: "Quality Control", icon: <ClipboardCheck className="h-5 w-5" /> },
    ],
  },
  {
    title: "การจัดการ & อนุมัติ",
    icon: <ShieldCheck className="h-3 w-3 text-blue-400" />,
    items: [
      { key: "users",         label: "จัดการผู้ใช้งาน", sublabel: "User Management",       icon: <Users className="h-5 w-5" /> },
      { key: "approvals",     label: "การอนุมัติ",      sublabel: "PO & User Access",      icon: <ShieldCheck className="h-5 w-5" /> },
      { key: "trial-keys",    label: "รหัสทดลองใช้",    sublabel: "Trial Keys",            icon: <KeyRound className="h-5 w-5" /> },
    ],
  },
  {
    title: "ระบบ & ตรวจสอบ",
    icon: <Settings className="h-3 w-3 text-slate-400" />,
    items: [
      { key: "settings",      label: "ตั้งค่าระบบ",     sublabel: "System Configuration",  icon: <Settings className="h-5 w-5" /> },
      { key: "audit-log",     label: "Audit Log",       sublabel: "ประวัติการเปลี่ยนแปลง", icon: <FileText className="h-5 w-5" /> },
    ],
  },
];

const MYSQL_TABS = new Set<NavKey>(["overview", "users", "trial-keys"]);

const NAV_ITEMS: (NavItem | NavSubItem)[] = NAV_GROUPS.flatMap((g) =>
  g.items.flatMap((item) => (item.children ? [item, ...item.children] : [item]))
);

// ─── Helpers ──────────────────────────────────────────────────────────────────
function hoursAgo(iso: string): number {
  return (Date.now() - new Date(iso).getTime()) / 3_600_000;
}

function SectionTitle({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <div aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">{icon}</div>
      <h2 className="text-base font-semibold sm:text-lg">{title}</h2>
    </div>
  );
}

function ChartTip({ active, payload, label }: { active?: boolean; payload?: { value: number; name?: string }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border bg-card px-3 py-2 text-sm shadow-md">
      {label && <p className="font-semibold mb-0.5 text-foreground">{label}</p>}
      {payload.map((entry, i) => (
        <p key={i}>
          {entry.name ?? "จำนวน"}: <strong>{entry.value}</strong>
        </p>
      ))}
    </div>
  );
}

// ─── Overview Section ─────────────────────────────────────────────────────────
function OverviewSection({ requests }: { requests: WorkRequest[] }) {
  const total = requests.length;
  const critical = requests.filter((r) => r.priority === "critical").length;
  const overdue = requests.filter((r) => r.status !== "complete" && hoursAgo(r.reported_time) > 24).length;
  const complete = requests.filter((r) => r.status === "complete").length;
  const doing = requests.filter((r) => r.status === "doing").length;
  const completionRate = total > 0 ? Math.round((complete / total) * 100) : 0;

  const pendingPO = MOCK_PURCHASE_ORDERS.filter((p) => p.status === "pending").length;
  const pendingUserApproval = MOCK_USER_APPROVAL_REQUESTS.filter((a) => a.status === "pending").length;
  const [plans] = usePlans();
  const pmScheduled = plans.filter((plan) => plan.date && plan.status !== "done").length;
  const { parts } = readInventory();
  const lowStock = parts.filter((p) => p.stock === 0 || isBelowMinimum(p)).length;
  const activeUsers = MOCK_SYSTEM_USERS.filter((u) => u.status === "active").length;
  const totalUsers = MOCK_SYSTEM_USERS.length;

  const categoryData = useMemo(() => {
    const map: Record<string, number> = {};
    requests.forEach((r) => { map[r.category] = (map[r.category] ?? 0) + 1; });
    return Object.entries(map)
      .map(([key, count]) => ({ name: (CATEGORY_LABEL as Record<string, string>)[key] ?? key, count }))
      .sort((a, b) => b.count - a.count);
  }, [requests]);

  const priorityData = useMemo(() => {
    const map: Record<string, number> = {};
    requests.forEach((r) => { map[r.priority] = (map[r.priority] ?? 0) + 1; });
    return Object.entries(map).map(([key, value]) => ({
      name: (PRIORITY_LABEL as Record<string, string>)[key] ?? key,
      value,
      color: PRIORITY_COLORS[key] ?? "#888",
    }));
  }, [requests]);

  const statusPipeline = useMemo(() => {
    const ORDER = ["open", "assess", "waiting", "doing", "done", "complete"] as const;
    return ORDER.map((s) => ({ key: s, label: STATUS_LABEL[s], count: requests.filter((r) => r.status === s).length }));
  }, [requests]);
  const maxPipeline = Math.max(...statusPipeline.map((s) => s.count), 1);
  const maxCategory = Math.max(categoryData[0]?.count ?? 0, 1);

  const currentMonthCost = MONTHLY_TREND[MONTHLY_TREND.length - 1].cost;
  const budgetPercent = Math.round((currentMonthCost / BUDGET) * 100);
  const budgetNearLimit = currentMonthCost / BUDGET > 0.8;

  // Checksheet
  const csTemplates = MOCK_CHECKSHEET_TEMPLATES.filter((t) => t.active).length;
  const csRecords = MOCK_CHECKSHEET_RECORDS;
  const csCompliance = csRecords.length > 0
    ? Math.round((csRecords.filter((r) => r.status === "complete").length / csRecords.length) * 100)
    : 0;

  // QC
  const qcScheduled = MOCK_QC_SCHEDULES.filter((s) => s.status === "scheduled").length;
  const qcMissed = MOCK_QC_SCHEDULES.filter((s) => s.status === "missed").length;

  return (
    <div className="space-y-5 sm:space-y-6">
      <h2 className="text-2xl font-bold sm:text-3xl">ภาพรวมระบบ</h2>

      <section aria-label="ตัวเลขภาพรวม" className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        <KpiCard label="งานซ่อมทั้งหมด" value={total} sub={`วิกฤติ ${critical} · ค้าง ${overdue}`} accentClass="border-l-primary"
          visual={<KpiIcon className="bg-primary/10 text-primary"><BarChart3 /></KpiIcon>} />
        <KpiCard label="อัตราเสร็จสิ้น" value={`${completionRate}%`} sub={`${complete} จาก ${total} งาน`} accentClass="border-l-success"
          visual={
            <svg viewBox="0 0 100 56" className="w-16 text-success">
              <path d="M 8 50 A 42 42 0 0 1 92 50" fill="none" className="stroke-muted" strokeWidth="10" />
              <path d="M 8 50 A 42 42 0 0 1 92 50" fill="none" stroke="currentColor" strokeWidth="10" pathLength="100" strokeDasharray={`${completionRate} 100`} />
            </svg>
          } />
        <KpiCard label="ผู้ใช้งานระบบ" value={activeUsers} sub={`ทั้งหมด ${totalUsers} บัญชี`} accentClass="border-l-blue-500"
          visual={
            <div className="flex w-20 gap-0.5">
              {Array.from({ length: totalUsers }, (_, index) => (
                <span key={index} className={cn("h-4 min-w-0 flex-1 rounded-sm", index < activeUsers ? "bg-primary" : "bg-muted")} />
              ))}
            </div>
          } />
        <KpiCard label="อะไหล่ต่ำ/หมด" value={lowStock} sub={`มูลค่าสต็อก ${formatStockPrice(stockValue(parts))}`} accentClass="border-l-amber-500"
          visual={<KpiIcon className="bg-amber-50 text-amber-700"><Package /></KpiIcon>} />
      </section>

      <section aria-label="รายการที่ต้องติดตาม" className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        {[
          { label: "PO รออนุมัติ", value: pendingPO, icon: ShoppingCart, color: "border-amber-200 bg-amber-50 text-amber-800" },
          { label: "ผู้ใช้รออนุมัติ", value: pendingUserApproval, icon: UserCheck, color: "border-blue-200 bg-blue-50 text-blue-800" },
          { label: "งานค้างเกิน 24 ชม.", value: overdue, icon: Clock, color: "border-orange-200 bg-orange-50 text-orange-800" },
          { label: "QC พลาด/ยังไม่ตรวจ", value: qcMissed, icon: AlertTriangle, color: "border-red-200 bg-red-50 text-red-800" },
        ].map(({ label, value, icon: Icon, color }) => (
          <Card key={label} className={cn("flex items-center gap-3 p-4", color)}>
            <Icon aria-hidden="true" className="h-6 w-6 shrink-0" />
            <div className="min-w-0">
              <p className="text-2xl font-bold leading-none tabular-nums">{value}</p>
              <p className="mt-1 text-sm font-medium">{label}</p>
            </div>
          </Card>
        ))}
      </section>

      <section aria-label="งบประมาณซ่อมบำรุง">
        <Card className="grid items-center gap-x-5 gap-y-3 p-4 sm:grid-cols-[auto_1fr_auto] sm:p-5 xl:grid-cols-[auto_auto_1fr_auto]">
          <div className="sm:col-span-3 xl:col-span-1">
            <SectionTitle icon={<DollarSign className="h-5 w-5" />} title="งบประมาณซ่อมบำรุง" />
          </div>
          <p className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
            <strong className="text-2xl">฿{currentMonthCost.toLocaleString("th-TH")}</strong>
            <span className="text-sm text-muted-foreground">/ ฿{BUDGET.toLocaleString("th-TH")}</span>
          </p>
          <div
            role="progressbar"
            aria-label="สัดส่วนงบประมาณที่ใช้"
            aria-valuenow={Math.min(budgetPercent, 100)}
            aria-valuetext={`ใช้ไป ${budgetPercent}%`}
            className="h-3 w-full overflow-hidden rounded-full bg-muted"
          >
            <div className={cn("h-full rounded-full", budgetNearLimit ? "bg-destructive" : "bg-success")} style={{ width: `${Math.min(currentMonthCost / BUDGET, 1) * 100}%` }} />
          </div>
          <span className={cn("w-fit rounded-full px-3 py-1 text-sm font-bold tabular-nums", budgetNearLimit ? "bg-red-100 text-red-800" : "bg-green-100 text-green-800")}>
            {budgetPercent}%
          </span>
        </Card>
      </section>

      <div className="grid gap-4 sm:gap-5 xl:grid-cols-[11fr_9fr]">
        <Card className="min-w-0 space-y-5 p-4 sm:p-5">
          <SectionTitle icon={<ChevronRight className="h-5 w-5" />} title="การไหลของงาน" />
          <dl className="space-y-3">
            {statusPipeline.map(({ key, label, count }) => (
              <div key={key} className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-2 sm:gap-3">
                <dt className="text-sm font-medium">{label}</dt>
                <dd className="grid grid-cols-[minmax(0,1fr)_2rem] items-center gap-2 text-right font-semibold tabular-nums">
                  <span aria-hidden="true" className="block h-3.5 overflow-hidden rounded-full bg-muted">
                    <span className="block h-full rounded-full" style={{ width: `${count / maxPipeline * 100}%`, backgroundColor: STATUS_BAR_COLOR[key] }} />
                  </span>
                  {count}
                </dd>
              </div>
            ))}
          </dl>
        </Card>

        <Card className="min-w-0 space-y-5 p-4 sm:p-5">
          <SectionTitle icon={<BarChart3 className="h-5 w-5" />} title="งานแยกตามหมวดหมู่" />
          {categoryData.length === 0 ? (
            <p className="text-sm text-muted-foreground">ยังไม่มีงานซ่อม</p>
          ) : (
            <dl className="space-y-3">
              {categoryData.map(({ name, count }) => (
                <div key={name} className="grid grid-cols-[minmax(0,35%)_minmax(0,1fr)] items-center gap-2 sm:gap-3">
                  <dt className="break-words text-sm font-medium">{name}</dt>
                  <dd className="grid grid-cols-[minmax(0,1fr)_2rem] items-center gap-2 text-right font-semibold tabular-nums">
                    <span aria-hidden="true" className="block h-4 rounded-full bg-muted">
                      <span className="block h-full rounded-full bg-primary" style={{ width: `${count / maxCategory * 100}%` }} />
                    </span>
                    {count}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </Card>
      </div>

      <div className="grid gap-4 sm:gap-5 xl:grid-cols-[2fr_1fr]">
        <Card className="min-w-0 space-y-4 p-4 sm:p-5">
          <SectionTitle icon={<TrendingUp className="h-5 w-5" />} title="แนวโน้มการแจ้งซ่อมและปิดงานรายเดือน" />
          <div className="h-64 sm:h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={MONTHLY_TREND} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="month" tick={{ fontSize: 13, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} tickMargin={8} />
                <YAxis width={36} tick={{ fontSize: 13, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} />
                <Tooltip content={<ChartTip />} />
                <Line type="monotone" dataKey="requests" stroke="hsl(var(--primary))" name="แจ้งซ่อม" strokeWidth={3} dot={{ r: 4 }} />
                <Line type="monotone" dataKey="completed" stroke="hsl(var(--success))" name="เสร็จสิ้น" strokeWidth={3} dot={{ r: 4 }} />
                <Legend iconType="circle" iconSize={9} formatter={(value) => <span className="text-sm text-foreground">{value}</span>} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="min-w-0 space-y-4 p-4 sm:p-5">
          <SectionTitle icon={<AlertTriangle className="h-5 w-5" />} title="สัดส่วนความสำคัญ" />
          {priorityData.length === 0 ? (
            <p className="text-sm text-muted-foreground">ยังไม่มีงานซ่อม</p>
          ) : (
            <>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={priorityData} innerRadius="55%" outerRadius="95%" paddingAngle={3} dataKey="value">
                      {priorityData.map(({ name, color }) => <Cell key={name} fill={color} />)}
                    </Pie>
                    <Tooltip content={<ChartTip />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                {priorityData.map(({ name, value, color }) => (
                  <div key={name} className="flex items-center justify-between gap-2">
                    <dt className="flex items-center gap-2">
                      <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                      {name}
                    </dt>
                    <dd className="font-semibold tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </Card>
      </div>

      <section aria-label="สรุปภาพรวมย่อย" className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        {[
          { label: "ทีมช่าง", value: `${Object.keys(TECHNICIAN_MAP).length} คน`, note: `ทำอยู่ ${doing}` },
          { label: "อะไหล่", value: parts.length, note: `ค้าง ${MOCK_SPARE_PART_REQUESTS.filter((r) => r.status === "pending").length}` },
          { label: "เช็คชีท", value: `${csTemplates} แบบ`, note: `เสร็จสิ้น ${csCompliance}%` },
          { label: "PM นัดหมาย", value: pmScheduled, note: "รอดำเนินการ" },
          { label: "QC นัดหมาย", value: qcScheduled, note: `พลาด ${qcMissed}` },
        ].map(({ label, value, note }) => (
          <Card key={label} className="space-y-1 p-4">
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="text-xl font-bold tabular-nums">{value}</p>
            <p className="text-sm text-muted-foreground">{note}</p>
          </Card>
        ))}
      </section>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
function MysqlOverview() {
  const [data, setData] = useState<{ total: number; completed: number; critical: number; overdue: number; accounts: number; active: number }>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    trialApi<NonNullable<typeof data>>("admin/overview", { signal: controller.signal })
      .then(setData)
      .catch((err: Error) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, []);
  return (
    <div className="space-y-5 sm:space-y-6">
      <h2 className="text-2xl font-bold sm:text-3xl">ภาพรวมระบบ</h2>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p role="status">กำลังโหลดภาพรวมจาก MySQL</p>}
      {data && (
        <section aria-label="ตัวเลขภาพรวม" className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:gap-4 xl:grid-cols-4">
          <KpiCard label="งานซ่อมทั้งหมด" value={data.total} sub={`วิกฤติ ${data.critical}`} accentClass="border-l-primary"
            visual={<KpiIcon><BarChart3 /></KpiIcon>} />
          <KpiCard label="อัตราเสร็จสิ้น" value={`${data.total ? Math.round(data.completed / data.total * 100) : 0}%`}
            sub={`${data.completed} จาก ${data.total} งาน`} accentClass="border-l-success"
            visual={<KpiIcon><ClipboardCheck /></KpiIcon>} />
          <KpiCard label="บัญชีทดลองใช้งาน" value={data.active} sub={`ทั้งหมด ${data.accounts} องค์กร`} accentClass="border-l-blue-500"
            visual={<KpiIcon><Users /></KpiIcon>} />
          <KpiCard label="งานค้างเกิน 24 ชม." value={data.overdue} accentClass="border-l-amber-500"
            visual={<KpiIcon><Clock /></KpiIcon>} />
        </section>
      )}
    </div>
  );
}

export default function SuperadminDashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const requests = useRequests();

  const searchParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const currentTab = (searchParams.get("tab") as NavKey) || "overview";
  const [activeNav, setActiveNavState] = useState<NavKey>(currentTab);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCompact, setSidebarCompact] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [expandedMenus, setExpandedMenus] = useState<Record<string, boolean>>(() => ({
    "work-requests": currentTab === "work-requests" || currentTab === "dispatch",
  }));

  useEffect(() => {
    if (useServerTrial) return;
    let tab = searchParams.get("tab") as NavKey;
    if (tab === "work-orders-unified") {
      tab = "work-requests";
    }
    if (tab && (NAV_ITEMS.some((n) => n.key === tab) || tab === "dispatch")) {
      setActiveNavState(tab);
      if (tab === "work-requests" || tab === "dispatch") {
        setExpandedMenus((prev) => ({ ...prev, "work-requests": true }));
      } else {
        setExpandedMenus((prev) => ({ ...prev, "work-requests": false }));
      }
    }
  }, [searchParams]);

  const setActiveNav = (tab: NavKey) => {
    setActiveNavState(tab);
    if (tab === "work-requests" || tab === "dispatch") {
      setExpandedMenus((prev) => ({ ...prev, "work-requests": true }));
    } else {
      setExpandedMenus((prev) => ({ ...prev, "work-requests": false }));
    }
    navigate(`/superadmin/dashboard?tab=${tab}`, { replace: true });
  };

  const kpi = useMemo(() => {
    const total = requests.length;
    const critical = requests.filter((r) => r.priority === "critical").length;
    const overdue = requests.filter((r) => r.status !== "complete" && hoursAgo(r.reported_time) > 24).length;
    const complete = requests.filter((r) => r.status === "complete").length;
    return { total, critical, overdue, complete };
  }, [requests]);

  const pendingPO = MOCK_PURCHASE_ORDERS.filter((p) => p.status === "pending").length;
  const pendingUser = MOCK_USER_APPROVAL_REQUESTS.filter((a) => a.status === "pending").length;
  const totalPending = pendingPO + pendingUser;


  return (
    <div className="fixed inset-0 flex flex-col bg-background overflow-hidden">
      {/* ── Top Header ─────────────────────────────────────────────────────── */}
      <AppNavbar
        role="superadmin"
        subtitle="Superadmin Console"
        titleAction={
          <button
            type="button"
            onClick={() => setSidebarCompact((compact) => !compact)}
            aria-label={sidebarCompact ? "ขยาย Sidebar" : "ย่อ Sidebar ให้เหลือเฉพาะไอคอน"}
            title={sidebarCompact ? "ขยาย Sidebar" : "ย่อ Sidebar ให้เหลือเฉพาะไอคอน"}
            className="hidden h-9 w-9 shrink-0 place-items-center rounded-md text-sidebar-foreground hover:bg-sidebar-accent focus-visible:outline focus-visible:outline-sidebar-ring lg:grid"
          >
            {sidebarCompact ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
          </button>
        }
        menu={{ open: sidebarOpen, toggle: () => setSidebarOpen((open) => !open) }}
        profileSummary={useServerTrial ? undefined : [
          { label: "งานทั้งหมด", value: kpi.total, dot: "bg-slate-500" },
          { label: "งานวิกฤติ", value: kpi.critical, dot: "bg-red-500" },
          { label: "ผู้ใช้งาน", value: MOCK_SYSTEM_USERS.filter((user) => user.status === "active").length, dot: "bg-blue-500" },
          { label: "เสร็จสิ้น", value: kpi.complete, dot: "bg-emerald-500" },
        ]}
        actionsClassName="hidden xl:flex"
        actions={useServerTrial ? undefined :
          <div className="flex items-center gap-2">
            {kpi.critical > 0 && (
              <span className="flex items-center gap-1.5 rounded-full bg-red-500/30 border border-red-400/40 px-3 py-1 text-xs font-semibold">
                <span className="h-2 w-2 rounded-full bg-red-400 animate-pulse" />
                วิกฤติ {kpi.critical}
              </span>
            )}
            {totalPending > 0 && (
              <span className="rounded-full bg-amber-500/30 border border-amber-400/40 px-3 py-1 text-xs font-semibold">
                รออนุมัติ {totalPending}
              </span>
            )}
            <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-medium">
              ทั้งหมด {kpi.total} งาน
            </span>
          </div>
        }
      />

      {/* ── Body: Sidebar + Content ─────────────────────────────────────────── */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Mobile overlay */}
        {sidebarOpen && (
          <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setSidebarOpen(false)} />
        )}

        {/* ── Sidebar ── */}
        <aside
          data-compact={sidebarCompact}
          className={cn(
            "group/sidebar fixed inset-y-0 left-0 z-40 lg:static lg:z-auto",
            "w-64 h-full shrink-0 flex flex-col bg-sidebar border-r border-sidebar-border shadow-2xl lg:shadow-none",
            "transition-transform duration-300 ease-in-out",
            sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
            sidebarCompact && "lg:w-16",
          )}
        >
          <div className="flex lg:hidden justify-end p-2 border-b border-sidebar-border shrink-0">
            <button
              onClick={() => setSidebarOpen(false)}
              className="text-sidebar-foreground/60 hover:text-sidebar-foreground p-1 shrink-0"
              aria-label="ปิดเมนู"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Navigation */}
          <nav aria-label="เมนู Superadmin" className="flex-1 min-h-0 p-2 space-y-2.5 overflow-y-auto">
            {(() => {
              const unassignedCount = requests.filter((r) => !r.assigned_to || r.status === "open").length;

              return NAV_GROUPS.map((group, groupIdx) => (
                <div key={group.title} className={cn("space-y-0.5", groupIdx > 0 && "pt-2 border-t border-sidebar-border/40")}>
                  <button
                    type="button"
                    aria-expanded={!collapsedGroups[group.title]}
                    aria-controls={`superadmin-nav-group-${groupIdx}`}
                    onClick={() => setCollapsedGroups((groups) => ({ ...groups, [group.title]: !groups[group.title] }))}
                    className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-[10px] font-bold tracking-[0.12em] text-sidebar-foreground/75 hover:bg-sidebar-accent focus-visible:outline focus-visible:outline-sidebar-ring lg:group-data-[compact=true]/sidebar:hidden"
                  >
                    <span className="shrink-0">{group.icon}</span>
                    <span>{group.title}</span>
                    <ChevronDown aria-hidden="true" className={cn("ml-auto h-3.5 w-3.5 shrink-0", collapsedGroups[group.title] && "-rotate-90")} />
                  </button>
                  <div id={`superadmin-nav-group-${groupIdx}`} className={cn("space-y-0.5", collapsedGroups[group.title] && "hidden lg:group-data-[compact=true]/sidebar:block")}>
                    {group.items.map((item) => {
                      const isActive = activeNav === item.key;
                      const isChildActive = item.children?.some((c) => activeNav === c.key);
                      const hasChildren = Boolean(item.children && item.children.length > 0);
                      const isExpanded = hasChildren
                        ? Boolean((isActive || isChildActive) && (expandedMenus[item.key] ?? true))
                        : false;

                      // When sub-menu is collapsed, combine unassigned dispatch count into parent badge
                      const rawBadge = item.key === "approvals"
                        ? totalPending
                        : item.key === "work-requests"
                        ? (isExpanded ? kpi.critical : kpi.critical + unassignedCount)
                        : 0;

                      // Always show badge whenever count > 0 (persistent notification)
                      const shouldShowBadge = !useServerTrial && rawBadge > 0;

                      return (
                        <div key={item.key} className="space-y-0.5">
                          <button
                            type="button"
                            aria-label={item.label}
                            aria-current={isActive ? "page" : undefined}
                            aria-expanded={hasChildren ? isExpanded : undefined}
                            title={item.label}
                            onClick={() => {
                              if (item.href) {
                                navigate(item.href);
                              } else {
                                if (hasChildren) {
                                  if (isActive) {
                                    // Toggle accordion if already active on parent page
                                    setExpandedMenus((prev) => ({
                                      ...prev,
                                      [item.key]: !isExpanded,
                                    }));
                                  } else {
                                    setActiveNav(item.key);
                                    setExpandedMenus((prev) => ({
                                      ...prev,
                                      [item.key]: true,
                                    }));
                                  }
                                } else {
                                  setActiveNav(item.key);
                                }
                              }
                              setSidebarOpen(false);
                            }}
                            className={cn(
                              "relative w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-all duration-150 lg:group-data-[compact=true]/sidebar:justify-center lg:group-data-[compact=true]/sidebar:px-0",
                              isActive
                                ? "bg-sidebar-primary text-sidebar-primary-foreground ring-1 ring-inset ring-brand/50 shadow-xs font-semibold"
                                : isChildActive
                                ? "text-sidebar-foreground font-semibold bg-sidebar-accent/50"
                                : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                            )}
                          >
                            <span className={cn("shrink-0", isActive ? "text-sidebar-primary-foreground" : "text-sidebar-foreground/60")}>
                              {item.icon}
                            </span>
                            <span className="text-sm font-medium truncate flex-1 min-w-0 lg:group-data-[compact=true]/sidebar:hidden">{item.label}</span>
                            {shouldShowBadge && (
                              <span
                                key={`${item.key}-${rawBadge}`}
                                className={cn(
                                  "min-w-5 h-5 px-1.5 rounded-full text-[10px] font-bold leading-none flex items-center justify-center select-none tabular-nums shadow-xs transition-all shrink-0 animate-badge-pop ml-auto",
                                  "lg:group-data-[compact=true]/sidebar:absolute lg:group-data-[compact=true]/sidebar:right-0 lg:group-data-[compact=true]/sidebar:top-0 lg:group-data-[compact=true]/sidebar:h-4 lg:group-data-[compact=true]/sidebar:min-w-4 lg:group-data-[compact=true]/sidebar:px-0.5",
                                  isActive
                                    ? "bg-red-500 text-white ring-2 ring-white shadow-md"
                                    : isChildActive
                                    ? "bg-red-500 text-white ring-2 ring-white/60 shadow-sm"
                                    : "bg-red-500 text-white ring-1 ring-white/20"
                                )}
                              >
                                {rawBadge}
                              </span>
                            )}
                          </button>

                          {/* Sub-items (กระดานมอบหมายงาน) with Silky-Smooth Grid Accordion */}
                          {hasChildren && (
                            <div
                              aria-hidden={!isExpanded}
                              className={cn(
                                "sidebar-submenu-wrapper",
                                isExpanded && "is-open"
                              )}
                            >
                              <div className="sidebar-submenu-inner">
                                <div className="ml-4 pl-2.5 border-l-2 border-sidebar-border/60 space-y-0.5 pt-1 lg:group-data-[compact=true]/sidebar:ml-0 lg:group-data-[compact=true]/sidebar:pl-0">
                                  {item.children!.map((sub) => {
                                    const isSubActive = activeNav === sub.key;
                                    const subBadge = !useServerTrial && sub.key === "dispatch" ? unassignedCount : 0;

                                    return (
                                      <button
                                        key={sub.key}
                                        type="button"
                                        aria-label={sub.label}
                                        aria-current={isSubActive ? "page" : undefined}
                                        tabIndex={isExpanded ? undefined : -1}
                                        title={sub.label}
                                        onClick={() => {
                                          setActiveNav(sub.key);
                                          setSidebarOpen(false);
                                        }}
                                        className={cn(
                                          "relative w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-left transition-all duration-150 text-xs lg:group-data-[compact=true]/sidebar:justify-center lg:group-data-[compact=true]/sidebar:px-0",
                                          isSubActive
                                            ? "bg-sidebar-primary text-sidebar-primary-foreground ring-1 ring-inset ring-brand/50 shadow-xs font-semibold"
                                            : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                                        )}
                                      >
                                        <span className={cn("shrink-0", isSubActive ? "text-sidebar-primary-foreground" : "text-sidebar-foreground/60")}>
                                          {sub.icon}
                                        </span>
                                        <span className="truncate flex-1 text-xs font-medium lg:group-data-[compact=true]/sidebar:hidden">{sub.label}</span>
                                        {subBadge > 0 && (
                                          <span
                                            key={`${sub.key}-${subBadge}`}
                                            className={cn(
                                              "min-w-5 h-5 px-1.5 rounded-full text-[10px] font-bold leading-none flex items-center justify-center select-none tabular-nums shrink-0 animate-badge-pop transition-all ml-auto",
                                              "lg:group-data-[compact=true]/sidebar:absolute lg:group-data-[compact=true]/sidebar:right-0 lg:group-data-[compact=true]/sidebar:top-0 lg:group-data-[compact=true]/sidebar:h-4 lg:group-data-[compact=true]/sidebar:min-w-4 lg:group-data-[compact=true]/sidebar:px-0.5",
                                              isSubActive
                                                ? "bg-red-500 text-white ring-2 ring-white shadow-md"
                                                : "bg-red-500 text-white ring-1 ring-white/20 shadow-xs"
                                            )}
                                          >
                                            {subBadge}
                                          </span>
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ));
            })()}
          </nav>
        </aside>

        {/* ── Main Content ── */}
        <main className="flex-1 min-w-0 min-h-0 overflow-y-auto">
          <div className="p-3.5 sm:p-5">
            {useServerTrial && !MYSQL_TABS.has(activeNav) ? (
              <Card className="space-y-2 p-5">
                <h2 className="text-xl font-bold">{NAV_ITEMS.find((item) => item.key === activeNav)?.label}</h2>
                <p className="text-muted-foreground">เมนูนี้รอเชื่อมข้อมูล MySQL</p>
              </Card>
            ) : <>
            {activeNav === "overview" && (useServerTrial ? <MysqlOverview /> : <OverviewSection requests={requests} />)}
            {activeNav === "users" && <SuperadminUserManagement embedded />}
            {activeNav === "work-requests" && <WorkOrderManagementUnified embedded />}
            {activeNav === "dispatch" && (
              <DispatchSection
                onNavigateToWorkOrders={() => setActiveNav("work-requests")}
                onSwitchToTableView={() => setActiveNav("work-requests")}
                totalRequestsCount={requests.length}
              />
            )}
            {activeNav === "spare-parts" && <SparePartsSection />}
            {activeNav === "pm" && <div className="maintenance-workspace"><PMPlanner /></div>}
            {activeNav === "qc" && <QCSection />}
            {activeNav === "approvals" && <ApprovalsSection />}
            {activeNav === "trial-keys" && <TrialKeysSection />}
            {activeNav === "settings" && <SettingsSection />}
            {activeNav === "audit-log" && <AuditLogSection />}
            </>}
          </div>
        </main>
      </div>
    </div>
  );
}
