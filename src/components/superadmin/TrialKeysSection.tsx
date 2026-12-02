import { useMemo, useState } from "react";
import {
  ChevronLeft, ChevronRight, Copy, Hourglass, KeyRound, Plus, RotateCcw, Search, TimerOff, Trash2, XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { DEMO_ORGS, orgName, type OrgId } from "@/lib/demoAccounts";
import {
  TRIAL_WEEKDAYS,
  formatThaiDateTime,
  isKeyDeletable,
  trialRemaining,
  trialStatus,
  trialStore,
  useNow,
  useTrialState,
  type TrialKeyStatus,
} from "@/lib/trialStore";

const KEY_BADGE: Record<TrialKeyStatus, { label: string; cls: string }> = {
  pending: { label: "รอใช้งาน", cls: "bg-blue-100 text-blue-700 border-blue-200" },
  used: { label: "ใช้แล้ว", cls: "bg-emerald-100 text-emerald-700 border-emerald-200" },
  revoked: { label: "ยกเลิกแล้ว", cls: "bg-gray-100 text-gray-600 border-gray-200" },
};

const ORG_BADGE = {
  inactive: { label: "ยังไม่เปิดสิทธิ์", cls: "bg-gray-100 text-gray-600 border-gray-200" },
  active: { label: "กำลังทดลองใช้", cls: "bg-emerald-100 text-emerald-700 border-emerald-200" },
  expired: { label: "หมดอายุแล้ว", cls: "bg-red-100 text-red-700 border-red-200" },
};

async function copyKey(code: string) {
  try {
    await navigator.clipboard.writeText(code);
    toast.success(`คัดลอกคีย์ ${code} แล้ว`);
  } catch {
    toast.error("คัดลอกไม่สำเร็จ กรุณาเลือกข้อความแล้วคัดลอกเอง");
  }
}

export function TrialKeysSection() {
  const state = useTrialState();
  const now = useNow(30_000);
  const [orgId, setOrgId] = useState<OrgId>("org-a");
  const selectedActive = trialStatus(state.orgs[orgId], now) === "active";

  const handleGenerate = () => {
    const result = trialStore.generateKey(orgId);
    if ("error" in result) {
      toast.error(`${orgName(orgId)} ยังทดลองใช้อยู่ ออกคีย์ใหม่ได้เมื่อหมดอายุหรือรีเซ็ตเดโม`);
      return;
    }
    toast.success(`สร้างคีย์ให้ ${orgName(orgId)} แล้ว`);
    void copyKey(result.code);
  };

  const handleRevoke = (code: string) => {
    if (trialStore.revokeKey(code)) toast.error(`ยกเลิกคีย์ ${code} แล้ว`);
  };

  return (
    <div className="space-y-6">
      {/* ── Top Header ── */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <KeyRound className="h-6 w-6 text-primary" />
            สิทธิ์ทดลองใช้ (Trial Keys)
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            ออกคีย์ให้องค์กรตัวอย่าง ผู้ดูแลองค์กรกรอกคีย์หลังเข้าสู่ระบบ ใช้ได้ {TRIAL_WEEKDAYS} วันทำการ (จันทร์–ศุกร์)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={orgId} onValueChange={(v) => setOrgId(v as OrgId)}>
            <SelectTrigger aria-label="เลือกองค์กร" className="w-40 h-10 text-sm shadow-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DEMO_ORGS.map((o) => (
                <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            onClick={handleGenerate}
            disabled={selectedActive}
            title={selectedActive ? "องค์กรนี้ยังทดลองใช้อยู่" : undefined}
            className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs h-10"
          >
            <Plus className="h-3.5 w-3.5 mr-1.5" /> สร้างคีย์
          </Button>
        </div>
      </div>

      {/* Org status */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {DEMO_ORGS.map((o) => {
          const trial = state.orgs[o.id];
          const status = trialStatus(trial, now);
          const badge = ORG_BADGE[status];
          const remaining = trial ? trialRemaining(now, trial.expiresAt) : undefined;
          return (
            <Card key={o.id} className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold text-sm">{o.name}</h2>
                <span className={cn("inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold border", badge.cls)}>
                  {badge.label}
                </span>
              </div>
              {trial ? (
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                  <dt className="text-muted-foreground">เปิดใช้</dt>
                  <dd className="tabular-nums">{formatThaiDateTime(trial.activatedAt)}</dd>
                  <dt className="text-muted-foreground">หมดอายุ</dt>
                  <dd className="tabular-nums font-semibold">{formatThaiDateTime(trial.expiresAt)}</dd>
                  <dt className="text-muted-foreground">เวลาที่เหลือ</dt>
                  <dd className={cn("tabular-nums font-semibold", remaining?.warn ? "text-amber-700" : "text-emerald-700")}>
                    {remaining?.label}
                  </dd>
                  <dt className="text-muted-foreground">คีย์</dt>
                  <dd className="font-mono">{trial.keyCode}</dd>
                </dl>
              ) : (
                <p className="text-xs text-muted-foreground">ผู้ดูแลองค์กรยังไม่ได้กรอกคีย์</p>
              )}
              {trial && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-xs"
                    onClick={() => {
                      trialStore.setExpiresIn(o.id, 60 * 60 * 1000);
                      toast.success(`${o.name}: ตั้งให้เหลือ 1 ชม.`);
                    }}
                  >
                    <Hourglass className="h-3.5 w-3.5 mr-1.5" /> เหลือ 1 ชม.
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-xs"
                    disabled={status === "expired"}
                    onClick={() => {
                      trialStore.expireNow(o.id);
                      toast.success(`${o.name}: ตั้งให้หมดอายุทันทีแล้ว`);
                    }}
                  >
                    <TimerOff className="h-3.5 w-3.5 mr-1.5" /> ทำให้หมดอายุทันที
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-xs"
                    onClick={() => {
                      trialStore.resetOrg(o.id);
                      toast.success(`${o.name}: รีเซ็ตเดโมแล้ว ออกคีย์ใหม่ได้`);
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5 mr-1.5" /> รีเซ็ตเดโม
                  </Button>
                </div>
              )}
            </Card>
          );
        })}
      </div>

      <TrialKeysTable onRevoke={handleRevoke} />
    </div>
  );
}

// ── ตารางคีย์: ค้นหา กรอง แบ่งหน้า และลบ ─────────────────────────────────────
const PAGE_SIZE = 10;
type OrgFilter = "all" | OrgId;
type StatusFilter = "all" | TrialKeyStatus;

function TrialKeysTable({ onRevoke }: { onRevoke: (code: string) => void }) {
  const state = useTrialState();
  const [orgFilter, setOrgFilter] = useState<OrgFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  // คีย์ที่รอยืนยันการลบ: รายการเดียว หรือหลายรายการจากปุ่มล้าง
  const [pendingDelete, setPendingDelete] = useState<{ codes: string[]; title: string } | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toUpperCase();
    return state.keys.filter(
      (k) =>
        (orgFilter === "all" || k.orgId === orgFilter) &&
        (statusFilter === "all" || k.status === statusFilter) &&
        (!q || k.code.includes(q)),
    );
  }, [state.keys, orgFilter, statusFilter, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(currentPage, totalPages);
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const revokedCodes = state.keys.filter((k) => k.status === "revoked").map((k) => k.code);

  const resetPage = () => setCurrentPage(1);

  const confirmDelete = () => {
    if (!pendingDelete) return;
    const removed = trialStore.deleteKeys(pendingDelete.codes);
    toast.success(removed === 1 ? `ลบคีย์ ${pendingDelete.codes[0]} แล้ว` : `ลบคีย์ ${removed} คีย์แล้ว`);
    setPendingDelete(null);
  };

  return (
    <Card className="overflow-hidden border">
      <div className="p-4 border-b bg-muted/40 flex items-center justify-between gap-3">
        <h2 className="font-semibold text-sm">คีย์ที่ออกแล้ว</h2>
        <Button
          variant="outline"
          size="sm"
          className="text-xs"
          disabled={revokedCodes.length === 0}
          onClick={() => setPendingDelete({ codes: revokedCodes, title: `ล้างคีย์ที่ยกเลิกแล้ว ${revokedCodes.length} คีย์?` })}
        >
          <Trash2 className="h-3.5 w-3.5 mr-1.5" /> ล้างคีย์ที่ยกเลิกแล้ว
        </Button>
      </div>

      {/* Filter Bar */}
      <div className="p-4 border-b flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            aria-label="ค้นหารหัสคีย์"
            placeholder="ค้นหารหัสคีย์ เช่น E3NC"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              resetPage();
            }}
            className="h-9 pl-8 text-xs rounded-md"
          />
        </div>
        <Select value={orgFilter} onValueChange={(v) => { setOrgFilter(v as OrgFilter); resetPage(); }}>
          <SelectTrigger aria-label="กรององค์กร" className="h-9 sm:w-36 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">ทุกองค์กร</SelectItem>
            {DEMO_ORGS.map((o) => (
              <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v as StatusFilter); resetPage(); }}>
          <SelectTrigger aria-label="กรองสถานะ" className="h-9 sm:w-36 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">ทุกสถานะ</SelectItem>
            {(Object.keys(KEY_BADGE) as TrialKeyStatus[]).map((s) => (
              <SelectItem key={s} value={s}>{KEY_BADGE[s].label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {state.keys.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted-foreground">ยังไม่มีคีย์ เลือกองค์กรแล้วกด “สร้างคีย์”</p>
      ) : filtered.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted-foreground">ไม่พบคีย์ที่ตรงกับตัวกรอง</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-muted/70 text-xs font-semibold uppercase text-muted-foreground border-b">
              <tr>
                <th className="py-3 px-4">คีย์</th>
                <th className="py-3 px-4">องค์กร</th>
                <th className="py-3 px-4">สร้างเมื่อ</th>
                <th className="py-3 px-4 text-center">สถานะ</th>
                <th className="py-3 px-4 text-right">การจัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {paginated.map((k) => {
                const badge = KEY_BADGE[k.status];
                const inUse = k.status === "used" && state.orgs[k.orgId]?.keyCode === k.code;
                return (
                  <tr key={k.code} className="hover:bg-muted/30 transition-colors">
                    <td className="py-3 px-4 font-mono font-semibold text-primary whitespace-nowrap">{k.code}</td>
                    <td className="py-3 px-4 text-xs">{orgName(k.orgId)}</td>
                    <td className="py-3 px-4 text-xs text-muted-foreground tabular-nums whitespace-nowrap">{formatThaiDateTime(k.createdAt)}</td>
                    <td className="py-3 px-4 text-center">
                      <span className={cn("inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold border", badge.cls)}>
                        {badge.label}
                      </span>
                      {inUse && <div className="mt-1 text-[10px] text-muted-foreground">ใช้อยู่ตอนนี้</div>}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <Button variant="ghost" size="sm" className="text-xs" onClick={() => copyKey(k.code)} aria-label={`คัดลอกคีย์ ${k.code}`}>
                        <Copy className="h-3.5 w-3.5 mr-1" /> คัดลอก
                      </Button>
                      {k.status === "pending" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-xs text-destructive hover:text-destructive"
                          onClick={() => onRevoke(k.code)}
                          aria-label={`ยกเลิกคีย์ ${k.code}`}
                        >
                          <XCircle className="h-3.5 w-3.5 mr-1" /> ยกเลิก
                        </Button>
                      )}
                      {isKeyDeletable(state, k) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-xs text-destructive hover:text-destructive"
                          onClick={() => setPendingDelete({ codes: [k.code], title: `ลบคีย์ ${k.code}?` })}
                          aria-label={`ลบคีย์ ${k.code}`}
                        >
                          <Trash2 className="h-3.5 w-3.5 mr-1" /> ลบ
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Table Footer with Pagination */}
      {filtered.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 border-t">
          <p className="text-xs text-muted-foreground">
            แสดง {paginated.length} จากทั้งหมด {filtered.length} คีย์
          </p>
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setCurrentPage(Math.max(1, page - 1))}
              disabled={page === 1}
              className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-muted-foreground hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              aria-label="หน้าก่อนหน้า"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setCurrentPage(n)}
                aria-current={page === n ? "page" : undefined}
                className={cn(
                  "w-8 h-8 rounded-lg text-xs font-semibold transition-all",
                  page === n ? "bg-primary text-primary-foreground shadow-2xs" : "border border-border text-foreground hover:bg-muted",
                )}
              >
                {n}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setCurrentPage(Math.min(totalPages, page + 1))}
              disabled={page === totalPages}
              className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-muted-foreground hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              aria-label="หน้าถัดไป"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <AlertDialog open={pendingDelete !== null} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{pendingDelete?.title}</AlertDialogTitle>
            <AlertDialogDescription>
              คีย์จะถูกลบออกจากประวัติและกู้คืนไม่ได้ ไม่มีผลกับสิทธิ์ทดลองใช้ที่องค์กรใช้อยู่ตอนนี้
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              ลบคีย์
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
