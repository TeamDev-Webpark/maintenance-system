import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import App from "@/App";
import { TRIAL_STORAGE_KEY, keyStatus, trialStore } from "@/lib/trialStore";

afterEach(() => {
  cleanup();
  sessionStorage.removeItem("fixflow_user");
  localStorage.removeItem(TRIAL_STORAGE_KEY);
  window.history.replaceState(null, "", "/");
});

const openTab = () => {
  window.history.replaceState(null, "", "/superadmin/dashboard?tab=trial-keys");
  sessionStorage.setItem("fixflow_user", JSON.stringify({ role: "superadmin", name: "Superadmin", emp_id: "SA001" }));
  render(<App />);
};

const issue = (email: string) => {
  const k = trialStore.generateKey({ email });
  if ("error" in k) throw new Error(k.error);
  return k;
};

describe("trial keys page", () => {
  it("pages through many keys and searches by email or code", async () => {
    const codes = Array.from({ length: 22 }, (_, i) => issue(`user${i}@corp.com`).code);
    openTab();
    expect(await screen.findByText("แสดง 1–20 จากทั้งหมด 22 รหัส")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "หน้าถัดไป" }));
    expect(screen.getByText("แสดง 21–22 จากทั้งหมด 22 รหัส")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("ค้นหารหัสทดลองใช้"), { target: { value: "user3@" } });
    expect(screen.getByText(codes[3])).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("ค้นหารหัสทดลองใช้"), { target: { value: codes[5].slice(3, 7).toLowerCase() } });
    expect(screen.getByText("user5@corp.com")).toBeInTheDocument();
  });

  it("creates a key bound to an email", async () => {
    openTab();
    fireEvent.click(await screen.findByRole("button", { name: /สร้างรหัส/ }));
    fireEvent.change(screen.getByLabelText("อีเมลผู้ทดลอง *"), { target: { value: "buyer@acme.co.th" } });
    fireEvent.change(screen.getByLabelText("บริษัท / องค์กร"), { target: { value: "ACME" } });
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /สร้างรหัส/ }));
    expect(await screen.findByRole("heading", { name: "สร้างรหัสแล้ว" })).toBeInTheDocument();
    const key = trialStore.getState().keys[0];
    expect(key).toMatchObject({ email: "buyer@acme.co.th", company: "ACME" });
    expect(within(screen.getByRole("dialog")).getByText(key.code)).toBeInTheDocument();
  });

  it("revokes a pending key after confirmation, then clears it", async () => {
    const keep = issue("keep@x.com");
    const drop = issue("drop@x.com");
    openTab();

    fireEvent.click(await screen.findByRole("button", { name: `ยกเลิกรหัส ${drop.code}` }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "ยกเลิกรหัส" }));
    expect(keyStatus(trialStore.getKey(drop.code), Date.now())).toBe("revoked");

    fireEvent.click(screen.getByRole("button", { name: /ล้างรหัสที่หมดอายุ\/ยกเลิก/ }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "ลบรหัส" }));
    expect(screen.queryByText(drop.code)).not.toBeInTheDocument();
    expect(screen.getByText(keep.code)).toBeInTheDocument();
  });

  it("resumes a paused trial from the row", async () => {
    const k = issue("a@x.com");
    trialStore.signIn("a@x.com", k.code);
    trialStore.pause(k.code);
    openTab();
    fireEvent.click(await screen.findByRole("button", { name: /เปิดต่อ/ }));
    expect(keyStatus(trialStore.getKey(k.code), Date.now())).toBe("active");
  });
});
