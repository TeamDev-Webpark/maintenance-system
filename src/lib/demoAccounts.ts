// บัญชีเดโมและองค์กรตัวอย่าง (ข้อมูลจำลองสำหรับทดสอบเท่านั้น)

export type Role = "technician" | "requester" | "admin" | "qc" | "executive" | "superadmin";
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
  executive: "/executive/dashboard",
  superadmin: "/superadmin/dashboard",
};

export const ROLE_LABEL: Record<Role, string> = {
  technician: "ช่างซ่อมบำรุง",
  requester: "ผู้แจ้งซ่อม",
  admin: "ผู้ดูแลระบบ",
  qc: "เจ้าหน้าที่ QC",
  executive: "ผู้บริหาร",
  superadmin: "Superadmin",
};

/** บทบาทที่กรอกคีย์เปิดสิทธิ์ทดลองใช้ให้องค์กรได้ */
export const TRIAL_ACTIVATOR_ROLES: Role[] = ["admin", "executive"];
export const canActivateTrial = (role?: Role) => Boolean(role && TRIAL_ACTIVATOR_ROLES.includes(role));

export interface DemoAccount {
  username: string;
  role: Role;
  orgId?: OrgId;
  emp_id: string;
  name: string;
  department: string;
}

const ORG_A_ACCOUNTS: DemoAccount[] = [
  { username: "somsak.t", role: "technician", orgId: "org-a", emp_id: "TECH001", name: "สมศักดิ์ ช่างไฟ", department: "Maintenance" },
  { username: "nophon.r", role: "requester", orgId: "org-a", emp_id: "REQ042", name: "นภดล ฝ่ายผลิต", department: "ฝ่ายผลิต" },
  { username: "admin", role: "admin", orgId: "org-a", emp_id: "ADMIN001", name: "ผู้จัดการฝ่ายซ่อมบำรุง", department: "Management" },
  { username: "qc", role: "qc", orgId: "org-a", emp_id: "QC001", name: "ณัฐพงศ์ QC", department: "ฝ่ายควบคุมคุณภาพ" },
  { username: "executive", role: "executive", orgId: "org-a", emp_id: "EXEC001", name: "ผู้บริหาร", department: "Executive" },
];

// องค์กร B: บทบาทเดียวกับองค์กร A ต่อท้ายชื่อผู้ใช้ด้วย ".b"
const ORG_B_ACCOUNTS: DemoAccount[] = ORG_A_ACCOUNTS.map((a) => ({
  ...a,
  username: a.username === "nophon.r" ? "nophon.b" : a.username === "somsak.t" ? "somsak.b" : `${a.username}.b`,
  orgId: "org-b",
  emp_id: `${a.emp_id}-B`,
}));

export const DEMO_ACCOUNTS: DemoAccount[] = [
  ...ORG_A_ACCOUNTS,
  ...ORG_B_ACCOUNTS,
  { username: "superadmin", role: "superadmin", emp_id: "SA001", name: "System Superadmin", department: "IT" },
];

export const findAccount = (username: string) =>
  DEMO_ACCOUNTS.find((a) => a.username === username.trim().toLowerCase());

export const accountFor = (role: Role, orgId: OrgId) =>
  DEMO_ACCOUNTS.find((a) => a.role === role && (role === "superadmin" || a.orgId === orgId))!;

export interface SessionUser {
  emp_id?: string;
  name?: string;
  department?: string;
  role?: Role;
  orgId?: OrgId;
  skills?: string[];
}

export const SESSION_KEY = "fixflow_user";

export function getSessionUser(): SessionUser | null {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "null");
  } catch {
    return null;
  }
}
