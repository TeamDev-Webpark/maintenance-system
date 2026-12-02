import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import App from "@/App";
import { TRIAL_STORAGE_KEY, trialStore } from "@/lib/trialStore";

afterEach(() => {
  cleanup();
  localStorage.removeItem(TRIAL_STORAGE_KEY);
  window.history.replaceState(null, "", "/");
});

const openTab = () => {
  window.history.replaceState(null, "", "/superadmin/dashboard?tab=trial-keys");
  render(<App />);
};

describe("trial keys table", () => {
  it("pages through many keys and searches by code", async () => {
    const codes: string[] = [];
    for (let i = 0; i < 12; i++) {
      const k = trialStore.generateKey(i % 2 ? "org-a" : "org-b");
      if ("error" in k) throw new Error("generate failed");
      codes.push(k.code);
    }
    openTab();
    expect(await screen.findByText("แสดง 10 จากทั้งหมด 12 คีย์")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "หน้าถัดไป" }));
    expect(screen.getByText("แสดง 2 จากทั้งหมด 12 คีย์")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("ค้นหารหัสคีย์"), { target: { value: codes[3].slice(3, 7).toLowerCase() } });
    expect(screen.getByText(codes[3])).toBeInTheDocument();
  });

  it("clears revoked keys after confirmation and keeps pending ones", async () => {
    const keep = trialStore.generateKey("org-a");
    const drop = trialStore.generateKey("org-a");
    if ("error" in keep || "error" in drop) throw new Error("generate failed");
    trialStore.revokeKey(drop.code);
    openTab();

    expect(screen.queryByRole("button", { name: `ลบคีย์ ${keep.code}` })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: /ล้างคีย์ที่ยกเลิกแล้ว/ }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "ลบคีย์" }));

    expect(screen.queryByText(drop.code)).not.toBeInTheDocument();
    expect(screen.getByText(keep.code)).toBeInTheDocument();
  });
});
