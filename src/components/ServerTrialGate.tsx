import { useEffect, useState } from "react";
import { Navigate, Outlet, useLocation, useOutletContext } from "react-router-dom";
import { trialApi, TrialApiError, type TrialIdentity } from "@/lib/trialApi";
import type { Role } from "@/lib/demoAccounts";

export function ServerTrialGate({ admin = false }: { admin?: boolean }) {
  const [state, setState] = useState<"loading" | "allowed" | "denied" | "offline">("loading");
  const [identity, setIdentity] = useState<TrialIdentity | null>(null);
  const [checkedPath, setCheckedPath] = useState("");
  const { pathname } = useLocation();

  useEffect(() => {
    const controller = new AbortController();
    trialApi<TrialIdentity>(admin ? "admin-session" : "session", { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        setIdentity(result);
        setState("allowed");
        setCheckedPath(pathname);
      })
      .catch((error: TrialApiError) => {
        if (controller.signal.aborted) return;
        const denied = ["session_required", "session_unavailable", "admin_authorization_required"].includes(error.code);
        setState(denied ? "denied" : "offline");
        setCheckedPath(pathname);
      });
    return () => controller.abort();
  }, [admin, pathname]);

  if (checkedPath !== pathname || state === "loading") return <p role="status" className="p-6">กำลังตรวจสอบการเข้าสู่ระบบ</p>;
  if (state === "denied") return <Navigate to={admin ? "/admin" : "/"} replace />;
  if (state === "offline") return <p role="alert" className="p-6">เชื่อมต่อ API ไม่สำเร็จ กรุณาโหลดหน้านี้ใหม่</p>;
  return <Outlet context={identity} />;
}

export function ServerTrialRole({ roles }: { roles: readonly Role[] }) {
  const identity = useOutletContext<TrialIdentity>();
  if (!identity?.role || !roles.includes(identity.role)) return <Navigate to="/trial/roles" replace />;
  return <Outlet context={identity} />;
}
