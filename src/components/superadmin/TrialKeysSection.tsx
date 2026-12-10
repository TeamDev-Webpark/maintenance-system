import { TABLE_PAGE_SIZE } from "@/lib/tablePageSize";
import { useEffect, useMemo, useState } from "react";
import {
  Ban, ChevronLeft, ChevronRight, Copy, Eraser, Eye, Hourglass, Info, KeyRound, Mail, MoreHorizontal, PauseCircle, Play,
  Plus, RotateCcw, Search, Sparkles, Square, TimerOff, Timer, Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { KpiCard, KpiIcon } from "@/components/KpiCard";
import { cn } from "@/lib/utils";
import { ROLE_LABEL } from "@/lib/demoAccounts";
import { trialApi, useServerTrial, type TrialOrganization } from "@/lib/trialApi";
import {
  ISSUE_ERROR_TEXT,
  TRIAL_WEEKDAYS,
  formatThaiDateTime,
  isKeyDeletable,
  keyRemaining,
  keyStatus,
  trialStore,
  useNow,
  useTrialState,
  type TrialKey,
  type TrialKeyStatus,
  type TrialLogEntry,
} from "@/lib/trialStore";

// สีป้ายเดียวกับ PRIORITY_BADGE ในหน้าจัดการงานซ่อม
const STATUS_PILL: Record<TrialKeyStatus, { label: string; bg: string; dot: string }> = {
  pending: { label: "รอเข้าใช้", bg: "bg-blue-50 text-blue-700 border-blue-200", dot: "bg-blue-500" },
  active: { label: "กำลังทดลอง", bg: "bg-emerald-50 text-emerald-700 border-emerald-200", dot: "bg-emerald-500" },
  paused: { label: "หยุดชั่วคราว", bg: "bg-amber-50 text-amber-800 border-amber-200", dot: "bg-amber-500" },
  expired: { label: "หมดอายุ", bg: "bg-red-100 text-red-800 border-red-200", dot: "bg-red-500" },
  revoked: { label: "ยกเลิกแล้ว", bg: "bg-gray-50 text-gray-700 border-gray-200", dot: "bg-gray-400" },
};

function StatusPill({ status }: { status: TrialKeyStatus }) {
  const s = STATUS_PILL[status];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap", s.bg)}>
      <span aria-hidden="true" className={cn("h-1.5 w-1.5 rounded-full", s.dot)} />
      {s.label}
    </span>
  );
}

const FILTER_TRIGGER =
  "h-10 sm:h-[38px] w-full text-xs font-medium bg-background border-border/80 hover:border-primary/50 focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all duration-200 shadow-2xs cursor-pointer";
const OUTLINE_PRIMARY = "h-8 px-2.5 text-xs font-semibold border-primary/30 text-primary hover:bg-primary/5 hover:text-primary";

const EXTEND_DAYS = [3, 7];

async function copyText(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error("คัดลอกไม่สำเร็จ กรุณาเลือกข้อความแล้วคัดลอกเอง");
  }
}

const keyName = (k: TrialKey) => (useServerTrial ? k.email : k.code);

const copyKey = (code: string) => copyText(code, `คัดลอกรหัส ${code} แล้ว`);

const inviteText = (k: TrialKey) =>
  [
    "คุณได้รับสิทธิ์ทดลองใช้ Maintenance Operations",
    `อีเมล: ${k.email}`,
    `รหัสทดลองใช้: ${k.code}`,
    `เข้าใช้ที่: ${window.location.origin}/ (เลือกแท็บ "ทดลองใช้งาน")`,
    `ใช้ได้ ${k.durationDays} วันทำการ นับจากเข้าครั้งแรก`,
    ...(useServerTrial ? [] : ["(เดโม: ต้องเข้าจากเบราว์เซอร์เดียวกับที่ออกรหัส)"]),
  ].join("\n");

const LOG_TEXT: Record<TrialLogEntry["kind"], (e: TrialLogEntry) => string> = {
  "first-login": () => "เข้าครั้งแรก เริ่มนับเวลา",
  login: () => "เข้าสู่ระบบ",
  role: (e) => `เข้าเป็น ${e.role ? ROLE_LABEL[e.role] : "-"}`,
  paused: () => "ถูกหยุดชั่วคราว",
  resumed: () => "เปิดใช้ต่อ",
  extended: (e) => `ขยายเวลา ${e.days} วันทำการ`,
  ended: () => "สิ้นสุดการทดลองทันที",
};

type Confirm = { title: string; description: string; action: string; run: () => void } | null;

// ── หน้าจัดการรหัสทดลองใช้ ──────────────────────────────────────────────────
export function TrialKeysSection() {
  const demo = useTrialState();
  const [organizations, setOrganizations] = useState<TrialOrganization[]>([]);
  const [loadError, setLoadError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!useServerTrial) return;
    const controller = new AbortController();
    trialApi<{ organizations: TrialOrganization[] }>("organizations", { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) {
          setOrganizations(result.organizations);
          setLoadError("");
        }
      })
      .catch((cause: Error) => { if (!controller.signal.aborted) setLoadError(cause.message); });
    return () => controller.abort();
  }, [revision]);
  const state = useMemo(() => {
    if (!useServerTrial) return demo;
    const keys: TrialKey[] = organizations.filter((org) => org.has_key).map((org) => ({
      code: org.id, email: org.email, company: org.name, durationDays: TRIAL_WEEKDAYS,
      createdAt: org.issued_at ?? "", activatedAt: org.activated_at ?? undefined,
      expiresAt: org.expires_at ?? undefined, pausedAt: org.paused_at ?? undefined, log: [],
    }));
    return { ...demo, keys };
  }, [demo, organizations]);
  const now = useNow();
  const [createOpen, setCreateOpen] = useState(false);
  const [detailCode, setDetailCode] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [reissued, setReissued] = useState<TrialKey | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | TrialKeyStatus>("all");
  const [currentPage, setCurrentPage] = useState(1);

  const withStatus = useMemo(() => state.keys.map((k) => ({ key: k, status: keyStatus(k, now) })), [state.keys, now]);

  const counts = useMemo(() => {
    const c: Record<TrialKeyStatus, number> = { pending: 0, active: 0, paused: 0, expired: 0, revoked: 0 };
    withStatus.forEach(({ status }) => { c[status] += 1; });
    return c;
  }, [withStatus]);
  const nearEnd = withStatus.filter(({ key, status }) => status === "active" && keyRemaining(key, now).warn).length;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return withStatus.filter(
      ({ key, status }) =>
        (statusFilter === "all" || status === statusFilter) &&
        (!q || [key.code, key.email, key.company ?? ""].some((v) => v.toLowerCase().includes(q))),
    );
  }, [withStatus, query, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / TABLE_PAGE_SIZE));
  const page = Math.min(currentPage, totalPages);
  const paginated = filtered.slice((page - 1) * TABLE_PAGE_SIZE, page * TABLE_PAGE_SIZE);
  const deletableCodes = withStatus.filter(({ key }) => isKeyDeletable(key, now)).map(({ key }) => key.code);

  const detail = detailCode ? state.keys.find((k) => k.code === detailCode) : undefined;

  // Keys held in the database are changed through the API; the code itself is never readable again.
  const change = (k: TrialKey, action: string, done: string, days?: number) => {
    trialApi("admin/users/status", { body: { id: k.code, action, days } })
      .then(() => { setRevision((value) => value + 1); toast.success(done); })
      .catch((cause: Error) => toast.error(cause.message));
  };
  const store = useServerTrial
    ? {
      pause: (k: TrialKey) => change(k, "pause", `หยุดการทดลองของ ${k.email} ชั่วคราวแล้ว`),
      resume: (k: TrialKey) => change(k, "resume", `เปิดการทดลองของ ${k.email} ต่อแล้ว`),
      extend: (k: TrialKey, days: number) => change(k, "extend", `ขยายเวลาให้ ${k.email} อีก ${days} วันทำการแล้ว`, days),
      end: (k: TrialKey) => change(k, "end", `สิ้นสุดการทดลองของ ${k.email} แล้ว`),
      revoke: (k: TrialKey) => change(k, "revoke", `ยกเลิกรหัสของ ${k.email} แล้ว`),
    }
    : {
      pause: (k: TrialKey) => trialStore.pause(k.code) && toast.success(`หยุดการทดลองของ ${k.email} ชั่วคราวแล้ว`),
      resume: (k: TrialKey) => trialStore.resume(k.code) && toast.success(`เปิดการทดลองของ ${k.email} ต่อแล้ว`),
      extend: (k: TrialKey, days: number) =>
        trialStore.extend(k.code, days) && toast.success(`ขยายเวลาให้ ${k.email} อีก ${days} วันทำการแล้ว`),
      end: (k: TrialKey) => trialStore.endNow(k.code) && toast.success(`สิ้นสุดการทดลองของ ${k.email} แล้ว`),
      revoke: (k: TrialKey) => trialStore.revokeKey(k.code) && toast.success(`ยกเลิกรหัส ${k.code} แล้ว`),
    };

  const reissue = (k: TrialKey) => {
    trialApi<{ key: string }>("admin/users/status", { body: { id: k.code, action: "reissue" } })
      .then(({ key }) => { setReissued({ ...k, code: key }); setRevision((value) => value + 1); })
      .catch((cause: Error) => toast.error(cause.message));
  };

  const removeFromDatabase = async (ids: string[]) => {
    const results = await Promise.allSettled(ids.map((id) => trialApi("admin/users/status", { body: { id, action: "revoke" } })));
    const failed = results.filter((result) => result.status === "rejected").length;
    if (failed) toast.error(`ลบไม่สำเร็จ ${failed} รายการ`);
    else toast.success(`ลบรหัส ${ids.length} รายการแล้ว`);
    if (detailCode && ids.includes(detailCode)) setDetailCode(null);
    setRevision((value) => value + 1);
  };

  // ── คำสั่ง (ที่ต้องยืนยันก่อน) ─────────────────────────────────────────
  const actions = {
    pause: store.pause,
    resume: store.resume,
    extend: store.extend,
    end: (k: TrialKey) =>
      setConfirm({
        title: "สิ้นสุดการทดลองทันที?",
        description: `${k.email} จะเข้าระบบไม่ได้ทันที (ต่ออายุภายหลังได้)`,
        action: "สิ้นสุดการทดลอง",
        run: () => store.end(k),
      }),
    revoke: (k: TrialKey) =>
      setConfirm({
        title: useServerTrial ? `ยกเลิกรหัสของ ${k.email}?` : `ยกเลิกรหัส ${k.code}?`,
        description: `${k.email} จะใช้รหัสนี้เข้าระบบไม่ได้ ย้อนกลับไม่ได้`,
        action: "ยกเลิกรหัส",
        run: () => store.revoke(k),
      }),
    reissue: (k: TrialKey) =>
      setConfirm({
        title: `ออกรหัสใหม่ให้ ${k.email}?`,
        description: "รหัสเดิมจะใช้ไม่ได้ และผู้ที่เข้าใช้อยู่จะถูกออกจากระบบ เวลาทดลองที่เหลือเท่าเดิม",
        action: "ออกรหัสใหม่",
        run: () => reissue(k),
      }),
    remove: (codes: string[], title: string) =>
      setConfirm({
        title,
        description: useServerTrial
          ? "นำออกจากรายการ ย้อนกลับไม่ได้ ประวัติใน Audit Log และข้อมูลขององค์กรยังอยู่"
          : "ลบออกจากรายการถาวร ย้อนกลับไม่ได้",
        action: "ลบรหัส",
        run: () => {
          if (useServerTrial) { void removeFromDatabase(codes); return; }
          const removed = trialStore.deleteKeys(codes);
          toast.success(removed === 1 ? `ลบรหัส ${codes[0]} แล้ว` : `ลบรหัส ${removed} รายการแล้ว`);
          if (detailCode && codes.includes(detailCode)) setDetailCode(null);
        },
      }),
  };

  return (
    <div className="space-y-4 sm:space-y-5 animate-in fade-in duration-200">
      {/* ── ① Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card p-3.5 sm:p-4 rounded-xl border border-border/80 shadow-2xs">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-primary shrink-0" />
              <span>รหัสทดลองใช้</span>
            </h1>
            <Badge className="hidden sm:inline-flex bg-primary/10 text-primary border-primary/20 hover:bg-primary/10 text-[10px] px-2 py-0.5 whitespace-nowrap">
              ผูกกับอีเมลผู้ทดลอง
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            {useServerTrial ? "ออกรหัสให้ผู้ทดลองตามอีเมลและตรวจสอบสถานะ" : "ออกรหัสให้ผู้ทดลองตามอีเมล ดูการใช้งาน หยุด ขยายเวลา หรือยกเลิกได้"}
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)} className="h-10 sm:h-[38px] shrink-0 self-start sm:self-auto">
          <Plus className="h-4 w-4 mr-1" /> สร้างรหัส
        </Button>
      </div>

      {/* ── โหมดเดโม ── */}
      {loadError && <p role="alert" className="text-sm text-destructive">{loadError}</p>}
      {!useServerTrial && <div
        role="note"
        aria-label="โหมดเดโม"
        className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900 sm:flex-row sm:items-center sm:p-4"
      >
        <p className="flex min-w-0 flex-1 items-start gap-2">
          <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
          <span>
            <span className="font-semibold">โหมดเดโม:</span> รหัสเก็บไว้ในเบราว์เซอร์นี้เท่านั้น
            ผู้ทดลองต้องเข้าจากเบราว์เซอร์เดียวกัน (หน้าเข้าสู่ระบบ → แท็บทดลองใช้งาน) รหัสที่ส่งไปใช้เครื่องอื่นจะเข้าไม่ได้
          </span>
        </p>
        <div className="flex shrink-0 gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-8 border-blue-200 bg-white text-xs font-semibold text-blue-800 hover:bg-blue-100 hover:text-blue-900"
            onClick={() => {
              const added = trialStore.seedDemoKeys();
              if (added) toast.success(`เพิ่มรหัสตัวอย่าง ${added} รายการแล้ว`);
              else toast.info("มีรหัสตัวอย่างครบแล้ว");
            }}
          >
            <Sparkles className="h-3.5 w-3.5 mr-1.5" /> สร้างข้อมูลตัวอย่าง
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 border-red-200 bg-white text-xs font-semibold text-red-600 hover:bg-red-50 hover:text-red-700"
            disabled={state.keys.length === 0}
            onClick={() =>
              setConfirm({
                title: "รีเซ็ตเดโม?",
                description: `ลบรหัสทั้งหมด ${state.keys.length} รายการ รวมรหัสที่กำลังทดลองอยู่ และปลดล็อกการกรอกรหัสผิด ผู้ทดลองที่เปิดค้างไว้จะถูกออกจากระบบ ย้อนกลับไม่ได้`,
                action: "รีเซ็ตเดโม",
                run: () => {
                  trialStore.resetDemo();
                  setDetailCode(null);
                  setCurrentPage(1);
                  toast.success("รีเซ็ตเดโมแล้ว");
                },
              })
            }
          >
            <Eraser className="h-3.5 w-3.5 mr-1.5" /> รีเซ็ตเดโม
          </Button>
        </div>
      </div>}

      {/* ── ② KPI ── */}
      <section aria-label="สรุปรหัสทดลองใช้" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="กำลังทดลอง" value={counts.active} accentClass="border-l-emerald-500" valueClassName="text-emerald-700"
          sub={nearEnd ? `ใกล้หมด ${nearEnd} ราย` : "ใช้งานได้ตามปกติ"}
          visual={<KpiIcon className="bg-emerald-50 text-emerald-700"><Play /></KpiIcon>} />
        <KpiCard label="รอเข้าใช้ครั้งแรก" value={counts.pending} accentClass="border-l-blue-500" sub="ยังไม่เริ่มนับเวลา"
          visual={<KpiIcon className="bg-blue-50 text-blue-700"><Mail /></KpiIcon>} />
        <KpiCard label="หยุดชั่วคราว" value={counts.paused} accentClass="border-l-amber-500" valueClassName="text-amber-700" sub="เวลาหยุดนับไว้"
          visual={<KpiIcon className="bg-amber-50 text-amber-700"><PauseCircle /></KpiIcon>} />
        <KpiCard label="หมดอายุ / ยกเลิก" value={counts.expired + counts.revoked} accentClass="border-l-gray-400" sub="ลบได้"
          visual={<KpiIcon className="bg-muted text-muted-foreground"><Square /></KpiIcon>} />
      </section>

      {/* ── ③ Toolbar + table ── */}
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-border p-3 sm:p-4 lg:flex-row lg:items-center">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="ค้นหารหัสทดลองใช้"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setCurrentPage(1); }}
              placeholder="ค้นหาอีเมล, บริษัท, รหัส..."
              className="h-10 sm:h-[38px] pl-9 text-xs"
            />
          </div>
          <div className="lg:w-[170px]">
            <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v as "all" | TrialKeyStatus); setCurrentPage(1); }}>
              <SelectTrigger aria-label="กรองสถานะ" className={FILTER_TRIGGER}>
                <SelectValue placeholder="สถานะ: ทั้งหมด" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">สถานะ: ทั้งหมด</SelectItem>
                {(Object.keys(STATUS_PILL) as TrialKeyStatus[]).map((s) => (
                  <SelectItem key={s} value={s}>{STATUS_PILL[s].label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            variant="outline"
            className="h-10 sm:h-[38px] shrink-0 text-xs font-semibold text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700 lg:ml-auto"
            disabled={deletableCodes.length === 0}
            onClick={() => actions.remove(deletableCodes, `ลบรหัสที่หมดอายุ/ยกเลิก ${deletableCodes.length} รายการ?`)}
          >
            <Trash2 className="h-3.5 w-3.5 mr-1.5" /> ล้างรหัสที่หมดอายุ/ยกเลิก
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-muted/75 text-xs font-semibold text-foreground border-b border-border">
              <tr>
                <th className="py-2.5 px-4">ผู้ทดลอง</th>
                <th className="py-2.5 px-4">รหัส</th>
                <th className="py-2.5 px-4">สถานะ</th>
                <th className="py-2.5 px-4">เวลาที่เหลือ</th>
                <th className="py-2.5 px-4">บทบาทที่ลองแล้ว</th>
                <th className="py-2.5 px-4">เข้าล่าสุด</th>
                <th className="py-2.5 px-4 text-right">การจัดการ</th>
              </tr>
            </thead>
            <tbody>
              {paginated.map(({ key: k, status }) => {
                const remaining = keyRemaining(k, now);
                const roles = Array.from(new Set(k.log.filter((e) => e.kind === "role" && e.role).map((e) => ROLE_LABEL[e.role!])));
                const lastSeen = k.log.find((e) => e.kind === "first-login" || e.kind === "login" || e.kind === "role");
                return (
                  <tr key={k.code} className="border-b border-border/60 last:border-b-0 even:bg-muted/20 hover:bg-muted/40 transition-colors">
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-foreground">{k.email}</div>
                      <div className="text-xs text-muted-foreground">{k.company ?? "—"}</div>
                    </td>
                    <td className="py-2.5 px-4">
                      <span className="font-mono font-bold text-xs text-foreground bg-muted/60 px-1.5 py-0.5 rounded whitespace-nowrap">{useServerTrial ? "••••••••" : k.code}</span>
                    </td>
                    <td className="py-2.5 px-4"><StatusPill status={status} /></td>
                    <td className={cn("py-2.5 px-4 whitespace-nowrap", remaining.warn && status === "active" ? "font-semibold text-amber-700" : "text-muted-foreground")}>
                      {status === "expired" ? "—" : remaining.label}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-muted-foreground">{roles.length ? roles.join(" · ") : "—"}</td>
                    <td className="py-2.5 px-4 text-xs text-muted-foreground whitespace-nowrap">
                      {lastSeen ? formatThaiDateTime(lastSeen.at) : "—"}
                    </td>
                    <td className="py-2.5 px-4">
                      <RowActions keyRow={k} status={status} actions={actions} onView={() => setDetailCode(k.code)} />
                    </td>
                  </tr>
                );
              })}
              {paginated.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 px-4 text-center text-sm text-muted-foreground">
                    {state.keys.length === 0 ? "ยังไม่มีรหัสทดลองใช้ กด “สร้างรหัส” เพื่อเริ่ม" : "ไม่พบรหัสที่ตรงกับเงื่อนไข"}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {filtered.length > 0 && (
          <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
            <span>แสดง {(page - 1) * TABLE_PAGE_SIZE + 1}–{(page - 1) * TABLE_PAGE_SIZE + paginated.length} จากทั้งหมด {filtered.length} รหัส</span>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" className="h-8 w-8 p-0" aria-label="หน้าก่อนหน้า" disabled={page <= 1}
                onClick={() => setCurrentPage(page - 1)}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="tabular-nums">{page} / {totalPages}</span>
              <Button variant="ghost" size="sm" className="h-8 w-8 p-0" aria-label="หน้าถัดไป" disabled={page >= totalPages}
                onClick={() => setCurrentPage(page + 1)}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </Card>

      <CreateKeyDialog open={createOpen} onOpenChange={setCreateOpen} organizations={organizations}
        onIssued={() => setRevision((value) => value + 1)}
        reissued={reissued} onReissuedClose={() => setReissued(null)} />

      <KeyDetailSheet
        keyRow={detail}
        now={now}
        onClose={() => setDetailCode(null)}
        actions={actions}
      />

      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm?.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirm?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => { confirm?.run(); setConfirm(null); }}
            >
              {confirm?.action}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

type Actions = {
  pause: (k: TrialKey) => unknown;
  resume: (k: TrialKey) => unknown;
  extend: (k: TrialKey, days: number) => unknown;
  end: (k: TrialKey) => void;
  revoke: (k: TrialKey) => void;
  reissue: (k: TrialKey) => void;
  remove: (codes: string[], title: string) => void;
};

// ── ปุ่มท้ายแถว: เปลี่ยนตามสถานะ ───────────────────────────────────────────
function RowActions({ keyRow: k, status, actions, onView }: { keyRow: TrialKey; status: TrialKeyStatus; actions: Actions; onView: () => void }) {
  return (
    <div className="flex items-center justify-end gap-1">
      {status === "paused" ? (
        <Button variant="outline" size="sm" className={OUTLINE_PRIMARY} onClick={() => actions.resume(k)}>
          <Play className="h-3.5 w-3.5 mr-1" /> เปิดต่อ
        </Button>
      ) : status === "expired" ? (
        <Button variant="outline" size="sm" className={OUTLINE_PRIMARY} onClick={() => actions.extend(k, k.durationDays)}>
          <RotateCcw className="h-3.5 w-3.5 mr-1" /> ต่ออายุ
        </Button>
      ) : status !== "revoked" ? (
        <Button variant="outline" size="sm" className={OUTLINE_PRIMARY} onClick={onView}>
          <Eye className="h-3.5 w-3.5 mr-1" /> ดู
        </Button>
      ) : null}

      {useServerTrial && status !== "revoked" && (
        <Button variant="outline" size="sm" className={OUTLINE_PRIMARY} aria-label={`ออกรหัสใหม่ ${k.email}`} onClick={() => actions.reissue(k)}>
          <KeyRound className="h-3.5 w-3.5 mr-1" /> รหัสใหม่
        </Button>
      )}

      {!useServerTrial && (status === "pending" || status === "active" || status === "paused") && (
        <Button variant="ghost" size="sm" className="h-8 w-8 p-0 text-muted-foreground" aria-label={`คัดลอกรหัส ${k.code}`} onClick={() => copyKey(k.code)}>
          <Copy className="h-3.5 w-3.5" />
        </Button>
      )}

      {!useServerTrial && status === "pending" && (
        <Button variant="ghost" size="sm" className="h-8 w-8 p-0 text-muted-foreground" aria-label={`คัดลอกข้อความเชิญ ${k.code}`}
          onClick={() => copyText(inviteText(k), "คัดลอกข้อความเชิญแล้ว")}>
          <Mail className="h-3.5 w-3.5" />
        </Button>
      )}

      {status === "pending" && (
        <Button variant="ghost" size="sm" className="h-8 w-8 p-0 text-red-600 hover:text-red-700 hover:bg-red-50" aria-label={`ยกเลิกรหัส ${keyName(k)}`} onClick={() => actions.revoke(k)}>
          <Ban className="h-3.5 w-3.5" />
        </Button>
      )}

      {(status === "active" || status === "paused") && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="h-8 w-8 p-0 text-muted-foreground" aria-label={`เมนูเพิ่มเติม ${keyName(k)}`}>
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            {status === "active" && (
              <>
                <DropdownMenuItem onClick={() => actions.pause(k)}><PauseCircle className="h-4 w-4 mr-2" /> หยุดทดลองชั่วคราว</DropdownMenuItem>
                {EXTEND_DAYS.map((d) => (
                  <DropdownMenuItem key={d} onClick={() => actions.extend(k, d)}><Timer className="h-4 w-4 mr-2" /> ขยายเวลา +{d} วันทำการ</DropdownMenuItem>
                ))}
              </>
            )}
            {!useServerTrial && <>
              <DropdownMenuItem onClick={() => copyText(inviteText(k), "คัดลอกข้อความเชิญแล้ว")}><Mail className="h-4 w-4 mr-2" /> คัดลอกข้อความเชิญ</DropdownMenuItem>
              <DropdownMenuSeparator />
            </>}
            <DropdownMenuItem className="text-red-600 focus:text-red-700" onClick={() => actions.end(k)}><Square className="h-4 w-4 mr-2" /> สิ้นสุดการทดลองทันที</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      {(status === "expired" || status === "revoked") && (
        <Button variant="ghost" size="sm" className="h-8 w-8 p-0 text-red-600 hover:text-red-700 hover:bg-red-50" aria-label={`ลบรหัส ${keyName(k)}`}
          onClick={() => actions.remove([k.code], `ลบรหัส ${keyName(k)}?`)}>
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      )}
    </div>
  );
}

// ── หน้าต่างสร้างรหัส ───────────────────────────────────────────────────────
function CreateKeyDialog({ open, onOpenChange, organizations, onIssued, reissued, onReissuedClose }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizations: TrialOrganization[];
  onIssued: () => void;
  /** A replacement key for an existing trial, shown once in the same panel as a new one */
  reissued: TrialKey | null;
  onReissuedClose: () => void;
}) {
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [error, setError] = useState("");
  const [issuedKey, setCreated] = useState<TrialKey | null>(null);
  const created = reissued ?? issuedKey;
  const [issuing, setIssuing] = useState(false);

  const reset = () => { setEmail(""); setCompany(""); setError(""); setCreated(null); };
  const close = (next: boolean) => { if (issuing) return; if (!next) { reset(); onReissuedClose(); } onOpenChange(next); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (useServerTrial) {
      setIssuing(true);
      setError("");
      try {
        const issued = await trialApi<{ email: string; key: string }>("issue-key", { body: { email, company } });
        setCreated({
          email: issued.email, code: issued.key, company,
          durationDays: TRIAL_WEEKDAYS, createdAt: new Date().toISOString(), log: [],
        });
        onIssued();
        toast.success(`สร้างรหัสให้ ${issued.email} แล้ว`);
      } catch (cause) {
        setError((cause as Error).message);
      } finally {
        setIssuing(false);
      }
      return;
    }
    const result = trialStore.generateKey({ email, company });
    if ("error" in result) {
      setError(ISSUE_ERROR_TEXT[result.error]);
      return;
    }
    setCreated(result);
    toast.success(`สร้างรหัสให้ ${result.email} แล้ว`);
  };

  return (
    <Dialog open={open || reissued !== null} onOpenChange={close}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{created ? "สร้างรหัสแล้ว" : "สร้างรหัสทดลองใช้"}</DialogTitle>
          <DialogDescription>
            {created ? "คัดลอกรหัสหรือข้อความเชิญไปส่งให้ผู้ทดลอง" : "รหัสผูกกับอีเมลผู้ทดลอง เริ่มนับเวลาเมื่อเข้าครั้งแรก"}
          </DialogDescription>
        </DialogHeader>

        {created ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-primary/20 bg-primary/5 p-4 text-center">
              <p className="text-xs text-muted-foreground">รหัสทดลองใช้ของ {created.email}</p>
              <p className={cn("mt-1 break-all font-mono font-bold tracking-wider", useServerTrial ? "text-sm" : "text-2xl")}>{created.code}</p>
            </div>
            <DialogFooter className="gap-2 sm:gap-2">
              <Button variant="outline" onClick={() => copyText(inviteText(created), "คัดลอกข้อความเชิญแล้ว")}>
                <Mail className="h-4 w-4 mr-1.5" /> คัดลอกข้อความเชิญ
              </Button>
              <Button onClick={() => copyKey(created.code)}>
                <Copy className="h-4 w-4 mr-1.5" /> คัดลอกรหัส
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="trial-key-email">อีเมลผู้ทดลอง *</Label>
              <Input id="trial-key-email" type="email" value={email} onChange={(event) => { setEmail(event.target.value); setError(""); }}
                maxLength={254} placeholder="name@company.co.th" className="h-10"
                list={useServerTrial ? "trial-organization-emails" : undefined} />
              {useServerTrial && <datalist id="trial-organization-emails">
                {organizations.filter((org) => !org.has_key).map((org) => <option key={org.id} value={org.email}>{org.name}</option>)}
              </datalist>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="trial-key-company">บริษัท / องค์กร</Label>
              <Input id="trial-key-company" value={company} maxLength={200}
                onChange={(e) => setCompany(e.target.value)} placeholder="ไม่บังคับ" className="h-10" />
            </div>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Timer aria-hidden="true" className="h-3.5 w-3.5 text-primary" />
              ใช้ได้ <span className="font-semibold text-foreground">{TRIAL_WEEKDAYS} วันทำการ</span> (จันทร์–ศุกร์) นับจากเข้าครั้งแรก
            </p>
            {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
            <DialogFooter className="gap-2 sm:gap-2">
              <Button type="button" variant="outline" onClick={() => close(false)}>ยกเลิก</Button>
              <Button type="submit" disabled={issuing}><KeyRound className="h-4 w-4 mr-1.5" /> สร้างรหัส</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ── แผงรายละเอียดรหัส ───────────────────────────────────────────────────────
function KeyDetailSheet({ keyRow: k, now, onClose, actions }: { keyRow?: TrialKey; now: number; onClose: () => void; actions: Actions }) {
  const status = k ? keyStatus(k, now) : "revoked";
  const remaining = k ? keyRemaining(k, now) : undefined;
  const logins = k ? k.log.filter((e) => e.kind === "first-login" || e.kind === "login").length : 0;

  return (
    <Sheet open={Boolean(k)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        {k && (
          <div className="space-y-5">
            <SheetHeader className="text-left">
              <SheetTitle className="break-all">{k.email}</SheetTitle>
              <SheetDescription>{k.company ?? "ไม่ได้ระบุบริษัท"}</SheetDescription>
            </SheetHeader>

            <div className="flex flex-wrap items-center gap-2">
              {!useServerTrial && <span className="font-mono font-bold text-sm bg-muted/60 px-2 py-0.5 rounded">{k.code}</span>}
              <StatusPill status={status} />
              {!useServerTrial && <Button variant="ghost" size="sm" className="h-8 w-8 p-0" aria-label={`คัดลอกรหัส ${k.code}`} onClick={() => copyKey(k.code)}>
                <Copy className="h-3.5 w-3.5" />
              </Button>}
            </div>

            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">ระยะเวลา</dt><dd className="font-semibold">{k.durationDays} วันทำการ</dd>
              <dt className="text-muted-foreground">สร้างเมื่อ</dt><dd className="font-semibold">{formatThaiDateTime(k.createdAt)}</dd>
              <dt className="text-muted-foreground">เข้าครั้งแรก</dt><dd className="font-semibold">{k.activatedAt ? formatThaiDateTime(k.activatedAt) : "ยังไม่เข้า"}</dd>
              {k.expiresAt && !k.pausedAt && (
                <><dt className="text-muted-foreground">หมดอายุ</dt><dd className="font-semibold">{formatThaiDateTime(k.expiresAt)}</dd></>
              )}
              <dt className="text-muted-foreground">เวลาที่เหลือ</dt>
              <dd className={cn("font-semibold", remaining?.warn ? "text-amber-700" : "text-emerald-700")}>{status === "expired" ? "หมดอายุแล้ว" : remaining?.label}</dd>
              <dt className="text-muted-foreground">เข้าใช้ทั้งหมด</dt><dd className="font-semibold">{logins} ครั้ง</dd>
            </dl>

            <div className="space-y-2">
              <p className="text-xs font-bold text-muted-foreground">ประวัติล่าสุด</p>
              {k.log.length === 0 ? (
                <p className="text-sm text-muted-foreground">ยังไม่มีการใช้งาน</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {k.log.slice(0, 12).map((e, i) => (
                    <li key={`${e.at}-${i}`} className="flex gap-3">
                      <span className="w-36 shrink-0 tabular-nums text-muted-foreground">{formatThaiDateTime(e.at)}</span>
                      <span>{LOG_TEXT[e.kind](e)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {status === "active" && (
                <>
                  <Button variant="outline" size="sm" className="border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 hover:text-amber-900" onClick={() => actions.pause(k)}>
                    <PauseCircle className="h-4 w-4 mr-1.5" /> หยุดชั่วคราว
                  </Button>
                  <Button variant="outline" size="sm" className={OUTLINE_PRIMARY} onClick={() => actions.extend(k, 3)}>
                    <Timer className="h-4 w-4 mr-1.5" /> ขยาย +3 วันทำการ
                  </Button>
                </>
              )}
              {status === "paused" && (
                <Button variant="outline" size="sm" className={OUTLINE_PRIMARY} onClick={() => actions.resume(k)}>
                  <Play className="h-4 w-4 mr-1.5" /> เปิดต่อ
                </Button>
              )}
              {status === "expired" && (
                <Button variant="outline" size="sm" className={OUTLINE_PRIMARY} onClick={() => actions.extend(k, k.durationDays)}>
                  <RotateCcw className="h-4 w-4 mr-1.5" /> ต่ออายุ {k.durationDays} วันทำการ
                </Button>
              )}
              {(status === "active" || status === "paused") && (
                <Button variant="outline" size="sm" className="border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700" onClick={() => actions.end(k)}>
                  <Square className="h-4 w-4 mr-1.5" /> สิ้นสุดทันที
                </Button>
              )}
              {status === "pending" && (
                <Button variant="outline" size="sm" className="border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700" onClick={() => actions.revoke(k)}>
                  <Ban className="h-4 w-4 mr-1.5" /> ยกเลิกรหัส
                </Button>
              )}
              {!useServerTrial && status !== "revoked" && (
                <Button variant="outline" size="sm" onClick={() => copyText(inviteText(k), "คัดลอกข้อความเชิญแล้ว")}>
                  <Mail className="h-4 w-4 mr-1.5" /> คัดลอกข้อความเชิญ
                </Button>
              )}
            </div>

            {!useServerTrial && status === "active" && (
              <div className="rounded-lg border border-dashed border-border p-3">
                <p className="text-xs font-bold">เครื่องมือทดสอบเดโม</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" className="text-xs" onClick={() => { trialStore.setExpiresIn(k.code, 60 * 60 * 1000); toast.success("ตั้งให้เหลือ 1 ชม. แล้ว"); }}>
                    <Hourglass className="h-3.5 w-3.5 mr-1.5" /> เหลือ 1 ชม.
                  </Button>
                  <Button variant="outline" size="sm" className="text-xs" onClick={() => { trialStore.expireNow(k.code); toast.success("ตั้งให้หมดอายุทันทีแล้ว"); }}>
                    <TimerOff className="h-3.5 w-3.5 mr-1.5" /> หมดอายุทันที
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
