import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useServerIdentity } from "@/components/DatabaseSession";
import { ArrowRight, Clock, Lock, LogOut } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ROLE_HOME, ROLE_LABEL, SESSION_KEY, TRIAL_ROLES, accountFor, type Role } from "@/lib/demoAccounts";
import { ROLE_CARDS } from "@/lib/roleCards";
import { formatThaiDateTime, trialRemaining, trialStore, useCurrentTrial, useNow } from "@/lib/trialStore";
import { TrialEndedScreen } from "@/components/TrialGate";
import { trialApi, useServerTrial } from "@/lib/trialApi";

/** หน้าเลือกบทบาทของผู้ทดลองใช้ (เข้าด้วยอีเมล + รหัสทดลองใช้) กลับมาเปลี่ยนบทบาทได้ตลอดช่วงทดลอง */
const TrialRolePicker = () => {
  const navigate = useNavigate();
  const { user, key, status, now: demoNow } = useCurrentTrial();
  const identity = useServerIdentity();
  const now = useNow();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const expiresAt = useServerTrial ? identity?.expires_at : key?.expiresAt;
  const email = useServerTrial ? identity?.email : key?.email;
  const lastRole = useServerTrial ? identity?.role : key?.lastRole;
  const allowedRoles = useServerTrial ? identity?.allowed_roles ?? [] : TRIAL_ROLES;
  if (!useServerTrial && !user?.trial) return <Navigate to="/" replace />;
  if (!useServerTrial && (status !== "active" || !key)) return <TrialEndedScreen status={status} />;
  if (!expiresAt || !email) return <Navigate to="/" replace />;
  const remaining = trialRemaining(useServerTrial ? now : demoNow, expiresAt);

  const choose = async (role: Role) => {
    if (useServerTrial) {
      setPending(true);
      setError("");
      try {
        await trialApi("session/role", { body: { role } });
        navigate(ROLE_HOME[role]);
      } catch (cause) {
        setError((cause as Error).message);
      } finally {
        setPending(false);
      }
      return;
    }
    const account = accountFor(role, "org-a");
    // รหัสอาจหมดอายุ/ถูกหยุดระหว่างที่หน้านี้เปิดค้างไว้ → ไม่ให้เข้า (หน้าจะเปลี่ยนเป็นหน้าแจ้งเอง)
    if (!trialStore.recordRole(key.code, role)) {
      toast.error("สิทธิ์ทดลองใช้นี้ใช้งานไม่ได้แล้ว");
      return;
    }
    // ใช้ข้อมูลบัญชีตัวอย่างของบทบาทนั้น เพื่อให้หน้าต่างๆ มีข้อมูลให้ลอง
    sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        emp_id: account.emp_id,
        name: account.name,
        department: account.department,
        role,
        orgId: account.orgId,
        skills: role === "technician" ? ["electrical", "facility"] : [],
        trial: user.trial,
      }),
    );
    toast.success(`เข้าทดลองใช้ในบทบาท ${ROLE_LABEL[role]}`);
    navigate(ROLE_HOME[role]);
  };

  const logout = async () => {
    if (useServerTrial) {
      try {
        await trialApi("logout", { body: {} });
      } catch (cause) {
        setError((cause as Error).message);
        return;
      }
    }
    sessionStorage.removeItem(SESSION_KEY);
    navigate("/", { replace: true });
  };

  return (
    <main className="min-h-screen bg-background">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 shrink-0 rounded-lg bg-white grid place-items-center">
            <img src="/webpark-vertical.png" alt="Webpark" className="h-full w-full object-contain" />
          </div>
          <span className="text-base font-bold sm:text-lg">Maintenance Operations</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <span
            title={`หมดอายุ ${formatThaiDateTime(expiresAt)}`}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold",
              remaining.warn ? "border-red-200 bg-red-50 text-red-800" : "border-amber-200 bg-amber-50 text-amber-800",
            )}
          >
            <Clock aria-hidden="true" className="h-3.5 w-3.5" /> ทดลองใช้ · {remaining.label}
          </span>
          <span className="hidden text-sm text-muted-foreground sm:inline">{email}</span>
          <Button variant="outline" size="sm" onClick={logout} className="h-8 text-xs">
            <LogOut className="h-3.5 w-3.5 mr-1.5" /> ออกจากระบบ
          </Button>
        </div>
      </header>

      <div className="mx-auto max-w-5xl space-y-5 px-4 py-8 sm:px-6 sm:py-10">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">เลือกบทบาทที่จะทดลองใช้</h1>
          <p className="mt-1 text-muted-foreground">
            แต่ละบทบาทเห็นหน้าจอและทำงานได้ต่างกัน กลับมาหน้านี้เพื่อลองบทบาทอื่นได้ตลอดช่วงทดลอง
            {" · ข้อมูลในโหมดทดลองเป็นข้อมูลตัวอย่าง เก็บในเบราว์เซอร์นี้"}
          </p>
        </div>

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {ROLE_CARDS.filter((r) => r.role !== "qc" && (!useServerTrial || allowedRoles.includes(r.role))).map((r) => {
            const allowed = allowedRoles.includes(r.role);
            const last = lastRole === r.role;
            return (
              <Card
                key={r.role}
                className={cn(
                  "relative flex flex-col gap-2 border-2 p-4 sm:p-5",
                  !allowed && "border-dashed opacity-60",
                  allowed && last && "border-primary bg-primary/5 shadow-card",
                )}
              >
                {last && (
                  <span className="absolute right-3 top-3 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                    ใช้ล่าสุด
                  </span>
                )}
                <div aria-hidden="true" className={cn("grid h-10 w-10 place-items-center rounded-md", allowed ? r.color : "bg-muted text-muted-foreground")}>
                  {allowed ? r.icon : <Lock className="h-5 w-5" />}
                </div>
                <div>
                  <h2 className="text-base font-semibold">{r.title}</h2>
                  <p className="text-xs text-muted-foreground">{r.subtitle}</p>
                </div>
                <p className="min-h-[2.5rem] text-sm text-muted-foreground">{r.description}</p>
                {allowed && (
                  <Button
                    variant={last ? "default" : "outline"}
                    size="sm"
                    onClick={() => void choose(r.role)}
                    disabled={pending}
                    aria-label={`ทดลองใช้ในบทบาท ${r.title}`}
                    className={cn("mt-auto w-fit", !last && "border-primary/30 text-primary hover:bg-primary/5 hover:text-primary")}
                  >
                    เข้าใช้งาน <ArrowRight className="h-4 w-4 ml-1" />
                  </Button>
                )}
              </Card>
            );
          })}
        </div>
      </div>
    </main>
  );
};

export default TrialRolePicker;
