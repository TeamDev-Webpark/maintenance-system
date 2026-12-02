import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { getSessionUser, type OrgId } from "./demoAccounts";

// สิทธิ์ทดลองใช้ด้วยคีย์ — เก็บใน localStorage สำหรับเดโมเท่านั้น
// (ใครก็แก้ localStorage ได้ ระบบจริงต้องตรวจที่ฝั่งเซิร์ฟเวอร์)

export const TRIAL_STORAGE_KEY = "fixflow_trial_v1";
export const TRIAL_WEEKDAYS = 7;

export type TrialKeyStatus = "pending" | "used" | "revoked";

export interface TrialKey {
  code: string;
  orgId: OrgId;
  status: TrialKeyStatus;
  createdAt: string;
  usedAt?: string;
  usedBy?: string;
  revokedAt?: string;
}

export interface OrgTrial {
  orgId: OrgId;
  keyCode: string;
  activatedAt: string;
  expiresAt: string;
  activatedBy: string;
}

export interface TrialState {
  version: 1;
  keys: TrialKey[];
  orgs: Partial<Record<OrgId, OrgTrial>>;
}

const EMPTY: TrialState = { version: 1, keys: [], orgs: {} };

// ── วันทำการ (เวลาไทย, ไม่มีเวลาออมแสง จึงเลื่อน UTC +7 ได้ตรงๆ) ─────────────
const DAY_MS = 24 * 60 * 60 * 1000;
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;

const bangkokWeekday = (ms: number) => new Date(ms + BANGKOK_OFFSET_MS).getUTCDay();

/**
 * วันหมดอายุสิทธิ์ทดลองใช้: นับวันจันทร์–ศุกร์ถัดจากวันเปิดใช้ ครบ durationDays วัน
 * แล้วหมดที่เวลาเดิมของวันนั้น ยึดเวลาไทยเสมอ ไม่ขึ้นกับเขตเวลาของเครื่อง
 */
export function calculateTrialExpiration(
  activatedAt: Date,
  durationDays: number = TRIAL_WEEKDAYS
): Date {
  // เลื่อนเป็นเวลาไทย แล้วใช้เมธอด UTC เพื่อไม่ให้เขตเวลาของเครื่องมีผล
  const expiration = new Date(activatedAt.getTime() + BANGKOK_OFFSET_MS);
  let countedDays = 0;

  while (countedDays < durationDays) {
    expiration.setUTCDate(expiration.getUTCDate() + 1);

    const day = expiration.getUTCDay();

    // 0 = Sunday, 6 = Saturday
    if (day !== 0 && day !== 6) {
      countedDays++;
    }
  }

  // เลื่อนกลับเป็นเวลาจริง (UTC)
  return new Date(expiration.getTime() - BANGKOK_OFFSET_MS);
}

// ── อ่าน/เขียน localStorage ────────────────────────────────────────────────
function read(): TrialState {
  try {
    const parsed = JSON.parse(localStorage.getItem(TRIAL_STORAGE_KEY) ?? "null");
    if (parsed && parsed.version === 1 && Array.isArray(parsed.keys) && parsed.orgs) return parsed;
  } catch {
    /* ข้อมูลเสีย ใช้ค่าว่าง */
  }
  return EMPTY;
}

let cache: TrialState = read();
let cacheRaw: string | null = null;
const listeners = new Set<() => void>();

function snapshot(): TrialState {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(TRIAL_STORAGE_KEY);
  } catch {
    return cache;
  }
  if (raw !== cacheRaw) {
    cacheRaw = raw;
    cache = read();
  }
  return cache;
}

function write(next: TrialState) {
  try {
    localStorage.setItem(TRIAL_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* เบราว์เซอร์ไม่ให้เขียน */
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  // แท็บอื่นในเบราว์เซอร์เดียวกันเปลี่ยนข้อมูล
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === TRIAL_STORAGE_KEY) l();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

// ── คีย์ ──────────────────────────────────────────────────────────────────
const KEY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // ไม่มี 0/O/1/I

function randomBlock(len: number) {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => KEY_ALPHABET[b % KEY_ALPHABET.length]).join("");
}

export const normalizeKey = (input: string) => input.toUpperCase().replace(/\s+/g, "");

export type ActivationError = "not-found" | "other-org" | "revoked" | "used" | "already-active";

export const ACTIVATION_ERROR_TEXT: Record<ActivationError, string> = {
  "not-found": "ไม่พบคีย์นี้ กรุณาตรวจสอบแล้วลองอีกครั้ง",
  "other-org": "คีย์นี้ออกให้องค์กรอื่น ใช้กับองค์กรของคุณไม่ได้",
  revoked: "คีย์นี้ถูกยกเลิกแล้ว กรุณาขอคีย์ใหม่จากผู้ให้บริการ",
  used: "คีย์นี้ถูกใช้งานแล้ว",
  "already-active": "องค์กรนี้เปิดสิทธิ์ทดลองใช้แล้ว",
};

export const trialStore = {
  getState: snapshot,
  subscribe,

  getOrgTrial(orgId?: OrgId): OrgTrial | undefined {
    return orgId ? snapshot().orgs[orgId] : undefined;
  },

  generateKey(orgId: OrgId, now = new Date()): TrialKey | { error: "already-active" } {
    const state = snapshot();
    // ออกคีย์ใหม่ได้เมื่อยังไม่เปิดสิทธิ์ หรือสิทธิ์เดิมหมดอายุแล้ว (ต่ออายุ)
    if (trialStatus(state.orgs[orgId], now.getTime()) === "active") return { error: "already-active" };
    let code: string;
    do {
      code = `FX-${randomBlock(4)}-${randomBlock(4)}`;
    } while (state.keys.some((k) => k.code === code));
    const key: TrialKey = { code, orgId, status: "pending", createdAt: now.toISOString() };
    write({ ...state, keys: [key, ...state.keys] });
    return key;
  },

  revokeKey(code: string, now = new Date()): boolean {
    const state = snapshot();
    const key = state.keys.find((k) => k.code === code);
    if (!key || key.status !== "pending") return false;
    write({
      ...state,
      keys: state.keys.map((k) => (k.code === code ? { ...k, status: "revoked", revokedAt: now.toISOString() } : k)),
    });
    return true;
  },

  activate(orgId: OrgId, input: string, activatedBy: string, now = new Date()): { ok: true; trial: OrgTrial } | { ok: false; error: ActivationError } {
    const state = snapshot();
    if (trialStatus(state.orgs[orgId], now.getTime()) === "active") return { ok: false, error: "already-active" };
    const code = normalizeKey(input);
    const key = state.keys.find((k) => k.code === code);
    if (!key) return { ok: false, error: "not-found" };
    if (key.orgId !== orgId) return { ok: false, error: "other-org" };
    if (key.status === "revoked") return { ok: false, error: "revoked" };
    if (key.status === "used") return { ok: false, error: "used" };

    const trial: OrgTrial = {
      orgId,
      keyCode: code,
      activatedAt: now.toISOString(),
      expiresAt: calculateTrialExpiration(now, TRIAL_WEEKDAYS).toISOString(),
      activatedBy,
    };
    write({
      ...state,
      keys: state.keys.map((k) => (k.code === code ? { ...k, status: "used", usedAt: trial.activatedAt, usedBy: activatedBy } : k)),
      orgs: { ...state.orgs, [orgId]: trial },
    });
    return { ok: true, trial };
  },

  /** ลบคีย์ที่ลบได้ตามกฎ (isKeyDeletable) คืนจำนวนที่ลบจริง */
  deleteKeys(codes: string[]): number {
    const state = snapshot();
    const target = new Set(codes);
    const keys = state.keys.filter((k) => !(target.has(k.code) && isKeyDeletable(state, k)));
    const removed = state.keys.length - keys.length;
    if (removed > 0) write({ ...state, keys });
    return removed;
  },

  /** สำหรับทดสอบเดโม: ตั้งให้เหลือเวลาเท่าที่กำหนด (0 = หมดอายุทันที) */
  setExpiresIn(orgId: OrgId, ms: number, now = new Date()) {
    const state = snapshot();
    const trial = state.orgs[orgId];
    if (!trial) return;
    const expiresAt = new Date(now.getTime() + ms).toISOString();
    write({ ...state, orgs: { ...state.orgs, [orgId]: { ...trial, expiresAt } } });
  },

  expireNow(orgId: OrgId, now = new Date()) {
    trialStore.setExpiresIn(orgId, 0, now);
  },

  /** สำหรับทดสอบเดโม: ล้างสิทธิ์ขององค์กรให้กลับไปยังไม่เปิดใช้ (ประวัติคีย์ยังอยู่) */
  resetOrg(orgId: OrgId) {
    const state = snapshot();
    const orgs = { ...state.orgs };
    delete orgs[orgId];
    write({ ...state, orgs });
  },
};

/**
 * ลบได้: คีย์ที่ยกเลิกแล้ว และคีย์ที่ใช้แล้วแต่ไม่ใช่คีย์ที่องค์กรใช้อยู่ตอนนี้ (รอบเก่า)
 * ลบไม่ได้: คีย์ที่รอใช้งาน (ต้องยกเลิกก่อน) และคีย์ที่องค์กรใช้อยู่
 */
export function isKeyDeletable(state: TrialState, key: TrialKey): boolean {
  if (key.status === "revoked") return true;
  if (key.status === "used") return state.orgs[key.orgId]?.keyCode !== key.code;
  return false;
}

export type TrialStatus = "none" | "inactive" | "active" | "expired";

export function trialStatus(trial: OrgTrial | undefined, now: number): Exclude<TrialStatus, "none"> {
  if (!trial) return "inactive";
  return now >= new Date(trial.expiresAt).getTime() ? "expired" : "active";
}

export function useTrialState(): TrialState {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** เวลาปัจจุบันที่อัปเดตทุกนาที เพื่อให้หน้าที่เปิดค้างไว้เห็นการหมดอายุ */
export function useNow(intervalMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** สถานะทดลองใช้ของผู้ใช้ที่ล็อกอินอยู่ ("none" = บัญชีที่ไม่ผูกองค์กร เช่น Superadmin) */
export function useCurrentTrial() {
  const state = useTrialState();
  const now = useNow();
  const user = getSessionUser();
  if (!user?.orgId || user.role === "superadmin") {
    return { user, trial: undefined, status: "none" as TrialStatus, now };
  }
  const trial = state.orgs[user.orgId];
  const status = trialStatus(trial, now);
  return { user, trial, status: status as TrialStatus, now };
}

// ── เวลาที่เหลือ ────────────────────────────────────────────────────────────
const HOUR_MS = 60 * 60 * 1000;

/** จำนวนวันจันทร์–ศุกร์เต็มที่เหลือ (นับวันถัดไปที่เวลาเดิมยังไม่เลยเวลาหมดอายุ) */
export function remainingThaiWeekdays(now: number, expiresAt: number): number {
  let count = 0;
  for (let t = now + DAY_MS; t <= expiresAt; t += DAY_MS) {
    const day = bangkokWeekday(t);
    if (day !== 0 && day !== 6) count += 1;
  }
  return count;
}

export interface TrialRemaining {
  label: string;
  /** ใกล้หมดอายุ: เหลือไม่ถึง 1 วันทำการ หรือไม่ถึง 24 ชม. */
  warn: boolean;
}

export function trialRemaining(now: number, expiresAtIso: string): TrialRemaining {
  const expiresAt = new Date(expiresAtIso).getTime();
  const ms = expiresAt - now;
  if (ms <= 0) return { label: "หมดอายุแล้ว", warn: true };
  const weekdays = remainingThaiWeekdays(now, expiresAt);
  if (ms >= DAY_MS && weekdays >= 1) return { label: `เหลือ ${weekdays} วันทำการ`, warn: false };
  if (ms >= DAY_MS) return { label: "เหลือไม่ถึง 1 วันทำการ", warn: true };
  const totalMin = Math.max(1, Math.ceil(ms / 60_000));
  if (ms < HOUR_MS) return { label: `เหลือ ${totalMin} นาที`, warn: true };
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return { label: m ? `เหลือ ${h} ชม. ${m} นาที` : `เหลือ ${h} ชม.`, warn: true };
}

export const TRIAL_EXPIRED_TEXT = "สิทธิ์ทดลองหมดอายุแล้ว";

/**
 * กันการบันทึกในช่วงสั้นๆ ที่สิทธิ์เพิ่งหมดแต่หน้ายังไม่รีเฟรช
 * (ปกติ TrialGate จะปิดทุกหน้าเมื่อหมดอายุ)
 */
export function ensureWritable(): boolean {
  const user = getSessionUser();
  if (!user?.orgId || user.role === "superadmin") return true;
  if (trialStatus(snapshot().orgs[user.orgId], Date.now()) !== "expired") return true;
  toast.error(`${TRIAL_EXPIRED_TEXT} ไม่สามารถบันทึกได้`);
  return false;
}

export function formatThaiDateTime(iso: string) {
  return new Date(iso).toLocaleString("th-TH", {
    timeZone: "Asia/Bangkok",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
