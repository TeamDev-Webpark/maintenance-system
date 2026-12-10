import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { readBrowserStorage } from "./browserStorage";
import { getSessionUser, scopedDemoKey } from "./demoAccounts";
import { toWorkRequest, trialApi, useServerTrial, type ServerOrder } from "./trialApi";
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

// With the database, repair orders come from the API instead of the sample list.
const seedRequests = () => (useServerTrial ? [] : MOCK_REQUESTS_WITH_TIMELINE.map(normalizeRequest));
state = seedRequests();

type RequestInput = {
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
};

// Fields the database has no column for stay in this browser, keyed by request.
const EXTRAS_KEY = "fixflow:db-extras";
const SERVER_FIELDS = ["status", "sub_status", "priority", "assigned_to", "status_timeline", "assessment_report"];
const isDatabaseRequest = (id: string) => useServerTrial && !id.startsWith("REQ-PM-");
const readExtras = () => readBrowserStorage<Record<string, Partial<WorkRequest>>>(EXTRAS_KEY, {});

function saveExtras(id: string, patch: Partial<WorkRequest>) {
  const local = Object.fromEntries(Object.entries(patch).filter(([field]) => !SERVER_FIELDS.includes(field)));
  if (!Object.keys(local).length) return;
  try {
    const all = readExtras();
    localStorage.setItem(EXTRAS_KEY, JSON.stringify({ ...all, [id]: { ...all[id], ...local } }));
  } catch {
    toast.error("บันทึกข้อมูลเสริมของใบแจ้งซ่อมลงเบราว์เซอร์ไม่สำเร็จ");
  }
}

function fromServer(order: ServerOrder): WorkRequest {
  const user = getSessionUser();
  const mine = user?.email !== undefined && order.reported_by === user.email;
  return {
    ...toWorkRequest(order),
    ...(mine && { reported_by: user.name ?? order.reported_by, reported_by_id: user.emp_id }),
    ...readExtras()[order.request_id],
  };
}

// Changes are sent one at a time so a later one cannot overtake an earlier one.
let pending: Promise<unknown> = Promise.resolve();

function sendUpdate(id: string, changes: Record<string, unknown>) {
  if (!isDatabaseRequest(id) || !Object.keys(changes).length) return;
  pending = pending
    .then(() => trialApi("work-order/update", { body: { request_id: id, ...changes } }))
    .catch((error: Error) => {
      toast.error(error.message);
      return requestStore.refresh().catch(() => undefined);
    });
}
const PM_REPAIRS_KEY = "fixflow:pm-repair-updates";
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
    state = requestsByScope.get(nextScope) ?? seedRequests();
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
    if (event.key === scopedDemoKey(INSPECTION_KEY) || event.key === scopedDemoKey(PM_REPAIRS_KEY) || event.key === null) syncPMChecksheets();
  });
}

export const requestStore = {
  syncPMChecksheets,
  /** Waits until queued changes have reached the database. */
  flush: () => pending,
  async refresh() {
    if (!useServerTrial) return;
    await pending;
    const { work_orders } = await trialApi<{ work_orders: ServerOrder[] }>("work-orders");
    refreshRequestScope();
    state = [...state.filter((item) => item.request_id.startsWith("REQ-PM-")), ...work_orders.map(fromServer)];
    emit();
  },
  /** Saves a new request: to the database when connected, otherwise to the browser. */
  async create(input: RequestInput, idempotencyKey: string): Promise<WorkRequest> {
    if (!useServerTrial) return this.add(input);
    const { asset_name, asset_location, issue_summary, priority, category, request_details } = input;
    const { work_order } = await trialApi<{ work_order: ServerOrder }>("work-order/create", {
      body: { asset_name, asset_location, issue_summary, priority, category, request_details, idempotency_key: idempotencyKey },
    });
    saveExtras(work_order.request_id, {
      attachments: input.attachments,
      reported_by_id: input.reported_by_id,
      reported_by_department: input.reported_by_department,
    });
    // The order is saved even if reloading the list fails.
    await this.refresh().catch(() => undefined);
    return state.find((item) => item.request_id === work_order.request_id) ?? fromServer(work_order);
  },
  getAll(): WorkRequest[] {
    refreshRequestScope();
    return state;
  },
  subscribe(l: Listener) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  add(input: RequestInput): WorkRequest {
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
    emit();
    return normalized;
  },
  update(id: string, patch: Partial<WorkRequest>) {
    refreshRequestScope();
    state = state.map((r) => (r.request_id === id ? { ...r, ...patch } : r));
    savePMRepairUpdate(id);
    emit();
    if (isDatabaseRequest(id)) {
      saveExtras(id, patch);
      const { status, priority, assigned_to } = patch;
      sendUpdate(id, JSON.parse(JSON.stringify({ status, priority, assigned_to })));
    }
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
    emit();
    if (isDatabaseRequest(id)) {
      const changed = state.find((item) => item.request_id === id);
      if (!changed) return;
      saveExtras(id, { requester_notifications: changed.requester_notifications });
      sendUpdate(id, {
        status,
        ...(technicianId && /^TECH\d{3}$/.test(technicianId) && { assigned_to: technicianId }),
        ...(options?.note && { note: options.note.slice(0, 500) }),
      });
    }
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
    emit();
    const changed = state.find((item) => item.request_id === requestId);
    if (changed && isDatabaseRequest(requestId)) saveExtras(requestId, { requester_notifications: changed.requester_notifications });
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
