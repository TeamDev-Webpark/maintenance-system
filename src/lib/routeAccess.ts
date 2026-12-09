import type { Role } from "@/lib/demoAccounts";

/** บทบาทที่เปิดแต่ละกลุ่มหน้าได้ (Superadmin เปิดได้ทุกหน้า) */
export const ROUTE_ROLES = {
  anyone: ["pm", "technician", "requester", "admin", "qc", "executive", "superadmin"],
  board: ["technician", "qc", "admin", "superadmin"],
  assessment: ["technician", "admin", "superadmin"],
  admin: ["admin", "executive", "superadmin"],
  pm: ["pm", "admin", "superadmin"],
  qc: ["qc", "admin", "superadmin"],
  executive: ["executive", "superadmin"],
  workOrders: ["admin", "superadmin"],
  superadmin: ["superadmin"],
} satisfies Record<string, Role[]>;
