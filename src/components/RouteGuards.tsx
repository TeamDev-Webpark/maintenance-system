import { Navigate, Outlet, useNavigate } from "react-router-dom";
import { ShieldX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ROLE_HOME, ROLE_LABEL, getSessionUser, type Role } from "@/lib/demoAccounts";
import { TrialScreen } from "@/components/TrialGate";
import { ROUTE_ROLES } from "@/lib/routeAccess";

/** หน้าแจ้งว่าบทบาทนี้เปิดหน้านี้ไม่ได้ */
export function NoAccessScreen({ role }: { role: Role }) {
  const navigate = useNavigate();
  return (
    <TrialScreen
      title="ไม่มีสิทธิ์เข้าถึง"
      description={
        <p className="flex items-start gap-2">
          <ShieldX aria-hidden="true" className="h-4 w-4 mt-0.5 shrink-0 text-destructive" />
          <span>
            บทบาท <span className="font-semibold text-foreground">{ROLE_LABEL[role]}</span> เปิดหน้านี้ไม่ได้
            หากต้องใช้งาน กรุณาติดต่อผู้ดูแลระบบ
          </span>
        </p>
      }
    >
      <Button type="button" className="w-full" onClick={() => navigate(ROLE_HOME[role], { replace: true })}>
        กลับไปหน้าหลักของฉัน
      </Button>
    </TrialScreen>
  );
}

/** ครอบกลุ่มหน้าที่เปิดได้เฉพาะบางบทบาท; ยังไม่ล็อกอินให้กลับหน้าเข้าสู่ระบบ */
export function RequireRole({ roles }: { roles: readonly Role[] }) {
  const user = getSessionUser();
  // บทบาทที่ไม่รู้จัก (เช่น แก้ session เอง) ถือว่ายังไม่ล็อกอิน
  if (!user?.role || !ROUTE_ROLES.anyone.includes(user.role)) return <Navigate to="/" replace />;
  if (!roles.includes(user.role)) return <NoAccessScreen role={user.role} />;
  return <Outlet />;
}
