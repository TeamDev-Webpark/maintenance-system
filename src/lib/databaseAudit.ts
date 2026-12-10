import type { AuditAction, AuditLogEntry } from "./mockData";
import { trialApi } from "./trialApi";

type KeyEvent = { id: string; actor: string; event_type: string; created_at: string; name: string };

const KEY_TEXT: Record<string, string> = {
  issued: "ออกรหัสทดลองใช้", activated: "เริ่มใช้รหัส", signed_in: "เข้าสู่ระบบ", transferred: "ย้ายการใช้งานไปเครื่องอื่น",
  signed_out: "ออกจากระบบ", paused: "พักสิทธิ์", resumed: "เปิดสิทธิ์อีกครั้ง", renewed: "ปรับวันหมดอายุ", revoked: "ยกเลิกรหัส",
};
const LOGIN_EVENTS = ["activated", "signed_in", "transferred", "signed_out"];

/** Trial key history kept by the database. */
export async function loadDatabaseAudit(): Promise<AuditLogEntry[]> {
  const { keys } = await trialApi<{ keys: KeyEvent[] }>("admin/audit");
  const base = { user_role: "-" as const, ip_address: "-" };
  return [
    ...keys.map((row): AuditLogEntry => {
      const action: AuditAction = row.event_type === "issued" ? "CREATE" : LOGIN_EVENTS.includes(row.event_type) ? "LOGIN" : "UPDATE";
      return {
        ...base, id: `KEY-${row.id}`, timestamp: row.created_at, user_name: row.actor,
        action, entity: "USER", entity_id: row.name, details: `${row.name} · ${KEY_TEXT[row.event_type] ?? row.event_type}`,
      };
    }),
  ].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
}
