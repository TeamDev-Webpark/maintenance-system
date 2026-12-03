import type { ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft, Building2, ChevronRight, KeyRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { TRIAL_WEEKDAYS } from "@/lib/trialStore";
import { StaffLoginForm, TrialLoginForm } from "@/components/auth/LoginForms";

type Mode = "staff" | "trial";

/** ปุ่มเลือกทางเข้า (พนักงาน / ผู้ทดลอง) */
function EntryChoice({ icon, title, hint, tone, onClick }: { icon: ReactNode; title: string; hint: string; tone: "primary" | "brand"; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full items-center gap-4 rounded-xl border border-border bg-card p-4 text-left transition-all hover:border-primary/40 hover:bg-primary/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span
        className={cn(
          "grid h-11 w-11 shrink-0 place-items-center rounded-lg",
          tone === "primary" ? "bg-primary/10 text-primary" : "bg-brand/10 text-brand",
        )}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-foreground">{title}</span>
        <span className="block text-sm text-muted-foreground">{hint}</span>
      </span>
      <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
    </button>
  );
}

const Login = () => {
  // ขั้นตอนเก็บใน URL (?via=staff|trial) ให้ปุ่มย้อนกลับของเบราว์เซอร์ใช้ได้
  const [params, setParams] = useSearchParams();
  const via = params.get("via");
  const mode: Mode | null = via === "staff" || via === "trial" ? via : null;
  const choose = (next: Mode | null) => setParams(next ? { via: next } : {});

  return (
    <main className="relative min-h-screen overflow-hidden bg-background">
      {/* พื้นหลังเรียบ: แสงสีแบรนด์จาง ๆ มุมบนและมุมล่าง */}
      <div aria-hidden="true" className="pointer-events-none absolute -top-40 left-1/2 h-[28rem] w-[56rem] -translate-x-1/2 rounded-full bg-primary/10 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-48 right-[-10rem] h-[24rem] w-[32rem] rounded-full bg-brand/10 blur-3xl" />

      <div className="relative mx-auto flex min-h-screen w-full max-w-[440px] flex-col justify-center px-5 py-10">
        {/* แบรนด์ */}
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <div className="flex h-12 items-center rounded-xl border border-border bg-white px-3 shadow-2xs">
            <img src="/webpark-horizontal.png" alt="Webpark" className="h-8 w-auto object-contain" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">FixFlow CMMS</h1>
            <p className="text-sm text-muted-foreground">ดึงงาน ซ่อมเสร็จ ไลน์เดิน</p>
          </div>
        </div>

        <section aria-label="เข้าสู่ระบบ" className="rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-7">
          {mode === null && (
            <div className="space-y-5">
              <header className="text-center">
                <h2 className="text-xl font-bold">ยินดีต้อนรับ</h2>
                <p className="mt-1 text-sm text-muted-foreground">เลือกวิธีเข้าใช้งาน</p>
              </header>
              <div className="space-y-3">
                <EntryChoice
                  tone="primary"
                  icon={<Building2 className="h-5 w-5" />}
                  title="ฉันเป็นพนักงาน"
                  hint="อีเมลและรหัสผ่านขององค์กร"
                  onClick={() => choose("staff")}
                />
                <EntryChoice
                  tone="brand"
                  icon={<KeyRound className="h-5 w-5" />}
                  title="ฉันมีรหัสทดลองใช้"
                  hint="อีเมลที่ลงทะเบียนและรหัสทดลอง"
                  onClick={() => choose("trial")}
                />
              </div>
              <p className="text-center text-xs text-muted-foreground">
                ยังไม่มีรหัส? ติดต่อผู้ให้บริการเพื่อขอทดลองใช้ {TRIAL_WEEKDAYS} วันทำการ
              </p>
            </div>
          )}

          {mode !== null && (
            <button
              type="button"
              onClick={() => choose(null)}
              className="-ml-1 mb-4 inline-flex items-center gap-1 rounded-md px-1 py-0.5 text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft aria-hidden="true" className="h-4 w-4" /> เลือกวิธีอื่น
            </button>
          )}

          {mode === "staff" && (
            <div className="space-y-4">
              <header className="flex items-center gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                  <Building2 aria-hidden="true" className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-lg font-bold leading-tight">เข้าสู่ระบบพนักงาน</h2>
                  <p className="text-sm text-muted-foreground">ใช้อีเมลและรหัสผ่านขององค์กร</p>
                </div>
              </header>
              <StaffLoginForm />
            </div>
          )}

          {mode === "trial" && (
            <div className="space-y-4">
              <header className="flex items-center gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand">
                  <KeyRound aria-hidden="true" className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-lg font-bold leading-tight">เข้าทดลองใช้งาน</h2>
                  <p className="text-sm text-muted-foreground">ใช้อีเมลและรหัสที่ได้รับจากผู้ให้บริการ</p>
                </div>
              </header>
              <TrialLoginForm />
            </div>
          )}
        </section>

        <p className="mt-6 text-center text-xs text-muted-foreground">© 2026 FixFlow CMMS · Webpark</p>
      </div>
    </main>
  );
};

export default Login;
