import { useState } from "react";
import { HardHat, KeyRound, ShieldCheck, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { ROLE_CARDS } from "@/lib/roleCards";
import { StaffLoginForm, TrialLoginForm } from "@/components/auth/LoginForms";

type Mode = "trial" | "staff";

const TABS = [
  { key: "trial", label: "ทดลองใช้งาน", icon: <KeyRound className="h-4 w-4" /> },
  { key: "staff", label: "พนักงาน", icon: <UserRound className="h-4 w-4" /> },
] as const;

/**
 * หน้าเข้าสู่ระบบแบบแบ่งจอ 40/60 (แผงแบรนด์ซ้าย + ฟอร์มขวา)
 * เปิดที่แท็บ "ทดลองใช้งาน" เป็นค่าเริ่มต้น เหมาะกับลิงก์ที่ส่งให้ลูกค้าทดลองใช้
 */
const LoginSplit = () => {
  const [mode, setMode] = useState<Mode>("trial");

  return (
    <main className="min-h-screen grid bg-background lg:grid-cols-[2fr_3fr]">
      {/* ── แผงแบรนด์ (40%) ── */}
      <section className="relative hidden overflow-hidden bg-gradient-hero p-10 text-primary-foreground lg:flex lg:flex-col lg:justify-between">
        <div className="absolute inset-0 industrial-stripe opacity-30" />
        <div className="absolute -bottom-20 -right-20 h-80 w-80 rounded-full bg-brand/20 blur-3xl" />

        <div className="relative flex items-center justify-center gap-3">
          <div className="grid h-11 w-28 shrink-0 place-items-center rounded-lg bg-white px-1">
            <img src="/webpark-horizontal.png" alt="Webpark" className="max-h-10 w-full object-contain" />
          </div>
          <div className="min-w-0">
            <p className="text-xl font-bold tracking-tight">FixFlow</p>
            <p className="truncate text-[10px] uppercase tracking-[0.25em] text-primary-foreground/70">Maintenance Operations</p>
          </div>
        </div>

        {/* แกนกลาง: หัวข้อ → เส้นคั่น → คำอธิบาย → จุดเด่น → บทบาท (ทุกชิ้นจัดกึ่งกลาง) */}
        <div className="relative mx-auto flex w-full max-w-md flex-col items-center text-center">
          <p className="text-4xl font-bold leading-[1.3] xl:text-5xl xl:leading-[1.3]">
            ดึงงาน.<br />ซ่อมเสร็จ.<br />
            <span className="text-brand">ไลน์เดิน.</span>
          </p>
          <span aria-hidden="true" className="mt-6 h-1 w-12 rounded-full bg-brand" />
          <p className="mt-6 text-base leading-relaxed text-primary-foreground/80">
            กระดานงานแบบ Kanban ให้ช่างหน้างานรับงานเองได้ทันที
            <br className="hidden xl:block" /> ลดคอขวดที่หัวหน้างาน ตอบสนองได้รวดเร็วทุกที่ทุกเวลา
          </p>
          <div className="mt-6 flex items-center justify-center gap-6 text-sm">
            <span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-brand" /> ISO 55001 Ready</span>
            <span aria-hidden="true" className="h-4 w-px bg-white/20" />
            <span className="flex items-center gap-2"><HardHat className="h-4 w-4 text-brand" /> Mobile-first</span>
          </div>
          <div className="mt-8 w-full border-t border-white/10 pt-6">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-primary-foreground/50">ทุกบทบาทในระบบเดียว</p>
            <div className="grid grid-cols-3 gap-2">
              {ROLE_CARDS.map((r) => (
                <span key={r.role} className="flex min-w-0 flex-col items-center gap-1.5 rounded-xl bg-white/[0.07] px-2 py-3 text-xs font-medium ring-1 ring-inset ring-white/10">
                  <span className="text-brand">{r.icon}</span>
                  <span className="truncate opacity-85">{r.title}</span>
                </span>
              ))}
            </div>
          </div>
        </div>

        <p className="relative text-center text-xs text-primary-foreground/50">© 2026 FixFlow CMMS · Designed for Industrial Operations</p>
      </section>

      {/* ── ฟอร์ม (60%) ── */}
      <section className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md space-y-6">
          <div className="flex items-center gap-3 lg:hidden">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-white">
              <img src="/webpark-vertical.png" alt="Webpark" className="h-full w-full object-contain" />
            </div>
            <p className="text-xl font-bold">FixFlow CMMS</p>
          </div>

          <header>
            <h1 className="text-3xl font-bold">เข้าสู่ระบบ</h1>
            <p className="mt-1 text-muted-foreground">
              {mode === "trial" ? "ใช้อีเมลที่ลงทะเบียนและรหัสทดลองใช้จากผู้ให้บริการ" : "ใช้อีเมลและรหัสผ่านขององค์กร"}
            </p>
          </header>

          <div role="tablist" aria-label="วิธีเข้าสู่ระบบ" className="grid grid-cols-2 gap-0.5 rounded-lg border border-border bg-muted/40 p-0.5">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={mode === t.key}
                onClick={() => setMode(t.key)}
                className={cn(
                  "flex h-9 items-center justify-center gap-1.5 rounded-md text-sm transition-all",
                  mode === t.key ? "bg-background font-semibold text-foreground shadow-2xs" : "font-medium text-muted-foreground hover:text-foreground",
                )}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>

          {mode === "trial" ? <TrialLoginForm /> : <StaffLoginForm />}
        </div>
      </section>
    </main>
  );
};

export default LoginSplit;
