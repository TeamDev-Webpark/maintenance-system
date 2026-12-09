import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import App from "@/App";
import { SIGN_IN_LIMIT_KEY } from "@/lib/signInLimiter";
import { TRIAL_STORAGE_KEY, calculateTrialExpiration, keyStatus, trialStore } from "@/lib/trialStore";

// ทดสอบทั้งเส้นทางผ่านหน้าจอจริง: Superadmin ออกรหัส → ผู้ทดลองเข้า → เลือกบทบาท
// → Superadmin หยุด/เปิดต่อ/ขยาย/หมดอายุ/ต่ออายุ → สิ้นสุด → ลบ

const EMAIL = "buyer@acme.co.th";

const asSuperadmin = (tab = "trial-keys") => {
  sessionStorage.setItem("fixflow_user", JSON.stringify({ role: "superadmin", name: "System Superadmin", emp_id: "SA001" }));
  window.history.replaceState(null, "", `/superadmin/dashboard?tab=${tab}`);
  render(<App />);
};

const signOut = () => {
  cleanup();
  sessionStorage.removeItem("fixflow_user");
  window.history.replaceState(null, "", "/");
};

const trialSignIn = (email: string, code: string) => {
  render(<App />);
  fireEvent.change(screen.getByLabelText("อีเมลที่ลงทะเบียนไว้"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("รหัสทดลองใช้"), { target: { value: code } });
  fireEvent.click(screen.getByRole("button", { name: /เริ่มทดลองใช้/ }));
};

const openDetail = async (code: string) => {
  const row = (await screen.findByText(code)).closest("tr")!;
  fireEvent.click(within(row).getByRole("button", { name: /ดู/ }));
  return screen.findByRole("dialog");
};

afterEach(() => {
  signOut();
  localStorage.removeItem(TRIAL_STORAGE_KEY);
  localStorage.removeItem(SIGN_IN_LIMIT_KEY);
});

// ทดสอบผ่านทั้งแอป ใช้เวลานานกว่าค่าเริ่มต้น 5 วินาทีเมื่อรันพร้อมไฟล์อื่น
describe("trial key journey (end to end through the UI)", { timeout: 30_000 }, () => {
  it("issues, uses, manages, renews, ends and deletes a key", async () => {
    // ── 1. Superadmin สร้างรหัส ──────────────────────────────────────────
    asSuperadmin();
    fireEvent.click(await screen.findByRole("button", { name: /สร้างรหัส/ }));
    let dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/อีเมลผู้ทดลอง/), { target: { value: "not-an-email" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /สร้างรหัส/ }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("รูปแบบอีเมลไม่ถูกต้อง");

    fireEvent.change(within(dialog).getByLabelText(/อีเมลผู้ทดลอง/), { target: { value: ` ${EMAIL.toUpperCase()} ` } });
    fireEvent.change(within(dialog).getByLabelText("บริษัท / องค์กร"), { target: { value: "ACME" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /สร้างรหัส/ }));
    expect(await within(dialog).findByText("สร้างรหัสแล้ว")).toBeInTheDocument();
    const code = trialStore.getState().keys[0].code;
    expect(within(dialog).getByText(code)).toBeInTheDocument();
    expect(trialStore.getKey(code)?.email).toBe(EMAIL); // เก็บเป็นตัวพิมพ์เล็ก ตัดช่องว่าง
    expect(keyStatus(trialStore.getKey(code), Date.now())).toBe("pending");

    // อีเมลเดียวกันออกรหัสซ้ำไม่ได้ขณะรหัสเดิมยังใช้ได้
    fireEvent.keyDown(dialog, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: /สร้างรหัส/ }));
    dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/อีเมลผู้ทดลอง/), { target: { value: EMAIL } });
    fireEvent.click(within(dialog).getByRole("button", { name: /สร้างรหัส/ }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("อีเมลนี้มีรหัสที่ยังใช้งานได้อยู่แล้ว");
    signOut();

    // ── 2. ผู้ทดลองเข้า: อีเมลผิด → ถูก, เริ่มนับเวลาตอนเข้าครั้งแรก ───────────
    trialSignIn("other@acme.co.th", code);
    expect(screen.getByRole("alert")).toHaveTextContent("อีเมลหรือรหัสทดลองใช้ไม่ถูกต้อง");
    signOut();

    const before = Date.now();
    trialSignIn(EMAIL, code.toLowerCase());
    expect(window.location.pathname).toBe("/trial/roles");
    const activated = trialStore.getKey(code)!;
    expect(new Date(activated.activatedAt!).getTime()).toBeGreaterThanOrEqual(before);
    expect(activated.expiresAt).toBe(calculateTrialExpiration(new Date(activated.activatedAt!)).toISOString());

    // ── 3. เลือกบทบาท → ใช้งาน + แถบนับถอยหลัง; บทบาทอื่นเข้าหน้าที่ไม่มีสิทธิ์ไม่ได้ ──
    expect(await screen.findByText(/เหลือ 7 วันทำการ/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "ทดลองใช้ในบทบาท ช่างซ่อมบำรุง" }));
    expect(window.location.pathname).toBe("/board");
    // ไม่มีแถบบนสุดแล้ว: เวลาที่เหลือเป็นป้ายบนปุ่มโปรไฟล์ เปิดเมนูดูวันหมดอายุและเปลี่ยนบทบาทได้
    expect(screen.queryByRole("status", { name: /สิทธิ์ทดลองใช้/ })).not.toBeInTheDocument();
    const profileButton = await screen.findByRole("button", { name: /ทดลองใช้ เหลือ 7 วันทำการ/ });
    expect(profileButton).toHaveTextContent("7 วันทำการ");
    cleanup();

    window.history.replaceState(null, "", "/superadmin/dashboard");
    render(<App />);
    expect(screen.getByRole("heading", { name: "ไม่มีสิทธิ์เข้าถึง" })).toBeInTheDocument();
    cleanup();

    window.history.replaceState(null, "", "/board");
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /ทดลองใช้ เหลือ 7 วันทำการ/ }));
    const menu = await screen.findByRole("dialog", { name: "เมนูโปรไฟล์" });
    expect(within(menu).getByText(EMAIL, { exact: false })).toBeInTheDocument();
    const switchRole = within(menu).getByRole("button", { name: "เปลี่ยนบทบาท" });
    expect(switchRole.nextElementSibling).toBe(within(menu).getByRole("button", { name: "ออกจากระบบ" }));
    fireEvent.click(switchRole);
    expect(window.location.pathname).toBe("/trial/roles");
    fireEvent.click(await screen.findByRole("button", { name: "ทดลองใช้ในบทบาท ผู้ดูแลระบบ" }));
    expect(window.location.pathname).toBe("/admin/dashboard");
    signOut();

    // ── 4. Superadmin เห็นการใช้งาน แล้วหยุดชั่วคราว ─────────────────────────
    asSuperadmin();
    const row = (await screen.findByText(code)).closest("tr")!;
    expect(within(row).getByText("กำลังทดลอง")).toBeInTheDocument();
    expect(within(row).getByText(/ช่างซ่อมบำรุง · ผู้ดูแลระบบ|ผู้ดูแลระบบ · ช่างซ่อมบำรุง/)).toBeInTheDocument();
    const expiresBeforePause = new Date(trialStore.getKey(code)!.expiresAt!).getTime();
    let sheet = await openDetail(code);
    expect(within(sheet).getByText("1 ครั้ง")).toBeInTheDocument(); // เข้าใช้ทั้งหมด (ครั้งที่กรอกอีเมลผิดไม่นับ)
    fireEvent.click(within(sheet).getByRole("button", { name: /หยุดชั่วคราว/ }));
    expect(keyStatus(trialStore.getKey(code), Date.now())).toBe("paused");
    signOut();

    // ผู้ทดลองเข้าไม่ได้ระหว่างหยุด
    trialSignIn(EMAIL, code);
    expect(screen.getByRole("alert")).toHaveTextContent("สิทธิ์ทดลองใช้ถูกหยุดไว้ชั่วคราว");
    signOut();

    // ── 5. เปิดต่อ (เวลาที่เหลือไม่หาย) แล้วขยาย +3 วันทำการ ─────────────────
    asSuperadmin();
    fireEvent.click(within((await screen.findByText(code)).closest("tr")!).getByRole("button", { name: /เปิดต่อ/ }));
    const resumed = trialStore.getKey(code)!;
    expect(keyStatus(resumed, Date.now())).toBe("active");
    expect(Math.abs(new Date(resumed.expiresAt!).getTime() - expiresBeforePause)).toBeLessThan(5_000);

    sheet = await openDetail(code);
    fireEvent.click(within(sheet).getByRole("button", { name: /ขยาย \+3 วันทำการ/ }));
    expect(trialStore.getKey(code)!.expiresAt).toBe(calculateTrialExpiration(new Date(resumed.expiresAt!), 3).toISOString());

    // ── 6. เครื่องมือเดโม: หมดอายุทันที ─────────────────────────────────────
    fireEvent.click(within(sheet).getByRole("button", { name: /หมดอายุทันที/ }));
    expect(keyStatus(trialStore.getKey(code), Date.now())).toBe("expired");
    signOut();

    trialSignIn(EMAIL, code);
    expect(screen.getByRole("alert")).toHaveTextContent("สิทธิ์ทดลองใช้หมดอายุแล้ว");
    signOut();

    // ── 7. ต่ออายุจากแถว → ผู้ทดลองเข้าได้อีก ───────────────────────────────
    asSuperadmin();
    fireEvent.click(within((await screen.findByText(code)).closest("tr")!).getByRole("button", { name: /ต่ออายุ/ }));
    expect(keyStatus(trialStore.getKey(code), Date.now())).toBe("active");
    signOut();

    trialSignIn(EMAIL, code);
    expect(window.location.pathname).toBe("/trial/roles");
    signOut();

    // ── 8. สิ้นสุดทันที (ยืนยัน) → ลบรหัส (ยืนยัน) → รหัสใช้ไม่ได้อีก ─────────
    asSuperadmin();
    sheet = await openDetail(code);
    fireEvent.click(within(sheet).getByRole("button", { name: /สิ้นสุดทันที/ }));
    let confirm = await screen.findByRole("alertdialog");
    fireEvent.click(within(confirm).getByRole("button", { name: "สิ้นสุดการทดลอง" }));
    expect(keyStatus(trialStore.getKey(code), Date.now())).toBe("expired");
    fireEvent.keyDown(await screen.findByRole("dialog"), { key: "Escape" });

    // สถานะในตารางต้องเปลี่ยนทันที ไม่ต้องรอรอบอัปเดตนาทีถัดไป
    const endedRow = screen.getByText(code).closest("tr")!;
    expect(within(endedRow).getByText("หมดอายุ")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: `ลบรหัส ${code}` }));
    confirm = await screen.findByRole("alertdialog");
    fireEvent.click(within(confirm).getByRole("button", { name: "ลบรหัส" }));
    expect(trialStore.getKey(code)).toBeUndefined();
    signOut();

    trialSignIn(EMAIL, code);
    expect(screen.getByRole("alert")).toHaveTextContent("อีเมลหรือรหัสทดลองใช้ไม่ถูกต้อง");
  });
});
