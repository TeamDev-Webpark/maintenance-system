import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { KeyRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TrialScreen } from "@/components/TrialGate";
import { ROLE_HOME, canActivateTrial, orgName } from "@/lib/demoAccounts";
import { ACTIVATION_ERROR_TEXT, TRIAL_WEEKDAYS, formatThaiDateTime, trialStore, useCurrentTrial } from "@/lib/trialStore";

const TrialActivation = () => {
  const navigate = useNavigate();
  const { user, status } = useCurrentTrial();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");

  if (!user?.role) return <Navigate to="/" replace />;
  // ไม่ผูกองค์กร หรือเปิดสิทธิ์แล้ว → กลับหน้าหลักตามบทบาท (สมาชิกทั่วไปจะเห็นข้อความจาก TrialGate)
  const renewing = status === "expired";
  if ((status !== "inactive" && !renewing) || !canActivateTrial(user.role)) return <Navigate to={ROLE_HOME[user.role]} replace />;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) {
      setError("กรุณากรอกคีย์ทดลองใช้");
      return;
    }
    const result = trialStore.activate(user.orgId!, code, user.emp_id ?? user.name ?? "admin");
    if (result.ok === false) {
      setError(ACTIVATION_ERROR_TEXT[result.error]);
      return;
    }
    toast.success(`เปิดสิทธิ์ทดลองใช้แล้ว ใช้ได้ถึง ${formatThaiDateTime(result.trial.expiresAt)}`);
    navigate(ROLE_HOME[user.role!], { replace: true });
  };

  return (
    <TrialScreen
      title={renewing ? "สิทธิ์ทดลองหมดอายุแล้ว" : "เปิดสิทธิ์ทดลองใช้"}
      description={
        <>
        {renewing && (
          <p role="status" className="font-medium text-destructive">
            สิทธิ์เดิมหมดอายุแล้ว ทุกคนในองค์กรเข้าระบบไม่ได้จนกว่าจะกรอกคีย์ใหม่
          </p>
        )}
        <p>
          กรอกคีย์ที่ได้รับเพื่อเปิดใช้ระบบแจ้งซ่อมให้ <span className="font-semibold text-foreground">{orgName(user.orgId)}</span>{" "}
          ทดลองใช้ได้ {TRIAL_WEEKDAYS} วันทำการ (จันทร์–ศุกร์) นับจากวันถัดไป ทุกคนในองค์กรใช้สิทธิ์เดียวกัน
        </p>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="space-y-2">
          <Label htmlFor="trial-key">คีย์ทดลองใช้</Label>
          <Input
            id="trial-key"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setError("");
            }}
            placeholder="เช่น FX-ABCD-EFGH"
            autoComplete="off"
            className="h-11 font-mono uppercase"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "trial-key-error" : undefined}
          />
          {error && (
            <p id="trial-key-error" role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          )}
        </div>
        <Button type="submit" variant="hero" size="lg" className="w-full">
          <KeyRound className="h-4 w-4 mr-2" /> เปิดสิทธิ์
        </Button>
      </form>
    </TrialScreen>
  );
};

export default TrialActivation;
