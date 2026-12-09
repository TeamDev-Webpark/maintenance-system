import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import App from "@/App";
import { ApprovalsSection } from "@/components/superadmin/ApprovalsSection";
import AssignWorkModal from "@/components/superadmin/AssignWorkModal";
import { requestStore } from "@/lib/requestStore";

vi.mock("@/lib/mockData", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/mockData")>();
  const order = original.MOCK_PURCHASE_ORDERS.find((item) => item.status === "pending")!;
  const request = original.MOCK_USER_APPROVAL_REQUESTS.find((item) => item.status === "pending")!;
  return {
    ...original,
    MOCK_PURCHASE_ORDERS: [{ ...order, po_id: "PO-FIRST" }, { ...order, po_id: "PO-SECOND" }],
    MOCK_USER_APPROVAL_REQUESTS: [{ ...request, approval_id: "USER-FIRST" }, { ...request, approval_id: "USER-SECOND" }],
  };
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  window.history.replaceState({}, "", "/");
});

it.each([
  ["PO", "อนุมัติ"],
  ["PO", "ปฏิเสธ"],
  ["USER", "อนุมัติ & ผูกสิทธิ์"],
  ["USER", "ปฏิเสธ"],
])("changes only the selected %s row when clicking %s", (kind, action) => {
  render(<ApprovalsSection />);
  if (kind === "USER") fireEvent.click(screen.getByRole("button", { name: /คำขอสิทธิ์ผู้ใช้งาน/ }));
  const table = within(screen.getByRole("table"));
  const first = table.getByText(`${kind}-FIRST`).closest("tr")!;
  fireEvent.click(within(first).getByRole("button", { name: action }));
  expect(table.queryByText(`${kind}-FIRST`)).not.toBeInTheDocument();
  const second = table.getByText(`${kind}-SECOND`).closest("tr")!;
  expect(within(second).getByRole("button", { name: action })).toBeInTheDocument();
});

it("shows the missing assessment page without showing or changing another request", () => {
  const original = requestStore.getAll();
  sessionStorage.setItem("fixflow_user", JSON.stringify({ role: "technician" }));
  window.history.replaceState({}, "", "/assessment/missing-test-request");
  render(<App />);

  expect(screen.getByText("ไม่พบรายการแจ้งซ่อม")).toBeInTheDocument();
  expect(screen.queryByText(original[0].request_id)).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "รออะไหล่" })).not.toBeInTheDocument();
  expect(requestStore.getAll()).toBe(original);
});

it("opens the requested assessment when the ID exists", () => {
  const request = requestStore.getAll()[1];
  sessionStorage.setItem("fixflow_user", JSON.stringify({ role: "technician" }));
  window.history.replaceState({}, "", `/assessment/${request.request_id}`);
  render(<App />);

  expect(screen.getByRole("heading", { name: "ประเมินหน้างานและบันทึกผล" })).toBeInTheDocument();
  expect(within(screen.getByRole("banner", { name: "แถบด้านบน Maintenance Operations" })).getByText(request.request_id)).toBeInTheDocument();
});

it("saves the selected assessment values separately from the repair status", async () => {
  const request = requestStore.getAll()[1];
  sessionStorage.setItem("fixflow_user", JSON.stringify({ role: "technician" }));
  window.history.replaceState({}, "", `/assessment/${request.request_id}`);
  render(<App />);

  const section = (name: string) => within(screen.getAllByRole("heading", { name }).at(-1)!.closest("header")!.parentElement!);
  fireEvent.click(section("วันเข้าประเมิน / ระดับความสำคัญ").getByRole("button", { name: "Hot" }));
  const fields = section("ผลการประเมินหน้างาน");
  fireEvent.click(fields.getByRole("button", { name: "รออะไหล่" }));
  fireEvent.click(fields.getByRole("button", { name: "กระทบบางส่วน" }));
  fireEvent.click(fields.getByRole("button", { name: "ใช้งานได้ (ชั่วคราว)" }));
  fireEvent.change(fields.getByPlaceholderText("สรุปผลการตรวจสอบ สาเหตุหลัก และข้อเสนอแนะ"), { target: { value: "รอซีลทดแทน" } });
  fireEvent.click(screen.getByRole("button", { name: "บันทึกผลประเมิน" }));

  expect(requestStore.getAll().find((item) => item.request_id === request.request_id)).toMatchObject({
    status: "waiting",
    assessment_report: {
      priority_level: "hot", work_status: "waiting-parts", impact_while_waiting: "partial-impact",
      machine_status_while_waiting: "temporary-operable", result_text: "รอซีลทดแทน",
    },
  });
  await waitFor(() => expect(window.location.pathname).toBe("/board"));
});

it("recommends a hydraulic technician for the registered pneumatic-hydraulic category", () => {
  const request = { ...requestStore.getAll()[0], category: "pneumatic-hydraulic" as const, issue_summary: "ตรวจเครื่อง" };
  render(<AssignWorkModal isOpen request={request} onClose={vi.fn()} onConfirm={vi.fn()} />);
  const technician = screen.getByText("(TECH012)").parentElement!;
  expect(within(technician).getByText("ตรงสายงาน")).toBeInTheDocument();
});
