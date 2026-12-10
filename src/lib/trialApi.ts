import type { WorkRequest } from "@/lib/mockData";
import { getSessionUser, type Role } from "@/lib/demoAccounts";

// The app always talks to the database; automated tests run on browser data alone.
export const useServerTrial = import.meta.env.MODE !== "test";

export const DB_ORG_KEY = "fixflow_db_org";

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
  work_order_not_found: "ไม่พบใบแจ้งซ่อมในองค์กรของคุณ",
  invalid_request_id: "กรุณาตรวจสอบเลขใบแจ้งซ่อม",
  invalid_work_order: "กรุณาตรวจสอบข้อมูลใบแจ้งซ่อม",
  invalid_work_order_update: "กรุณาตรวจสอบผู้รับผิดชอบและสถานะ",
  work_order_not_available: "ใบนี้รับงานไม่ได้ในสถานะปัจจุบัน หรือมอบหมายให้ช่างคนอื่นแล้ว",
  assessment_unavailable: "กรุณารับงานก่อนประเมิน หรือเลือกใบที่ยังอยู่ระหว่างดำเนินการ",
  invalid_assessment: "กรุณาตรวจผลประเมิน วันที่ และตัวเลขต้นทุนหรือชั่วโมงทำงาน",
  invalid_assessment_photo: "กรุณาเลือกรูป JPG, PNG หรือ WebP ไม่เกิน 4 รูป รูปละไม่เกิน 1 MB",
  invalid_parts: "กรุณาเลือกอะไหล่และกรอกจำนวนเต็มที่ถูกต้อง",
  insufficient_part_stock: "จำนวนที่เบิกเกินยอดคงเหลือ กรุณาตรวจจำนวนอะไหล่แล้วลองใหม่",
  invalid_stock_movement: "กรุณาตรวจจำนวนอะไหล่และข้อมูลการรับเข้าหรือเบิก",
  stock_limit_exceeded: "ยอดรับเข้าทำให้สต็อกเกินจำนวนสูงสุด",
  request_already_used: "คำขอนี้เคยบันทึกด้วยข้อมูลอื่น กรุณาตรวจสอบใบก่อนลองอีกครั้ง",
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
  const organization = isAdminSession() ? sessionStorage.getItem(DB_ORG_KEY) : null;
  if (organization) headers.set("X-Organization-Id", organization);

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

export type ServerOrder = Omit<WorkRequest, "attachments" | "requester_notifications">;

export function toWorkRequest(order: ServerOrder): WorkRequest {
  return { ...order, attachments: [], status_timeline: order.status_timeline ?? [], requester_notifications: [] };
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
  technician_id?: string | null;
};
