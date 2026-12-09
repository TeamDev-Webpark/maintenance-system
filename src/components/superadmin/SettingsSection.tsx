import { serializeCsv } from "@/lib/csv";
import { readInventory } from "@/lib/inventoryStorage";
import { readBrowserStorage, writeBrowserStorage } from "@/lib/browserStorage";
import { TablePagination, useTablePagination } from "@/components/TablePagination";
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Settings, Building2, Clock, Bell, Download, Plus, Edit2, Trash2, Save,
  Search, CheckCircle2, AlertTriangle, XCircle, Wrench, Package, Users, Database,
  Banknote,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  MOCK_MACHINES_MASTER,
  SystemMachineMaster,
  MOCK_SYSTEM_CONFIG,
  SystemSettingsConfig,
  MOCK_REQUESTS,
  MOCK_SYSTEM_USERS,
  MOCK_AUDIT_LOGS,
} from "@/lib/mockData";
import { toast } from "sonner";

type SettingsTab = "machines" | "sla" | "budget" | "backup";

// Same pill colours as PRIORITY_BADGE in WorkOrderManagementUnified / DispatchSection
const PILL = {
  red: { bg: "bg-red-100 text-red-800 border-red-200", dot: "bg-red-500" },
  orange: { bg: "bg-orange-50 text-orange-700 border-orange-200", dot: "bg-orange-500" },
  blue: { bg: "bg-blue-50 text-blue-700 border-blue-200", dot: "bg-blue-500" },
  gray: { bg: "bg-gray-50 text-gray-700 border-gray-200", dot: "bg-gray-400" },
  emerald: { bg: "bg-emerald-50 text-emerald-700 border-emerald-200", dot: "bg-emerald-500" },
  amber: { bg: "bg-amber-50 text-amber-800 border-amber-200", dot: "bg-amber-500" },
};

const CRITICAL_LEVEL: Record<SystemMachineMaster["critical_level"], { label: string; pill: keyof typeof PILL }> = {
  high: { label: "สูง", pill: "red" },
  medium: { label: "ปานกลาง", pill: "orange" },
  low: { label: "ต่ำ", pill: "gray" },
  unknown: { label: "ไม่ระบุ", pill: "gray" },
};

const MACHINE_STATUS: Record<SystemMachineMaster["status"], { label: string; pill: keyof typeof PILL }> = {
  operational: { label: "ปกติ", pill: "emerald" },
  warning: { label: "เตือน", pill: "amber" },
  down: { label: "หยุดทำงาน", pill: "red" },
  maintenance: { label: "กำลังซ่อมบำรุง", pill: "blue" },
  unknown: { label: "ไม่ระบุ", pill: "gray" },
};

function Pill({ tone, children }: { tone: keyof typeof PILL; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap",
        PILL[tone].bg
      )}
    >
      <span aria-hidden="true" className={cn("h-1.5 w-1.5 rounded-full", PILL[tone].dot)} />
      {children}
    </span>
  );
}

function PanelTitle({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <div aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">{icon}</div>
      <h2 className="text-base font-semibold sm:text-lg">{title}</h2>
    </div>
  );
}

const FILTER_TRIGGER =
  "h-10 sm:h-[38px] w-full text-xs font-medium bg-background border-border/80 hover:border-primary/50 focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all duration-200 shadow-2xs cursor-pointer";

const fmtBaht = (n: number) => n.toLocaleString("th-TH");

const machinesKey = "fixflow:system-machines";
const settingsKey = "fixflow:system-settings";

export function SettingsSection() {
  const [activeTab, setActiveTab] = useState<SettingsTab>("machines");

  // Machines Master State
  const [machines, setMachines] = useState<SystemMachineMaster[]>(() => readBrowserStorage(machinesKey, MOCK_MACHINES_MASTER));
  const [machineModalOpen, setMachineModalOpen] = useState(false);
  const [editingMachine, setEditingMachine] = useState<SystemMachineMaster | null>(null);
  const [machineForm, setMachineForm] = useState({
    code: "",
    name: "",
    zone: "Zone A",
    building: "Main Plant",
    line: "Line 1",
    status: "operational" as SystemMachineMaster["status"],
    critical_level: "high" as SystemMachineMaster["critical_level"],
  });

  // System Configuration State
  const [config, setConfig] = useState<SystemSettingsConfig>(() => ({ ...MOCK_SYSTEM_CONFIG, ...readBrowserStorage<Partial<SystemSettingsConfig>>(settingsKey, {}) }));

  // Machine CRUD
  const openAddMachine = () => {
    setEditingMachine(null);
    setMachineForm({
      code: `MC-${String(machines.length + 1).padStart(2, "0")}`,
      name: "",
      zone: "Zone A",
      building: "Main Plant",
      line: "Line 1",
      status: "operational",
      critical_level: "medium",
    });
    setMachineModalOpen(true);
  };

  const openEditMachine = (m: SystemMachineMaster) => {
    setEditingMachine(m);
    setMachineForm({
      code: m.code,
      name: m.name,
      zone: m.zone,
      building: m.building,
      line: m.line,
      status: m.status,
      critical_level: m.critical_level,
    });
    setMachineModalOpen(true);
  };

  const handleSaveMachine = (e: React.FormEvent) => {
    e.preventDefault();
    const fields = { ...machineForm, code: machineForm.code.trim(), name: machineForm.name.trim() };
    if (!fields.code || !fields.name) {
      toast.error("กรุณากรอกรหัสและชื่อเครื่องจักร");
      return;
    }
    const current = readBrowserStorage(machinesKey, MOCK_MACHINES_MASTER);
    if (editingMachine && !current.some((machine) => machine.id === editingMachine.id)) {
      toast.error("ไม่พบเครื่องจักรนี้ กรุณาโหลดรายการใหม่");
      setMachines(current);
      setMachineModalOpen(false);
      return;
    }
    if (current.some((machine) => machine.id !== editingMachine?.id &&
      machine.code.trim().toLowerCase() === fields.code.toLowerCase())) {
      toast.error("รหัสเครื่องจักรนี้ถูกใช้แล้ว");
      return;
    }
    const next = editingMachine
      ? current.map((machine) => machine.id === editingMachine.id ? { ...machine, ...fields } : machine)
      : [...current, { ...fields, id: crypto.randomUUID(), installed_date: new Date().toISOString().split("T")[0] }];
    if (!saveMachines(next)) return;
    toast.success(editingMachine ? `อัปเดตเครื่องจักร ${fields.code} สำเร็จ` : `เพิ่มเครื่องจักร ${fields.code} เข้าระบบเรียบร้อยแล้ว`);
    setMachineModalOpen(false);
  };

  function saveMachines(next: SystemMachineMaster[]) {
    if (!writeBrowserStorage(machinesKey, next)) {
      toast.error("บันทึกข้อมูลเครื่องจักรไม่สำเร็จ");
      return false;
    }
    setMachines(next);
    return true;
  }

  const handleDeleteMachine = (id: string, code: string) => {
    if (confirm(`คุณต้องการลบเครื่องจักร ${code} หรือไม่?`)) {
      if (!saveMachines(readBrowserStorage(machinesKey, MOCK_MACHINES_MASTER).filter((m) => m.id !== id))) return;
      toast.success(`ลบเครื่องจักร ${code} ออกจากระบบแล้ว`);
    }
  };

  // Save Settings Config
  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!writeBrowserStorage(settingsKey, config)) {
      toast.error("บันทึกการตั้งค่าระบบไม่สำเร็จ");
      return;
    }
    toast.success("บันทึกการตั้งค่าระบบเรียบร้อยแล้ว");
  };

  // Export Helpers
  const downloadFile = (content: string, filename: string, type: string) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const exportWorkOrdersCSV = () => {
    const headers = ["ID", "Title", "Machine", "Location", "Priority", "Status", "Reporter", "Technician", "ReportedTime"];
    const rows = MOCK_REQUESTS.map((r) => [
      r.request_id,
      r.issue_summary,
      r.asset_name,
      r.asset_location,
      r.priority,
      r.status,
      r.reported_by,
      r.assigned_to || "",
      r.reported_time,
    ]);
    const csv = serializeCsv([headers, ...rows]);
    downloadFile("\uFEFF" + csv, `FixFlow_WorkOrders_${new Date().toISOString().split("T")[0]}.csv`, "text/csv;charset=utf-8;");
    toast.success("ส่งออกข้อมูลงานซ่อม (CSV) สำเร็จ");
  };

  const exportSparePartsCSV = () => {
    const headers = ["PartNo", "Name", "Category", "Stock", "MinStock", "UnitPrice", "Location", "Supplier"];
    const rows = readInventory().parts.map((p) => [
      p.part_id,
      p.name,
      p.category,
      p.stock,
      p.min_stock,
      p.unit_price,
      p.location,
      p.supplier || "",
    ]);
    const csv = serializeCsv([headers, ...rows]);
    downloadFile("\uFEFF" + csv, `FixFlow_SpareParts_${new Date().toISOString().split("T")[0]}.csv`, "text/csv;charset=utf-8;");
    toast.success("ส่งออกคลังอะไหล่ (CSV) สำเร็จ");
  };

  const exportUsersCSV = () => {
    const headers = ["EmpID", "Name", "Username", "Role", "Department", "Position", "Email", "Status"];
    const rows = MOCK_SYSTEM_USERS.map((u) => [
      u.emp_id,
      u.name,
      u.username,
      u.role,
      u.department,
      u.position,
      u.email,
      u.status,
    ]);
    const csv = serializeCsv([headers, ...rows]);
    downloadFile("\uFEFF" + csv, `FixFlow_SystemUsers_${new Date().toISOString().split("T")[0]}.csv`, "text/csv;charset=utf-8;");
    toast.success("ส่งออกข้อมูลผู้ใช้งาน (CSV) สำเร็จ");
  };

  const exportFullSnapshotJSON = () => {
    const snapshot = {
      exported_at: new Date().toISOString(),
      system: "Maintenance Operations ISO 55001",
      config,
      machines,
      work_orders: MOCK_REQUESTS,
      spare_parts: readInventory().parts,
      users: MOCK_SYSTEM_USERS,
      audit_logs: MOCK_AUDIT_LOGS,
    };
    downloadFile(
      JSON.stringify(snapshot, null, 2),
      `FixFlow_System_Snapshot_${new Date().toISOString().split("T")[0]}.json`,
      "application/json"
    );
    toast.success("ดาวน์โหลด System Snapshot (JSON) สมบูรณ์");
  };

  // Machine table filters (same toolbar pattern as WorkOrderManagementUnified)
  const [machineSearch, setMachineSearch] = useState("");
  const [zoneFilter, setZoneFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [levelFilter, setLevelFilter] = useState("all");

  const zones = useMemo(() => Array.from(new Set(machines.map((m) => m.zone).filter((zone) => zone.trim() !== ""))).sort(), [machines]);

  const statusCounts = useMemo(() => {
    const counts: Record<SystemMachineMaster["status"], number> = { operational: 0, warning: 0, down: 0, maintenance: 0, unknown: 0 };
    machines.forEach((m) => { counts[m.status] += 1; });
    return counts;
  }, [machines]);

  const filteredMachines = useMemo(() => {
    const q = machineSearch.trim().toLowerCase();
    return machines.filter((m) => {
      if (zoneFilter !== "all" && m.zone !== zoneFilter) return false;
      if (statusFilter !== "all" && m.status !== statusFilter) return false;
      if (levelFilter !== "all" && m.critical_level !== levelFilter) return false;
      if (!q) return true;
      return [m.code, m.name, m.line, m.zone, m.building].some((v) => v.toLowerCase().includes(q));
    });
  }, [machines, machineSearch, zoneFilter, statusFilter, levelFilter]);
  const pagination = useTablePagination(filteredMachines, JSON.stringify([machineSearch, zoneFilter, statusFilter, levelFilter]));

  const tabs: { key: SettingsTab; label: string; icon: React.ReactNode; count?: number }[] = [
    { key: "machines", label: "เครื่องจักร", icon: <Building2 className="h-3.5 w-3.5" />, count: machines.length },
    { key: "sla", label: "SLA & แจ้งเตือน", icon: <Clock className="h-3.5 w-3.5" /> },
    { key: "budget", label: "งบประมาณ & วงเงิน", icon: <Banknote className="h-3.5 w-3.5" /> },
    { key: "backup", label: "สำรอง & ส่งออก", icon: <Download className="h-3.5 w-3.5" /> },
  ];

  const statusSummary: {
    key: SystemMachineMaster["status"];
    label: string;
    icon: React.ReactNode;
    color: string;
  }[] = [
      { key: "operational", label: "ปกติ", icon: <CheckCircle2 className="h-5 w-5 shrink-0" />, color: "border-emerald-200 bg-emerald-50 text-emerald-700" },
      { key: "warning", label: "เตือน", icon: <AlertTriangle className="h-5 w-5 shrink-0" />, color: "border-amber-200 bg-amber-50 text-amber-800" },
      { key: "down", label: "หยุดทำงาน", icon: <XCircle className="h-5 w-5 shrink-0" />, color: "border-red-200 bg-red-50 text-red-800" },
      { key: "maintenance", label: "กำลังซ่อมบำรุง", icon: <Wrench className="h-5 w-5 shrink-0" />, color: "border-blue-200 bg-blue-50 text-blue-800" },
    ];

  const slaRows: { key: "sla_critical_hours" | "sla_high_hours" | "sla_normal_hours" | "sla_low_hours"; label: string; tone: keyof typeof PILL; id: string }[] = [
    { key: "sla_critical_hours", label: "วิกฤติ", tone: "red", id: "sla-critical-input" },
    { key: "sla_high_hours", label: "สูง", tone: "orange", id: "sla-high-input" },
    { key: "sla_normal_hours", label: "ปกติ", tone: "blue", id: "sla-normal-input" },
    { key: "sla_low_hours", label: "ต่ำ", tone: "gray", id: "sla-low-input" },
  ];

  const notifyRows: { key: "auto_escalation" | "line_notify_enabled" | "email_notify_enabled"; title: string; desc: string }[] = [
    { key: "auto_escalation", title: "ยกระดับอัตโนมัติ", desc: "ส่งงานวิกฤติที่ค้างเกิน SLA ไปถึงผู้จัดการ" },
    { key: "line_notify_enabled", title: "LINE Notify", desc: "แจ้งเข้ากลุ่มไลน์ฝ่ายซ่อมบำรุง" },
    { key: "email_notify_enabled", title: "อีเมลแจ้งเตือน", desc: "สรุปรายวันและแจ้งเหตุฉุกเฉิน" },
  ];

  const budgetFields: { key: "monthly_budget" | "po_manager_limit" | "po_exec_limit"; label: string; hint?: string; id: string }[] = [
    { key: "monthly_budget", label: "งบซ่อมบำรุงต่อเดือน", id: "monthly-budget-input" },
    { key: "po_manager_limit", label: "วงเงินที่ผู้จัดการอนุมัติได้", hint: "เกินยอดนี้ส่งต่อผู้บริหาร", id: "po-mgr-limit-input" },
    { key: "po_exec_limit", label: "วงเงินที่ผู้บริหารอนุมัติได้", hint: "เกินยอดนี้ส่งต่อ Superadmin", id: "po-exec-limit-input" },
  ];

  const exportCards = [
    {
      title: "ใบแจ้งซ่อม",
      meta: `${MOCK_REQUESTS.length} รายการ · ทุกสถานะและประวัติการซ่อม`,
      icon: <Wrench className="h-6 w-6" />,
      tile: "bg-primary/10 text-primary",
      onClick: exportWorkOrdersCSV,
    },
    {
      title: "คลังอะไหล่",
      meta: `${readInventory().parts.length} รายการ · คงเหลือ, ที่เก็บ, มูลค่า`,
      icon: <Package className="h-6 w-6" />,
      tile: "bg-amber-50 text-amber-700",
      onClick: exportSparePartsCSV,
    },
    {
      title: "ผู้ใช้งาน",
      meta: `${MOCK_SYSTEM_USERS.length} บัญชี · บทบาทและแผนก`,
      icon: <Users className="h-6 w-6" />,
      tile: "bg-emerald-50 text-emerald-700",
      onClick: exportUsersCSV,
    },
  ];

  return (
    <div className="space-y-4 sm:space-y-5 animate-in fade-in duration-200">
      {/* ── ① Header (same action bar as DispatchSection / Unified embedded) ── */}
      <div className="bg-card p-3.5 sm:p-4 rounded-xl border border-border/80 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2">
            <Settings className="h-5 w-5 text-primary shrink-0" />
            <span>ตั้งค่าระบบ</span>
          </h1>
          <Badge className="hidden sm:inline-flex bg-primary/10 text-primary border-primary/20 hover:bg-primary/10 text-[10px] px-2 py-0.5 whitespace-nowrap">
            เฉพาะ Superadmin
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground mt-0.5">
          ข้อมูลเครื่องจักร · กฎ SLA และการแจ้งเตือน · งบประมาณและวงเงินอนุมัติ · สำรองข้อมูล
        </p>
      </div>

      {/* ── ② Tabs (same segmented control as the Unified view toggle) ── */}
      <div
        role="tablist"
        aria-label="หมวดการตั้งค่า"
        className="flex w-fit max-w-full items-center gap-0.5 overflow-x-auto border border-border rounded-lg p-0.5 bg-muted/40"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                "px-2 sm:px-2.5 py-1 rounded text-xs flex items-center gap-1.5 whitespace-nowrap transition-all",
                active
                  ? "bg-background text-foreground shadow-2xs font-semibold"
                  : "font-medium text-muted-foreground hover:text-foreground"
              )}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span
                  className={cn(
                    "rounded-full px-1.5 text-[11px] font-semibold tabular-nums",
                    active ? "bg-primary/10 text-primary" : "bg-muted"
                  )}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ── Tab 1: Machines ── */}
      {activeTab === "machines" && (
        <div className="space-y-4 sm:space-y-5">
          {/* ③ Status summary (display only, same as Overview attention cards) */}
          <section aria-label="สรุปสถานะเครื่องจักร" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {statusSummary.map((s) => (
              <Card key={s.key} className={cn("flex items-center gap-3 p-4", s.color)}>
                {s.icon}
                <div className="min-w-0">
                  <p className="text-2xl font-bold leading-none tabular-nums">{statusCounts[s.key]}</p>
                  <p className="mt-1 text-sm font-medium">{s.label}</p>
                </div>
              </Card>
            ))}
          </section>

          {/* ④ Toolbar + table */}
          <Card className="overflow-hidden">
            <div className="flex flex-col gap-2 border-b border-border p-3 sm:p-4 lg:flex-row lg:items-center">
              <div className="relative flex-1 min-w-0">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  aria-label="ค้นหาเครื่องจักร"
                  value={machineSearch}
                  onChange={(e) => setMachineSearch(e.target.value)}
                  placeholder="ค้นหารหัส, ชื่อเครื่องจักร, สายการผลิต..."
                  className="h-10 sm:h-[38px] pl-9 text-xs"
                />
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:flex lg:items-center">
                <div className="lg:w-[150px]">
                  <Select value={zoneFilter} onValueChange={setZoneFilter}>
                    <SelectTrigger aria-label="กรองตามโซน" className={FILTER_TRIGGER}>
                      <SelectValue placeholder="โซน: ทั้งหมด" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">โซน: ทั้งหมด</SelectItem>
                      {zones.map((z) => (
                        <SelectItem key={z} value={z}>{z}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="lg:w-[150px]">
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger aria-label="กรองตามสถานะ" className={FILTER_TRIGGER}>
                      <SelectValue placeholder="สถานะ: ทั้งหมด" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">สถานะ: ทั้งหมด</SelectItem>
                      {(Object.keys(MACHINE_STATUS) as SystemMachineMaster["status"][]).map((k) => (
                        <SelectItem key={k} value={k}>{MACHINE_STATUS[k].label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="lg:w-[160px]">
                  <Select value={levelFilter} onValueChange={setLevelFilter}>
                    <SelectTrigger aria-label="กรองตามความสำคัญ" className={FILTER_TRIGGER}>
                      <SelectValue placeholder="ความสำคัญ: ทั้งหมด" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">ความสำคัญ: ทั้งหมด</SelectItem>
                      {(Object.keys(CRITICAL_LEVEL) as SystemMachineMaster["critical_level"][]).map((k) => (
                        <SelectItem key={k} value={k}>{CRITICAL_LEVEL[k].label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <Button onClick={openAddMachine} className="h-10 sm:h-[38px] shrink-0 lg:ml-auto">
                <Plus className="h-4 w-4 mr-1" /> เพิ่มเครื่องจักร
              </Button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-muted/75 text-xs font-semibold text-foreground border-b border-border">
                  <tr>
                    <th className="py-2.5 px-4 w-[30%]">เครื่องจักร</th>
                    <th className="py-2.5 px-4">ที่ตั้ง</th>
                    <th className="py-2.5 px-4">สายการผลิต</th>
                    <th className="py-2.5 px-4">ความสำคัญ</th>
                    <th className="py-2.5 px-4">สถานะ</th>
                    <th className="py-2.5 px-4 text-right">การจัดการ</th>
                  </tr>
                </thead>
                <tbody>
                  {pagination.rows.map((m) => {
                    const level = CRITICAL_LEVEL[m.critical_level];
                    const status = MACHINE_STATUS[m.status];
                    return (
                      <tr key={m.id} className="border-b border-border/60 last:border-b-0 even:bg-muted/20 hover:bg-muted/40 transition-colors">
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-foreground">{m.name}</div>
                          <span className="mt-1 inline-block font-mono font-bold text-[11px] text-foreground bg-muted/60 px-1.5 py-0.5 rounded">
                            {m.code}
                          </span>
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="text-foreground">{m.zone}</div>
                          <div className="text-xs text-muted-foreground">{m.building}</div>
                        </td>
                        <td className="py-2.5 px-4 text-foreground">{m.line}</td>
                        <td className="py-2.5 px-4"><Pill tone={level.pill}>{level.label}</Pill></td>
                        <td className="py-2.5 px-4"><Pill tone={status.pill}>{status.label}</Pill></td>
                        <td className="py-2.5 px-4">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 px-2.5 text-xs font-semibold border-primary/30 text-primary hover:bg-primary/5 hover:text-primary"
                              onClick={() => openEditMachine(m)}
                            >
                              <Edit2 className="h-3.5 w-3.5 mr-1" /> แก้ไข
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`ลบเครื่องจักร ${m.code}`}
                              className="h-8 w-8 p-0 text-red-600 hover:text-red-700 hover:bg-red-50"
                              onClick={() => handleDeleteMachine(m.id, m.code)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredMachines.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 px-4 text-center text-sm text-muted-foreground">
                        ไม่พบเครื่องจักรที่ตรงกับเงื่อนไข
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <TablePagination pagination={pagination} />
            </div>
          </Card>
        </div>
      )}

      {/* ── Tab 2: SLA & Notifications ── */}
      {activeTab === "sla" && (
        <form onSubmit={handleSaveConfig} className="space-y-4 sm:space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2 lg:items-start">
            <Card className="p-4 sm:p-5 space-y-3">
              <PanelTitle icon={<Clock className="h-4 w-4" />} title="เวลาตอบสนอง (SLA)" />
              <p className="text-sm text-muted-foreground">
                ถ้างานไม่ถูกประเมินหรือปิดภายในเวลานี้ ระบบจะแจ้งว่าเกินกำหนด
              </p>
              <div>
                {slaRows.map((row) => (
                  <div
                    key={row.key}
                    className="grid grid-cols-[minmax(0,1fr)_128px] items-center gap-3 border-b border-border/60 py-2.5 last:border-b-0"
                  >
                    <Label htmlFor={row.id} className="w-fit">
                      <Pill tone={row.tone}>{row.label}</Pill>
                    </Label>
                    <div className="relative">
                      <Input
                        id={row.id}
                        type="number"
                        min={1}
                        value={config[row.key]}
                        onChange={(e) => setConfig({ ...config, [row.key]: Number(e.target.value) })}
                        className="h-10 sm:h-[38px] pr-11 font-semibold tabular-nums"
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                        ชม.
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-4 sm:p-5 space-y-3">
              <PanelTitle icon={<Bell className="h-4 w-4" />} title="การแจ้งเตือน" />
              {notifyRows.map((row) => (
                <label
                  key={row.key}
                  className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-border p-3 hover:bg-muted/30 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{row.title}</p>
                    <p className="text-xs text-muted-foreground">{row.desc}</p>
                  </div>
                  <input
                    type="checkbox"
                    aria-label={`เปิดใช้งาน ${row.title}`}
                    checked={config[row.key]}
                    onChange={(e) => setConfig({ ...config, [row.key]: e.target.checked })}
                    className="h-5 w-5 shrink-0 rounded border-gray-300 text-primary focus:ring-primary"
                  />
                </label>
              ))}
            </Card>
          </div>

          <Button type="submit">
            <Save className="h-4 w-4 mr-1.5" /> บันทึกการตั้งค่า
          </Button>
        </form>
      )}

      {/* ── Tab 3: Budget & Limits ── */}
      {activeTab === "budget" && (
        <form onSubmit={handleSaveConfig} className="space-y-4 sm:space-y-5 max-w-2xl">
          <Card className="p-4 sm:p-5 space-y-4">
            <PanelTitle icon={<Banknote className="h-4 w-4" />} title="งบประมาณและวงเงิน" />
            {budgetFields.map((f) => (
              <div key={f.key} className="space-y-1.5">
                <Label htmlFor={f.id} className="text-sm font-semibold">{f.label}</Label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">฿</span>
                  <Input
                    id={f.id}
                    type="number"
                    min={0}
                    value={config[f.key]}
                    onChange={(e) => setConfig({ ...config, [f.key]: Number(e.target.value) })}
                    className="h-10 sm:h-[38px] pl-8 font-semibold tabular-nums"
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  {f.hint ? `${f.hint} · ` : ""}ปัจจุบัน ฿{fmtBaht(config[f.key])}
                </p>
              </div>
            ))}
          </Card>

          <Button type="submit">
            <Save className="h-4 w-4 mr-1.5" /> บันทึกวงเงิน & งบประมาณ
          </Button>
        </form>
      )}

      {/* ── Tab 4: Backup & Export ── */}
      {activeTab === "backup" && (
        <div className="space-y-4 sm:space-y-5">
          <section aria-label="ส่งออกข้อมูลเป็น CSV" className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {exportCards.map((c) => (
              <Card key={c.title} className="flex flex-col gap-2.5 p-4 sm:p-5">
                <div aria-hidden="true" className={cn("grid h-11 w-11 place-items-center rounded-lg", c.tile)}>
                  {c.icon}
                </div>
                <p className="text-base font-semibold">{c.title}</p>
                <p className="text-sm text-muted-foreground">{c.meta}</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={c.onClick}
                  className="mt-1 w-fit h-8 px-2.5 text-xs font-semibold border-primary/30 text-primary hover:bg-primary/5 hover:text-primary"
                >
                  <Download className="h-3.5 w-3.5 mr-1" /> ดาวน์โหลด CSV
                </Button>
              </Card>
            ))}
          </section>

          <Card className="flex flex-col gap-4 border-l-4 border-l-primary p-4 sm:p-5 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0 space-y-1.5">
              <PanelTitle icon={<Database className="h-4 w-4" />} title="สำรองข้อมูลทั้งระบบ" />
              <p className="text-sm text-muted-foreground">
                รวมใบแจ้งซ่อม อะไหล่ ผู้ใช้ เครื่องจักร และ Audit Log ไว้ในไฟล์ JSON เดียว
              </p>
            </div>
            <Button onClick={exportFullSnapshotJSON} className="shrink-0">
              <Download className="h-4 w-4 mr-1.5" /> ดาวน์โหลด Snapshot (.json)
            </Button>
          </Card>
        </div>
      )}

      {/* ── Machine Add/Edit Modal ── */}
      {machineModalOpen && typeof document !== "undefined" && createPortal(
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 cursor-pointer"
          onClick={() => setMachineModalOpen(false)}
        >
          <Card
            className="w-full max-w-md p-6 bg-background space-y-4 shadow-2xl animate-in fade-in zoom-in-95 cursor-default max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b pb-3">
              <div>
                <h3 className="font-bold text-lg">
                  {editingMachine ? "แก้ไขข้อมูลเครื่องจักร" : "เพิ่มเครื่องจักรใหม่"}
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">Master Data เครื่องจักรในโรงงาน</p>
              </div>
              <button
                onClick={() => setMachineModalOpen(false)}
                className="text-muted-foreground hover:text-foreground text-sm"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveMachine} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="machine-code-input" className="text-xs">รหัสเครื่องจักร (Machine Code) *</Label>
                <Input
                  id="machine-code-input"
                  required
                  value={machineForm.code}
                  onChange={(e) => setMachineForm({ ...machineForm, code: e.target.value })}
                  placeholder="CNC-01"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="machine-name-input" className="text-xs">ชื่อเครื่องจักร *</Label>
                <Input
                  id="machine-name-input"
                  required
                  value={machineForm.name}
                  onChange={(e) => setMachineForm({ ...machineForm, name: e.target.value })}
                  placeholder="CNC Milling VMC-850"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="machine-zone-input" className="text-xs">โซน (Zone)</Label>
                  <Input
                    id="machine-zone-input"
                    value={machineForm.zone}
                    onChange={(e) => setMachineForm({ ...machineForm, zone: e.target.value })}
                    placeholder="Zone A"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="machine-building-input" className="text-xs">อาคาร (Building)</Label>
                  <Input
                    id="machine-building-input"
                    value={machineForm.building}
                    onChange={(e) => setMachineForm({ ...machineForm, building: e.target.value })}
                    placeholder="Main Plant"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="machine-line-input" className="text-xs">สายการผลิต (Line)</Label>
                <Input
                  id="machine-line-input"
                  value={machineForm.line}
                  onChange={(e) => setMachineForm({ ...machineForm, line: e.target.value })}
                  placeholder="Line 1 - Machining"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="machine-criticality-select" className="text-xs">ระดับความสำคัญ</Label>
                  <Select
                    value={machineForm.critical_level}
                    onValueChange={(val) => setMachineForm({ ...machineForm, critical_level: val as any })}
                  >
                    <SelectTrigger id="machine-criticality-select" className="w-full h-10 text-sm shadow-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="unknown">ไม่ระบุ</SelectItem>
                      <SelectItem value="high">High (วิกฤติสูง)</SelectItem>
                      <SelectItem value="medium">Medium (ปานกลาง)</SelectItem>
                      <SelectItem value="low">Low (ทั่วไป)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="machine-status-select" className="text-xs">สถานะเครื่องจักร</Label>
                  <Select
                    value={machineForm.status}
                    onValueChange={(val) => setMachineForm({ ...machineForm, status: val as any })}
                  >
                    <SelectTrigger id="machine-status-select" className="w-full h-10 text-sm shadow-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="unknown">ไม่ระบุ</SelectItem>
                      <SelectItem value="operational">ปกติ (Operational)</SelectItem>
                      <SelectItem value="warning">เตือน (Warning)</SelectItem>
                      <SelectItem value="down">หยุดทำงาน (Down)</SelectItem>
                      <SelectItem value="maintenance">ซ่อมบำรุง (Maintenance)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <Button type="button" variant="outline" onClick={() => setMachineModalOpen(false)}>
                  ยกเลิก
                </Button>
                <Button type="submit" className="bg-primary hover:bg-primary/90 text-primary-foreground">
                  {editingMachine ? "บันทึกการแก้ไข" : "เพิ่มเครื่องจักร"}
                </Button>
              </div>
            </form>
          </Card>
        </div>,
        document.body
      )}
    </div>
  );
}
