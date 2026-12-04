import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import App from "@/App";
import { TRIAL_STORAGE_KEY, trialStore } from "@/lib/trialStore";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.removeItem(TRIAL_STORAGE_KEY);
});

// ทดสอบผ่านทั้งแอป ใช้เวลานานกว่าค่าเริ่มต้น 5 วินาทีเมื่อรันพร้อมไฟล์อื่น
describe("trial key demo tools", { timeout: 20_000 }, () => {
  it("shows the demo notice, seeds sample keys and resets after confirming", async () => {
    sessionStorage.setItem("fixflow_user", JSON.stringify({ role: "superadmin", name: "System Superadmin", emp_id: "SA001" }));
    window.history.replaceState(null, "", "/superadmin/dashboard?tab=trial-keys");
    render(<App />);

    const note = await screen.findByRole("note", { name: "โหมดเดโม" });
    expect(note).toHaveTextContent("รหัสเก็บไว้ในเบราว์เซอร์นี้เท่านั้น");
    expect(within(note).getByRole("button", { name: /รีเซ็ตเดโม/ })).toBeDisabled();

    fireEvent.click(within(note).getByRole("button", { name: /สร้างข้อมูลตัวอย่าง/ }));
    expect(await screen.findByText("nok@siamfood.co.th")).toBeInTheDocument();
    expect(trialStore.getState().keys).toHaveLength(6);
    // รหัสที่รอใช้มีปุ่มคัดลอกข้อความเชิญในแถว
    const pending = trialStore.getState().keys.find((k) => k.email === "nok@siamfood.co.th")!;
    expect(screen.getByRole("button", { name: `คัดลอกข้อความเชิญ ${pending.code}` })).toBeInTheDocument();

    fireEvent.click(within(note).getByRole("button", { name: /รีเซ็ตเดโม/ }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("ลบรหัสทั้งหมด 6 รายการ");
    fireEvent.click(within(confirm).getByRole("button", { name: "รีเซ็ตเดโม" }));
    expect(trialStore.getState().keys).toEqual([]);
    expect(await screen.findByText(/ยังไม่มีรหัสทดลองใช้/)).toBeInTheDocument();
  });

  it("tells trial users on the login page that keys only work in this browser", () => {
    window.history.replaceState(null, "", "/");
    render(<App />);
    expect(screen.getByText(/ใช้รหัสได้เฉพาะในเบราว์เซอร์ที่ออกรหัสเท่านั้น/)).toBeInTheDocument();
  });
});
