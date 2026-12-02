import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import {
  Wrench, ClipboardList, HardHat, ShieldCheck,
  BarChart3, ClipboardCheck, TrendingUp, Crown, KeyRound,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  DEMO_ACCOUNTS, DEMO_ORGS, ROLE_HOME, ROLE_LABEL, SESSION_KEY, accountFor, canActivateTrial, findAccount, orgName,
  type OrgId, type Role,
} from "@/lib/demoAccounts";
import { trialStatus, trialStore } from "@/lib/trialStore";

const ROLE_CARDS: { role: Role; icon: React.ReactNode; title: string; subtitle: string; color: string }[] = [
  { role: "technician", icon: <Wrench className="h-6 w-6" />,         title: "ช่างซ่อมบำรุง",  subtitle: "Technician", color: "text-blue-600 bg-blue-50" },
  { role: "requester",  icon: <ClipboardList className="h-6 w-6" />,  title: "ผู้แจ้งซ่อม",    subtitle: "Requester",  color: "text-gray-600 bg-gray-50" },
  { role: "admin",      icon: <BarChart3 className="h-6 w-6" />,      title: "ผู้ดูแลระบบ",    subtitle: "Admin",      color: "text-orange-600 bg-orange-50" },
  { role: "qc",         icon: <ClipboardCheck className="h-6 w-6" />, title: "เจ้าหน้าที่ QC", subtitle: "QC Officer", color: "text-violet-600 bg-violet-50" },
  { role: "executive",  icon: <TrendingUp className="h-6 w-6" />,     title: "ผู้บริหาร",      subtitle: "Executive",  color: "text-emerald-600 bg-emerald-50" },
  { role: "superadmin", icon: <Crown className="h-6 w-6" />,          title: "Superadmin",   subtitle: "Full Access", color: "text-amber-600 bg-amber-50" },
];

const Login = () => {
  const navigate = useNavigate();
  const [role, setRole] = useState<Role>("technician");
  const [org, setOrg] = useState<OrgId>("org-a");
  const [username, setUsername] = useState(accountFor("technician", "org-a").username);
  const [password, setPassword] = useState("demo1234");

  const handleRoleChange = (newRole: Role) => {
    setRole(newRole);
    setUsername(accountFor(newRole, org).username);
    setPassword("demo1234");
  };

  const handleOrgChange = (newOrg: OrgId) => {
    setOrg(newOrg);
    setUsername(accountFor(role, newOrg).username);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!username || !password) {
      toast.error("กรุณากรอกชื่อผู้ใช้และรหัสผ่าน");
      return;
    }
    const account = findAccount(username);
    if (!account) {
      toast.error("ไม่พบบัญชีผู้ใช้นี้ ดูรายชื่อบัญชีเดโมด้านล่าง");
      return;
    }
    const expired =
      account.orgId !== undefined && trialStatus(trialStore.getOrgTrial(account.orgId), Date.now()) === "expired";
    // หมดอายุแล้ว: สมาชิกทั่วไปเข้าระบบไม่ได้ ผู้ดูแลระบบ/ผู้บริหารเข้าได้เพื่อกรอกคีย์ใหม่เท่านั้น
    if (expired && !canActivateTrial(account.role)) {
      toast.error(
        `สิทธิ์ทดลองใช้ของ ${orgName(account.orgId)} หมดอายุแล้ว กรุณาติดต่อผู้ดูแลระบบหรือผู้บริหารขององค์กร`,
      );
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
    navigate(expired ? "/activate" : ROLE_HOME[account.role]);
  };

  return (
    <main className="min-h-screen grid lg:grid-cols-2 bg-background">
      {/* ── Hero ── */}
      <section className="relative hidden lg:flex bg-gradient-hero text-primary-foreground p-12 flex-col justify-between overflow-hidden">
        <div className="absolute inset-0 industrial-stripe opacity-30" />
        <div className="absolute -bottom-20 -right-20 h-96 w-96 rounded-full bg-brand/20 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <div className="h-12 w-32 shrink-0 rounded-lg bg-white grid place-items-center px-1">
            <img src="/webpark-horizontal.png" alt="Webpark" className="w-full max-h-11 object-contain" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">FixFlow</h1>
            <p className="text-xs uppercase tracking-[0.25em] text-primary-foreground/70">Maintenance Operations</p>
          </div>
        </div>

        <div className="relative space-y-6">
          <h2 className="text-5xl font-bold leading-tight">
            ดึงงาน.<br />ซ่อมเสร็จ.<br />
            <span className="text-brand">ไลน์เดิน.</span>
          </h2>
          <p className="text-lg text-primary-foreground/80 max-w-md">
            กระดานงานแบบ Kanban ให้ช่างหน้างานรับงานเองได้ทันที
            ลดคอขวดที่หัวหน้างาน ตอบสนองได้รวดเร็วทุกที่ทุกเวลา
          </p>
          <div className="flex gap-6 text-sm">
            <span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-brand" /> ISO 55001 Ready</span>
            <span className="flex items-center gap-2"><HardHat className="h-4 w-4 text-brand" /> Mobile-first</span>
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            {ROLE_CARDS.map((r) => (
              <span key={r.role} className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium">
                {r.icon}<span className="opacity-80">{r.title}</span>
              </span>
            ))}
          </div>
        </div>

        <div className="relative text-xs text-primary-foreground/50">
          © 2026 FixFlow CMMS · Designed for Industrial Operations
        </div>
      </section>

      {/* ── Form ── */}
      <section className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden flex items-center gap-3">
            <div className="h-12 w-12 shrink-0 rounded-lg bg-white grid place-items-center">
              <img src="/webpark-vertical.png" alt="Webpark" className="h-full w-full object-contain" />
            </div>
            <h1 className="text-xl font-bold">FixFlow CMMS</h1>
          </div>

          <header>
            <h2 className="text-3xl font-bold">เข้าสู่ระบบ</h2>
            <p className="text-muted-foreground mt-1">เลือกบทบาทของคุณเพื่อเริ่มทำงาน</p>
          </header>

          {/* Role selector: row 1 (3 cards) + row 2 (2 cards) */}
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-2">
              {ROLE_CARDS.slice(0, 3).map((r) => (
                <RoleCard key={r.role} active={role === r.role} onClick={() => handleRoleChange(r.role)}
                  icon={r.icon} title={r.title} subtitle={r.subtitle} activeColor={r.color} />
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {ROLE_CARDS.slice(3, 6).map((r) => (
                <RoleCard key={r.role} active={role === r.role} onClick={() => handleRoleChange(r.role)}
                  icon={r.icon} title={r.title} subtitle={r.subtitle} activeColor={r.color} />
              ))}
            </div>
          </div>

          {role !== "superadmin" && (
            <div role="group" aria-label="องค์กร" className="grid grid-cols-2 gap-2">
              {DEMO_ORGS.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  aria-pressed={org === o.id}
                  onClick={() => handleOrgChange(o.id)}
                  className={cn(
                    "h-10 rounded-lg border-2 text-sm font-semibold transition-all",
                    org === o.id ? "border-primary bg-primary/5 text-foreground" : "border-border text-muted-foreground hover:border-primary/40",
                  )}
                >
                  {o.name}
                </button>
              ))}
              <p className="col-span-2 flex items-start gap-1.5 text-xs text-muted-foreground">
                <KeyRound aria-hidden="true" className="h-3.5 w-3.5 mt-0.5 shrink-0 text-primary" />
                <span>
                  คีย์ทดลองใช้: เข้าด้วย <span className="font-semibold text-foreground">ผู้ดูแลระบบ</span> หรือ{" "}
                  <span className="font-semibold text-foreground">ผู้บริหาร</span> ขององค์กร ระบบจะพาไปหน้ากรอกคีย์หลังเข้าสู่ระบบ
                </span>
              </p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="username">รหัสพนักงาน / ชื่อผู้ใช้</Label>
              <Input id="username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="เช่น TECH001" className="h-11" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">รหัสผ่าน</Label>
              <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" className="h-11" />
            </div>
            <Button type="submit" variant="hero" size="lg" className="w-full">เข้าสู่ระบบ</Button>

            {/* Demo account list */}
            <div className="rounded-xl bg-muted/60 p-3">
              <p className="text-xs font-semibold text-muted-foreground text-center mb-2">Demo accounts — password: demo1234</p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                {DEMO_ACCOUNTS.filter((a) => a.orgId !== "org-b").map((a) => (
                  <div key={a.username} className="flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary/50 shrink-0" />
                    <span className="font-mono">{a.username}</span>
                    <span className="opacity-60">— {ROLE_LABEL[a.role]}</span>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-center text-xs text-muted-foreground">
                องค์กร B: เติม <span className="font-mono">.b</span> เช่น{" "}
                <span className="font-mono">admin.b</span>, <span className="font-mono">somsak.b</span>, <span className="font-mono">nophon.b</span>
              </p>
            </div>
          </form>
        </div>
      </section>
    </main>
  );
};

function RoleCard({
  active, onClick, icon, title, subtitle, activeColor,
}: {
  active: boolean; onClick: () => void; icon: React.ReactNode;
  title: string; subtitle: string; activeColor: string;
}) {
  return (
    <Card
      onClick={onClick}
      className={`p-4 cursor-pointer transition-all border-2 ${
        active ? "border-primary bg-primary/5 shadow-card" : "border-border hover:border-primary/40"
      }`}
    >
      <div className={`h-10 w-10 rounded-md grid place-items-center mb-2 ${active ? activeColor : "bg-muted text-muted-foreground"}`}>
        {icon}
      </div>
      <div className="font-semibold text-sm">{title}</div>
      <div className="text-xs text-muted-foreground">{subtitle}</div>
    </Card>
  );
}

export default Login;
