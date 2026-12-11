import { afterEach, describe, expect, it } from "vitest";
import { calculateTrialExpiration, keyStatus, trialRemaining, trialStore, TRIAL_STORAGE_KEY } from "@/lib/trialStore";

// เวลาไทย (+07:00) → Date
const bkk = (s: string) => new Date(`${s}+07:00`);

afterEach(() => localStorage.removeItem(TRIAL_STORAGE_KEY));

describe("calculateTrialExpiration", () => {
  it("counts 7 weekdays from the day after activation, same clock time", () => {
    // พุธ 2 ธ.ค. 2569 10:00 → ศุกร์ 11 ธ.ค. 2569 10:00
    expect(calculateTrialExpiration(bkk("2026-12-02T10:00:00"))).toEqual(bkk("2026-12-11T10:00:00"));
  });

  it("starts counting on Monday when activated on Friday or Saturday", () => {
    expect(calculateTrialExpiration(bkk("2026-12-04T10:00:00"))).toEqual(bkk("2026-12-15T10:00:00"));
    expect(calculateTrialExpiration(bkk("2026-12-05T15:30:00"))).toEqual(bkk("2026-12-15T15:30:00"));
  });

  it("uses Thai time, not UTC, to decide the weekday", () => {
    // พฤหัส 3 ธ.ค. 00:30 น. (ยังเป็นวันพุธตาม UTC) → จันทร์ 14 ธ.ค. 00:30 น.
    expect(calculateTrialExpiration(bkk("2026-12-03T00:30:00"))).toEqual(bkk("2026-12-14T00:30:00"));
  });
});

describe("trialRemaining", () => {
  const expires = bkk("2026-12-11T10:00:00").toISOString(); // ศุกร์

  it("counts weekdays and does not drop over the weekend", () => {
    expect(trialRemaining(bkk("2026-12-02T10:00:00").getTime(), expires)).toEqual({ label: "เหลือ 7 วันทำการ", warn: false });
    expect(trialRemaining(bkk("2026-12-05T10:00:00").getTime(), expires).label).toBe("เหลือ 5 วันทำการ"); // เสาร์
    expect(trialRemaining(bkk("2026-12-06T10:00:00").getTime(), expires).label).toBe("เหลือ 5 วันทำการ"); // อาทิตย์
  });

  it("switches to hours and minutes inside the last day", () => {
    expect(trialRemaining(bkk("2026-12-10T12:00:00").getTime(), expires)).toEqual({ label: "เหลือ 22 ชม.", warn: true });
    expect(trialRemaining(bkk("2026-12-11T04:40:00").getTime(), expires).label).toBe("เหลือ 5 ชม. 20 นาที");
    expect(trialRemaining(bkk("2026-12-11T09:18:00").getTime(), expires).label).toBe("เหลือ 42 นาที");
    expect(trialRemaining(bkk("2026-12-11T10:00:00").getTime(), expires).label).toBe("หมดอายุแล้ว");
  });

  it("still shows the full 7 days a moment after activation", () => {
    // เปิดใช้วันศุกร์ 4 ธ.ค. 11:49 → หมดอังคาร 15 ธ.ค. 11:49; 1 วินาทีหลังเปิดใช้ต้องยังเป็น 7
    const activated = bkk("2026-12-04T11:49:00");
    const expiry = calculateTrialExpiration(activated).toISOString();
    expect(trialRemaining(activated.getTime() + 1_000, expiry)).toEqual({ label: "เหลือ 7 วันทำการ", warn: false });
    expect(trialRemaining(bkk("2026-12-07T09:00:00").getTime(), expiry).label).toBe("เหลือ 6 วันทำการ"); // จันทร์
  });

  it("warns on the last weekday, including across a weekend", () => {
    const monday = bkk("2026-12-14T10:00:00").toISOString();
    expect(trialRemaining(bkk("2026-12-11T12:00:00").getTime(), monday)).toEqual({ label: "เหลือ 1 วันทำการ", warn: true });
    expect(trialRemaining(bkk("2026-12-09T12:00:00").getTime(), monday)).toEqual({ label: "เหลือ 3 วันทำการ", warn: false });
  });
});

const issue = (email: string, now: Date) => {
  const k = trialStore.generateKey({ email }, now);
  if ("error" in k) throw new Error(k.error);
  return k;
};

describe("trialStore sign-in", () => {
  const now = bkk("2026-12-02T10:00:00");

  it("only accepts the email the key was issued to, and starts the clock on first sign-in", () => {
    const k = issue("Buyer@Acme.co.th", now);
    expect(k.email).toBe("buyer@acme.co.th");
    expect(keyStatus(k, now.getTime())).toBe("pending");

    expect(trialStore.signIn("other@acme.co.th", k.code, now)).toEqual({ ok: false, error: "invalid" });
    expect(trialStore.signIn("buyer@acme.co.th", "FX-NOPE-NOPE", now)).toEqual({ ok: false, error: "invalid" });

    const ok = trialStore.signIn(" BUYER@acme.co.th ", ` ${k.code.toLowerCase()} `, now);
    expect(ok.ok).toBe(true);
    const key = trialStore.getKey(k.code)!;
    expect(key.expiresAt).toBe(bkk("2026-12-11T10:00:00").toISOString());
    expect(keyStatus(key, now.getTime())).toBe("active");

    // เข้าซ้ำได้ เวลาไม่เริ่มใหม่
    const later = bkk("2026-12-04T09:00:00");
    expect(trialStore.signIn("buyer@acme.co.th", k.code, later).ok).toBe(true);
    expect(trialStore.getKey(k.code)!.expiresAt).toBe(bkk("2026-12-11T10:00:00").toISOString());
    expect(trialStore.getKey(k.code)!.log.map((e) => e.kind)).toEqual(["login", "first-login"]);
  });

  it("refuses revoked, paused and expired keys", () => {
    const revoked = issue("a@x.com", now);
    trialStore.revokeKey(revoked.code, now);
    expect(trialStore.signIn("a@x.com", revoked.code, now)).toEqual({ ok: false, error: "revoked" });

    const paused = issue("b@x.com", now);
    trialStore.signIn("b@x.com", paused.code, now);
    trialStore.pause(paused.code, now);
    expect(trialStore.signIn("b@x.com", paused.code, now)).toEqual({ ok: false, error: "paused" });

    const expired = issue("c@x.com", now);
    trialStore.signIn("c@x.com", expired.code, now);
    trialStore.expireNow(expired.code, now);
    expect(trialStore.signIn("c@x.com", expired.code, now)).toEqual({ ok: false, error: "expired" });
  });

  it("allows one usable key per email and validates the email", () => {
    expect(trialStore.generateKey({ email: "not-an-email" }, now)).toEqual({ error: "invalid-email" });
    const k = issue("a@x.com", now);
    expect(trialStore.generateKey({ email: "A@x.com" }, now)).toEqual({ error: "email-busy" });
    trialStore.revokeKey(k.code, now);
    expect("code" in trialStore.generateKey({ email: "a@x.com" }, now)).toBe(true);
  });
});

describe("trialStore superadmin controls", () => {
  const now = bkk("2026-12-02T10:00:00");

  it("pauses without losing time, then resumes with the same time left", () => {
    const k = issue("a@x.com", now);
    trialStore.signIn("a@x.com", k.code, now);
    const left = new Date(trialStore.getKey(k.code)!.expiresAt!).getTime() - now.getTime();

    trialStore.pause(k.code, now);
    expect(keyStatus(trialStore.getKey(k.code), now.getTime())).toBe("paused");

    const resumeAt = bkk("2026-12-20T08:00:00");
    trialStore.resume(k.code, resumeAt);
    const key = trialStore.getKey(k.code)!;
    expect(keyStatus(key, resumeAt.getTime())).toBe("active");
    expect(new Date(key.expiresAt!).getTime() - resumeAt.getTime()).toBe(left);
  });

  it("extends from the current expiry, ends now, and renews an expired key", () => {
    const k = issue("a@x.com", now);
    trialStore.signIn("a@x.com", k.code, now);
    trialStore.extend(k.code, 3, now);
    // ศุกร์ 11 ธ.ค. + 3 วันทำการ = พุธ 16 ธ.ค.
    expect(trialStore.getKey(k.code)!.expiresAt).toBe(bkk("2026-12-16T10:00:00").toISOString());

    trialStore.endNow(k.code, now);
    expect(keyStatus(trialStore.getKey(k.code), now.getTime())).toBe("expired");

    trialStore.extend(k.code, 7, now);
    expect(keyStatus(trialStore.getKey(k.code), now.getTime())).toBe("active");
  });

  it("only revokes unused keys", () => {
    const k = issue("a@x.com", now);
    trialStore.signIn("a@x.com", k.code, now);
    expect(trialStore.revokeKey(k.code, now)).toBe(false);
  });
});

describe("trialStore.deleteKeys", () => {
  const now = new Date("2026-12-02T10:00:00+07:00");

  it("deletes revoked and expired keys, but never pending, active or paused keys", () => {
    const pending = issue("p@x.com", now);
    const revoked = issue("r@x.com", now);
    trialStore.revokeKey(revoked.code, now);
    const expired = issue("e@x.com", now);
    trialStore.signIn("e@x.com", expired.code, now);
    trialStore.expireNow(expired.code, now);
    const active = issue("a@x.com", now);
    trialStore.signIn("a@x.com", active.code, now);

    const removed = trialStore.deleteKeys([pending.code, revoked.code, expired.code, active.code], now);
    expect(removed).toBe(2);
    expect(trialStore.getState().keys.map((k) => k.code).sort()).toEqual([active.code, pending.code].sort());
  });
});

describe("trialStore demo helpers", () => {
  const now = bkk("2026-12-02T10:00:00");

  it("does not record a role once the key is no longer active", () => {
    const k = issue("a@x.com", now);
    expect(trialStore.recordRole(k.code, "admin", now)).toBe(false); // ยังไม่เข้าครั้งแรก
    trialStore.signIn("a@x.com", k.code, now);
    expect(trialStore.recordRole(k.code, "admin", now)).toBe(true);
    trialStore.expireNow(k.code, now);
    expect(trialStore.recordRole(k.code, "technician", now)).toBe(false);
    expect(trialStore.getKey(k.code)!.lastRole).toBe("admin");
  });

  it("seeds one sample key per status, once, and reset clears everything", () => {
    expect(trialStore.seedDemoKeys(now)).toBe(6);
    const t = now.getTime();
    const statuses = trialStore.getState().keys.map((k) => keyStatus(k, t)).sort();
    expect(statuses).toEqual(["active", "active", "expired", "paused", "pending", "revoked"]);
    const nearEnd = trialStore.getState().keys.filter((k) => keyStatus(k, t) === "active" && trialRemaining(t, k.expiresAt!).warn);
    expect(nearEnd).toHaveLength(1);
    expect(new Set(trialStore.getState().keys.map((k) => k.code)).size).toBe(6);

    expect(trialStore.seedDemoKeys(now)).toBe(0); // กดซ้ำไม่เพิ่มซ้ำ

    sessionStorage.setItem("fixflow_trial_attempts", JSON.stringify({ failures: 5, lockedUntil: t + 60_000 }));
    trialStore.resetDemo();
    expect(trialStore.getState().keys).toEqual([]);
    expect(sessionStorage.getItem("fixflow_trial_attempts")).toBeNull();
  });
});
