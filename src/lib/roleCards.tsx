import type { ReactNode } from "react";
import { BarChart3, CalendarDays, ClipboardCheck, ClipboardList, Crown, TrendingUp, Wrench } from "lucide-react";
import type { Role } from "./demoAccounts";

export interface RoleCardMeta {
  role: Role;
  icon: ReactNode;
  title: string;
  subtitle: string;
  /** สิ่งที่บทบาทนี้ทำได้ (แสดงในหน้าเลือกบทบาทของผู้ทดลอง) */
  description: string;
  color: string;
}

export const ROLE_CARDS: RoleCardMeta[] = [
  { role: "technician", icon: <Wrench className="h-5 w-5" />,         title: "ช่างซ่อมบำรุง",  subtitle: "Technician",  description: "รับงานจากกระดาน Kanban อัปเดตสถานะ และปิดงานซ่อม",      color: "text-blue-600 bg-blue-50" },
  { role: "requester",  icon: <ClipboardList className="h-5 w-5" />,  title: "ผู้แจ้งซ่อม",    subtitle: "Requester",   description: "แจ้งซ่อมเครื่องจักร แนบรูป และติดตามสถานะงาน",          color: "text-gray-600 bg-gray-50" },
  { role: "admin",      icon: <BarChart3 className="h-5 w-5" />,      title: "ผู้ดูแลระบบ",    subtitle: "Admin",       description: "จ่ายงานให้ช่าง ดูภาพรวม จัดการอะไหล่และเช็คชีท",        color: "text-orange-600 bg-orange-50" },
  { role: "pm",         icon: <CalendarDays className="h-5 w-5" />,    title: "ผู้วางแผน PM", subtitle: "PM Planner", description: "วางแผนบำรุงรักษา บันทึกผลเช็กชีท และติดตามการแจ้งเตือน", color: "text-violet-600 bg-violet-50" },
  { role: "qc",         icon: <ClipboardCheck className="h-5 w-5" />, title: "เจ้าหน้าที่ QC", subtitle: "QC Officer",  description: "ตรวจรับงานซ่อม และบันทึกผลตรวจตามกำหนดการ",            color: "text-violet-600 bg-violet-50" },
  { role: "executive",  icon: <TrendingUp className="h-5 w-5" />,     title: "ผู้บริหาร",      subtitle: "Executive",   description: "ดูแดชบอร์ดผู้บริหาร อนุมัติจัดซื้อและผู้ใช้ใหม่",          color: "text-emerald-600 bg-emerald-50" },
  { role: "superadmin", icon: <Crown className="h-5 w-5" />,          title: "Superadmin",   subtitle: "Full Access", description: "ไม่เปิดให้ทดลอง (สงวนไว้สำหรับผู้ให้บริการ)",           color: "text-amber-600 bg-amber-50" },
];
