import { webcrypto } from "node:crypto";
import { vi } from "vitest";
import { hashTrialCode } from "@/lib/trialFile";

/** จำลอง public/trial-keys.json ที่มีรหัสตามที่ให้มา (ล้างด้วย vi.unstubAllGlobals) */
export async function publishTrialKeys(...keys: { email: string; code: string; expiresAt?: string }[]) {
  vi.stubGlobal("crypto", webcrypto);
  const entries = await Promise.all(
    keys.map(async ({ email, code, expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString() }) => ({
      email,
      codeHash: await hashTrialCode(email, code),
      expiresAt,
    })),
  );
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(entries))));
}
