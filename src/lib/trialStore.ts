import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { getSessionUser, TRIAL_ROLES, type Role } from "./demoAccounts";
import { signInLimiter } from "./signInLimiter";

// รหัสทดลองใช้ผูกกับอีเมลผู้ทดลอง (คนนอกองค์กร) — เก็บใน localStorage สำหรับเดโมเท่านั้น
// (ใครก็แก้ localStorage ได้ ระบบจริงต้องตรวจที่ฝั่งเซิร์ฟเวอร์)

export const TRIAL_STORAGE_KEY = "fixflow_trial_v2";
export const TRIAL_WEEKDAYS = 7;

export type TrialKeyStatus = "pending" | "active" | "paused" | "expired" | "revoked";

export interface TrialLogEntry {
  at: string;
  kind: "first-login" | "login" | "role" | "paused" | "resumed" | "extended" | "ended";
  role?: Role;
  days?: number;
}

export interface TrialKey {
  code: string;
  /** อีเมลผู้ทดลอง (ตัวพิมพ์เล็ก) */
  email: string;
  company?: string;
  /** จำนวนวันทำการที่ใช้ได้ นับจากเข้าครั้งแรก (คงที่ TRIAL_WEEKDAYS = 7) */
  durationDays: number;
  createdAt: string;
  /** เข้าครั้งแรก = เริ่มนับเวลา */
  activatedAt?: string;
  expiresAt?: string;
  /** หยุดชั่วคราว: เวลาที่เหลือถูกเก็บไว้ ไม่ลดระหว่างหยุด */
  pausedAt?: string;
  pausedRemainingMs?: number;
  revokedAt?: string;
  /** Superadmin สั่งสิ้นสุดก่อนกำหนด */
  endedAt?: string;
  lastRole?: Role;
  log: TrialLogEntry[];
}

export interface TrialState {
  version: 2;
  keys: TrialKey[];
}

const EMPTY: TrialState = { version: 2, keys: [] };

// ── วันทำการ (เวลาไทย, ไม่มีเวลาออมแสง จึงเลื่อน UTC +7 ได้ตรงๆ) ─────────────
const DAY_MS = 24 * 60 * 60 * 1000;
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;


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
    if (parsed && parsed.version === 2 && Array.isArray(parsed.keys)) return parsed;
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

/** แก้รหัสเดียว แล้วบันทึก คืนค่ารหัสหลังแก้ (ไม่พบคืน undefined) */
function update(code: string, fn: (k: TrialKey) => TrialKey | null): TrialKey | undefined {
  const state = snapshot();
  const key = state.keys.find((k) => k.code === code);
  if (!key) return undefined;
  const next = fn(key);
  if (!next) return undefined;
  write({ ...state, keys: state.keys.map((k) => (k.code === code ? next : k)) });
  return next;
}

// ── สถานะ ──────────────────────────────────────────────────────────────────
export function keyStatus(key: TrialKey | undefined, now: number): TrialKeyStatus {
  if (!key) return "revoked";
  if (key.revokedAt) return "revoked";
  if (!key.activatedAt || !key.expiresAt) return "pending";
  if (key.pausedAt) return "paused";
  return now >= new Date(key.expiresAt).getTime() ? "expired" : "active";
}

/** ลบได้: รหัสที่ยกเลิกแล้ว หรือหมดอายุแล้ว */
export const isKeyDeletable = (key: TrialKey, now: number) => {
  const s = keyStatus(key, now);
  return s === "revoked" || s === "expired";
};

// ── รหัส ──────────────────────────────────────────────────────────────────
const KEY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // ไม่มี 0/O/1/I

function randomBlock(len: number) {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => KEY_ALPHABET[b % KEY_ALPHABET.length]).join("");
}

export const normalizeKey = (input: string) => input.toUpperCase().replace(/\s+/g, "");
export const normalizeEmail = (input: string) => input.trim().toLowerCase();
export const isValidEmail = (input: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.trim());

export type IssueError = "invalid-email" | "email-busy";
export const ISSUE_ERROR_TEXT: Record<IssueError, string> = {
  "invalid-email": "รูปแบบอีเมลไม่ถูกต้อง",
  "email-busy": "อีเมลนี้มีรหัสที่ยังใช้งานได้อยู่แล้ว ยกเลิกหรือรอให้หมดอายุก่อน",
};

export type SignInError = "invalid" | "revoked" | "paused" | "expired";
export const SIGN_IN_ERROR_TEXT: Record<SignInError, string> = {
  invalid: "อีเมลหรือรหัสทดลองใช้ไม่ถูกต้อง",
  revoked: "รหัสนี้ถูกยกเลิกแล้ว กรุณาติดต่อผู้ให้บริการเพื่อขอรหัสใหม่",
  paused: "สิทธิ์ทดลองใช้ถูกหยุดไว้ชั่วคราว กรุณาติดต่อผู้ให้บริการ",
  expired: "สิทธิ์ทดลองใช้หมดอายุแล้ว กรุณาติดต่อผู้ให้บริการเพื่อขอต่ออายุ",
};

export const trialStore = {
  getState: snapshot,
  subscribe,

  getKey(code?: string): TrialKey | undefined {
    return code ? snapshot().keys.find((k) => k.code === code) : undefined;
  },

  /** Superadmin ออกรหัสให้อีเมล — อีเมลเดียวมีรหัสที่ยังใช้งานได้ (รอใช้/กำลังทดลอง/หยุด) ได้ครั้งละหนึ่งรหัส */
  generateKey(
    input: { email: string; company?: string },
    now = new Date(),
  ): TrialKey | { error: IssueError } {
    if (!isValidEmail(input.email)) return { error: "invalid-email" };
    const email = normalizeEmail(input.email);
    const state = snapshot();
    const busy = state.keys.some((k) => {
      if (k.email !== email) return false;
      const s = keyStatus(k, now.getTime());
      return s === "pending" || s === "active" || s === "paused";
    });
    if (busy) return { error: "email-busy" };
    let code: string;
    do {
      code = `FX-${randomBlock(4)}-${randomBlock(4)}`;
    } while (state.keys.some((k) => k.code === code));
    const key: TrialKey = {
      code,
      email,
      company: input.company?.trim() || undefined,
      durationDays: TRIAL_WEEKDAYS,
      createdAt: now.toISOString(),
      log: [],
    };
    write({ ...state, keys: [key, ...state.keys] });
    return key;
  },

  /** ผู้ทดลองเข้าด้วยอีเมล + รหัส — เข้าครั้งแรกเริ่มนับเวลา เข้าซ้ำได้จนหมดอายุ */
  signIn(emailInput: string, codeInput: string, now = new Date()): { ok: true; key: TrialKey } | { ok: false; error: SignInError } {
    const code = normalizeKey(codeInput);
    const email = normalizeEmail(emailInput);
    const key = trialStore.getKey(code);
    // ไม่บอกว่าผิดที่อีเมลหรือรหัส
    if (!key || key.email !== email) return { ok: false, error: "invalid" };
    const status = keyStatus(key, now.getTime());
    if (status === "revoked" || status === "paused" || status === "expired") return { ok: false, error: status };
    const at = now.toISOString();
    const next = update(code, (k) =>
      status === "pending"
        ? {
            ...k,
            activatedAt: at,
            expiresAt: calculateTrialExpiration(now, k.durationDays).toISOString(),
            log: [{ at, kind: "first-login" }, ...k.log],
          }
        : { ...k, log: [{ at, kind: "login" }, ...k.log] },
    )!;
    return { ok: true, key: next };
  },

  /** ผู้ทดลองเลือกบทบาท — บันทึกได้เฉพาะรหัสที่ยังใช้งานได้ คืน false ถ้าหมดอายุ/หยุด/ยกเลิกแล้ว */
  recordRole(code: string, role: Role, now = new Date()): boolean {
    if (!TRIAL_ROLES.includes(role)) return false;
    return Boolean(
      update(code, (k) =>
        keyStatus(k, now.getTime()) === "active"
          ? { ...k, lastRole: role, log: [{ at: now.toISOString(), kind: "role", role }, ...k.log] }
          : null,
      ),
    );
  },

  /** ยกเลิกรหัสที่ยังไม่ถูกใช้ */
  revokeKey(code: string, now = new Date()): boolean {
    return Boolean(
      update(code, (k) => (keyStatus(k, now.getTime()) === "pending" ? { ...k, revokedAt: now.toISOString() } : null)),
    );
  },

  /** หยุดชั่วคราว: เก็บเวลาที่เหลือไว้ */
  pause(code: string, now = new Date()): boolean {
    return Boolean(
      update(code, (k) =>
        keyStatus(k, now.getTime()) === "active"
          ? {
              ...k,
              pausedAt: now.toISOString(),
              pausedRemainingMs: new Date(k.expiresAt!).getTime() - now.getTime(),
              log: [{ at: now.toISOString(), kind: "paused" }, ...k.log],
            }
          : null,
      ),
    );
  },

  /** เปิดต่อ: ได้เวลาที่เหลือเท่าตอนหยุด */
  resume(code: string, now = new Date()): boolean {
    return Boolean(
      update(code, (k) =>
        keyStatus(k, now.getTime()) === "paused"
          ? {
              ...k,
              pausedAt: undefined,
              expiresAt: new Date(now.getTime() + (k.pausedRemainingMs ?? 0)).toISOString(),
              pausedRemainingMs: undefined,
              log: [{ at: now.toISOString(), kind: "resumed" }, ...k.log],
            }
          : null,
      ),
    );
  },

  /** ขยายเวลา N วันทำการ: ต่อจากวันหมดอายุเดิม หรือจากตอนนี้ถ้าหมดอายุแล้ว (ต่ออายุ) */
  extend(code: string, days: number, now = new Date()): boolean {
    return Boolean(
      update(code, (k) => {
        const s = keyStatus(k, now.getTime());
        if (s !== "active" && s !== "expired") return null;
        const from = s === "active" ? new Date(k.expiresAt!) : now;
        return {
          ...k,
          endedAt: undefined,
          expiresAt: calculateTrialExpiration(from, days).toISOString(),
          log: [{ at: now.toISOString(), kind: "extended", days }, ...k.log],
        };
      }),
    );
  },

  /** สิ้นสุดการทดลองทันที */
  endNow(code: string, now = new Date()): boolean {
    return Boolean(
      update(code, (k) => {
        const s = keyStatus(k, now.getTime());
        if (s !== "active" && s !== "paused") return null;
        return {
          ...k,
          pausedAt: undefined,
          pausedRemainingMs: undefined,
          expiresAt: now.toISOString(),
          endedAt: now.toISOString(),
          log: [{ at: now.toISOString(), kind: "ended" }, ...k.log],
        };
      }),
    );
  },

  /** ลบรหัสที่ลบได้ (ยกเลิกแล้ว/หมดอายุ) คืนจำนวนที่ลบจริง */
  deleteKeys(codes: string[], now = new Date()): number {
    const state = snapshot();
    const target = new Set(codes);
    const keys = state.keys.filter((k) => !(target.has(k.code) && isKeyDeletable(k, now.getTime())));
    const removed = state.keys.length - keys.length;
    if (removed > 0) write({ ...state, keys });
    return removed;
  },

  /** สำหรับทดสอบเดโม: ตั้งให้เหลือเวลาเท่าที่กำหนด (0 = หมดอายุทันที) */
  setExpiresIn(code: string, ms: number, now = new Date()) {
    update(code, (k) =>
      k.activatedAt && !k.pausedAt ? { ...k, expiresAt: new Date(now.getTime() + ms).toISOString() } : null,
    );
  },

  expireNow(code: string, now = new Date()) {
    trialStore.setExpiresIn(code, 0, now);
  },

  /**
   * เดโม: เพิ่มรหัสตัวอย่างครบทุกสถานะ (รอใช้ / กำลังทดลอง / ใกล้หมด / หยุด / หมดอายุ / ยกเลิก)
   * ข้ามอีเมลที่มีรหัสอยู่แล้ว คืนจำนวนที่เพิ่ม
   */
  seedDemoKeys(now = new Date()): number {
    const state = snapshot();
    const t = now.getTime();
    const iso = (ms: number) => new Date(t + ms).toISOString();
    const HOUR = 60 * 60 * 1000;
    const used = new Set(state.keys.map((k) => k.code));
    const newCode = () => {
      let code: string;
      do code = `FX-${randomBlock(4)}-${randomBlock(4)}`;
      while (used.has(code));
      used.add(code);
      return code;
    };
    const base = (email: string, company: string, createdAgo: number): TrialKey => ({
      code: newCode(), email, company, durationDays: TRIAL_WEEKDAYS, createdAt: iso(-createdAgo), log: [],
    });
    const started = (k: TrialKey, ago: number, roles: Role[]): TrialKey => {
      const at = iso(-ago);
      return {
        ...k,
        activatedAt: at,
        expiresAt: calculateTrialExpiration(new Date(t - ago)).toISOString(),
        lastRole: roles[roles.length - 1],
        log: [...roles.map((role, i) => ({ at: iso(-ago + (i + 1) * 10 * 60 * 1000), kind: "role" as const, role })).reverse(), { at, kind: "first-login" }],
      };
    };

    const samples: TrialKey[] = [
      base("nok@siamfood.co.th", "สยามฟู้ด (ตัวอย่าง)", HOUR),
      started(base("chai@bkkplastic.co.th", "บางกอกพลาสติก (ตัวอย่าง)", 3 * DAY_MS), 2 * DAY_MS, ["admin", "technician"]),
      { ...started(base("ploy@easternsteel.co.th", "อีสเทิร์นสตีล (ตัวอย่าง)", 12 * DAY_MS), 11 * DAY_MS, ["executive"]), expiresAt: iso(2 * HOUR) },
      (() => {
        const k = started(base("kan@northpack.co.th", "นอร์ทแพ็ค (ตัวอย่าง)", 4 * DAY_MS), 3 * DAY_MS, ["requester"]);
        return { ...k, pausedAt: iso(-HOUR), pausedRemainingMs: 4 * DAY_MS, log: [{ at: iso(-HOUR), kind: "paused" as const }, ...k.log] };
      })(),
      { ...started(base("tee@chonauto.co.th", "ชลออโต้ (ตัวอย่าง)", 14 * DAY_MS), 13 * DAY_MS, ["pm", "admin"]), expiresAt: iso(-DAY_MS) },
      { ...base("ann@riverprint.co.th", "ริเวอร์พริ้นท์ (ตัวอย่าง)", 2 * DAY_MS), revokedAt: iso(-DAY_MS) },
    ];
    const emails = new Set(state.keys.map((k) => k.email));
    const added = samples.filter((k) => !emails.has(k.email));
    if (added.length) write({ ...state, keys: [...added, ...state.keys] });
    return added.length;
  },

  /** เดโม: ล้างรหัสทั้งหมดและตัวล็อกการกรอกผิด กลับเป็นสภาพเริ่มต้น */
  resetDemo() {
    signInLimiter.reset();
    write(EMPTY);
  },
};

export function useTrialState(): TrialState {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/**
 * เวลาปัจจุบัน อัปเดตทุกนาที และทันทีที่ข้อมูลรหัสเปลี่ยน (รวมจากแท็บอื่น)
 * เพื่อให้คำสั่งอย่าง "สิ้นสุดทันที" เห็นผลทันที ไม่ต้องรอรอบนาทีถัดไป
 */
export function useNow(intervalMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = window.setInterval(tick, intervalMs);
    const unsubscribe = subscribe(tick);
    return () => {
      window.clearInterval(id);
      unsubscribe();
    };
  }, [intervalMs]);
  return now;
}

export type CurrentTrialStatus = "none" | TrialKeyStatus;

/** สิทธิ์ของผู้ทดลองที่ล็อกอินอยู่ มาจากการตรวจกับ trial-keys.json ตอนเข้าสู่ระบบ */
export interface TrialPass {
  code: string;
  email: string;
  expiresAt: string;
}

// ไม่มีวันหมดอายุหรืออ่านไม่ออกถือว่าหมดอายุ
const passStatus = (expiresAt: string | undefined, now: number): CurrentTrialStatus =>
  now < Date.parse(expiresAt ?? "") ? "active" : "expired";

/** สถานะทดลองใช้ของผู้ใช้ที่ล็อกอินอยู่ ("none" = พนักงานจริง ไม่ได้เข้าด้วยรหัสทดลอง) */
export function useCurrentTrial() {
  const now = useNow();
  const user = getSessionUser();
  if (!user?.trial) return { user, key: undefined, status: "none" as CurrentTrialStatus, now };
  const key: TrialPass = { ...user.trial, expiresAt: user.trial.expiresAt ?? "" };
  return { user, key, status: passStatus(key.expiresAt, now), now };
}

// ── เวลาที่เหลือ ────────────────────────────────────────────────────────────
const HOUR_MS = 60 * 60 * 1000;

/** ลำดับวันตามปฏิทินไทย (นับจาก 1 ม.ค. 1970 เวลาไทย) */
const bangkokDayIndex = (ms: number) => Math.floor((ms + BANGKOK_OFFSET_MS) / DAY_MS);

/**
 * จำนวนวันจันทร์–ศุกร์ที่เหลือ: นับวันที่ (เวลาไทย) หลังวันนี้ จนถึงวันหมดอายุ รวมวันหมดอายุ
 * ตรงกับวิธีนับของ calculateTrialExpiration — เปิดใช้แล้วเห็น 7 ทันที และไม่ลดช่วงเสาร์–อาทิตย์
 */
export function remainingThaiWeekdays(now: number, expiresAt: number): number {
  let count = 0;
  for (let d = bangkokDayIndex(now) + 1; d <= bangkokDayIndex(expiresAt); d++) {
    const day = new Date(d * DAY_MS).getUTCDay();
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
  if (ms >= DAY_MS) {
    const weekdays = remainingThaiWeekdays(now, expiresAt);
    // เหลือวันทำการสุดท้าย → เตือน
    if (weekdays >= 1) return { label: `เหลือ ${weekdays} วันทำการ`, warn: weekdays <= 1 };
    return { label: "เหลือไม่ถึง 1 วันทำการ", warn: true };
  }
  const totalMin = Math.max(1, Math.ceil(ms / 60_000));
  if (ms < HOUR_MS) return { label: `เหลือ ${totalMin} นาที`, warn: true };
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return { label: m ? `เหลือ ${h} ชม. ${m} นาที` : `เหลือ ${h} ชม.`, warn: true };
}

/** ระยะเวลาแบบสั้น เช่น "4 วัน 3 ชม." */
export function formatDuration(ms: number): string {
  const totalMin = Math.max(0, Math.round(ms / 60_000));
  const d = Math.floor(totalMin / (24 * 60));
  const h = Math.floor((totalMin % (24 * 60)) / 60);
  const m = totalMin % 60;
  if (d > 0) return h ? `${d} วัน ${h} ชม.` : `${d} วัน`;
  if (h > 0) return m ? `${h} ชม. ${m} นาที` : `${h} ชม.`;
  return `${m} นาที`;
}

/** ข้อความเวลาที่เหลือของรหัสหนึ่งรหัส ตามสถานะ */
export function keyRemaining(key: TrialKey, now: number): TrialRemaining {
  const s = keyStatus(key, now);
  if (s === "pending") return { label: "ยังไม่เริ่ม", warn: false };
  if (s === "paused") return { label: `หยุดไว้ (คงเหลือ ${formatDuration(key.pausedRemainingMs ?? 0)})`, warn: false };
  if (s === "revoked") return { label: "—", warn: false };
  return trialRemaining(now, key.expiresAt!);
}

export const TRIAL_EXPIRED_TEXT = "สิทธิ์ทดลองหมดอายุแล้ว";

/**
 * กันการบันทึกในช่วงสั้นๆ ที่สิทธิ์เพิ่งหมดแต่หน้ายังไม่รีเฟรช
 * (ปกติ TrialGate จะปิดทุกหน้าเมื่อหมดอายุ)
 */
export function ensureWritable(): boolean {
  const user = getSessionUser();
  if (!user?.trial) return true;
  if (passStatus(user.trial.expiresAt, Date.now()) === "active") return true;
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
