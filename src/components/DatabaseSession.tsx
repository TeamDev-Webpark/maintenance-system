import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { toast } from "sonner";
import { accountFor, getSessionUser, SESSION_KEY } from "@/lib/demoAccounts";
import { syncInventory } from "@/lib/inventoryStorage";
import { requestStore } from "@/lib/requestStore";
import { DB_ORG_KEY, isAdminSession, trialApi, TrialApiError, type TrialIdentity, type TrialOrganization } from "@/lib/trialApi";

export type ServerIdentity = TrialIdentity & { organizations?: TrialOrganization[] };

const IdentityContext = createContext<ServerIdentity | null>(null);
export const useServerIdentity = () => useContext(IdentityContext);

const DENIED = ["session_required", "session_unavailable", "admin_authorization_required"];

async function adminIdentity(signal: AbortSignal): Promise<ServerIdentity> {
  const identity = await trialApi<TrialIdentity>("admin-session", { signal });
  const { organizations } = await trialApi<{ organizations: TrialOrganization[] }>("organizations", { signal });
  const stored = sessionStorage.getItem(DB_ORG_KEY);
  if (!organizations.some((org) => org.id === stored)) {
    if (organizations[0]) sessionStorage.setItem(DB_ORG_KEY, organizations[0].id);
    else sessionStorage.removeItem(DB_ORG_KEY);
  }
  if (!isAdminSession()) sessionStorage.setItem(SESSION_KEY, JSON.stringify(accountFor("superadmin", "org-a")));
  return { ...identity, organizations };
}

// The server session is the authority; the browser copy only tells the screens which role to show.
async function trialIdentity(signal: AbortSignal): Promise<ServerIdentity> {
  const identity = await trialApi<TrialIdentity>("session", { signal });
  if (identity.role) {
    const account = accountFor(identity.role, "org-a");
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ...account, name: identity.name || account.name, email: identity.email }));
  }
  return identity;
}

async function loadIdentity(signal: AbortSignal) {
  if (isAdminSession()) return adminIdentity(signal);
  try {
    return await trialIdentity(signal);
  } catch (error) {
    if (!(error instanceof TrialApiError) || !DENIED.includes(error.code)) throw error;
    return adminIdentity(signal);
  }
}

/** Wraps every signed-in page: checks the server session, then loads the data the database holds. */
export function DatabaseSession({ picker = false, children }: { picker?: boolean; children: ReactNode }) {
  const [identity, setIdentity] = useState<ServerIdentity | null>(null);
  const [failure, setFailure] = useState<"denied" | "offline" | null>(null);
  const [checkedPath, setCheckedPath] = useState("");
  const { pathname } = useLocation();

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const next = await loadIdentity(controller.signal);
        if (controller.signal.aborted) return;
        if (next.role !== null) {
          await Promise.all([requestStore.refresh(), syncInventory()]).catch((error: Error) => toast.error(error.message));
        }
        if (controller.signal.aborted) return;
        setIdentity(next);
        setFailure(null);
      } catch (error) {
        if (controller.signal.aborted) return;
        setFailure(error instanceof TrialApiError && DENIED.includes(error.code) ? "denied" : "offline");
      }
      setCheckedPath(pathname);
    })();
    return () => controller.abort();
  }, [pathname]);

  useEffect(() => {
    // Coming back to this window: another browser may have taken the session over since.
    const refresh = () => {
      void requestStore.refresh().catch((error: unknown) => {
        if (!(error instanceof TrialApiError) || !DENIED.includes(error.code)) return;
        toast.error(error.message);
        setFailure("denied");
      });
    };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);

  if (checkedPath !== pathname) return <p role="status" className="p-6">กำลังโหลดข้อมูล</p>;
  if (failure === "denied") return <Navigate to="/" replace />;
  if (failure === "offline") return <p role="alert" className="p-6">เชื่อมต่อ API ไม่สำเร็จ กรุณาตรวจว่าเปิด API และ MySQL แล้วโหลดหน้านี้ใหม่</p>;
  if (identity?.role === null && !picker) return <Navigate to="/trial/roles" replace />;
  return <IdentityContext.Provider value={identity}>{children}</IdentityContext.Provider>;
}
