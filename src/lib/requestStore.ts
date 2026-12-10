import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { readBrowserStorage, writeBrowserStorage } from "./browserStorage";
import { scopedDemoKey } from "./demoAccounts";
import { INSPECTION_KEY, inspectionWorkRequest, readInspections } from "../features/maintenance/inspectionData";
import {
  MOCK_REQUESTS_WITH_TIMELINE,
  Priority,
  RequestAttachment,
  AssessmentReport,
  RequestDetails,
  RequestNotification,
  Status,
  StatusTimelineEvent,
  SubStatus,
  WorkRequest,
} from "./mockData";

type Listener = () => void;

let state: WorkRequest[] = [];
const listeners = new Set<Listener>();

const randomId = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;

const STATUS_CHANGE_LABEL: Record<Status, string> = {
  open: "เปิดงาน",
  assess: "ประเมินงาน",
  doing: "กำลังซ่อม",
  waiting: "รออะไหล่",
  done: "ปิดงานแล้ว",
  qc1: "รอตรวจครั้งที่ 1",
  qc2: "รอตรวจครั้งที่ 2",
  complete: "เสร็จสิ้น",
};

const DEFAULT_SUB_STATUS_BY_STATUS: Record<Status, SubStatus> = {
  open: "reported",
  assess: "assessing",
  doing: "in-progress",
  waiting: "waiting-parts",
  done: "closed",
  qc1: "qc-round1",
  qc2: "qc-round2",
  complete: "finished",
};

function normalizeRequest(request: WorkRequest): WorkRequest {
  const defaultTimeline: StatusTimelineEvent[] = [
    {
      event_id: randomId("evt"),
      status: "open",
      updated_by: request.reported_by,
      updated_by_role: "requester",
      updated_at: request.reported_time,
      note: "เปิดงาน",
    },
  ];

  const timeline: StatusTimelineEvent[] = request.status_timeline?.length
    ? request.status_timeline
    : defaultTimeline;

  return {
    ...request,
    attachments: request.attachments ?? [],
    status_timeline: timeline,
    requester_notifications: request.requester_notifications ?? [],
  };
}

const PM_REPAIRS_KEY = "fixflow:pm-repair-updates";
const REQUESTS_KEY = "fixflow:requests";

// Repair orders stay in this browser; the sample list is the starting point.
function savedRequests(): WorkRequest[] {
  return readBrowserStorage(scopedDemoKey(REQUESTS_KEY), MOCK_REQUESTS_WITH_TIMELINE).map(normalizeRequest);
}

function saveRequests() {
  const own = state.filter((item) => !item.request_id.startsWith("REQ-PM-"));
  const key = scopedDemoKey(REQUESTS_KEY);
  if (writeBrowserStorage(key, own)) return;
  // Attached files are what fills the browser's storage; keep the orders without them.
  const withoutFiles = own.map((item) => ({ ...item, attachments: [] }));
  toast.error(writeBrowserStorage(key, withoutFiles)
    ? "พื้นที่เบราว์เซอร์เต็ม บันทึกใบแจ้งซ่อมแล้วแต่ไม่ได้เก็บไฟล์แนบ"
    : "บันทึกใบแจ้งซ่อมลงเบราว์เซอร์ไม่สำเร็จ");
}

state = savedRequests();
let requestScope = PM_REPAIRS_KEY;
const requestsByScope = new Map<string, WorkRequest[]>();

function readPMRepairUpdates(): Record<string, WorkRequest> {
  return readBrowserStorage(scopedDemoKey(PM_REPAIRS_KEY), {});
}

function savePMRepairUpdate(id: string) {
  if (!id.startsWith("REQ-PM-")) return;
  const request = state.find((item) => item.request_id === id);
  if (!request) return;
  try {
    const saved = readPMRepairUpdates();
    localStorage.setItem(scopedDemoKey(PM_REPAIRS_KEY), JSON.stringify({ ...saved, [id]: request }));
  } catch {
    toast.error("บันทึกสถานะใบแจ้งซ่อม PM ลงเบราว์เซอร์ไม่สำเร็จ");
  }
}

function refreshPMChecksheets() {
  const nextScope = scopedDemoKey(PM_REPAIRS_KEY);
  if (nextScope !== requestScope) {
    requestsByScope.set(requestScope, state);
    state = requestsByScope.get(nextScope) ?? savedRequests();
    requestScope = nextScope;
  }
  const saved = readPMRepairUpdates();
  const previous = new Map(state.filter((item) => item.request_id.startsWith("REQ-PM-")).map((item) => [item.request_id, item]));
  const repairs = readInspections().records.flatMap((record) => {
    const repair = inspectionWorkRequest(record);
    return repair ? [saved[repair.request_id] ?? previous.get(repair.request_id) ?? repair] : [];
  });
  state = [...repairs, ...state.filter((item) => !item.request_id.startsWith("REQ-PM-"))];
}

function syncPMChecksheets() {
  refreshPMChecksheets();
  emit();
}

function refreshRequestScope() {
  if (requestScope !== scopedDemoKey(PM_REPAIRS_KEY)) refreshPMChecksheets();
}

function emit() {
  listeners.forEach((l) => l());
}

syncPMChecksheets();
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    // Another tab saved repair orders: take its list so this one does not overwrite it.
    if (event.key === scopedDemoKey(REQUESTS_KEY)) {
      state = [...state.filter((item) => item.request_id.startsWith("REQ-PM-")), ...savedRequests()];
      emit();
    }
    if (event.key === scopedDemoKey(INSPECTION_KEY) || event.key === scopedDemoKey(PM_REPAIRS_KEY) || event.key === null) syncPMChecksheets();
  });
}

export const requestStore = {
  syncPMChecksheets,
  getAll(): WorkRequest[] {
    refreshRequestScope();
    return state;
  },
  subscribe(l: Listener) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  add(input: {
    asset_name: string;
    asset_location: string;
    issue_summary: string;
    priority: Priority;
    category: WorkRequest["category"];
    reported_by: string;
    reported_by_id?: string;
    reported_by_department?: string;
    attachments?: RequestAttachment[];
    request_details?: RequestDetails;
  }): WorkRequest {
    refreshRequestScope();
    const seq = String(state.length + 1).padStart(3, "0");
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const newReq: WorkRequest = {
      request_id: `REQ-${today}-${seq}`,
      status: "open",
      sub_status: "reported",
      reported_time: new Date().toISOString(),
      ...input,
      attachments: input.attachments ?? [],
      request_details: input.request_details,
      status_timeline: [],
      requester_notifications: [],
    };
    const normalized = normalizeRequest(newReq);
    state = [normalized, ...state];
    saveRequests();
    emit();
    return normalized;
  },
  update(id: string, patch: Partial<WorkRequest>) {
    refreshRequestScope();
    state = state.map((r) => (r.request_id === id ? { ...r, ...patch } : r));
    savePMRepairUpdate(id);
    saveRequests();
    emit();
  },
  setAssessmentReport(id: string, assessmentReport: AssessmentReport) {
    this.update(id, { assessment_report: assessmentReport });
  },
  setStatus(
    id: string,
    status: Status,
    technicianId?: string,
    options?: {
      actorName?: string;
      actorRole?: "technician" | "requester" | "system";
      note?: string;
      notifyRequester?: boolean;
      subStatus?: SubStatus;
    },
  ) {
    refreshRequestScope();
    state = state.map((request) => {
      if (request.request_id !== id) return request;

      const now = new Date().toISOString();
      const actorName = options?.actorName ?? technicianId ?? "ระบบ";
      const actorRole = options?.actorRole ?? "technician";
      const nextTimeline: StatusTimelineEvent[] = [
        ...request.status_timeline,
        {
          event_id: randomId("evt"),
          status,
          updated_by: actorName,
          updated_by_role: actorRole,
          updated_at: now,
          note: options?.note,
        },
      ];

      const shouldNotifyRequester = options?.notifyRequester ?? true;
      const shouldAppendRequesterNotice = shouldNotifyRequester && actorRole === "technician";
      const notifications: RequestNotification[] = shouldAppendRequesterNotice
        ? [
            {
              notification_id: randomId("ntf"),
              message: `งาน ${request.request_id} ถูกอัปเดตเป็น ${STATUS_CHANGE_LABEL[status]} โดย ${actorName}`,
              created_at: now,
              read: false,
            },
            ...request.requester_notifications,
          ]
        : request.requester_notifications;

      return {
        ...request,
        status,
        sub_status: options?.subStatus ?? DEFAULT_SUB_STATUS_BY_STATUS[status],
        ...(technicianId ? { assigned_to: technicianId } : {}),
        status_timeline: nextTimeline,
        requester_notifications: notifications,
      };
    });
    savePMRepairUpdate(id);
    saveRequests();
    emit();
  },
  markRequesterNotificationsRead(requestId: string, notificationIds: string[]) {
    refreshRequestScope();
    const idSet = new Set(notificationIds);
    state = state.map((request) => {
      if (request.request_id !== requestId) return request;
      return {
        ...request,
        requester_notifications: request.requester_notifications.map((notification) =>
          idSet.has(notification.notification_id)
            ? { ...notification, read: true }
            : notification,
        ),
      };
    });
    savePMRepairUpdate(requestId);
    saveRequests();
    emit();
  },
};

export function useRequests(): WorkRequest[] {
  return useSyncExternalStore(
    (l) => requestStore.subscribe(l),
    () => requestStore.getAll(),
    () => requestStore.getAll(),
  );
}

export function useRequest(id?: string): WorkRequest | undefined {
  const all = useRequests();
  return id ? all.find((r) => r.request_id === id) : undefined;
}
