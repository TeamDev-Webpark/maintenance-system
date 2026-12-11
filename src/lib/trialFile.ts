// สิทธิ์ทดลองใช้ตรวจจาก public/trial-keys.json อย่างเดียว เว็บไม่เขียนอะไรกลับ
// เพิ่มรหัสด้วย scripts/add-trial-key.mjs (ค่าที่ใช้แฮชต้องตรงกันทั้งสองฝั่ง)

export const TRIAL_FILE_URL = "/trial-keys.json";
const HASH_ITERATIONS = 200_000;

export interface TrialFileEntry {
  email: string;
  codeHash: string;
  expiresAt: string;
  company?: string;
}

export type TrialFileError = "invalid" | "expired" | "unavailable" | "insecure";

export async function hashTrialCode(email: string, code: string): Promise<string> {
  const text = new TextEncoder();
  const material = await crypto.subtle.importKey("raw", text.encode(code), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: text.encode(`fixflow-trial:${email}`), iterations: HASH_ITERATIONS },
    material,
    256,
  );
  return Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** email และ code ต้องปรับรูปแบบมาแล้ว (normalizeEmail / normalizeKey) */
export async function checkTrialFile(
  email: string,
  code: string,
  now = Date.now(),
): Promise<{ ok: true; entry: TrialFileEntry } | { ok: false; error: TrialFileError }> {
  // เบราว์เซอร์ให้ใช้ crypto.subtle เฉพาะ HTTPS หรือ localhost
  if (!globalThis.crypto?.subtle) return { ok: false, error: "insecure" };
  let entries: TrialFileEntry[];
  try {
    const response = await fetch(TRIAL_FILE_URL, { cache: "no-store" });
    entries = await response.json();
    if (!response.ok || !Array.isArray(entries)) return { ok: false, error: "unavailable" };
  } catch {
    return { ok: false, error: "unavailable" };
  }
  const mine = entries.filter((e) => e?.email?.toLowerCase() === email);
  if (!mine.length) return { ok: false, error: "invalid" };
  const codeHash = await hashTrialCode(email, code);
  const entry = mine.find((e) => e.codeHash === codeHash);
  if (!entry) return { ok: false, error: "invalid" };
  // วันหมดอายุที่อ่านไม่ออกถือว่าหมดอายุ
  if (!(now < Date.parse(entry.expiresAt))) return { ok: false, error: "expired" };
  return { ok: true, entry };
}
