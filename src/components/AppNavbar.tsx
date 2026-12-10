import type { ReactNode } from "react";
import { ArrowLeftRight, ChevronDown, Clock, LogOut, Menu, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { DB_ORG_KEY, isAdminSession, trialApi, useServerTrial } from "@/lib/trialApi";
import { useServerIdentity } from "@/components/DatabaseSession";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { accountFor, getSessionUser, ROLE_HOME, ROLE_LABEL, SESSION_KEY, PREVIEW_ROLES } from "@/lib/demoAccounts";
import { formatThaiDateTime, trialRemaining, useCurrentTrial, useNow, type TrialRemaining } from "@/lib/trialStore";

/** เวลาทดลองใช้ที่เหลือของผู้ใช้ที่ล็อกอินอยู่ (ไม่ใช่ผู้ทดลอง หรือใช้ไม่ได้แล้ว → undefined) */
function useTrialCountdown(): { key: { email: string; expiresAt: string }; remaining: TrialRemaining } | undefined {
  const { key, status, now } = useCurrentTrial();
  if (!key?.expiresAt || status !== "active") return undefined;
  return { key: { email: key.email, expiresAt: key.expiresAt }, remaining: trialRemaining(now, key.expiresAt) };
}

/** ป้ายเวลาที่เหลือบนปุ่มโปรไฟล์ — สีแดงเมื่อใกล้หมด */
function TrialChip({ remaining: { label, warn } }: { remaining: TrialRemaining }) {
  return (
    <span
      className={cn(
        "flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset sm:text-xs",
        warn ? "bg-red-500/25 text-red-100 ring-red-300/50" : "bg-amber-400/15 text-amber-100 ring-amber-300/40",
      )}
    >
      <Clock aria-hidden="true" className="h-3 w-3 shrink-0" />
      <span className="whitespace-nowrap">{label.replace(/^เหลือ /, "")}</span>
    </span>
  );
}

/** เวลาที่เหลือและวันหมดอายุของสิทธิ์ทดลองใช้ */
function TrialExpiryDetail({ trial }: { trial: NonNullable<ReturnType<typeof useTrialCountdown>> }) {
  const { key, remaining: { label, warn } } = trial;
  return (
    <div className="border-b p-4 text-sm">
      <p className="mb-1 font-bold">ทดลองใช้ · {key.email}</p>
      <p className={cn("font-semibold", warn ? "text-amber-700" : "text-foreground")}>{label}</p>
      <p className="text-xs text-muted-foreground">หมดอายุ {formatThaiDateTime(key.expiresAt)}</p>
    </div>
  );
}

const profiles = {
  pm: { initials: "PM", name: "ผู้วางแผน PM", id: "PM001", department: "Maintenance" },
  admin: { initials: "AD", name: "ผู้จัดการฝ่ายซ่อมบำรุง", id: "ADMIN001", department: "Management" },
  executive: { initials: "EX", name: "วิเชียร ธนบดีทรัพย์", id: "EXEC001", department: "ผู้บริหารระดับสูง" },
  qc: { initials: "QC", name: "ณัฐพงศ์ สุขใจ", id: "QC001", department: "Quality Control" },
  requester: { initials: "RQ", name: "นภดล ฝ่ายผลิต", id: "REQ042", department: "ฝ่ายผลิต" },
  superadmin: { initials: "SA", name: "Superadmin", id: "SA001", department: "Full Access" },
  technician: { initials: "TE", name: "สมศักดิ์ ช่างไฟ", id: "TECH001", department: "Maintenance" },
};

type Role = keyof typeof profiles;

interface AppNavbarProps {
  role: Role;
  title?: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  actionsClassName?: string;
  leading?: ReactNode;
  titleAction?: ReactNode;
  profileSummary?: { label: string; value: number | string; dot: string }[];
  menu?: { open: boolean; toggle: () => void };
  className?: string;
}

export function AppNavbar({
  role, title = "Maintenance Operations", subtitle, actions, actionsClassName, leading, titleAction, profileSummary, menu, className,
}: AppNavbarProps) {
  const navigate = useNavigate();
  const demoTrial = useTrialCountdown();
  const identity = useServerIdentity();
  const now = useNow();
  const trial = identity?.expires_at
    ? {
      key: { email: identity.email, expiresAt: identity.expires_at },
      remaining: trialRemaining(now, identity.expires_at),
    }
    : demoTrial;
  const session = getSessionUser();
  const canPreviewRoles = session?.role === "superadmin" && !session.trial;
  const isPreviewing = !session?.trial && session?.superadminPreview?.role === "superadmin";
  const selectedRole = session?.role;
  const activeRole = selectedRole && Object.prototype.hasOwnProperty.call(profiles, selectedRole) ? selectedRole : role;
  const defaults = profiles[activeRole];
  const name = activeRole === "superadmin" ? defaults.name : identity?.name || session?.name || defaults.name;
  const id = session?.emp_id || defaults.id;
  const department = activeRole === "superadmin" ? defaults.department : session?.department || defaults.department;
  const details = identity?.email ?? `${id} · ${department}`;
  const organizations = isAdminSession() ? identity?.organizations ?? [] : [];
  const previewRole = (nextRole: Role) => {
    const current = getSessionUser();
    if (current?.role !== "superadmin" || current.trial || !PREVIEW_ROLES.includes(nextRole)) return;
    const account = accountFor(nextRole, current.orgId ?? "org-a");
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({
      ...account,
      skills: nextRole === "technician" ? ["electrical", "facility"] : [],
      superadminPreview: { ...current, role: "superadmin" },
    }));
    navigate(ROLE_HOME[nextRole], { replace: true });
  };
  const returnToSuperadmin = () => {
    const current = getSessionUser();
    if (current?.trial || current?.superadminPreview?.role !== "superadmin") return;
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(current.superadminPreview));
    navigate(ROLE_HOME.superadmin, { replace: true });
  };
  const handleLogout = async () => {
    if (useServerTrial) {
      try {
        await trialApi(isAdminSession() ? "admin-logout" : "logout", { body: {} });
      } catch (cause) {
        toast.error((cause as Error).message);
        return;
      }
    }
    sessionStorage.removeItem(SESSION_KEY);
    if (activeRole === "technician" || activeRole === "requester") {
      toast.success("ออกจากระบบเรียบร้อยแล้ว");
    }
    navigate("/", { replace: true });
  };
  const profile = (
    <>
      <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand/20 text-xs font-bold text-cyan-100 ring-1 ring-inset ring-brand/40 sm:h-10 sm:w-10 sm:text-sm">
        {defaults.initials}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-xs font-semibold sm:text-sm">{name}</span>
        <span className="block truncate text-[10px] text-white/70 sm:text-xs">{details}</span>
      </span>
    </>
  );

  return (
    <header aria-label="แถบด้านบน Maintenance Operations" className={cn("shrink-0 z-30 bg-sidebar text-sidebar-primary-foreground shadow-sm", className)}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 px-3 py-3 sm:gap-x-3 sm:px-4">
        {menu && (
          <Button
            variant="ghost"
            size="icon"
            className="shrink-0 text-white hover:bg-white/10 lg:hidden"
            onClick={menu.toggle}
            aria-label={menu.open ? "ปิดเมนู" : "เปิดเมนู"}
            aria-expanded={menu.open}
          >
            {menu.open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </Button>
        )}
        {leading}
        <img src="/webpark-vertical.png" alt="Webpark" className="h-10 w-10 shrink-0 object-contain" />
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <div className="min-w-0">
            {subtitle && <div className="hidden truncate text-xs uppercase tracking-wider text-white/70 sm:block">{subtitle}</div>}
            <h1 className="truncate text-sm font-bold sm:text-base" title={title}>{title}</h1>
          </div>
          {titleAction}
        </div>
        {actions && (
          <div className={cn("order-last flex basis-full justify-end sm:order-none sm:basis-auto", actionsClassName)}>
            {actions}
          </div>
        )}
        <div className="flex min-w-0 max-w-[50%] items-center gap-2 border-l border-white/20 pl-2 sm:gap-2.5 sm:pl-3" title={`${name} · ${details}`}>
          <Popover>
            <PopoverTrigger
              aria-label={trial ? `โปรไฟล์ ${name} · ทดลองใช้ ${trial.remaining.label}` : `โปรไฟล์ ${name}`}
              className="group flex min-w-0 items-center gap-2 rounded-lg py-0.5 text-left hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white sm:gap-2.5"
            >
              {trial && <TrialChip remaining={trial.remaining} />}
              {profile}
              <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-white/80 transition-transform group-data-[state=open]:rotate-180" />
            </PopoverTrigger>
            <PopoverContent align="end" sideOffset={12} collisionPadding={12} aria-label="เมนูโปรไฟล์" className="w-64 max-w-[calc(100vw-1.5rem)] rounded-xl p-0 shadow-lg">
              {trial && <TrialExpiryDetail trial={trial} />}
              {profileSummary && (
                <div className="border-b p-4">
                  <p className="mb-2 text-sm font-bold">สรุปด่วน</p>
                  <dl className="space-y-2 text-sm">
                    {profileSummary.map(({ label, value, dot }) => (
                      <div key={label} className="flex items-center justify-between gap-3">
                        <dt className="flex items-center gap-2">
                          <span aria-hidden="true" className={cn("h-2 w-2 shrink-0 rounded-full", dot)} />
                          {label}
                        </dt>
                        <dd className="shrink-0 font-bold tabular-nums">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
              <div className="p-2">
                {canPreviewRoles && (
                  <details className="text-sm">
                    <summary className="flex w-full cursor-pointer list-none items-center gap-2 rounded-md px-2 py-2 font-semibold text-primary hover:bg-primary/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                      <ArrowLeftRight aria-hidden="true" className="h-4 w-4" />
                      เปลี่ยนบทบาท
                      <ChevronDown aria-hidden="true" className="ml-auto h-4 w-4" />
                    </summary>
                    {PREVIEW_ROLES.map((nextRole) => (
                      <button key={nextRole} type="button" onClick={() => previewRole(nextRole)} className="block w-full rounded-md py-2 pl-8 pr-2 text-left hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                        {ROLE_LABEL[nextRole]}
                      </button>
                    ))}
                  </details>
                )}
                {isPreviewing && (
                  <button
                    type="button"
                    onClick={returnToSuperadmin}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-sm font-semibold text-primary hover:bg-primary/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    <ArrowLeftRight aria-hidden="true" className="h-4 w-4" />
                    กลับเป็น Superadmin
                  </button>
                )}
                {organizations.length > 0 && (
                  <label className="block space-y-1 px-1 py-2 text-xs text-muted-foreground">
                    องค์กรที่กำลังดู (ข้อมูลจากฐานข้อมูล)
                    <select className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
                      defaultValue={sessionStorage.getItem(DB_ORG_KEY) ?? undefined}
                      onChange={(event) => { sessionStorage.setItem(DB_ORG_KEY, event.target.value); window.location.reload(); }}>
                      {organizations.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
                    </select>
                  </label>
                )}
                {trial && (
                  <button
                    type="button"
                    onClick={() => navigate("/trial/roles")}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-sm font-semibold text-primary hover:bg-primary/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    <ArrowLeftRight aria-hidden="true" className="h-4 w-4" />
                    เปลี่ยนบทบาท
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-sm font-semibold text-destructive hover:bg-destructive/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-destructive"
                >
                  <LogOut aria-hidden="true" className="h-4 w-4" />
                  ออกจากระบบ
                </button>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </div>
    </header>
  );
}
