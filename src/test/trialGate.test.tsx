import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import App from "@/App";
import { TRIAL_STORAGE_KEY, trialStore } from "@/lib/trialStore";

const login = (user: Record<string, string>) => sessionStorage.setItem("fixflow_user", JSON.stringify(user));
const ADMIN_B = { role: "admin", orgId: "org-b", name: "ผู้ดูแล B", emp_id: "ADMIN001-B" };
const TECH_B = { role: "technician", orgId: "org-b", name: "ช่าง B", emp_id: "TECH001-B" };

afterEach(() => {
  cleanup();
  sessionStorage.removeItem("fixflow_user");
  localStorage.removeItem(TRIAL_STORAGE_KEY);
  window.history.replaceState(null, "", "/");
});

describe("trial gate", () => {
  it("sends an org admin without a trial to the key page when opening an inner URL", async () => {
    login(ADMIN_B);
    window.history.replaceState(null, "", "/admin/dashboard");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "เปิดสิทธิ์ทดลองใช้" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/activate");
  });

  it("also sends an org executive to the key page", async () => {
    login({ role: "executive", orgId: "org-a", name: "ผู้บริหาร", emp_id: "EXEC001" });
    window.history.replaceState(null, "", "/executive/dashboard");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "เปิดสิทธิ์ทดลองใช้" })).toBeInTheDocument();
  });

  it("tells members to contact their org admin", async () => {
    login(TECH_B);
    window.history.replaceState(null, "", "/board");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "ยังไม่ได้เปิดสิทธิ์ทดลองใช้" })).toBeInTheDocument();
    expect(screen.getByText(/กรุณาติดต่อผู้ดูแลระบบหรือผู้บริหารขององค์กร/)).toBeInTheDocument();
  });

  it("rejects another org's key, then activates with the right one", async () => {
    const a = trialStore.generateKey("org-a");
    const b = trialStore.generateKey("org-b");
    if ("error" in a || "error" in b) throw new Error("generate failed");
    login(ADMIN_B);
    window.history.replaceState(null, "", "/activate");
    render(<App />);

    const input = await screen.findByLabelText("คีย์ทดลองใช้");
    fireEvent.change(input, { target: { value: a.code } });
    fireEvent.click(screen.getByRole("button", { name: /เปิดสิทธิ์/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("คีย์นี้ออกให้องค์กรอื่น");

    fireEvent.change(input, { target: { value: b.code } });
    fireEvent.click(screen.getByRole("button", { name: /เปิดสิทธิ์/ }));
    expect(trialStore.getOrgTrial("org-b")).toBeDefined();
    expect(window.location.pathname).toBe("/admin/dashboard");
  });

  it("shows the same countdown to every role", async () => {
    const b = trialStore.generateKey("org-b");
    if ("error" in b) throw new Error("generate failed");
    trialStore.activate("org-b", b.code, "ADMIN001-B");

    login(TECH_B);
    window.history.replaceState(null, "", "/board");
    render(<App />);
    const techChip = (await screen.findByLabelText(/^สิทธิ์ทดลองใช้ เหลือ/)).getAttribute("aria-label");
    cleanup();

    login(ADMIN_B);
    window.history.replaceState(null, "", "/admin/dashboard");
    render(<App />);
    expect((await screen.findByLabelText(/^สิทธิ์ทดลองใช้ เหลือ/)).getAttribute("aria-label")).toBe(techChip);
  });

  it("closes every page after expiry, and lets the org admin renew with a new key", async () => {
    const first = trialStore.generateKey("org-b");
    if ("error" in first) throw new Error("generate failed");
    trialStore.activate("org-b", first.code, "ADMIN001-B");
    trialStore.expireNow("org-b");

    login(TECH_B);
    window.history.replaceState(null, "", "/board");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "สิทธิ์ทดลองหมดอายุแล้ว" })).toBeInTheDocument();
    expect(screen.queryByLabelText(/^สิทธิ์ทดลองใช้ เหลือ/)).not.toBeInTheDocument();
    cleanup();

    const renewal = trialStore.generateKey("org-b");
    if ("error" in renewal) throw new Error("renewal key not issued");

    login(ADMIN_B);
    window.history.replaceState(null, "", "/admin/dashboard");
    render(<App />);
    expect(await screen.findByText(/ทุกคนในองค์กรเข้าระบบไม่ได้จนกว่าจะกรอกคีย์ใหม่/)).toBeInTheDocument();
    expect(window.location.pathname).toBe("/activate");

    fireEvent.change(screen.getByLabelText("คีย์ทดลองใช้"), { target: { value: renewal.code } });
    fireEvent.click(screen.getByRole("button", { name: /เปิดสิทธิ์/ }));
    expect(window.location.pathname).toBe("/admin/dashboard");
  });

  it("refuses login for members of an expired org", async () => {
    const b = trialStore.generateKey("org-b");
    if ("error" in b) throw new Error("generate failed");
    trialStore.activate("org-b", b.code, "ADMIN001-B");
    trialStore.expireNow("org-b");

    render(<App />);
    fireEvent.change(screen.getByLabelText("รหัสพนักงาน / ชื่อผู้ใช้"), { target: { value: "somsak.b" } });
    fireEvent.click(screen.getByRole("button", { name: "เข้าสู่ระบบ" }));
    expect(sessionStorage.getItem("fixflow_user")).toBeNull();
    expect(window.location.pathname).toBe("/");
  });
});
