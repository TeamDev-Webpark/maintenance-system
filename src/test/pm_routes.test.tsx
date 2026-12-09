import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import App from "@/App";
import { machines } from "@/features/maintenance/data";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
  window.history.replaceState({}, "", "/");
});

describe("PM workflow in FixFlow", () => {
  it("shows 20 machine rows per page and searches the full register", () => {
    sessionStorage.setItem("fixflow_user", JSON.stringify({ role: "pm" }));
    window.history.replaceState({}, "", "/pm/machines");
    render(<App />);

    const rows = () => within(screen.getByRole("table", { name: "ทะเบียนเครื่องจักร" })).getAllByRole("row");
    expect(rows()).toHaveLength(21);
    fireEvent.click(screen.getByRole("button", { name: "หน้าถัดไป" }));
    expect(rows()[1]).toHaveTextContent(machines[20].name);

    const search = screen.getByRole("searchbox", { name: "ค้นหารหัส ชื่อ หรือสถานที่" });
    fireEvent.change(search, { target: { value: machines[0].code || machines[0].name } });
    expect(rows()[1]).toHaveTextContent(machines[0].name);
    fireEvent.change(search, { target: { value: "" } });
    expect(rows()[1]).toHaveTextContent(machines[0].name);
  });

  it("signs in as PM, reschedules an imported task, and restores it after reload", () => {
    window.history.replaceState({}, "", "/admin");
    const app = render(<App />);
    fireEvent.change(screen.getByLabelText("อีเมล"), { target: { value: "pm@fixflow.demo" } });
    fireEvent.change(screen.getByLabelText("รหัสผ่าน"), { target: { value: "demo1234" } });
    fireEvent.click(screen.getByRole("button", { name: "เข้าสู่ระบบ" }));
    expect(window.location.pathname).toBe("/pm/dashboard");

    const pickTask = () => {
      fireEvent.click(screen.getByRole("button", { name: /^มกราคม/ }));
      fireEvent.change(screen.getByRole("searchbox", { name: "ค้นหารหัส ชื่อเครื่อง หรือผู้รับผิดชอบ" }), {
        target: { value: "A-1001" },
      });
      fireEvent.click(screen.getAllByRole("button", { name: "เปิดงาน PM A-1001" })[0]);
    };

    pickTask();
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("วันนัด PM"), { target: { value: "2026-01-14" } });
    const assignee = dialog.getByLabelText<HTMLSelectElement>("ผู้รับผิดชอบ");
    const assigned = assignee.options[1];
    fireEvent.change(assignee, { target: { value: assigned.value } });
    fireEvent.click(dialog.getByRole("button", { name: "บันทึกแผน PM" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    app.unmount();
    render(<App />);
    pickTask();
    expect(screen.getByLabelText("วันนัด PM")).toHaveValue("2026-01-14");
    expect(screen.getByLabelText("ผู้รับผิดชอบ")).toHaveValue(assigned.value);
  });

  it("opens the imported AIR JET FILTER form from the existing Admin route", () => {
    sessionStorage.setItem("fixflow_user", JSON.stringify({ role: "admin" }));
    window.history.replaceState({}, "", "/admin/checksheet");
    render(<App />);
    expect(screen.getByRole("heading", { name: "บันทึก AIR JET FILTER" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "เพิ่มบันทึก" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getAllByRole("combobox", { name: /^ผลตรวจรอบ/ })).toHaveLength(12);
    expect(dialog.getByText(/20 mbar/)).toBeInTheDocument();
  });

  it("opens the PM menu drawer and closes it when a destination is selected", () => {
    sessionStorage.setItem("fixflow_user", JSON.stringify({ role: "pm" }));
    window.history.replaceState({}, "", "/pm/dashboard");
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "เปิดเมนูวางแผน PM" }));
    const menu = within(screen.getByRole("dialog", { name: "เมนูวางแผน PM" }));
    expect(menu.getByRole("link", { name: "แผนบำรุงรักษา" })).toHaveAttribute("aria-current", "page");
    fireEvent.click(menu.getByRole("link", { name: "ทะเบียนเครื่องจักร" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "ทะเบียนเครื่องจักร" })).toBeInTheDocument();
    const sidebar = within(screen.getByRole("complementary"));
    expect(sidebar.getByRole("link", { name: "ทะเบียนเครื่องจักร" })).toHaveAttribute("aria-current", "page");
  });
});
