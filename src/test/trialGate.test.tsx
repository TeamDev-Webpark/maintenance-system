import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import App from "@/App";
import { TRIAL_STORAGE_KEY, trialStore } from "@/lib/trialStore";

afterEach(() => {
  cleanup();
  sessionStorage.removeItem("fixflow_user");
  localStorage.removeItem(TRIAL_STORAGE_KEY);
  window.history.replaceState(null, "", "/");
});

const issue = (email: string) => {
  const k = trialStore.generateKey({ email });
  if ("error" in k) throw new Error(k.error);
  return k;
};

const signInAsTrial = async (email: string, code: string) => {
  render(<App />);
  fireEvent.change(screen.getByLabelText("อีเมลที่ลงทะเบียนไว้"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("รหัสทดลองใช้"), { target: { value: code } });
  fireEvent.click(screen.getByRole("button", { name: /เริ่มทดลองใช้/ }));
};

describe("staff login", () => {
  it("signs in with email and password and opens the role's home page", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("tab", { name: /พนักงาน/ }));
    fireEvent.change(screen.getByLabelText("อีเมล"), { target: { value: "admin@fixflow.demo" } });
    fireEvent.change(screen.getByLabelText("รหัสผ่าน"), { target: { value: "demo1234" } });
    fireEvent.click(screen.getByRole("button", { name: "เข้าสู่ระบบ" }));
    expect(window.location.pathname).toBe("/admin/dashboard");
    expect(JSON.parse(sessionStorage.getItem("fixflow_user")!).trial).toBeUndefined();
  });

  it("refuses a wrong password", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("tab", { name: /พนักงาน/ }));
    fireEvent.change(screen.getByLabelText("อีเมล"), { target: { value: "admin@fixflow.demo" } });
    fireEvent.change(screen.getByLabelText("รหัสผ่าน"), { target: { value: "wrong" } });
    fireEvent.click(screen.getByRole("button", { name: "เข้าสู่ระบบ" }));
    expect(screen.getByRole("alert")).toHaveTextContent("อีเมลหรือรหัสผ่านไม่ถูกต้อง");
    expect(sessionStorage.getItem("fixflow_user")).toBeNull();
  });

  it("does not show the trial banner to staff", async () => {
    sessionStorage.setItem("fixflow_user", JSON.stringify({ role: "technician", name: "ช่าง", emp_id: "TECH001" }));
    window.history.replaceState(null, "", "/board");
    render(<App />);
    expect(screen.queryByText("เปลี่ยนบทบาท")).not.toBeInTheDocument();
  });
});

describe("entry chooser", () => {
  it("keeps the card page with its chooser at /login/card", () => {
    window.history.replaceState(null, "", "/login/card");
    render(<App />);
    expect(screen.getByRole("heading", { name: "ยินดีต้อนรับ" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /ฉันมีรหัสทดลองใช้/ }));
    expect(window.location.search).toBe("?via=trial");
    expect(screen.getByRole("heading", { name: "เข้าทดลองใช้งาน" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "เลือกวิธีอื่น" }));
    expect(screen.getByRole("button", { name: /ฉันเป็นพนักงาน/ })).toBeInTheDocument();
  });
});

describe("split login page (main)", () => {
  it("opens on the trial tab and still lets staff sign in", () => {
    render(<App />);
    expect(screen.getByRole("tab", { name: /ทดลองใช้งาน/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText("รหัสทดลองใช้")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /พนักงาน/ }));
    fireEvent.change(screen.getByLabelText("รหัสผ่าน"), { target: { value: "demo1234" } });
    fireEvent.change(screen.getByLabelText("อีเมล"), { target: { value: "qc@fixflow.demo" } });
    fireEvent.click(screen.getByRole("button", { name: "เข้าสู่ระบบ" }));
    expect(window.location.pathname).toBe("/qc/dashboard");
  });

  it("signs a trial user in to the role picker", async () => {
    const k = issue("buyer@acme.co.th");
    render(<App />);
    fireEvent.change(screen.getByLabelText("อีเมลที่ลงทะเบียนไว้"), { target: { value: "buyer@acme.co.th" } });
    fireEvent.change(screen.getByLabelText("รหัสทดลองใช้"), { target: { value: k.code } });
    fireEvent.click(screen.getByRole("button", { name: /เริ่มทดลองใช้/ }));
    expect(await screen.findByRole("heading", { name: "เลือกบทบาทที่จะทดลองใช้" })).toBeInTheDocument();
  });
});

describe("trial login", () => {
  it("rejects the wrong email, then signs in and picks a role", async () => {
    const k = issue("buyer@acme.co.th");
    await signInAsTrial("someone@else.com", k.code);
    expect(screen.getByRole("alert")).toHaveTextContent("อีเมลหรือรหัสทดลองใช้ไม่ถูกต้อง");

    fireEvent.change(screen.getByLabelText("อีเมลที่ลงทะเบียนไว้"), { target: { value: "buyer@acme.co.th" } });
    fireEvent.click(screen.getByRole("button", { name: /เริ่มทดลองใช้/ }));
    expect(window.location.pathname).toBe("/trial/roles");
    expect(await screen.findByRole("heading", { name: "เลือกบทบาทที่จะทดลองใช้" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "ทดลองใช้ในบทบาท Superadmin" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "ทดลองใช้ในบทบาท ช่างซ่อมบำรุง" }));
    expect(window.location.pathname).toBe("/board");
    expect(await screen.findByRole("button", { name: /ทดลองใช้ เหลือ/ })).toBeInTheDocument(); // ป้ายเวลาบนปุ่มโปรไฟล์
    expect(trialStore.getKey(k.code)?.lastRole).toBe("technician");
  });

  it("sends a trial user without a role to the role picker", async () => {
    const k = issue("a@x.com");
    trialStore.signIn("a@x.com", k.code);
    sessionStorage.setItem("fixflow_user", JSON.stringify({ name: "a@x.com", trial: { code: k.code, email: "a@x.com" } }));
    window.history.replaceState(null, "", "/admin/dashboard");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "เลือกบทบาทที่จะทดลองใช้" })).toBeInTheDocument();
  });

  it("closes every page when the superadmin pauses or ends the trial", async () => {
    const k = issue("a@x.com");
    trialStore.signIn("a@x.com", k.code);
    const session = { role: "technician", name: "ช่าง", emp_id: "TECH001", trial: { code: k.code, email: "a@x.com" } };
    sessionStorage.setItem("fixflow_user", JSON.stringify(session));

    trialStore.pause(k.code);
    window.history.replaceState(null, "", "/board");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "สิทธิ์ทดลองถูกหยุดชั่วคราว" })).toBeInTheDocument();
    cleanup();

    trialStore.resume(k.code);
    trialStore.endNow(k.code);
    window.history.replaceState(null, "", "/board");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "สิทธิ์ทดลองหมดอายุแล้ว" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /ทดลองใช้ เหลือ/ })).not.toBeInTheDocument();
  });

  it("refuses sign-in with an expired key", async () => {
    const k = issue("a@x.com");
    trialStore.signIn("a@x.com", k.code);
    trialStore.expireNow(k.code);
    await signInAsTrial("a@x.com", k.code);
    expect(screen.getByRole("alert")).toHaveTextContent("หมดอายุแล้ว");
    expect(sessionStorage.getItem("fixflow_user")).toBeNull();
  });
});
