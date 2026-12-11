/**
 * จำกัดการกรอกรหัสทดลองใช้ผิดซ้ำ ๆ ในแท็บนี้
 * ผิดครบ MAX_FAILURES ครั้ง → ล็อกไว้ LOCK_MS (นับรวมทุกอีเมล กันการสลับอีเมลเดารหัส)
 * หมายเหตุ: เป็นตัวกันฝั่งหน้าเว็บเท่านั้น ระบบจริงต้องจำกัดที่ฝั่งเซิร์ฟเวอร์
 */
export const SIGN_IN_LIMIT_KEY = "fixflow_trial_attempts";
export const MAX_FAILURES = 5;
export const LOCK_MS = 5 * 60 * 1000;

type LimiterState = { failures: number; lockedUntil?: number };

const read = (): LimiterState => {
  try {
    const raw = JSON.parse(sessionStorage.getItem(SIGN_IN_LIMIT_KEY) ?? "null");
    return raw && typeof raw.failures === "number" ? raw : { failures: 0 };
  } catch {
    return { failures: 0 };
  }
};

const write = (state: LimiterState) => {
  try {
    sessionStorage.setItem(SIGN_IN_LIMIT_KEY, JSON.stringify(state));
  } catch {
    /* เก็บไม่ได้ก็ไม่ล็อก */
  }
};

export const signInLimiter = {
  /** เวลาที่เหลือก่อนกรอกได้อีก (ms); 0 = กรอกได้ */
  lockRemaining(now = Date.now()): number {
    const { lockedUntil } = read();
    return lockedUntil && lockedUntil > now ? lockedUntil - now : 0;
  },
  /** บันทึกการกรอกผิด คืนจำนวนครั้งที่ยังเหลือก่อนถูกล็อก */
  recordFailure(now = Date.now()): number {
    const prev = read();
    // ล็อกรอบก่อนหมดเวลาแล้ว เริ่มนับใหม่
    const failures = (prev.lockedUntil && prev.lockedUntil <= now ? 0 : prev.failures) + 1;
    if (failures >= MAX_FAILURES) {
      write({ failures, lockedUntil: now + LOCK_MS });
      return 0;
    }
    write({ failures });
    return MAX_FAILURES - failures;
  },
  reset() {
    try {
      sessionStorage.removeItem(SIGN_IN_LIMIT_KEY);
    } catch {
      /* ไม่มี sessionStorage */
    }
  },
};

/** ข้อความแจ้งเวลารอ เช่น "4 นาที 30 วินาที" */
export function formatWait(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return [m ? `${m} นาที` : "", s ? `${s} วินาที` : ""].filter(Boolean).join(" ") || "0 วินาที";
}
