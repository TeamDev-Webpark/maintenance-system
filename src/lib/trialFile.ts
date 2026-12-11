// สิทธิ์ทดลองใช้ตรวจจาก public/trial-keys.json อย่างเดียว เว็บไม่เขียนอะไรกลับ
// รหัสในไฟล์เป็นข้อความตรงๆ ใครเปิดไฟล์นี้จากเว็บได้ก็เห็นรหัส ใช้กับเดโมเท่านั้น
import { normalizeEmail, normalizeKey } from "@/lib/trialStore";

export const TRIAL_FILE_URL = "/trial-keys.json";

export interface TrialFileEntry {
  email: string;
  code: string;
  expiresAt: string;
  company?: string;
}

export type TrialFileError = "invalid" | "expired" | "unavailable";

/** email และ code ต้องปรับรูปแบบมาแล้ว (normalizeEmail / normalizeKey) */
export async function checkTrialFile(
  email: string,
  code: string,
  now = Date.now(),
): Promise<{ ok: true; entry: TrialFileEntry } | { ok: false; error: TrialFileError }> {
  let entries: TrialFileEntry[];
  try {
    const response = await fetch(TRIAL_FILE_URL, { cache: "no-store" });
    entries = await response.json();
    if (!response.ok || !Array.isArray(entries)) return { ok: false, error: "unavailable" };
  } catch {
    return { ok: false, error: "unavailable" };
  }
  // ไฟล์แก้ด้วยมือได้ จึงปรับรูปแบบก่อนเทียบ และข้ามรายการที่กรอกไม่ครบ
  const entry = entries.find(
    (e) =>
      typeof e?.email === "string" && typeof e?.code === "string" &&
      normalizeEmail(e.email) === email && normalizeKey(e.code) === code,
  );
  if (!entry) return { ok: false, error: "invalid" };
  // วันหมดอายุที่อ่านไม่ออกถือว่าหมดอายุ
  if (!(now < Date.parse(entry.expiresAt))) return { ok: false, error: "expired" };
  return { ok: true, entry };
}
