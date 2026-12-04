import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, ChevronDown, Info, KeyRound, Lock, Mail } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { DEMO_ACCOUNTS, DEMO_PASSWORD, ROLE_HOME, ROLE_LABEL, SESSION_KEY, findAccount } from "@/lib/demoAccounts";
import { SIGN_IN_ERROR_TEXT, TRIAL_WEEKDAYS, trialStore } from "@/lib/trialStore";
import { LOCK_MS, formatWait, signInLimiter } from "@/lib/signInLimiter";

/** ช่องกรอกพร้อมไอคอนนำหน้า */
function IconField({ id, label, icon, hint, ...input }: { id: string; label: string; icon: ReactNode; hint?: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">{icon}</span>
        <Input id={id} {...input} className={cn("h-11 pl-9", input.className)} />
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** ฟอร์มพนักงาน: อีเมล + รหัสผ่าน (ใช้ร่วมกันทุกแบบของหน้าเข้าสู่ระบบ) */
export function StaffLoginForm() {
  const navigate = useNavigate();
  // เติมบัญชีเดโมไว้ให้
  const [email, setEmail] = useState("somsak.t@fixflow.demo");
  const [password, setPassword] = useState(DEMO_PASSWORD);
  const [error, setError] = useState("");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError("กรุณากรอกอีเมลและรหัสผ่าน");
      return;
    }
    const account = findAccount(email);
    if (!account || password !== DEMO_PASSWORD) {
      setError("อีเมลหรือรหัสผ่านไม่ถูกต้อง");
      return;
    }
    sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        emp_id: account.emp_id,
        name: account.name,
        department: account.department,
        role: account.role,
        orgId: account.orgId,
        skills: account.role === "technician" ? ["electrical", "facility"] : [],
      }),
    );
    toast.success(`ยินดีต้อนรับ ${ROLE_LABEL[account.role]} · ${account.name}`);
    navigate(ROLE_HOME[account.role]);
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <IconField
        id="staff-email"
        label="อีเมล"
        icon={<Mail className="h-4 w-4" />}
        type="email"
        autoComplete="username"
        value={email}
        onChange={(e) => { setEmail(e.target.value); setError(""); }}
        placeholder="name@company.co.th"
      />
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="staff-password">รหัสผ่าน</Label>
          <button
            type="button"
            className="text-xs font-semibold text-primary hover:underline"
            onClick={() => toast.info("ติดต่อผู้ดูแลระบบขององค์กรเพื่อรีเซ็ตรหัสผ่าน")}
          >
            ลืมรหัสผ่าน?
          </button>
        </div>
        <div className="relative">
          <Lock aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="staff-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => { setPassword(e.target.value); setError(""); }}
            placeholder="••••••••"
            className="h-11 pl-9"
          />
        </div>
      </div>
      {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
      <Button type="submit" size="lg" className="w-full">เข้าสู่ระบบ</Button>

      {/* บัญชีเดโม: พับไว้ ไม่แย่งความสนใจจากฟอร์ม */}
      <details className="group rounded-lg border border-dashed border-border text-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-xs font-semibold text-muted-foreground hover:text-foreground">
          บัญชีเดโม (รหัสผ่าน {DEMO_PASSWORD})
          <ChevronDown aria-hidden="true" className="h-4 w-4 transition-transform group-open:rotate-180" />
        </summary>
        <div className="grid gap-0.5 border-t border-dashed border-border p-2">
          {DEMO_ACCOUNTS.filter((a) => a.orgId !== "org-b").map((a) => (
            <button
              key={a.username}
              type="button"
              onClick={() => { setEmail(a.email); setPassword(DEMO_PASSWORD); setError(""); }}
              className="flex min-w-0 items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted"
            >
              <span className="truncate font-mono text-foreground">{a.email}</span>
              <span className="shrink-0 text-muted-foreground">{ROLE_LABEL[a.role]}</span>
            </button>
          ))}
          <p className="px-2 pt-1 text-xs text-muted-foreground">
            องค์กร B: เติม <span className="font-mono">.b</span> เช่น <span className="font-mono">admin.b@fixflow.demo</span>
          </p>
        </div>
      </details>
    </form>
  );
}

/** ฟอร์มผู้ทดลอง: อีเมลที่ลงทะเบียน + รหัสทดลองใช้ (มีตัวล็อกเมื่อกรอกผิดซ้ำ) */
export function TrialLoginForm() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !code.trim()) {
      setError("กรุณากรอกอีเมลและรหัสทดลองใช้");
      return;
    }
    const wait = signInLimiter.lockRemaining();
    if (wait > 0) {
      setError(`กรอกรหัสผิดหลายครั้งเกินไป กรุณารอ ${formatWait(wait)} แล้วลองใหม่`);
      return;
    }
    const result = trialStore.signIn(email, code);
    if (result.ok === false) {
      // นับเฉพาะอีเมล/รหัสไม่ตรง (หมดอายุ/หยุด/ยกเลิก แปลว่ากรอกถูกแล้ว)
      if (result.error === "invalid") {
        const left = signInLimiter.recordFailure();
        setError(
          left === 0
            ? `กรอกรหัสผิดหลายครั้งเกินไป กรุณารอ ${formatWait(LOCK_MS)} แล้วลองใหม่`
            : left <= 2
              ? `${SIGN_IN_ERROR_TEXT.invalid} (กรอกผิดได้อีก ${left} ครั้งก่อนถูกล็อกชั่วคราว)`
              : SIGN_IN_ERROR_TEXT.invalid,
        );
        return;
      }
      setError(SIGN_IN_ERROR_TEXT[result.error]);
      return;
    }
    signInLimiter.reset();
    sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ name: result.key.email, trial: { code: result.key.code, email: result.key.email } }),
    );
    navigate("/trial/roles");
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <IconField
        id="trial-email"
        label="อีเมลที่ลงทะเบียนไว้"
        icon={<Mail className="h-4 w-4" />}
        type="email"
        autoComplete="email"
        value={email}
        onChange={(e) => { setEmail(e.target.value); setError(""); }}
        placeholder="name@company.co.th"
      />
      <IconField
        id="trial-code"
        label="รหัสทดลองใช้"
        icon={<KeyRound className="h-4 w-4" />}
        hint="ได้รับทางอีเมลจากผู้ให้บริการ"
        autoComplete="off"
        value={code}
        onChange={(e) => { setCode(e.target.value); setError(""); }}
        placeholder="FX-XXXX-XXXX"
        className="font-mono uppercase tracking-wider"
      />
      {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
      <Button type="submit" size="lg" className="w-full">
        เริ่มทดลองใช้ <ArrowRight className="ml-1.5 h-4 w-4" />
      </Button>
      <div className="flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
        <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <span>
          ทดลองใช้ได้ <span className="font-semibold text-foreground">{TRIAL_WEEKDAYS} วันทำการ</span> นับจากเข้าครั้งแรก
          เข้าซ้ำด้วยอีเมลและรหัสเดิมได้จนหมดอายุ และเลือกลองได้ทุกบทบาท
          <span className="mt-1 block">
            <span className="font-semibold text-foreground">โหมดเดโม:</span> ใช้รหัสได้เฉพาะในเบราว์เซอร์ที่ออกรหัสเท่านั้น
          </span>
        </span>
      </div>
    </form>
  );
}
