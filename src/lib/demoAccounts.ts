// บัญชีเดโมและองค์กรตัวอย่าง (ข้อมูลจำลองสำหรับทดสอบเท่านั้น)

export type Role = "technician" | "requester" | "admin" | "qc" | "pm" | "executive" | "superadmin";
export type OrgId = "org-a" | "org-b";

export const DEMO_ORGS: { id: OrgId; name: string }[] = [
  { id: "org-a", name: "องค์กร A" },
  { id: "org-b", name: "องค์กร B" },
];

export const orgName = (orgId?: string) => DEMO_ORGS.find((o) => o.id === orgId)?.name ?? "-";

export const ROLE_HOME: Record<Role, string> = {
  technician: "/board",
  requester: "/request",
  admin: "/admin/dashboard",
  qc: "/qc/dashboard",
  pm: "/pm/dashboard",
  executive: "/executive/dashboard",
  superadmin: "/superadmin/dashboard",
};

export const ROLE_LABEL: Record<Role, string> = {
  technician: "ช่างซ่อมบำรุง",
  requester: "ผู้แจ้งซ่อม",
  admin: "ผู้ดูแลระบบ",
  qc: "เจ้าหน้าที่ QC",
  pm: "ผู้วางแผน PM",
  executive: "ผู้บริหาร",
  superadmin: "Superadmin",
};

/** บทบาทที่ผู้ทดลองใช้ (คนนอก) เลือกเข้าไปลองได้ — Superadmin สงวนไว้สำหรับผู้ให้บริการ */
export const TRIAL_ROLES: Role[] = ["technician", "requester", "admin", "pm", "executive"];

export const PREVIEW_ROLES: Role[] = [...TRIAL_ROLES, "qc"];

/** รหัสผ่านของบัญชีพนักงานเดโมทุกบัญชี */
export const DEMO_PASSWORD = "demo1234";
export const DEMO_EMAIL_DOMAIN = "fixflow.demo";

export interface DemoAccount {
  username: string;
  email: string;
  role: Role;
  orgId?: OrgId;
  emp_id: string;
  name: string;
  department: string;
}

const ORG_A_ACCOUNTS: DemoAccount[] = [
  { username: "pm", email: "pm@fixflow.demo", role: "pm", orgId: "org-a", emp_id: "PM001", name: "ผู้วางแผน PM", department: "Maintenance" },
  { username: "somsak.t", email: "somsak.t@fixflow.demo", role: "technician", orgId: "org-a", emp_id: "TECH001", name: "สมศักดิ์ ช่างไฟ", department: "Maintenance" },
  { username: "nophon.r", email: "nophon.r@fixflow.demo", role: "requester", orgId: "org-a", emp_id: "REQ042", name: "นภดล ฝ่ายผลิต", department: "ฝ่ายผลิต" },
  { username: "admin", email: "admin@fixflow.demo", role: "admin", orgId: "org-a", emp_id: "ADMIN001", name: "ผู้จัดการฝ่ายซ่อมบำรุง", department: "Management" },
  { username: "qc", email: "qc@fixflow.demo", role: "qc", orgId: "org-a", emp_id: "QC001", name: "ณัฐพงศ์ QC", department: "ฝ่ายควบคุมคุณภาพ" },
  { username: "executive", email: "executive@fixflow.demo", role: "executive", orgId: "org-a", emp_id: "EXEC001", name: "ผู้บริหาร", department: "Executive" },
];

// องค์กร B: บทบาทเดียวกับองค์กร A ต่อท้ายชื่อผู้ใช้ด้วย ".b"
const ORG_B_ACCOUNTS: DemoAccount[] = ORG_A_ACCOUNTS.map((a) => {
  const username = a.username === "nophon.r" ? "nophon.b" : a.username === "somsak.t" ? "somsak.b" : `${a.username}.b`;
  return { ...a, username, email: `${username}@${DEMO_EMAIL_DOMAIN}`, orgId: "org-b", emp_id: `${a.emp_id}-B` };
});

export const DEMO_ACCOUNTS: DemoAccount[] = [
  ...ORG_A_ACCOUNTS,
  ...ORG_B_ACCOUNTS,
  { username: "superadmin", email: "superadmin@fixflow.demo", role: "superadmin", emp_id: "SA001", name: "System Superadmin", department: "IT" },
];

/** หาบัญชีพนักงานจากอีเมล (หรือชื่อผู้ใช้เดิม) */
export const findAccount = (emailOrUsername: string) => {
  const q = emailOrUsername.trim().toLowerCase();
  return DEMO_ACCOUNTS.find((a) => a.email === q || a.username === q);
};

export const accountFor = (role: Role, orgId: OrgId) =>
  DEMO_ACCOUNTS.find((a) => a.role === role && (role === "superadmin" || a.orgId === orgId))!;

export interface SessionUser {
  email?: string;
  emp_id?: string;
  name?: string;
  department?: string;
  role?: Role;
  orgId?: OrgId;
  skills?: string[];
  /** มีเมื่อเข้าด้วยอีเมล + รหัสทดลองใช้ (คนนอกองค์กร) */
  trial?: { code: string; email: string };
  /** Set for a server trial sign-in: keeps each organization's browser data apart. */
  scope?: string;
  superadminPreview?: Omit<SessionUser, "superadminPreview" | "trial"> & { role: "superadmin" };
}

export const SESSION_KEY = "fixflow_user";

export function getSessionUser(): SessionUser | null {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "null");
  } catch {
    return null;
  }
}

/** Keeps data from a trial key separate from the existing staff demo data. */
export function scopedDemoKey(key: string): string {
  const user = getSessionUser();
  const owner = user?.trial?.code ?? user?.scope;
  return owner ? `${key}:trial:${encodeURIComponent(owner)}` : key;
}
