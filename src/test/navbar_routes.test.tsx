import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import App from "@/App";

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
    fireEvent.click(profile.getByRole("button", { name: "ช่างซ่อมบำรุง" }));
    expect(window.location.pathname).toBe("/board");
    expect(JSON.parse(sessionStorage.getItem("fixflow_user")!)).toMatchObject({
      role: "technician",
      emp_id: "TECH001",
    });

    fireEvent.click(await screen.findByRole("button", { name: "โปรไฟล์ สมศักดิ์ ช่างไฟ" }));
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
