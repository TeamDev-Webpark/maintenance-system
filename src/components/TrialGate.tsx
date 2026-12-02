import { useEffect, type ReactNode } from "react";
import { Navigate, Outlet, useNavigate } from "react-router-dom";
import { Clock, LogOut, TimerOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SESSION_KEY, canActivateTrial, orgName } from "@/lib/demoAccounts";
import { formatThaiDateTime, trialRemaining, useCurrentTrial } from "@/lib/trialStore";

/** โครงหน้าเต็มจอสำหรับหน้าสิทธิ์ทดลองใช้ (ใช้ร่วมกับหน้ากรอกคีย์) */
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
        <Button type="button" variant="ghost" className="w-full text-muted-foreground" onClick={logout}>
          <LogOut className="h-4 w-4 mr-2" /> ออกจากระบบ
        </Button>
      </Card>
    </main>
  );
}

const WARNED_KEY = "fixflow_trial_warned";

/** แจ้งเตือนครั้งเดียวต่อแท็บเมื่อใกล้หมดอายุ (จำไว้ตามวันหมดอายุ สิทธิ์ใหม่จะเตือนใหม่) */
function useExpiryWarning(orgId: string | undefined, expiresAt: string | undefined, warn: boolean) {
  useEffect(() => {
    if (!orgId || !expiresAt || !warn) return;
    const marker = `${orgId}|${expiresAt}`;
    try {
      if (sessionStorage.getItem(WARNED_KEY) === marker) return;
      sessionStorage.setItem(WARNED_KEY, marker);
    } catch {
      /* ไม่มี sessionStorage ก็เตือนได้ */
    }
    toast.warning(`สิทธิ์ทดลองใช้ใกล้หมดแล้ว หมดอายุ ${formatThaiDateTime(expiresAt)}`, { duration: 6000 });
  }, [orgId, expiresAt, warn]);
}

/**
 * ตรวจสิทธิ์ทดลองใช้จากจุดกลาง ครอบทุกหน้าในระบบแจ้งซ่อม
 * - บัญชีที่ไม่ผูกองค์กร (Superadmin หรือ session เก่า) ผ่านได้ตามเดิม
 * - ยังไม่เปิดสิทธิ์ / หมดอายุ: ผู้ดูแลระบบหรือผู้บริหารไปหน้ากรอกคีย์ คนอื่นเห็นข้อความให้ติดต่อผู้ดูแล
 * - หน้าที่เปิดค้างไว้จะถูกปิดภายใน 1 นาทีหลังหมดอายุ
 */
export function TrialGate() {
  const { user, trial, status, now } = useCurrentTrial();
  const remaining = trial ? trialRemaining(now, trial.expiresAt) : undefined;
  useExpiryWarning(user?.orgId, trial?.expiresAt, status === "active" && Boolean(remaining?.warn));

  if (status === "none" || status === "active") return <Outlet />;

  if (canActivateTrial(user?.role)) return <Navigate to="/activate" replace />;

  const expired = status === "expired";
  return (
    <TrialScreen
      title={expired ? "สิทธิ์ทดลองหมดอายุแล้ว" : "ยังไม่ได้เปิดสิทธิ์ทดลองใช้"}
      description={
        <>
          <p className="flex items-start gap-2">
            {expired ? (
              <TimerOff className="h-4 w-4 mt-0.5 shrink-0 text-destructive" />
            ) : (
              <Clock className="h-4 w-4 mt-0.5 shrink-0 text-primary" />
            )}
            <span>
              {expired
                ? `สิทธิ์ทดลองใช้ของ ${orgName(user?.orgId)} หมดอายุเมื่อ ${formatThaiDateTime(trial!.expiresAt)}`
                : `${orgName(user?.orgId)} ยังไม่ได้เปิดสิทธิ์ทดลองใช้ระบบแจ้งซ่อม`}
            </span>
          </p>
          <p>กรุณาติดต่อผู้ดูแลระบบหรือผู้บริหารขององค์กรเพื่อกรอกคีย์ทดลองใช้ แล้วเข้าสู่ระบบอีกครั้ง</p>
        </>
      }
    />
  );
}
