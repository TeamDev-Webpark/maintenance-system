import { pbkdf2Sync } from "node:crypto";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import { hashTrialCode } from "@/lib/trialFile";
import { publishTrialKeys } from "./publishTrialKeys";

// ทดสอบทั้งเส้นทางผ่านหน้าจอจริง: รหัสอยู่ในไฟล์ → ผู้ทดลองเข้า → เลือกบทบาท → หมดอายุ

const EMAIL = "buyer@acme.co.th";
const CODE = "FX-AAAA-BBBB";

const trialSignIn = (email: string, code: string) => {
  window.history.replaceState(null, "", "/");
  render(<App />);
  fireEvent.change(screen.getByLabelText("อีเมลที่ลงทะเบียนไว้"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("รหัสทดลองใช้"), { target: { value: code } });
  fireEvent.click(screen.getByRole("button", { name: /เริ่มทดลองใช้/ }));
};

const signOut = () => {
  cleanup();
  sessionStorage.clear();
};

afterEach(() => {
  signOut();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("trial key journey (end to end through the UI)", { timeout: 30_000 }, () => {
  it("hashes the same way as scripts/add-trial-key.mjs", async () => {
    await publishTrialKeys();
    const expected = pbkdf2Sync(CODE, `fixflow-trial:${EMAIL}`, 200_000, 32, "sha256").toString("hex");
    expect(await hashTrialCode(EMAIL, CODE)).toBe(expected);
  });

  it("signs in from the file without writing anything to localStorage", async () => {
    await publishTrialKeys({ email: EMAIL, code: CODE });
    localStorage.clear();

    trialSignIn("other@acme.co.th", CODE);
    expect(await screen.findByRole("alert")).toHaveTextContent("อีเมลหรือรหัสทดลองใช้ไม่ถูกต้อง");
    signOut();

    trialSignIn(` ${EMAIL.toUpperCase()} `, CODE.toLowerCase());
    expect(await screen.findByRole("heading", { name: "เลือกบทบาทที่จะทดลองใช้" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "ทดลองใช้ในบทบาท ช่างซ่อมบำรุง" }));
    expect(window.location.pathname).toBe("/board");
    fireEvent.click(await screen.findByRole("button", { name: /ทดลองใช้ เหลือ/ }));
    const menu = await screen.findByRole("dialog", { name: "เมนูโปรไฟล์" });
    fireEvent.click(screen.getByRole("button", { name: "เปลี่ยนบทบาท" }));
    expect(menu).not.toBeInTheDocument();
    expect(window.location.pathname).toBe("/trial/roles");
    expect(Object.keys(localStorage).filter((key) => key.startsWith("fixflow_trial"))).toEqual([]);
  });

  it("refuses an expired key", async () => {
    await publishTrialKeys({ email: EMAIL, code: CODE, expiresAt: "2020-01-01T00:00:00.000Z" });
    trialSignIn(EMAIL, CODE);
    expect(await screen.findByRole("alert")).toHaveTextContent("หมดอายุแล้ว");
    expect(sessionStorage.getItem("fixflow_user")).toBeNull();
  });

  it("says so when the key file cannot be read", async () => {
    await publishTrialKeys();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<!doctype html>")));
    trialSignIn(EMAIL, CODE);
    expect(await screen.findByRole("alert")).toHaveTextContent("ตรวจรหัสไม่ได้");
  });

  it.each([["2020-01-01T00:00:00.000Z"], [undefined]])("closes pages for a session expiring at %s", async (expiresAt) => {
    sessionStorage.setItem(
      "fixflow_user",
      JSON.stringify({ role: "technician", name: "ช่าง", emp_id: "TECH001", trial: { code: CODE, email: EMAIL, expiresAt } }),
    );
    window.history.replaceState(null, "", "/board");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "สิทธิ์ทดลองหมดอายุแล้ว" })).toBeInTheDocument();
  });
});
