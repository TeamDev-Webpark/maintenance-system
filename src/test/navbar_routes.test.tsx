import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import App from "@/App";
import { MOCK_MACHINES_MASTER, MOCK_SPARE_PARTS_EXTENDED } from "@/lib/mockData";
import { readInventory } from "@/lib/inventoryStorage";

const roleRoutes = [
  { role: "technician", path: "/board", name: "ช่างทดสอบ", id: "TECH001" },
  { role: "requester", path: "/request", name: "ผู้แจ้งทดสอบ", id: "REQ042" },
  { role: "admin", path: "/admin/dashboard", name: "ผู้ดูแลทดสอบ", id: "ADMIN001" },
  { role: "qc", path: "/qc/dashboard", name: "เจ้าหน้าที่ทดสอบ", id: "QC001" },
  { role: "executive", path: "/executive/dashboard", name: "ผู้บริหารทดสอบ", id: "EXEC001" },
  { role: "superadmin", path: "/superadmin/dashboard", name: "Superadmin", id: "SA001" },
];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.removeItem("fixflow_user");
  window.history.replaceState(null, "", "/");
});

describe("shared role navbar", () => {
  it("places the Superadmin budget below both card rows and before the charts", () => {
    window.history.replaceState(null, "", "/superadmin/dashboard");
    sessionStorage.setItem("fixflow_user", JSON.stringify({ role: "superadmin", name: "Superadmin", emp_id: "SA001" }));
    render(<App />);

    const dashboard = within(screen.getByRole("main"));
    const metrics = dashboard.getByRole("region", { name: "ตัวเลขภาพรวม" });
    const alerts = dashboard.getByRole("region", { name: "รายการที่ต้องติดตาม" });
    const budget = dashboard.getByRole("region", { name: "งบประมาณซ่อมบำรุง" });
    const chart = dashboard.getByRole("heading", { name: "การไหลของงาน" });

    expect(metrics.nextElementSibling).toBe(alerts);
    expect(alerts.nextElementSibling).toBe(budget);
    expect(budget.nextElementSibling).toContainElement(chart);
  });

  it("toggles the Superadmin sidebar and each navigation group independently", () => {
    window.history.replaceState(null, "", "/superadmin/dashboard");
    sessionStorage.setItem("fixflow_user", JSON.stringify({ role: "superadmin", name: "Superadmin", emp_id: "SA001" }));
    render(<App />);

    const navigation = within(screen.getByRole("navigation", { name: "เมนู Superadmin" }));
    const group = navigation.getByRole("button", { name: "ภาพรวม & งานซ่อม" });
    fireEvent.click(group);
    expect(group).toHaveAttribute("aria-expanded", "false");
    expect(navigation.getByRole("button", { name: "การจัดการ & อนุมัติ" })).toHaveAttribute("aria-expanded", "true");

    const navbar = within(screen.getByRole("banner", { name: "แถบด้านบน Maintenance Operations" }));
    fireEvent.click(navbar.getByRole("button", { name: "ย่อ Sidebar ให้เหลือเฉพาะไอคอน" }));
    expect(screen.getByRole("complementary")).toHaveAttribute("data-compact", "true");
    fireEvent.click(navbar.getByRole("button", { name: "ขยาย Sidebar" }));
    expect(screen.getByRole("complementary")).toHaveAttribute("data-compact", "false");
    expect(group).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(group);
    expect(group).toHaveAttribute("aria-expanded", "true");
  });

  it.each([
    ["ตั้งค่าระบบ", "ตั้งค่าระบบ", "settings"],
    ["จัดการอะไหล่", "จัดการอะไหล่ & ปรับยอดสต็อก", "spare-parts"],
  ])("opens %s from the Superadmin sidebar", (label, heading, tab) => {
    window.history.replaceState(null, "", "/superadmin/dashboard");
    sessionStorage.setItem("fixflow_user", JSON.stringify({ role: "superadmin" }));
    render(<App />);

    const navigation = within(screen.getByRole("navigation", { name: "เมนู Superadmin" }));
    fireEvent.click(navigation.getByRole("button", { name: new RegExp(label) }));
    expect(window.location.search).toBe(`?tab=${tab}`);
    expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
  });

  it("opens the settings tabs and requires a machine name before adding a machine", () => {
    window.history.replaceState(null, "", "/superadmin/settings");
    sessionStorage.setItem("fixflow_user", JSON.stringify({ role: "superadmin" }));
    render(<App />);
    for (const [button, heading] of [
      ["SLA & แจ้งเตือน", "เวลาตอบสนอง (SLA)"],
      ["งบประมาณ & วงเงิน", "งบประมาณและวงเงิน"],
      ["สำรอง & ส่งออก", "สำรองข้อมูลทั้งระบบ"],
    ]) {
      fireEvent.click(screen.getByRole("tab", { name: button }));
      expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole("tab", { name: /^เครื่องจักร/ }));
    fireEvent.click(screen.getByRole("button", { name: "เพิ่มเครื่องจักร" }));
    const name = screen.getByLabelText("ชื่อเครื่องจักร *");
    expect(name).toBeInvalid();
    fireEvent.change(name, { target: { value: "เครื่องทดสอบ" } });
    expect(name).toBeValid();
    const code = screen.getByLabelText("รหัสเครื่องจักร (Machine Code) *");
    const duplicate = MOCK_MACHINES_MASTER.find((machine) => machine.code)!.code;
    fireEvent.change(code, { target: { value: duplicate.toLowerCase() } });
    fireEvent.click(screen.getAllByRole("button", { name: "เพิ่มเครื่องจักร" }).at(-1)!);
    expect(name).toBeInTheDocument();
    fireEvent.change(code, { target: { value: "AUDIT-MACHINE-01" } });
    fireEvent.click(screen.getAllByRole("button", { name: "เพิ่มเครื่องจักร" }).at(-1)!);
    expect(screen.queryByLabelText("ชื่อเครื่องจักร *")).not.toBeInTheDocument();
    cleanup();
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("ค้นหารหัส, ชื่อเครื่องจักร, สายการผลิต..."), { target: { value: "AUDIT-MACHINE-01" } });
    expect(screen.getByText("เครื่องทดสอบ")).toBeInTheDocument();
  });

  it("rejects an existing spare part code and keeps the form open", () => {
    const notify = vi.spyOn(toast, "error");
    window.history.replaceState(null, "", "/superadmin/spare-parts");
    sessionStorage.setItem("fixflow_user", JSON.stringify({ role: "superadmin" }));
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "เพิ่มอะไหล่ใหม่" }));
    fireEvent.change(screen.getByLabelText("ชื่ออะไหล่ *"), { target: { value: "อะไหล่ทดสอบ" } });
    fireEvent.change(screen.getByLabelText("Part Number / Code *"), { target: { value: MOCK_SPARE_PARTS_EXTENDED[0].part_id } });
    fireEvent.click(screen.getByRole("button", { name: "บันทึกอะไหล่ใหม่" }));
    expect(notify).toHaveBeenCalledWith("กรุณาระบุรหัสอะไหล่ที่ไม่ซ้ำ");
    expect(screen.getByLabelText("ชื่ออะไหล่ *")).toHaveValue("อะไหล่ทดสอบ");
    fireEvent.change(screen.getByLabelText("Part Number / Code *"), { target: { value: "AUDIT-PART-01" } });
    const originalSet = Storage.prototype.setItem;
    const storage = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
      if (key === "fixflow:inventory") throw new DOMException("Storage is full", "QuotaExceededError");
      originalSet.call(this, key, value);
    });
    fireEvent.click(screen.getByRole("button", { name: "บันทึกอะไหล่ใหม่" }));
    expect(notify).toHaveBeenCalledWith("บันทึกข้อมูลอะไหล่ไม่สำเร็จ");
    expect(readInventory().parts.some((part) => part.part_id === "AUDIT-PART-01")).toBe(false);
    expect(screen.getByLabelText("ชื่ออะไหล่ *")).toHaveValue("อะไหล่ทดสอบ");
    storage.mockRestore();
    fireEvent.click(screen.getByRole("button", { name: "บันทึกอะไหล่ใหม่" }));
    expect(readInventory().parts[0]).toMatchObject({ part_id: "AUDIT-PART-01", name: "อะไหล่ทดสอบ" });
    expect(readInventory().transactions[0]).toMatchObject({ part_id: "AUDIT-PART-01", type: "receive" });
    cleanup();
    window.history.replaceState(null, "", "/admin/spare-parts");
    render(<App />);
    expect(screen.getAllByText("อะไหล่ทดสอบ").length).toBeGreaterThan(0);
  });

  it.each(roleRoutes)("opens the $role summary from the profile and signs out", ({ role, path, name, id }) => {
    window.history.replaceState(null, "", path);
    sessionStorage.setItem("fixflow_user", JSON.stringify({ role, name, emp_id: id }));
    render(<App />);

    expect(screen.queryByRole("dialog", { name: "เมนูโปรไฟล์" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "ออกจากระบบ" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: `โปรไฟล์ ${name}` }));
    const panel = within(screen.getByRole("dialog", { name: "เมนูโปรไฟล์" }));
    expect(panel.getByText("สรุปด่วน")).toBeInTheDocument();
    if (role === "superadmin") {
      expect(panel.getByText("เปลี่ยนบทบาท")).toBeInTheDocument();
    } else {
      expect(panel.queryByText("เปลี่ยนบทบาท")).not.toBeInTheDocument();
    }
    expect(panel.getAllByRole("term").length).toBeGreaterThanOrEqual(4);

    fireEvent.click(panel.getByRole("button", { name: "ออกจากระบบ" }));
    expect(sessionStorage.getItem("fixflow_user")).toBeNull();
    expect(window.location.pathname).toBe("/");
  });

  it("lets Superadmin preview a role and restore the original session", async () => {
    const superadmin = { role: "superadmin", name: "System Superadmin", emp_id: "SA001" };
    window.history.replaceState(null, "", "/superadmin/dashboard");
    sessionStorage.setItem("fixflow_user", JSON.stringify(superadmin));
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "โปรไฟล์ Superadmin" }));
    const profile = within(screen.getByRole("dialog", { name: "เมนูโปรไฟล์" }));
    fireEvent.click(profile.getByText("เปลี่ยนบทบาท"));
    expect(profile.getByRole("button", { name: "เจ้าหน้าที่ QC" })).toBeInTheDocument();
    fireEvent.click(profile.getByRole("button", { name: "ผู้วางแผน PM" }));
    expect(window.location.pathname).toBe("/pm/dashboard");
    expect(JSON.parse(sessionStorage.getItem("fixflow_user")!)).toMatchObject({
      role: "pm",
      emp_id: "PM001",
    });

    fireEvent.click(await screen.findByRole("button", { name: "โปรไฟล์ ผู้วางแผน PM" }));
    fireEvent.click(screen.getByRole("button", { name: "กลับเป็น Superadmin" }));
    expect(window.location.pathname).toBe("/superadmin/dashboard");
    expect(JSON.parse(sessionStorage.getItem("fixflow_user")!)).toEqual(superadmin);
  });

  it.each(roleRoutes)("shows Webpark and the $role profile on $path", ({ role, path, name, id }) => {
    window.history.replaceState(null, "", path);
    sessionStorage.setItem("fixflow_user", JSON.stringify({ role, name, emp_id: id }));
    render(<App />);

    const navbar = within(screen.getByRole("banner", { name: "แถบด้านบน Maintenance Operations" }));
    expect(navbar.getByRole("img", { name: "Webpark" })).toHaveAttribute("src", "/webpark-vertical.png");
    expect(navbar.getByText(name)).toBeInTheDocument();
    expect(navbar.getByText(new RegExp(id))).toBeInTheDocument();
  });
});
