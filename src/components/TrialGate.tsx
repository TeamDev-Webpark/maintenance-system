import { useEffect, type ReactNode } from "react";
import { Navigate, Outlet, useNavigate } from "react-router-dom";
import { ArrowLeftRight, Ban, Clock, LogOut, PauseCircle, TimerOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ROLE_LABEL, SESSION_KEY } from "@/lib/demoAccounts";
import { formatThaiDateTime, trialRemaining, useCurrentTrial, type CurrentTrialStatus } from "@/lib/trialStore";

/** โครงหน้าเต็มจอสำหรับข้อความเรื่องสิทธิ์ทดลองใช้ */
export function TrialScreen({ title, description, children }: { title: string; description: ReactNode; children?: ReactNode }) {
  const navigate = useNavigate();
  const logout = () => {
    sessionStorage.removeItem(SESSION_KEY);
    navigate("/", { replace: true });
  };
  return (
    <main className="min-h-screen grid place-items-center bg-background p-6">
      <Card className="w-full max-w-md p-6 sm:p-8 space-y-6">
        <div className="flex items-center gap-3">
          <div className="h-12 w-12 shrink-0 rounded-lg bg-white grid place-items-center">
            <img src="/webpark-vertical.png" alt="Webpark" className="h-full w-full object-contain" />
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider text-muted-foreground">FixFlow CMMS</p>
            <h1 className="text-xl font-bold">{title}</h1>
          </div>
        </div>
        <div className="text-sm text-muted-foreground space-y-2">{description}</div>
        {children}
        <Button type="button" variant="outline" className="w-full" onClick={logout}>
          <LogOut className="h-4 w-4 mr-2" /> กลับไปหน้าเข้าสู่ระบบ
        </Button>
      </Card>
    </main>
  );
}

const ENDED_TEXT: Record<Exclude<CurrentTrialStatus, "none" | "active" | "pending">, { title: string; body: string; icon: ReactNode }> = {
  expired: {
    title: "สิทธิ์ทดลองหมดอายุแล้ว",
    body: "ช่วงทดลองใช้ของคุณสิ้นสุดแล้ว กรุณาติดต่อผู้ให้บริการเพื่อขอต่ออายุ",
    icon: <TimerOff className="h-4 w-4 mt-0.5 shrink-0 text-destructive" />,
  },
  paused: {
    title: "สิทธิ์ทดลองถูกหยุดชั่วคราว",
    body: "ผู้ให้บริการหยุดสิทธิ์ทดลองใช้ของคุณไว้ชั่วคราว เวลาที่เหลือยังเก็บไว้ กรุณาติดต่อผู้ให้บริการ",
    icon: <PauseCircle className="h-4 w-4 mt-0.5 shrink-0 text-amber-600" />,
  },
  revoked: {
    title: "รหัสทดลองใช้ถูกยกเลิก",
    body: "รหัสทดลองใช้นี้ใช้งานไม่ได้แล้ว กรุณาติดต่อผู้ให้บริการเพื่อขอรหัสใหม่",
    icon: <Ban className="h-4 w-4 mt-0.5 shrink-0 text-destructive" />,
  },
};

/** หน้าแจ้งว่าใช้สิทธิ์ทดลองต่อไม่ได้ (หมดอายุ / หยุดชั่วคราว / ยกเลิก) */
export function TrialEndedScreen({ status }: { status: CurrentTrialStatus }) {
  const text = ENDED_TEXT[status === "paused" || status === "revoked" ? status : "expired"];
  return (
    <TrialScreen
      title={text.title}
      description={
        <p className="flex items-start gap-2">
          {text.icon}
          <span>{text.body}</span>
        </p>
      }
    />
  );
}

const WARNED_KEY = "fixflow_trial_warned";

/** แจ้งเตือนครั้งเดียวต่อแท็บเมื่อใกล้หมดอายุ (จำไว้ตามวันหมดอายุ) */
function useExpiryWarning(code: string | undefined, expiresAt: string | undefined, warn: boolean) {
  useEffect(() => {
    if (!code || !expiresAt || !warn) return;
    const marker = `${code}|${expiresAt}`;
    try {
      if (sessionStorage.getItem(WARNED_KEY) === marker) return;
      sessionStorage.setItem(WARNED_KEY, marker);
    } catch {
      /* ไม่มี sessionStorage ก็เตือนได้ */
    }
    toast.warning(`สิทธิ์ทดลองใช้ใกล้หมดแล้ว หมดอายุ ${formatThaiDateTime(expiresAt)}`, { duration: 6000 });
  }, [code, expiresAt, warn]);
}

/** แถบเหลืองบนสุดของทุกหน้าขณะทดลองใช้ พร้อมปุ่มกลับไปเลือกบทบาทอื่น */
export function TrialBanner() {
  const navigate = useNavigate();
  const { user, key, status, now } = useCurrentTrial();
  if (status !== "active" || !key?.expiresAt || !user?.role) return null;
  const { label, warn } = trialRemaining(now, key.expiresAt);
  return (
    <div
      role="status"
      aria-label={`สิทธิ์ทดลองใช้ ${label}`}
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b px-4 py-2 text-xs sm:text-sm",
        warn ? "border-red-200 bg-red-50 text-red-800" : "border-amber-200 bg-amber-50 text-amber-800",
      )}
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <Clock aria-hidden="true" className="h-4 w-4 shrink-0" />
        <span>
          ทดลองใช้ในบทบาท <span className="font-semibold">{ROLE_LABEL[user.role]}</span> · {label}
          <span className="hidden md:inline"> (หมดอายุ {formatThaiDateTime(key.expiresAt)})</span>
        </span>
      </span>
      <button
        type="button"
        onClick={() => navigate("/trial/roles")}
        className="inline-flex items-center gap-1 font-semibold underline-offset-2 hover:underline"
      >
        <ArrowLeftRight aria-hidden="true" className="h-3.5 w-3.5" /> เปลี่ยนบทบาท
      </button>
    </div>
  );
}

/**
 * ตรวจสิทธิ์ทดลองใช้จากจุดกลาง ครอบทุกหน้าในระบบ
 * - ยังไม่ล็อกอิน → หน้าเข้าสู่ระบบ; พนักงานจริงผ่านได้ (ตรวจบทบาทต่อใน RequireRole)
 * - ผู้ทดลอง: ยังไม่เลือกบทบาท → หน้าเลือกบทบาท; หมดอายุ/หยุด/ยกเลิก → หน้าแจ้ง
 * - หน้าที่เปิดค้างไว้จะถูกปิดภายใน 1 นาทีหลังหมดอายุ
 */
export function TrialGate() {
  const { user, key, status, now } = useCurrentTrial();
  const remaining = key?.expiresAt && status === "active" ? trialRemaining(now, key.expiresAt) : undefined;
  useExpiryWarning(key?.code, key?.expiresAt, Boolean(remaining?.warn));

  // ไม่ได้ล็อกอิน (พิมพ์ path ตรง ๆ) → กลับหน้าเข้าสู่ระบบ
  if (status === "none") return user?.role ? <Outlet /> : <Navigate to="/" replace />;
  if (status !== "active") return <TrialEndedScreen status={status} />;
  // ผู้ทดลองเข้า Superadmin ไม่ได้ หรือยังไม่เลือกบทบาท
  if (!user?.role || user.role === "superadmin") return <Navigate to="/trial/roles" replace />;
  return (
    <>
      <TrialBanner />
      <Outlet />
    </>
  );
}
