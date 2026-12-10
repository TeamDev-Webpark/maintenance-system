import type { AuditAction, AuditLogEntry } from "./mockData";
import { trialApi } from "./trialApi";

type WorkEvent = { id: string; actor: string; event_type: string; changes: { from?: string; to?: string } | null; created_at: string; request_id: string; name: string };
type KeyEvent = { id: string; actor: string; event_type: string; created_at: string; name: string };

const WORK_TEXT: Record<string, string> = { created: "สร้างใบแจ้งซ่อม", assigned: "มอบหมายช่าง", status_changed: "เปลี่ยนสถานะ", edited: "แก้ไขใบงาน" };
const KEY_TEXT: Record<string, string> = {
  issued: "ออกรหัสทดลองใช้", activated: "เริ่มใช้รหัส", signed_in: "เข้าสู่ระบบ", transferred: "ย้ายการใช้งานไปเครื่องอื่น",
  signed_out: "ออกจากระบบ", paused: "พักสิทธิ์", resumed: "เปิดสิทธิ์อีกครั้ง", renewed: "ปรับวันหมดอายุ", revoked: "ยกเลิกรหัส",
};
const LOGIN_EVENTS = ["activated", "signed_in", "transferred", "signed_out"];

/** Audit trail the database already keeps: repair order history and trial key history. */
export async function loadDatabaseAudit(): Promise<AuditLogEntry[]> {
  const { work, keys } = await trialApi<{ work: WorkEvent[]; keys: KeyEvent[] }>("admin/audit");
  const base = { user_role: "-" as const, ip_address: "-" };
  return [
    ...work.map((row): AuditLogEntry => ({
      ...base, id: `WO-${row.id}`, timestamp: row.created_at, user_name: row.actor,
      action: row.event_type === "created" ? "CREATE" : "UPDATE", entity: "WORK_REQUEST", entity_id: row.request_id,
      details: [row.name, WORK_TEXT[row.event_type] ?? row.event_type, row.changes?.to && `${row.changes.from ?? "-"} → ${row.changes.to}`]
        .filter(Boolean).join(" · "),
    })),
    ...keys.map((row): AuditLogEntry => {
      const action: AuditAction = row.event_type === "issued" ? "CREATE" : LOGIN_EVENTS.includes(row.event_type) ? "LOGIN" : "UPDATE";
      return {
        ...base, id: `KEY-${row.id}`, timestamp: row.created_at, user_name: row.actor,
        action, entity: "USER", entity_id: row.name, details: `${row.name} · ${KEY_TEXT[row.event_type] ?? row.event_type}`,
      };
    }),
  ].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
}
