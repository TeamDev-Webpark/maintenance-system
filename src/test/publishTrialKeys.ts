import { vi } from "vitest";

/** จำลอง public/trial-keys.json ที่มีรหัสตามที่ให้มา (ล้างด้วย vi.unstubAllGlobals) */
export function publishTrialKeys(...keys: { email: string; code: string; expiresAt?: string }[]) {
  const entries = keys.map(({ expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString(), ...key }) => ({
    ...key,
    expiresAt,
  }));
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(entries))));
}
