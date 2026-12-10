import { Building2 } from "lucide-react";
import { StaffLoginForm } from "@/components/auth/LoginForms";
import { useServerTrial } from "@/lib/trialApi";

const Login = () => {
  return (
    <main className="relative min-h-screen overflow-hidden bg-background">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[url('/maintenance-login-background.png')] bg-cover bg-center opacity-35 sm:opacity-60 dark:opacity-15"
      />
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
            <h1 className="text-2xl font-bold tracking-tight">Maintenance Operations</h1>
            <p className="text-sm text-muted-foreground">ดึงงาน ซ่อมเสร็จ ไลน์เดิน</p>
          </div>
        </div>

        <section aria-label="เข้าสู่ระบบ" className="rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-7">
          <div className="space-y-4">
            <header className="flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                <Building2 aria-hidden="true" className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-lg font-bold leading-tight">{useServerTrial ? "เข้าสู่ระบบ Superadmin" : "เข้าสู่ระบบพนักงาน"}</h2>
                <p className="text-sm text-muted-foreground">
                  {useServerTrial ? "ใช้ superadmin@fixflow.demo และโทเคนผู้ดูแลในช่องรหัสผ่าน" : "ใช้อีเมลและรหัสผ่านขององค์กร"}
                </p>
              </div>
            </header>
            <StaffLoginForm />
          </div>
        </section>

        <p className="mt-6 text-center text-xs text-muted-foreground">Design By Webpark</p>
      </div>
    </main>
  );
};

export default Login;
