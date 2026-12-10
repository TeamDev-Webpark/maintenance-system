import { getSessionUser, type Role } from "@/lib/demoAccounts";

// The app always talks to the database; automated tests run on browser data alone.
export const useServerTrial = import.meta.env.MODE !== "test";

export function isAdminSession() {
  const user = getSessionUser();
  return Boolean(user && !user.trial && (user.role === "superadmin" || user.superadminPreview));
}

const messages: Record<string, string> = {
  admin_authorization_required: "โทเคนผู้ดูแลไม่ถูกต้อง",
  trial_account_status_conflict: "สถานะบัญชีเปลี่ยนไปแล้ว กรุณาโหลดรายการใหม่",
  trial_account_not_found: "ไม่พบบัญชีทดลองใช้",
  invalid_credentials: "อีเมลหรือรหัสทดลองใช้ไม่ถูกต้อง",
  invalid_admin_credentials: "อีเมลหรือรหัสผ่านผู้ดูแลไม่ถูกต้อง",
  too_many_attempts: "ใส่รหัสผิดหลายครั้ง กรุณารอ 5 นาทีแล้วลองใหม่",
  invalid_login_request: "กรุณาตรวจสอบอีเมลและรหัสทดลองใช้",
  invalid_organization_email: "กรุณากรอกอีเมลและชื่อองค์กรให้ถูกต้อง",
  role_not_allowed: "บทบาทปัจจุบันไม่มีสิทธิ์ทำรายการนี้",
  trial_expired: "สิทธิ์ทดลองใช้หมดอายุแล้ว",
  trial_unavailable: "สิทธิ์ทดลองใช้นี้ถูกพักหรือยกเลิก",
  organization_already_has_key: "องค์กรนี้มีรหัสทดลองใช้อยู่แล้ว",
  session_required: "กรุณาเข้าสู่ระบบทดลองใช้",
  session_unavailable: "เซสชันนี้ใช้งานต่อไม่ได้ อาจถูกย้ายหรือหมดอายุ กรุณาเข้าสู่ระบบใหม่",
};

export class TrialApiError extends Error {
  constructor(readonly code: string) {
    super(messages[code] ?? "เชื่อมต่อ API ทดลองใช้ไม่สำเร็จ กรุณาลองใหม่");
  }
}

export async function trialApi<T>(path: string, options: { body?: object; adminToken?: string; signal?: AbortSignal } = {}): Promise<T> {
  const { body, adminToken, signal } = options;
  const headers = new Headers();
  if (body) headers.set("Content-Type", "application/json");
  if (adminToken) headers.set("Authorization", `Bearer ${adminToken}`);

  try {
    const response = await fetch(`/api/${path}`, {
      method: body ? "POST" : "GET",
      credentials: "same-origin",
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal,
    });
    const data = await response.json();
    if (!response.ok) throw new TrialApiError(data.error);
    return data as T;
  } catch (error) {
    if (error instanceof TrialApiError || signal?.aborted) throw error;
    throw new TrialApiError("connection_failed");
  }
}

export type TrialOrganization = {
  id: string;
  name: string;
  email: string;
  has_key: boolean;
  issued_at: string | null;
  activated_at: string | null;
  expires_at: string | null;
  paused_at: string | null;
};

export type TrialIdentity = {
  name?: string;
  email: string;
  expires_at?: string;
  role?: Role | null;
  allowed_roles?: Role[];
};
