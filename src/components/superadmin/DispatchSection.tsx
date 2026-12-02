import React, { useState, useMemo } from "react";
import {
  UserCheck,
  Wrench,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Users,
  Search,
  ListOrdered,
  ArrowLeftRight,
  List,
  Phone,
  MapPin,
  RefreshCw,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  CATEGORY_LABEL,
  PRIORITY_LABEL,
  TECHNICIAN_MAP,
  timeAgo,
  WorkRequest,
  MOCK_REQUESTS,
} from "@/lib/mockData";
import { MOCK_TEAM_TECHNICIANS, TeamTechnician } from "@/lib/teamMockData";
import { cn } from "@/lib/utils";
import AssignWorkModal, { AssignWorkPayload } from "./AssignWorkModal";

interface DispatchSectionProps {
  onNavigateToWorkOrders?: () => void;
  onSwitchToTableView?: () => void;
  totalRequestsCount?: number;
}

/** Same pill styles as WorkOrderManagementUnified's PRIORITY_BADGE. */
const PRIORITY_PILL: Record<string, { bg: string; dot: string }> = {
  critical: { bg: "bg-red-100 text-red-800 border-red-200", dot: "bg-red-500" },
  high: { bg: "bg-orange-50 text-orange-700 border-orange-200", dot: "bg-orange-500" },
  medium: { bg: "bg-blue-50 text-blue-700 border-blue-200", dot: "bg-blue-500" },
  low: { bg: "bg-gray-50 text-gray-700 border-gray-200", dot: "bg-gray-400" },
};

const PRIORITY_ACCENT: Record<string, string> = {
  critical: "border-l-red-500",
  high: "border-l-orange-500",
};

const MAX_ACTIVE_JOBS = 3;

function workloadStyle(activeJobs: number) {
  if (activeJobs === 0)
    return { label: "ว่าง", pill: "bg-emerald-50 text-emerald-700 border-emerald-200", bar: "bg-success" };
  if (activeJobs < MAX_ACTIVE_JOBS)
    return { label: `มีงาน ${activeJobs}`, pill: "bg-blue-50 text-blue-700 border-blue-200", bar: "bg-primary" };
  if (activeJobs === MAX_ACTIVE_JOBS)
    return { label: "เต็ม", pill: "bg-amber-50 text-amber-800 border-amber-200", bar: "bg-amber-500" };
  return { label: "เกินโหลด", pill: "bg-red-100 text-red-800 border-red-200", bar: "bg-destructive" };
}

/** Mirrors KpiCard in SuperadminDashboard's OverviewSection. */
function DispatchKpiCard({
  visual,
  label,
  value,
  sub,
  accentClass,
}: {
  visual: React.ReactNode;
  label: string;
  value: React.ReactNode;
  sub: string;
  accentClass: string;
}) {
  return (
    <Card className={cn("flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-l-4 p-4 sm:p-5", accentClass)}>
      <div className="min-w-0 space-y-1">
        <p className="text-sm font-semibold sm:text-base">{label}</p>
        <p className="text-3xl font-bold leading-none tabular-nums sm:text-4xl">{value}</p>
        <p className="text-sm text-muted-foreground">{sub}</p>
      </div>
      <div aria-hidden="true" className="shrink-0">{visual}</div>
    </Card>
  );
}

/** Mirrors SectionTitle in SuperadminDashboard's OverviewSection, plus a count pill. */
function PanelTitle({ icon, title, count }: { icon: React.ReactNode; title: string; count: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <div aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">{icon}</div>
      <h2 className="text-base font-semibold sm:text-lg">{title}</h2>
      <span className="ml-auto rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold tabular-nums">{count}</span>
    </div>
  );
}

const FILTER_TRIGGER =
  "h-10 sm:h-[38px] w-full text-xs font-medium bg-background border-border/80 hover:border-primary/50 focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all duration-200 shadow-2xs cursor-pointer";

export default function DispatchSection({
  onNavigateToWorkOrders,
  onSwitchToTableView,
  totalRequestsCount,
}: DispatchSectionProps) {
  const [requests, setRequests] = useState<WorkRequest[]>(() => [...MOCK_REQUESTS]);
  const [activeModalReq, setActiveModalReq] = useState<WorkRequest | null>(null);

  // Search & Filters for Queue
  const [queueSearch, setQueueSearch] = useState("");
  const [queueCategory, setQueueCategory] = useState("all");
  const [queuePriority, setQueuePriority] = useState("all");

  // Search & Filters for Technicians
  const [techSearch, setTechSearch] = useState("");
  const [techDept, setTechDept] = useState("all");
  const [techStatus, setTechStatus] = useState<"all" | "available" | "busy">("all");

  const switchToTable = onSwitchToTableView ?? onNavigateToWorkOrders;

  // Active unassigned or open requests
  const pendingQueue = useMemo(() => {
    return requests.filter((r) => {
      const isPending = !r.assigned_to || r.status === "open" || r.status === "assess";
      const matchSearch =
        queueSearch === "" ||
        r.request_id.toLowerCase().includes(queueSearch.toLowerCase()) ||
        r.issue_summary.toLowerCase().includes(queueSearch.toLowerCase()) ||
        r.asset_name.toLowerCase().includes(queueSearch.toLowerCase()) ||
        r.asset_location.toLowerCase().includes(queueSearch.toLowerCase());

      const matchCat = queueCategory === "all" || r.category === queueCategory;
      const matchPri = queuePriority === "all" || r.priority === queuePriority;

      return isPending && matchSearch && matchCat && matchPri;
    }).sort((a, b) => {
      // Critical first, then High, etc.
      const pMap: Record<string, number> = { critical: 4, high: 3, medium: 2, low: 1 };
      return (pMap[b.priority] || 0) - (pMap[a.priority] || 0);
    });
  }, [requests, queueSearch, queueCategory, queuePriority]);

  // Combine technicians
  const technicians: TeamTechnician[] = useMemo(() => {
    const list = [...MOCK_TEAM_TECHNICIANS];
    const existingIds = new Set(list.map((t) => t.id));

    Object.entries(TECHNICIAN_MAP).forEach(([id, t]) => {
      if (!existingIds.has(id)) {
        list.push({
          id,
          emp_id: id.replace("TECH", "TEC"),
          name: t.name,
          displayName: t.name.split(" ")[0] || t.name,
          role: t.name.includes("ไฟ")
            ? "ช่างไฟฟ้า"
            : t.name.includes("กล")
            ? "ช่างกล"
            : t.name.includes("แอร์")
            ? "ช่างแอร์"
            : "ช่างซ่อมบำรุง",
          department: t.department || "ฝ่ายซ่อมบำรุง",
          phone: "081-999-8877",
          email: `${id.toLowerCase()}@company.com`,
          status: "online",
          startDate: "1 ม.ค. 2565",
          experienceYears: "2 ปี",
          skills: t.skills || ["ซ่อมบำรุงทั่วไป"],
          avatarColor: "bg-slate-600",
          avatarChar: t.name.charAt(0) || "ช",
          jobsStats: { total: 4, assigned: 1, done: 2, inProgress: 1 },
          categoryStats: { generalRepair: 2, hvac: 1, installation: 1, inspection: 0 },
        });
      }
    });
    return list;
  }, []);

  // Filtered technicians
  const filteredTechnicians = useMemo(() => {
    return technicians.filter((t) => {
      const matchSearch =
        techSearch === "" ||
        t.name.toLowerCase().includes(techSearch.toLowerCase()) ||
        t.role.toLowerCase().includes(techSearch.toLowerCase()) ||
        t.id.toLowerCase().includes(techSearch.toLowerCase());

      let matchDept = true;
      if (techDept === "elec") matchDept = t.department.includes("ไฟ") || t.role.includes("ไฟ");
      if (techDept === "mech") matchDept = t.department.includes("กล") || t.role.includes("กล");
      if (techDept === "hvac") matchDept = t.department.includes("ปรับอากาศ") || t.role.includes("แอร์");

      const activeJobs = t.jobsStats.inProgress + t.jobsStats.assigned;
      let matchStatus = true;
      if (techStatus === "available") matchStatus = activeJobs <= 1;
      if (techStatus === "busy") matchStatus = activeJobs >= 2;

      return matchSearch && matchDept && matchStatus;
    });
  }, [technicians, techSearch, techDept, techStatus]);

  // Overall KPIs
  const stats = useMemo(() => {
    const pendingCount = requests.filter((r) => !r.assigned_to || r.status === "open").length;
    const doingCount = requests.filter((r) => r.status === "doing").length;
    const availableTechs = technicians.filter(
      (t) => t.jobsStats.inProgress + t.jobsStats.assigned <= 1
    ).length;
    const criticalPending = requests.filter(
      (r) => (!r.assigned_to || r.status === "open") && r.priority === "critical"
    ).length;

    return { pendingCount, doingCount, availableTechs, criticalPending };
  }, [requests, technicians]);

  const availableSegments = technicians.length > 0
    ? Math.round((stats.availableTechs / technicians.length) * 10)
    : 0;

  // Handle assignment completion
  const handleConfirmAssignment = (payload: AssignWorkPayload) => {
    setRequests((prev) =>
      prev.map((r) =>
        r.request_id === payload.requestId
          ? {
              ...r,
              assigned_to: payload.technicianId,
              status: payload.autoStart ? "doing" : "open",
            }
          : r
      )
    );

    toast.success(
      `มอบหมายงาน ${payload.requestId} ให้ช่าง ${payload.technicianName} สำเร็จ (${
        payload.scheduleType === "urgent" ? "เริ่มทันที" : `นัดหมาย ${payload.scheduledDate}`
      })`
    );

    setActiveModalReq(null);
  };

  return (
    <div className="space-y-4 sm:space-y-5 animate-in fade-in duration-200">
      {/* ── ① Header (same action bar as WorkOrderManagementUnified embedded) ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card p-3.5 sm:p-4 rounded-xl border border-border/80 shadow-2xs">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-primary shrink-0" />
              <span>ศูนย์จ่ายงานและมอบหมายช่าง</span>
            </h1>
            <Badge className="hidden sm:inline-flex bg-primary/10 text-primary border-primary/20 hover:bg-primary/10 text-[10px] px-2 py-0.5 whitespace-nowrap">
              จ่ายงาน & ติดตามภาระงาน
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            เลือกงานจากคิวทางซ้าย แล้วกด “มอบหมายช่าง” · ดูภาระงานของช่างทางขวา
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {switchToTable && (
            <div className="flex items-center border border-border rounded-lg p-0.5 bg-muted/40 shrink-0">
              <button
                type="button"
                onClick={switchToTable}
                className="px-2 sm:px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1 transition-all text-muted-foreground hover:text-foreground"
                title="ไปที่ตารางงานซ่อมทั้งหมด"
              >
                <List className="h-3.5 w-3.5" />
                <span>ตาราง{totalRequestsCount !== undefined ? ` (${totalRequestsCount})` : ""}</span>
              </button>
              <button
                type="button"
                aria-current="page"
                className="px-2 sm:px-2.5 py-1 rounded text-xs flex items-center gap-1 transition-all bg-background text-foreground shadow-2xs font-semibold"
              >
                <UserCheck className="h-3.5 w-3.5" />
                <span>จ่ายงาน</span>
              </button>
            </div>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => setRequests([...MOCK_REQUESTS])}
            className="h-8 text-xs text-muted-foreground hover:text-foreground"
            title="รีเซ็ตข้อมูลตัวอย่าง"
          >
            <RefreshCw className="h-3.5 w-3.5 sm:mr-1.5" />
            <span className="hidden sm:inline">รีเซ็ต</span>
          </Button>
        </div>
      </div>

      {/* ── ② KPI Cards (same as OverviewSection KpiCard) ── */}
      <section aria-label="ตัวเลขการจ่ายงาน" className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        <DispatchKpiCard
          label="รอมอบหมาย"
          value={stats.pendingCount}
          sub="ยังไม่มีช่างรับผิดชอบ"
          accentClass="border-l-amber-500"
          visual={<Clock className="h-11 w-11 rounded-lg bg-amber-50 p-2.5 text-amber-700" />}
        />
        <DispatchKpiCard
          label="วิกฤติรอจ่ายงาน"
          value={stats.criticalPending}
          sub="ต้องจ่ายงานทันที"
          accentClass="border-l-destructive"
          visual={<AlertTriangle className="h-11 w-11 rounded-lg bg-red-50 p-2.5 text-destructive" />}
        />
        <DispatchKpiCard
          label="กำลังดำเนินการ"
          value={stats.doingCount}
          sub="ช่างกำลังปฏิบัติงาน"
          accentClass="border-l-primary"
          visual={<Wrench className="h-11 w-11 rounded-lg bg-primary/10 p-2.5 text-primary" />}
        />
        <DispatchKpiCard
          label="ช่างพร้อมรับงาน"
          value={
            <>
              {stats.availableTechs}
              <span className="text-lg font-semibold text-muted-foreground"> / {technicians.length}</span>
            </>
          }
          sub="ว่าง หรือมีงาน ≤ 1"
          accentClass="border-l-success"
          visual={
            <div className="flex w-24 gap-0.5">
              {Array.from({ length: 10 }, (_, index) => (
                <span key={index} className={cn("h-4 min-w-0 flex-1 rounded-sm", index < availableSegments ? "bg-primary" : "bg-muted")} />
              ))}
            </div>
          }
        />
      </section>

      {/* ── Main Dispatch Workspace: 2-Column Layout ── */}
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12 items-start">
        {/* ── ③④ Left: Dispatch Queue ── */}
        <Card className="lg:col-span-7 min-w-0 space-y-4 p-4 sm:p-5">
          <PanelTitle icon={<ListOrdered className="h-5 w-5" />} title="คิวรอมอบหมาย" count={`${pendingQueue.length} รายการ`} />

          <div className="space-y-1.5">
            <div className="flex flex-col md:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="ค้นหารหัสงาน, อาการ, เครื่องจักร..."
                  value={queueSearch}
                  onChange={(e) => setQueueSearch(e.target.value)}
                  className="pl-9 h-10 sm:h-[38px] text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2 md:w-[340px]">
                <Select value={queueCategory} onValueChange={setQueueCategory}>
                  <SelectTrigger aria-label="กรองตามหมวดหมู่" className={FILTER_TRIGGER}>
                    <SelectValue placeholder="หมวดหมู่: ทั้งหมด" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" className="text-xs font-semibold">หมวดหมู่: ทั้งหมด</SelectItem>
                    {Object.entries(CATEGORY_LABEL).map(([val, label]) => (
                      <SelectItem key={val} value={val} className="text-xs">
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={queuePriority} onValueChange={setQueuePriority}>
                  <SelectTrigger aria-label="กรองตามความสำคัญ" className={FILTER_TRIGGER}>
                    <SelectValue placeholder="ความสำคัญ: ทั้งหมด" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" className="text-xs font-semibold">ความสำคัญ: ทั้งหมด</SelectItem>
                    {Object.entries(PRIORITY_LABEL).map(([val, label]) => (
                      <SelectItem key={val} value={val} className="text-xs">
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">เรียงตามความสำคัญ → เวลาที่แจ้ง</p>
          </div>

          <div className="space-y-3 max-h-[580px] overflow-y-auto pr-1">
            {pendingQueue.length === 0 ? (
              <div className="py-12 text-center text-muted-foreground border border-dashed rounded-xl">
                <CheckCircle2 className="h-8 w-8 text-success mx-auto mb-2 opacity-70" />
                <p className="text-sm font-semibold text-foreground">ไม่มีงานค้างที่รอมอบหมาย</p>
                <p className="text-xs text-muted-foreground mt-1">
                  งานทั้งหมดได้รับการจ่ายให้ช่างผู้รับผิดชอบเรียบร้อยแล้ว
                </p>
              </div>
            ) : (
              pendingQueue.map((req) => {
                const pill = PRIORITY_PILL[req.priority] || PRIORITY_PILL.medium;
                const currentTech = req.assigned_to ? TECHNICIAN_MAP[req.assigned_to] : null;

                return (
                  <Card
                    key={req.request_id}
                    className={cn(
                      "p-4 shadow-2xs border-l-4 space-y-2.5",
                      PRIORITY_ACCENT[req.priority] || "border-l-primary"
                    )}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-bold text-xs text-foreground bg-muted/60 px-2 py-0.5 rounded">
                          {req.request_id}
                        </span>
                        <span className={cn("inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap", pill.bg)}>
                          <span className={cn("h-1.5 w-1.5 rounded-full", pill.dot)} />
                          {PRIORITY_LABEL[req.priority] || req.priority}
                        </span>
                        <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium border bg-gray-50 text-gray-700 border-gray-200">
                          {CATEGORY_LABEL[req.category as keyof typeof CATEGORY_LABEL] || req.category}
                        </span>
                      </div>
                      <span className="text-xs text-muted-foreground flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {timeAgo(req.reported_time)}
                      </span>
                    </div>

                    <div>
                      <h4 className="font-bold text-sm text-foreground leading-snug">{req.issue_summary}</h4>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground mt-1">
                        <span className="flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-amber-600 shrink-0" />
                          {req.asset_name} · {req.asset_location}
                        </span>
                        <span>ผู้แจ้ง: {req.reported_by}</span>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-border/60 flex flex-wrap items-center justify-between gap-2">
                      {currentTech || req.assigned_to ? (
                        <div className="flex items-center gap-1.5 text-xs min-w-0">
                          <div className="h-6 w-6 rounded-full bg-blue-100 text-blue-700 font-bold text-[10px] grid place-items-center shrink-0">
                            {(currentTech?.name || req.assigned_to || "").charAt(0)}
                          </div>
                          <span className="text-muted-foreground">ช่างเดิม:</span>
                          <strong className="text-foreground truncate">{currentTech?.name || req.assigned_to}</strong>
                        </div>
                      ) : (
                        <span className="text-[11px] text-amber-700 bg-amber-50 px-2 py-0.5 rounded font-medium border border-amber-200">
                          ยังไม่มีผู้รับงาน
                        </span>
                      )}

                      {req.assigned_to ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setActiveModalReq(req)}
                          className="h-8 px-2.5 text-xs font-semibold text-primary hover:text-primary-foreground hover:bg-primary border-primary/30 shadow-2xs gap-1.5 ml-auto"
                        >
                          <ArrowLeftRight className="h-3.5 w-3.5" />
                          เปลี่ยนช่าง
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          onClick={() => setActiveModalReq(req)}
                          className="h-8 px-3 text-xs font-semibold shadow-2xs gap-1.5 ml-auto"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          มอบหมายช่าง
                        </Button>
                      )}
                    </div>
                  </Card>
                );
              })
            )}
          </div>
        </Card>

        {/* ── ⑤⑥ Right: Technician workload ── */}
        <Card className="lg:col-span-5 min-w-0 space-y-4 p-4 sm:p-5">
          <PanelTitle icon={<Users className="h-5 w-5" />} title="ภาระงานทีมช่าง" count={`${filteredTechnicians.length} คน`} />

          <div className="space-y-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="ค้นหาชื่อช่าง หรือรหัส..."
                value={techSearch}
                onChange={(e) => setTechSearch(e.target.value)}
                className="pl-9 h-10 sm:h-[38px] text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Select value={techDept} onValueChange={setTechDept}>
                <SelectTrigger aria-label="กรองตามแผนกช่าง" className={FILTER_TRIGGER}>
                  <SelectValue placeholder="แผนก: ทั้งหมด" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs font-semibold">แผนก: ทั้งหมด</SelectItem>
                  <SelectItem value="elec" className="text-xs">⚡ ไฟฟ้า</SelectItem>
                  <SelectItem value="mech" className="text-xs">⚙️ เครื่องกล</SelectItem>
                  <SelectItem value="hvac" className="text-xs">❄️ ระบบปรับอากาศ</SelectItem>
                </SelectContent>
              </Select>

              <Select value={techStatus} onValueChange={(val) => setTechStatus(val as typeof techStatus)}>
                <SelectTrigger aria-label="กรองตามสถานะช่าง" className={FILTER_TRIGGER}>
                  <SelectValue placeholder="สถานะ: ทั้งหมด" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs font-semibold">สถานะ: ทั้งหมด</SelectItem>
                  <SelectItem value="available" className="text-xs">ว่าง (≤ 1 งาน)</SelectItem>
                  <SelectItem value="busy" className="text-xs">มีงาน (≥ 2 งาน)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2.5 max-h-[580px] overflow-y-auto pr-1">
            {filteredTechnicians.length === 0 ? (
              <div className="py-10 text-center text-sm text-muted-foreground border border-dashed rounded-xl">
                ไม่พบช่างที่ตรงกับเงื่อนไข
              </div>
            ) : (
              filteredTechnicians.map((t) => {
                const activeJobs = t.jobsStats.inProgress + t.jobsStats.assigned;
                const load = workloadStyle(activeJobs);
                const loadPercent = Math.min(activeJobs / MAX_ACTIVE_JOBS, 1) * 100;

                return (
                  <Card key={t.id} className="p-3.5 sm:p-4 shadow-2xs space-y-2.5">
                    <div className="flex items-center gap-2.5">
                      <div className="h-9 w-9 rounded-full bg-blue-100 text-blue-700 font-bold text-sm grid place-items-center shrink-0">
                        {t.avatarChar || t.name.charAt(0)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-foreground truncate">
                          {t.name}{" "}
                          <span className="text-[11px] font-normal text-muted-foreground">{t.id}</span>
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {t.role} · {t.department}
                        </p>
                      </div>
                      <span className={cn("shrink-0 px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap", load.pill)}>
                        {load.label}
                      </span>
                    </div>

                    <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_2.5rem] items-center gap-2 text-xs">
                      <span className="text-muted-foreground">ภาระงาน</span>
                      <span
                        role="progressbar"
                        aria-label={`ภาระงานของ ${t.name}`}
                        aria-valuenow={activeJobs}
                        aria-valuemax={MAX_ACTIVE_JOBS}
                        className="block h-3 overflow-hidden rounded-full bg-muted"
                      >
                        <span className={cn("block h-full rounded-full", load.bar)} style={{ width: `${loadPercent}%` }} />
                      </span>
                      <span className="text-right font-semibold tabular-nums">
                        {activeJobs}/{MAX_ACTIVE_JOBS}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      {t.skills.slice(0, 2).map((s) => (
                        <span key={s} className="px-2 py-px rounded-full border border-border bg-background text-[11px] text-muted-foreground">
                          {s}
                        </span>
                      ))}
                      {t.phone && (
                        <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
                          <Phone className="h-3 w-3" />
                          {t.phone}
                        </span>
                      )}
                    </div>
                  </Card>
                );
              })
            )}
          </div>
        </Card>
      </div>

      {/* ── Assign Work Modal ── */}
      <AssignWorkModal
        isOpen={Boolean(activeModalReq)}
        onClose={() => setActiveModalReq(null)}
        request={activeModalReq}
        onConfirm={handleConfirmAssignment}
      />
    </div>
  );
}
