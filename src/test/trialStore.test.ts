import { afterEach, describe, expect, it } from "vitest";
import { calculateTrialExpiration, trialRemaining, trialStatus, trialStore, TRIAL_STORAGE_KEY } from "@/lib/trialStore";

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

  it("warns when less than one weekday is left over a weekend", () => {
    const monday = bkk("2026-12-14T10:00:00").toISOString();
    expect(trialRemaining(bkk("2026-12-11T12:00:00").getTime(), monday)).toEqual({ label: "เหลือไม่ถึง 1 วันทำการ", warn: true });
  });
});

describe("trialStore activation", () => {
  const now = bkk("2026-12-02T10:00:00");

  it("rejects wrong, other-org, revoked and used keys", () => {
    const a = trialStore.generateKey("org-a", now);
    const b = trialStore.generateKey("org-b", now);
    const revoked = trialStore.generateKey("org-a", now);
    if ("error" in a || "error" in b || "error" in revoked) throw new Error("generate failed");
    trialStore.revokeKey(revoked.code);

    expect(trialStore.activate("org-a", "FX-NOPE-NOPE", "admin", now)).toEqual({ ok: false, error: "not-found" });
    expect(trialStore.activate("org-a", b.code, "admin", now)).toEqual({ ok: false, error: "other-org" });
    expect(trialStore.activate("org-a", revoked.code, "admin", now)).toEqual({ ok: false, error: "revoked" });

    const ok = trialStore.activate("org-a", ` ${a.code.toLowerCase()} `, "admin", now);
    expect(ok.ok).toBe(true);
    expect(trialStore.getOrgTrial("org-a")?.expiresAt).toBe(bkk("2026-12-11T10:00:00").toISOString());
    expect(trialStore.getState().keys.find((k) => k.code === a.code)?.status).toBe("used");

    trialStore.resetOrg("org-a");
    expect(trialStore.activate("org-a", a.code, "admin", now)).toEqual({ ok: false, error: "used" });
  });

  it("only revokes pending keys and blocks new keys for an active org", () => {
    const a = trialStore.generateKey("org-a", now);
    if ("error" in a) throw new Error("generate failed");
    trialStore.activate("org-a", a.code, "admin", now);
    expect(trialStore.revokeKey(a.code)).toBe(false);
    expect(trialStore.generateKey("org-a", now)).toEqual({ error: "already-active" });
  });

  it("reports expiry and supports expire-now for demos", () => {
    const a = trialStore.generateKey("org-b", now);
    if ("error" in a) throw new Error("generate failed");
    trialStore.activate("org-b", a.code, "admin.b", now);
    const trial = trialStore.getOrgTrial("org-b");
    expect(trialStatus(trial, now.getTime())).toBe("active");
    expect(trialStatus(trial, bkk("2026-12-11T10:00:00").getTime())).toBe("expired");

    trialStore.expireNow("org-b", now);
    expect(trialStatus(trialStore.getOrgTrial("org-b"), now.getTime())).toBe("expired");
    expect(trialStore.getOrgTrial("org-a")).toBeUndefined();

    // หมดอายุแล้วออกคีย์ใหม่และต่ออายุได้
    const renewal = trialStore.generateKey("org-b", now);
    if ("error" in renewal) throw new Error("renewal key not issued");
    expect(trialStore.activate("org-b", renewal.code, "admin.b", now).ok).toBe(true);
    expect(trialStatus(trialStore.getOrgTrial("org-b"), now.getTime())).toBe("active");
  });
});

describe("trialStore.deleteKeys", () => {
  const now = new Date("2026-12-02T10:00:00+07:00");

  it("deletes revoked and old used keys, but never pending or in-use keys", () => {
    const pending = trialStore.generateKey("org-a", now);
    const revoked = trialStore.generateKey("org-a", now);
    const oldUsed = trialStore.generateKey("org-b", now);
    if ("error" in pending || "error" in revoked || "error" in oldUsed) throw new Error("generate failed");
    trialStore.revokeKey(revoked.code);
    trialStore.activate("org-b", oldUsed.code, "admin.b", now);
    trialStore.expireNow("org-b", now);
    const current = trialStore.generateKey("org-b", now);
    if ("error" in current) throw new Error("renewal failed");
    trialStore.activate("org-b", current.code, "admin.b", now);

    const removed = trialStore.deleteKeys([pending.code, revoked.code, oldUsed.code, current.code]);
    expect(removed).toBe(2);
    expect(trialStore.getState().keys.map((k) => k.code).sort()).toEqual([current.code, pending.code].sort());
  });
});
