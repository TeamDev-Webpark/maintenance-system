import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import { machines } from "@/features/maintenance/data";
import { TRIAL_STORAGE_KEY, trialStore } from "@/lib/trialStore";
import { LOCK_MS, MAX_FAILURES, SIGN_IN_LIMIT_KEY, signInLimiter } from "@/lib/signInLimiter";

const setSession = (session: object) => sessionStorage.setItem("fixflow_user", JSON.stringify(session));
const open = (path: string) => {
  window.history.replaceState(null, "", path);
  render(<App />);
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  sessionStorage.removeItem("fixflow_user");
  localStorage.removeItem(TRIAL_STORAGE_KEY);
  localStorage.removeItem(SIGN_IN_LIMIT_KEY);
  window.history.replaceState(null, "", "/");
});

it("advances a repair request using the location already in the machine register", () => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  setSession({ role: "requester" });
  open("/request");
  fireEvent.click(screen.getByRole("button", { name: "กรอกข้อมูลเครื่องเอง" }));
  const machine = machines.find((item) => item.location && item.name)!;
  fireEvent.change(screen.getByLabelText("เครื่องจักรจากทะเบียน"), { target: { value: machine.id } });
  fireEvent.click(screen.getByRole("button", { name: /^ถัดไป/ }));
  expect(screen.getByRole("heading", { name: "เกิดปัญหาอะไรกับเครื่อง?" })).toBeInTheDocument();
});

it("reports denied camera permission without requesting permission twice", async () => {
  setSession({ role: "requester" });
  vi.stubGlobal("isSecureContext", true);
  const original = Object.getOwnPropertyDescriptor(navigator, "getUserMedia");
  const request = vi.fn(function (this: Navigator, _constraints, _success, reject) {
    expect(this).toBe(navigator);
    reject(new DOMException("Permission denied", "NotAllowedError"));
  });
  Object.defineProperty(navigator, "getUserMedia", { configurable: true, value: request });
  try {
    open("/request");
    fireEvent.click(screen.getByRole("button", { name: "เปิดกล้องสแกน" }));
    expect(await screen.findByText("ไม่สามารถเปิดกล้องได้ กรุณาอนุญาตสิทธิ์กล้องในเบราว์เซอร์")).toBeInTheDocument();
    expect(request).toHaveBeenCalledTimes(1);
  } finally {
    if (original) Object.defineProperty(navigator, "getUserMedia", original);
    else Reflect.deleteProperty(navigator, "getUserMedia");
  }
});

describe("route guards", () => {
  it.each(["/board", "/admin/dashboard", "/superadmin/dashboard", "/qc/record/QC-1"])(
    "sends a visitor who is not signed in from %s to the login page",
    (path) => {
      open(path);
      expect(window.location.pathname).toBe("/");
      expect(screen.getByLabelText("รหัสทดลองใช้")).toBeInTheDocument();
    },
  );

  it("treats an unknown role in the session as signed out", () => {
    setSession({ role: "hacker", name: "x" });
    open("/superadmin/dashboard");
    expect(window.location.pathname).toBe("/");
  });

  it("blocks a technician from the Superadmin page and leads back home", () => {
    setSession({ role: "technician", name: "ช่าง", emp_id: "TECH001" });
    open("/superadmin/dashboard");
    expect(screen.getByRole("heading", { name: "ไม่มีสิทธิ์เข้าถึง" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "กลับไปหน้าหลักของฉัน" }));
    expect(window.location.pathname).toBe("/board");
  });

  it("blocks a requester from admin and QC pages but opens notifications", () => {
    setSession({ role: "requester", name: "ผู้แจ้ง", emp_id: "REQ042" });
    open("/admin/dashboard");
    expect(screen.getByRole("heading", { name: "ไม่มีสิทธิ์เข้าถึง" })).toBeInTheDocument();
    cleanup();
    open("/qc/dashboard");
    expect(screen.getByRole("heading", { name: "ไม่มีสิทธิ์เข้าถึง" })).toBeInTheDocument();
    cleanup();
    open("/notifications");
    expect(screen.queryByRole("heading", { name: "ไม่มีสิทธิ์เข้าถึง" })).not.toBeInTheDocument();
  });

  it("applies the same role rules to trial users", () => {
    const k = trialStore.generateKey({ email: "a@x.com" });
    if ("error" in k) throw new Error(k.error);
    trialStore.signIn("a@x.com", k.code);
    setSession({ role: "requester", name: "a@x.com", emp_id: "REQ042", trial: { code: k.code, email: "a@x.com" } });
    open("/executive/dashboard");
    expect(screen.getByRole("heading", { name: "ไม่มีสิทธิ์เข้าถึง" })).toBeInTheDocument();
  });

  it.each([
    ["requester", "/pm/checksheets"],
    ["pm", "/superadmin/settings"],
    ["pm", "/superadmin/spare-parts"],
  ])("blocks role %s from %s", (role, path) => {
    setSession({ role });
    open(path);
    expect(screen.getByRole("heading", { name: "ไม่มีสิทธิ์เข้าถึง" })).toBeInTheDocument();
  });
});

describe("trial sign-in lockout", () => {
  const tryCode = (code: string) => {
    fireEvent.change(screen.getByLabelText("รหัสทดลองใช้"), { target: { value: code } });
    fireEvent.click(screen.getByRole("button", { name: /เริ่มทดลองใช้/ }));
  };

  it("locks the form after repeated wrong codes, even for the right code", () => {
    const k = trialStore.generateKey({ email: "a@x.com" });
    if ("error" in k) throw new Error(k.error);
    open("/");
    fireEvent.change(screen.getByLabelText("อีเมลที่ลงทะเบียนไว้"), { target: { value: "a@x.com" } });

    for (let i = 1; i < MAX_FAILURES; i++) tryCode("FX-WRONG-0000");
    expect(screen.getByRole("alert")).toHaveTextContent("กรอกผิดได้อีก 1 ครั้ง");
    tryCode("FX-WRONG-0000");
    expect(screen.getByRole("alert")).toHaveTextContent("กรุณารอ 5 นาที");

    tryCode(k.code);
    expect(screen.getByRole("alert")).toHaveTextContent("กรอกรหัสผิดหลายครั้งเกินไป");
    expect(sessionStorage.getItem("fixflow_user")).toBeNull();
  });

  it("unlocks after the wait and resets on success", () => {
    const now = Date.now();
    for (let i = 0; i < MAX_FAILURES; i++) signInLimiter.recordFailure(now);
    expect(signInLimiter.lockRemaining(now)).toBe(LOCK_MS);
    expect(signInLimiter.lockRemaining(now + LOCK_MS)).toBe(0);
    expect(signInLimiter.recordFailure(now + LOCK_MS)).toBe(MAX_FAILURES - 1);
    signInLimiter.reset();
    expect(signInLimiter.lockRemaining()).toBe(0);
  });
});
