import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Info, KeyRound, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconField } from "@/components/auth/LoginForms";
import { trialApi, TrialApiError } from "@/lib/trialApi";
import { SESSION_KEY } from "@/lib/demoAccounts";

export function ServerTrialLoginForm() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [confirmTransfer, setConfirmTransfer] = useState(false);

  async function login(transfer: boolean) {
    setPending(true);
    setError("");
    try {
      await trialApi("login", { body: { email: email.trim(), key: code.trim(), transfer } });
      sessionStorage.removeItem(SESSION_KEY);
      navigate("/trial/roles", { replace: true });
    } catch (cause) {
      if (cause instanceof TrialApiError && cause.code === "transfer_required") {
        setConfirmTransfer(true);
      } else {
        setConfirmTransfer(false);
        setError((cause as Error).message);
      }
    } finally {
      setPending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pending && !confirmTransfer) void login(false);
  }

  return (
    <form className="space-y-4" onSubmit={submit}>
      <IconField id="trial-email" label="อีเมลที่ลงทะเบียนไว้" icon={<Mail className="h-4 w-4" />}
        type="email" autoComplete="email" placeholder="name@company.co.th" required value={email}
        disabled={pending || confirmTransfer} onChange={(event) => { setEmail(event.target.value); setError(""); }} />
      <IconField id="trial-code" label="รหัสทดลองใช้" icon={<KeyRound className="h-4 w-4" />}
        type="password" autoComplete="off" hint="ใช้รหัสที่ได้รับจากผู้ให้บริการ"
        className="font-mono tracking-wider" required value={code}
        disabled={pending || confirmTransfer} onChange={(event) => { setCode(event.target.value); setError(""); }} />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {confirmTransfer ? (
        <div className="space-y-3 rounded-lg border p-3">
          <p role="status" className="text-sm">บัญชีนี้กำลังใช้งานที่อื่นอยู่ เมื่อย้ายแล้วเครื่องเดิมจะเข้าถึงข้อมูลต่อไม่ได้</p>
          <Button type="button" disabled={pending} onClick={() => void login(true)}>ย้ายการใช้งานมาที่เครื่องนี้</Button>
          <Button type="button" variant="ghost" disabled={pending} onClick={() => setConfirmTransfer(false)}>ยกเลิก</Button>
        </div>
      ) : (
        <Button type="submit" size="lg" disabled={pending} className="w-full">
          เริ่มทดลองใช้ <ArrowRight aria-hidden="true" className="ml-1.5 h-4 w-4" />
        </Button>
      )}
      <div className="flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
        <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <span>
          ทดลองใช้ได้ <span className="font-semibold text-foreground">7 วันทำการ</span> นับจากเข้าครั้งแรก
          <span className="mt-1 block">ใช้อีเมลและรหัสเดิมเพื่อเข้าสู่ระบบและย้ายการใช้งานไปยังเครื่องอื่นได้</span>
        </span>
      </div>
    </form>
  );
}
