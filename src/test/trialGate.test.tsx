import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import App from "@/App";

afterEach(() => {
  cleanup();
  sessionStorage.removeItem("fixflow_user");
  window.history.replaceState(null, "", "/");
});

describe("staff login", () => {
  it.each([
    ["admin@fixflow.demo", "/admin/dashboard"],
    ["qc@fixflow.demo", "/qc/dashboard"],
  ])("signs in %s from /admin and opens %s", (email, home) => {
    window.history.replaceState(null, "", "/admin");
    render(<App />);
    expect(screen.getByRole("heading", { name: "เข้าสู่ระบบพนักงาน" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "เลือกวิธีอื่น" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("รหัสทดลองใช้")).not.toBeInTheDocument();
    expect(screen.getByLabelText("อีเมล")).toHaveValue("");
    expect(screen.getByLabelText("รหัสผ่าน")).toHaveValue("");
    expect(screen.getByLabelText("อีเมล")).toHaveAttribute("autocomplete", "off");
    expect(screen.getByLabelText("รหัสผ่าน")).toHaveAttribute("autocomplete", "off");
    expect(screen.queryByText(/บัญชีเดโม/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("อีเมล"), { target: { value: email } });
    fireEvent.change(screen.getByLabelText("รหัสผ่าน"), { target: { value: "demo1234" } });
    fireEvent.click(screen.getByRole("button", { name: "เข้าสู่ระบบ" }));
    expect(window.location.pathname).toBe(home);
    expect(JSON.parse(sessionStorage.getItem("fixflow_user")!).trial).toBeUndefined();
  });

  it("refuses a wrong password", () => {
    window.history.replaceState(null, "", "/admin");
    render(<App />);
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

describe("legacy login links", () => {
  it.each(["/login/card", "/login/card?via=staff", "/login/card?via=trial"])("redirects %s to the staff form", (path) => {
    window.history.replaceState(null, "", path);
    render(<App />);
    expect(window.location.pathname).toBe("/admin");
    expect(window.location.search).toBe("");
    expect(screen.getByRole("heading", { name: "เข้าสู่ระบบพนักงาน" })).toBeInTheDocument();
  });
});

describe("split login page (main)", () => {
  it("offers only trial sign-in even with the old staff query parameter", () => {
    window.history.replaceState(null, "", "/?via=staff");
    render(<App />);
    expect(screen.getByLabelText("รหัสทดลองใช้")).toBeInTheDocument();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("รหัสผ่าน")).not.toBeInTheDocument();
  });
});
