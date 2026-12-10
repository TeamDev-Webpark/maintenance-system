import { AppNavbar } from "@/components/AppNavbar";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { machines, matches } from "@/features/maintenance/data";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PriorityBadge } from "@/components/PriorityBadge";
import { StatusBadge } from "@/components/StatusBadge";
import {
  Priority,
  PRIORITY_LABEL,
  RequestAttachment,
  RequestDetails,
  timeAgo,
  WorkRequest,
} from "@/lib/mockData";
import { requestStore, useRequests } from "@/lib/requestStore";
import { ensureWritable } from "@/lib/trialStore";
import { toWorkRequest, trialApi, useServerTrial, useServerWorkOrders, type ServerOrder } from "@/lib/trialApi";
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Camera,
  Check,
  ClipboardList,
  DoorOpen,
  FileText,
  FlaskConical,
  Gauge,
  ImagePlus,
  History,
  Info,
  Keyboard,
  Lightbulb,
  PencilLine,
  MapPin,
  Paperclip,
  QrCode,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Send,
  Waves,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import jsQR from "jsqr";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const CATEGORIES: { value: WorkRequest["category"]; label: string; icon: typeof Zap }[] = [
  { value: "electrical-control", label: "ไฟฟ้า / ระบบควบคุม", icon: Zap },
  { value: "mechanical", label: "เครื่องกล", icon: Wrench },
  { value: "pneumatic-hydraulic", label: "ระบบลม / ไฮดรอลิก", icon: Gauge },
  { value: "lubrication-fluid", label: "ระบบหล่อลื่น / ของไหล", icon: Waves },
  { value: "other", label: "อื่น ๆ", icon: SlidersHorizontal },
];

const PRIORITIES: Priority[] = ["critical", "high", "medium", "low"];

const PRIORITY_HINT: Record<Priority, string> = {
  critical: "ไลน์หยุดผลิต / ไม่ปลอดภัย",
  high: "กระทบงานหลัก ต้องรีบซ่อม",
  medium: "ยังทำงานได้ แต่ประสิทธิภาพลดลง",
  low: "รอจัดคิวได้",
};

const PRIORITY_ACTIVE: Record<Priority, string> = {
  critical: "border-2 border-red-600 bg-red-50 ring-4 ring-red-100",
  high: "border-2 border-orange-600 bg-orange-50 ring-4 ring-orange-100",
  medium: "border-2 border-blue-600 bg-blue-50 ring-4 ring-blue-100",
  low: "border-2 border-slate-500 bg-slate-50 ring-4 ring-slate-100",
};

const PRIORITY_HOVER: Record<Priority, string> = {
  critical: "hover:border-red-400",
  high: "hover:border-orange-400",
  medium: "hover:border-blue-400",
  low: "hover:border-slate-400",
};

const SYMPTOM_OPTIONS: { value: RequestDetails["issue_symptom"]; label: string }[] = [
  { value: "not-working", label: "ไม่ทำงาน" },
  { value: "noise", label: "เสียงดังผิดปกติ" },
  { value: "vibration", label: "สั่นผิดปกติ" },
  { value: "error", label: "ขึ้น Error / ไฟเตือน" },
  { value: "other", label: "อื่น ๆ" },
];

const FREQUENCY_OPTIONS: { value: RequestDetails["issue_frequency"]; label: string }[] = [
  { value: "first-time", label: "เกิดครั้งแรก" },
  { value: "repeated", label: "เกิดซ้ำ" },
  { value: "always", label: "เกิดตลอด" },
];

const OPERABILITY_OPTIONS: { value: RequestDetails["machine_operability"]; label: string }[] = [
  { value: "running", label: "ยังทำงานปกติ" },
  { value: "degraded", label: "ทำงานได้แต่ผิดปกติ" },
  { value: "stopped", label: "หยุดทำงาน" },
];

const OPERABILITY_DOT: Record<RequestDetails["machine_operability"], string> = {
  running: "bg-emerald-500",
  degraded: "bg-orange-500",
  stopped: "bg-red-600",
};

const ACCESS_WINDOW_PRESETS = ["เข้าได้ตลอดเวลา", "08:00-17:00", "08:00-12:00", "13:00-17:00"];

type WizardStep = 1 | 2 | 3 | 4;

/** Shared by the page body and the sticky action bar so the buttons line up with the form column. */
const WIZARD_GRID =
  "w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 lg:grid lg:gap-8 lg:grid-cols-[230px_minmax(0,1fr)] xl:grid-cols-[250px_minmax(0,1fr)_320px]";

const STEP_TIPS: Record<WizardStep, string[]> = {
  1: [
    "QR มักติดอยู่ที่แผงควบคุมหรือป้ายชื่อเครื่อง",
    "ถ้า QR เลือนหรือขาด ให้พิมพ์รหัสจากป้ายทรัพย์สินแทน",
    "ไม่พบเครื่องในระบบ? กรอกข้อมูลเครื่องเองได้",
  ],
  2: [
    "ถ่ายรูปจุดที่เสียและหน้าจอ/ไฟเตือน ช่วยให้ช่างเตรียมอะไหล่ได้ถูก",
    "บอกว่าอาการเกิดตอนไหน และลองแก้อะไรไปแล้วบ้าง",
    "เลือกระดับสูงสุดเฉพาะเมื่อไลน์หยุดหรือไม่ปลอดภัย เพื่อให้งานด่วนจริงได้คิวก่อน",
  ],
  3: [
    "ระบุช่วงเวลาที่มีคนอยู่หน้างาน ช่างจะได้ไม่เสียเที่ยว",
    "แจ้งข้อกำหนดพิเศษ เช่น PPE หรือห้องคลีนรูม ในหมายเหตุ",
  ],
  4: [
    "ตรวจรหัสเครื่องให้ตรงกับป้ายที่ตัวเครื่อง",
    "หลังส่ง ติดตามสถานะได้จากไอคอนประวัติที่แถบด้านบน",
  ],
};

/**
 * Toasts on this page open at the top: at the bottom they cover the sticky
 * "ถัดไป / ส่ง" bar (the whole bar on phones), swallowing the user's tap.
 */
type ToastOptions = Parameters<typeof toast.success>[1];
const notify = {
  success: (message: string, options?: ToastOptions) => toast.success(message, { position: "top-center", ...options }),
  error: (message: string, options?: ToastOptions) => toast.error(message, { position: "top-center", ...options }),
  info: (message: string, options?: ToastOptions) => toast.info(message, { position: "top-center", ...options }),
};

const MAX_ATTACHMENTS = 6;
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const ATTACHMENT_ACCEPT = "image/*,.pdf,.doc,.docx,.xls,.xlsx";
const ALLOWED_DOC_EXTENSIONS = /\.(pdf|docx?|xlsx?)$/i;
/** The file picker's `accept` is only a hint (drag-and-drop and "All files" skip it), so check again here. */
const isAllowedAttachment = (file: File) => file.type.startsWith("image/") || ALLOWED_DOC_EXTENSIONS.test(file.name);

/** Ignore a submit that lands this soon after step 4 opens: it is the second click of a double-click on "ถัดไป". */
const SUBMIT_GUARD_MS = 700;

const isImageAttachment = (attachment: RequestAttachment) =>
  attachment.mime_type?.startsWith("image/") ||
  attachment.url.startsWith("data:image") ||
  /\.(jpe?g|png|webp|gif|svg|bmp)$/i.test(attachment.name || "") ||
  /\.(jpe?g|png|webp|gif|svg|bmp)/i.test(attachment.url);

const REQUESTER_NAME = "นภดล ฝ่ายผลิต";

const QR_ASSET_CATALOG: Array<{
  qr_code: string;
  asset_id: string;
  asset_type: string;
  machine_number: string;
  machine_zone: string;
  location_building: string;
  location_floor: string;
  location_line: string;
  access_required: boolean;
  access_time_window: string;
  reported_date_from_qr: string;
  reported_time_from_qr: string;
  suggested_job_type: WorkRequest["category"];
}> = [
  {
    qr_code: "QR://MCH-PR-2041",
    asset_id: "MCH-PR-2041",
    asset_type: "Hydraulic Press",
    machine_number: "HP-2041",
    machine_zone: "ZONE-B2",
    location_building: "อาคาร B",
    location_floor: "ชั้น 2",
    location_line: "Line 3",
    access_required: true,
    access_time_window: "08:00-17:00",
    reported_date_from_qr: new Date().toISOString().slice(0, 10),
    reported_time_from_qr: new Date().toTimeString().slice(0, 5),
    suggested_job_type: "mechanical",
  },
  {
    qr_code: "QR://ELC-DB-5510",
    asset_id: "ELC-DB-5510",
    asset_type: "ตู้ควบคุมไฟฟ้า",
    machine_number: "DB-5510",
    machine_zone: "ELECTRICAL-ROOM",
    location_building: "อาคาร B",
    location_floor: "ชั้น 2",
    location_line: "ห้องไฟฟ้า",
    access_required: true,
    access_time_window: "09:00-16:30",
    reported_date_from_qr: new Date().toISOString().slice(0, 10),
    reported_time_from_qr: new Date().toTimeString().slice(0, 5),
    suggested_job_type: "electrical-control",
  },
  {
    qr_code: "QR://CNV-ASSY-08",
    asset_id: "CNV-ASSY-08",
    asset_type: "Conveyor Assembly",
    machine_number: "CNV-08",
    machine_zone: "ASSEMBLY",
    location_building: "อาคารผลิตหลัก",
    location_floor: "ชั้น 1",
    location_line: "Assembly #8",
    access_required: false,
    access_time_window: "เข้าได้ตลอดเวลา",
    reported_date_from_qr: new Date().toISOString().slice(0, 10),
    reported_time_from_qr: new Date().toTimeString().slice(0, 5),
    suggested_job_type: "mechanical",
  },
];

const normalizeName = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

const toDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

type QRDetector = {
  detect: (input: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
};

type LegacyGetUserMedia = (
  constraints: MediaStreamConstraints,
  onSuccess: (stream: MediaStream) => void,
  onError: (error: DOMException) => void,
) => void;

type SymptomType = RequestDetails["issue_symptom"];
type FrequencyType = RequestDetails["issue_frequency"];
type OperabilityType = RequestDetails["machine_operability"];

const RequestForm = () => {
  const navigate = useNavigate();
  const demoRequests = useRequests();
  const { orders: serverOrders, error: ordersError, reload: reloadOrders } = useServerWorkOrders();
  const allRequests = useServerTrial ? serverOrders : demoRequests;
  const [saving, setSaving] = useState(false);
  const draftRequest = useRef<{ fingerprint: string; key: string } | null>(null);
  const currentUser = JSON.parse(sessionStorage.getItem("fixflow_user") ?? "{}") as {
    name?: string;
    department?: string;
    emp_id?: string;
  };
  const identity = useOutletContext<{ email: string; name?: string } | null>();
  const currentUserName = identity?.email ?? (currentUser.name || REQUESTER_NAME);
  const currentUserId = useServerTrial ? "" : currentUser.emp_id || "REQ042";
  const currentDepartment = useServerTrial ? "" : currentUser.department || "ฝ่ายผลิต";

 const photoInputRef = useRef<HTMLInputElement>(null);
  const qrImageInputRef = useRef<HTMLInputElement>(null);
  const toastedNotificationIdsRef = useRef<Set<string>>(new Set());

  const [assetId, setAssetId] = useState("");
  const [assetType, setAssetType] = useState("");
  const [machineNumber, setMachineNumber] = useState("");
  const [machineZone, setMachineZone] = useState("");
  const [machineSearch, setMachineSearch] = useState("");
  const [registeredMachineId, setRegisteredMachineId] = useState("");
  const [locationBuilding, setLocationBuilding] = useState("");
  const [locationFloor, setLocationFloor] = useState("");
  const [locationLine, setLocationLine] = useState("");
  const [accessRequired, setAccessRequired] = useState<boolean>(false);
  const [accessTimeWindow, setAccessTimeWindow] = useState("");
  const [reportedDateFromQr, setReportedDateFromQr] = useState("");
  const [reportedTimeFromQr, setReportedTimeFromQr] = useState("");
  const [issueMessage, setIssueMessage] = useState("");
  const [issueDescription, setIssueDescription] = useState("");
  const [symptom, setSymptom] = useState<SymptomType>("other");
  const [frequency, setFrequency] = useState<FrequencyType>("first-time");
  const [operability, setOperability] = useState<OperabilityType>("running");
  const [additionalNote, setAdditionalNote] = useState("");
  const [priority, setPriority] = useState<Priority | "">("");
  const [category, setCategory] = useState<WorkRequest["category"] | "">("");
  const [qrManualInput, setQrManualInput] = useState("");
  const [manualEntry, setManualEntry] = useState(false);
  /** Where the machine fields came from: only "qr" may be shown as the "พบเครื่องจักรแล้ว · ข้อมูลจาก QR" card. */
  const [machineSource, setMachineSource] = useState<"qr" | "manual" | null>(null);
  const stepEnteredAtRef = useRef(0);
  const suggestedCategoryRef = useRef<WorkRequest["category"] | "">("");
  const [attachments, setAttachments] = useState<RequestAttachment[]>([]);
  const [previewImage, setPreviewImage] = useState<{ url: string; name: string } | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [step, setStep] = useState<WizardStep>(1);
  const [showErrors, setShowErrors] = useState(false);
  const [codeInputOpen, setCodeInputOpen] = useState(false);
  const [submitted, setSubmitted] = useState<WorkRequest | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [cameraDevices, setCameraDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState("");
  const [cameraLoading, setCameraLoading] = useState(false);
  const [imageScanLoading, setImageScanLoading] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraAttemptRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const detectorRef = useRef<QRDetector | null>(null);

  const myRequests = useMemo(
    () => useServerTrial ? allRequests :
      allRequests
        .filter((r) =>
          r.reported_by_id
            ? r.reported_by_id === currentUserId
            : normalizeName(r.reported_by).includes(normalizeName(currentUserName)),
        )
        .sort(
          (a, b) =>
            new Date(b.reported_time).getTime() - new Date(a.reported_time).getTime(),
        ),
    [allRequests, currentUserId, currentUserName],
  );

  const unreadCount = useMemo(
    () =>
      myRequests.reduce(
        (acc, request) =>
          acc + request.requester_notifications.filter((notification) => !notification.read).length,
        0,
      ),
    [myRequests],
  );

  const filteredQrAssets = useMemo(() => {
    const q = qrManualInput.trim().toLowerCase();
    if (!q) return [];
    return QR_ASSET_CATALOG.filter((asset) =>
      [
        asset.qr_code,
        asset.asset_id,
        asset.asset_type,
        asset.machine_number,
        asset.machine_zone,
        asset.location_building,
        asset.location_floor,
        asset.location_line,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q),
    ).slice(0, 6);
  }, [qrManualInput]);

  useEffect(() => {
    const unread = myRequests
      .flatMap((request) => request.requester_notifications)
      .filter((notification) => !notification.read)
      .filter((notification) => !toastedNotificationIdsRef.current.has(notification.notification_id));

    if (unread.length === 0) return;

    unread.forEach((notification) => {
      toastedNotificationIdsRef.current.add(notification.notification_id);
        notify.info(notification.message, {
          description: `อัปเดตเมื่อ ${timeAgo(notification.created_at)}`,
        });
    });
  }, [myRequests]);

  const reset = () => {
    setRegisteredMachineId("");
    setMachineSearch("");
    setAssetId("");
    setAssetType("");
    setMachineNumber("");
    setMachineZone("");
    setLocationBuilding("");
    setLocationFloor("");
    setLocationLine("");
    setAccessRequired(false);
    setAccessTimeWindow("");
    setReportedDateFromQr("");
    setReportedTimeFromQr("");
    setIssueMessage("");
    setIssueDescription("");
    setSymptom("other");
    setFrequency("first-time");
    setOperability("running");
    setAdditionalNote("");
    setPriority("");
    setCategory("");
    setQrManualInput("");
    setManualEntry(false);
    setMachineSource(null);
    setAttachments([]);
    setStep(1);
    setShowErrors(false);
    setCodeInputOpen(false);
    if (photoInputRef.current) {
      photoInputRef.current.value = "";
    }
  };

  /**
   * Clears only the machine (step 1). The issue, priority, photos and access
   * details the user already entered stay, so changing machine never loses work.
   */
  const clearMachine = () => {
    setRegisteredMachineId("");
    setAssetId("");
    setAssetType("");
    setMachineNumber("");
    setMachineZone("");
    setLocationBuilding("");
    setLocationFloor("");
    setLocationLine("");
    setReportedDateFromQr("");
    setReportedTimeFromQr("");
    setMachineSource(null);
  };

  const handlePickPhotos = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    const picked = Array.from(files);
    const wrongType = picked.filter((file) => !isAllowedAttachment(file));
    const tooBig = picked.filter((file) => isAllowedAttachment(file) && file.size > MAX_ATTACHMENT_BYTES);
    const valid = picked.filter((file) => isAllowedAttachment(file) && file.size <= MAX_ATTACHMENT_BYTES);
    const slots = Math.max(0, MAX_ATTACHMENTS - attachments.length);
    const accepted = valid.slice(0, slots);
    const overLimit = valid.length - accepted.length;

    if (photoInputRef.current) photoInputRef.current.value = "";

    if (wrongType.length) {
      notify.error(`แนบไม่ได้ ${wrongType.length} ไฟล์ (ชนิดไฟล์ไม่รองรับ)`, {
        description: `${wrongType.map((file) => file.name).join(", ")} · รองรับรูปภาพ, PDF, Word, Excel`,
      });
    }
    if (tooBig.length) {
      notify.error(`แนบไม่ได้ ${tooBig.length} ไฟล์ (ใหญ่เกิน ${MAX_ATTACHMENT_BYTES / 1024 / 1024} MB)`, {
        description: tooBig.map((file) => file.name).join(", "),
      });
    }
    if (overLimit > 0) {
      notify.error(`แนบได้สูงสุด ${MAX_ATTACHMENTS} ไฟล์ · ไม่ได้เพิ่ม ${overLimit} ไฟล์`);
    }
    if (accepted.length === 0) return;

    const mapped = await Promise.all(
      accepted.map(async (file) => ({
        attachment_id: `att-${Math.random().toString(36).slice(2, 10)}`,
        name: file.name,
        url: await toDataUrl(file),
        mime_type: file.type,
        uploaded_at: new Date().toISOString(),
        uploaded_by: currentUserName,
      })),
    );

    setAttachments((prev) => [...prev, ...mapped].slice(0, MAX_ATTACHMENTS));
  };

  const removeAttachment = (attachmentId: string) => {
    setAttachments((prev) => prev.filter((attachment) => attachment.attachment_id !== attachmentId));
  };

  const handlePickQrImage = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;

    setImageScanLoading(true);
    try {
      const imageUrl = await toDataUrl(file);
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("IMAGE_LOAD_FAILED"));
        img.src = imageUrl;
      });

      const tryScales = [1, 0.75, 0.5, 0.33];
      let decodedValue = "";

      for (const scale of tryScales) {
        const width = Math.max(1, Math.floor(image.naturalWidth * scale));
        const height = Math.max(1, Math.floor(image.naturalHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) continue;

        context.drawImage(image, 0, 0, width, height);
        const imageData = context.getImageData(0, 0, width, height);
        const decoded = jsQR(imageData.data, width, height, {
          inversionAttempts: "attemptBoth",
        });

        if (decoded?.data) {
          decodedValue = decoded.data.trim();
          break;
        }
      }

      if (!decodedValue) {
        notify.error("ไม่พบ QR Code ในรูปภาพที่เลือก");
        return;
      }

      applyScanResult(decodedValue);
    } catch {
      notify.error("ไม่สามารถอ่านรูปภาพเพื่อสแกน QR ได้");
    } finally {
      setImageScanLoading(false);
      if (qrImageInputRef.current) {
        qrImageInputRef.current.value = "";
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (step < 4) {
      goNext();
      return;
    }
    // The second click of a double-click on step 3's "ถัดไป" lands on "ส่งใบแจ้งซ่อม" in the same spot.
    if (Date.now() - stepEnteredAtRef.current < SUBMIT_GUARD_MS) return;
    if (!useServerTrial && !ensureWritable()) return;
    if (!machineComplete) {
      notify.error("กรุณากรอกข้อมูลเครื่องจักรให้ครบ (หรือสแกน QR)");
      return;
    }
    if (!category || !priority || !issueMessage.trim() || !issueDescription.trim()) {
      notify.error("กรุณากรอกข้อมูลงานซ่อมและอาการให้ครบ");
      return;
    }

    const now = new Date();
    const location = [locationBuilding, locationFloor, locationLine]
    .map((value) => value.trim())
    .filter(Boolean)
    .join(" / ") || machineZone.trim();
    const details: RequestDetails = {
      asset_id: assetId.trim(),
      asset_type: assetType.trim(),
      machine_number: machineNumber.trim(),
      machine_zone: machineZone.trim(),
      location_building: locationBuilding.trim(),
      location_floor: locationFloor.trim(),
      location_line: locationLine.trim(),
      access_required: accessRequired,
      access_time_window: accessTimeWindow.trim(),
      job_type: category,
      reported_date_from_qr: reportedDateFromQr || now.toISOString().slice(0, 10),
      reported_time_from_qr: reportedTimeFromQr || now.toTimeString().slice(0, 5),
      issue_message: issueMessage.trim(),
      issue_symptom: symptom,
      issue_frequency: frequency,
      machine_operability: operability,
      reporter_name: currentUserName,
      reporter_emp_id: currentUserId,
      reporter_department: currentDepartment,
      additional_note: additionalNote.trim(),
    };

    const order = {
      asset_name: `${assetId.trim()} · ${assetType.trim()}`,
      asset_location: location,
      issue_summary: `${issueMessage.trim()} — ${issueDescription.trim()}`,
      priority,
      category,
      reported_by: currentUserName,
      reported_by_id: currentUserId,
      reported_by_department: currentDepartment,
      attachments,
      request_details: details,
    };
    let created: WorkRequest;
    if (useServerTrial) {
      const body = {
        asset_name: order.asset_name, asset_location: order.asset_location,
        issue_summary: order.issue_summary, priority, category, request_details: details,
      };
      const fingerprint = JSON.stringify({
        ...body, request_details: { ...details, reported_date_from_qr: reportedDateFromQr, reported_time_from_qr: reportedTimeFromQr },
      });
      if (draftRequest.current?.fingerprint !== fingerprint) {
        draftRequest.current = { fingerprint, key: crypto.randomUUID() };
      }
      setSaving(true);
      try {
        const result = await trialApi<{ work_order: ServerOrder }>("work-order/create", {
          body: { ...body, idempotency_key: draftRequest.current.key },
        });
        created = toWorkRequest(result.work_order);
        draftRequest.current = null;
        reloadOrders();
      } catch (cause) {
        notify.error((cause as Error).message);
        return;
      } finally {
        setSaving(false);
      }
    } else {
      created = requestStore.add(order);
    }
    notify.success(`ส่งคำขอสำเร็จ — ${created.request_id}`, {
      description: useServerTrial ? "เปิดใบได้จากหน้าจัดการงานซ่อม" : "งานถูกส่งเข้ากระดานช่างเรียบร้อยแล้ว",
    });
    reset();
    setSubmitted(created);
    window.scrollTo({ top: 0 });
  };

  function selectRegisteredMachine(id: string) {
    const machine = machines.find((item) => item.id === id);
    if (!machine) return;
    clearMachine();
    setQrManualInput("");
    setRegisteredMachineId(machine.id);
    setAssetId(machine.code || machine.id);
    setAssetType(machine.name);
    setMachineNumber(machine.code || machine.id);
    setMachineZone(machine.location);
    setManualEntry(true);
  }

  const applyScanResult = (qrValue: string) => {
    const selected = QR_ASSET_CATALOG.find((item) => item.qr_code === qrValue);
    if (!selected) {
      setQrManualInput(qrValue);
      notify.error(`สแกน QR ได้แล้ว แต่ยังไม่พบข้อมูลอุปกรณ์สำหรับ: ${qrValue}`);
      return;
    }

    setRegisteredMachineId("");
    setQrManualInput(selected.qr_code);
    setAssetId(selected.asset_id);
    setAssetType(selected.asset_type);
    setMachineNumber(selected.machine_number);
    setMachineZone(selected.machine_zone);
    setLocationBuilding(selected.location_building);
    setLocationFloor(selected.location_floor);
    setLocationLine(selected.location_line);
    setAccessRequired(selected.access_required);
    setAccessTimeWindow(selected.access_time_window);
    setReportedDateFromQr(selected.reported_date_from_qr);
    setReportedTimeFromQr(selected.reported_time_from_qr);
    // Replace the job type only if the user has not picked one themselves.
    const previousSuggestion = suggestedCategoryRef.current;
    suggestedCategoryRef.current = selected.suggested_job_type;
    setCategory((prev) => (!prev || prev === previousSuggestion ? selected.suggested_job_type : prev));
    setMachineSource("qr");
    setManualEntry(false);
    notify.success(`สแกนสำเร็จ: ${selected.qr_code}`);
  };

  const stopCamera = () => {
    cameraAttemptRef.current += 1;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.srcObject = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    detectorRef.current = null;
    setCameraLoading(false);
    setCameraReady(false);
  };

  const scanFrame = async () => {
    const detector = detectorRef.current;
    const video = videoRef.current;

    if (!video || video.readyState < 2) {
      rafRef.current = requestAnimationFrame(() => {
        void scanFrame();
      });
      return;
    }

    let rawValue: string | undefined;

    try {
      if (detector) {
        const codes = await detector.detect(video);
        rawValue = codes.find((code) => !!code.rawValue)?.rawValue;
      }
    } catch {
      // Ignore frame-level decode errors and continue scanning.
    }

    if (!rawValue) {
      const width = video.videoWidth;
      const height = video.videoHeight;
      if (width > 0 && height > 0) {
        const canvas = canvasRef.current ?? document.createElement("canvas");
        canvasRef.current = canvas;
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (context) {
          context.drawImage(video, 0, 0, width, height);
          const imageData = context.getImageData(0, 0, width, height);
          const decoded = jsQR(imageData.data, width, height, {
            inversionAttempts: "attemptBoth",
          });
          rawValue = decoded?.data;
        }
      }
    }

    if (rawValue) {
      applyScanResult(rawValue.trim());
      setCameraOpen(false);
      stopCamera();
      return;
    }

    rafRef.current = requestAnimationFrame(() => {
      void scanFrame();
    });
  };

  const refreshCameraDevices = async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter((device) => device.kind === "videoinput");
      setCameraDevices(videoInputs);
      setSelectedCameraId((prev) => {
        if (prev && videoInputs.some((device) => device.deviceId === prev)) {
          return prev;
        }
        return videoInputs[0]?.deviceId ?? "";
      });
    } catch {
      // Ignore enumerate failure and keep current camera list.
    }
  };

  const openCameraScanner = async (preferredCameraId?: string) => {
    stopCamera();
    const attempt = cameraAttemptRef.current;
    setCameraError("");
    setCameraLoading(true);

    const isSecure =
      window.isSecureContext ||
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";

    if (!isSecure) {
      setCameraError("ต้องเปิดผ่าน HTTPS หรือ localhost จึงจะใช้กล้องได้");
      setCameraLoading(false);
      setCameraOpen(true);
      return;
    }

    const legacyNavigator = navigator as Navigator & {
      getUserMedia?: LegacyGetUserMedia;
      webkitGetUserMedia?: LegacyGetUserMedia;
      mozGetUserMedia?: LegacyGetUserMedia;
      msGetUserMedia?: LegacyGetUserMedia;
    };
    const legacyGetUserMedia = legacyNavigator.getUserMedia || legacyNavigator.webkitGetUserMedia ||
      legacyNavigator.mozGetUserMedia || legacyNavigator.msGetUserMedia;

    const getStream = (constraints: MediaStreamConstraints) => {
      if (navigator.mediaDevices?.getUserMedia) {
        return navigator.mediaDevices.getUserMedia(constraints);
      }
      if (legacyGetUserMedia) {
        return new Promise<MediaStream>((resolve, reject) => {
          legacyGetUserMedia.call(navigator,
            constraints,
            (stream) => resolve(stream),
            (error) => reject(error),
          );
        });
      }
      return Promise.reject(new Error("GET_USER_MEDIA_NOT_SUPPORTED"));
    };

    if (!navigator.mediaDevices?.getUserMedia && !legacyGetUserMedia) {
      setCameraError("เบราว์เซอร์นี้ไม่รองรับการเข้าถึงกล้อง");
      setCameraLoading(false);
      setCameraOpen(true);
      return;
    }

    const DetectorCtor = (window as Window & {
      BarcodeDetector?: new (options: { formats: string[] }) => QRDetector;
    }).BarcodeDetector;

    try {
      let stream: MediaStream;
      try {
        const preferredConstraints = preferredCameraId
          ? { deviceId: { exact: preferredCameraId } }
          : { facingMode: { ideal: "environment" } };

        stream = await getStream({
          video: preferredConstraints,
        });
      } catch (error) {
        const name = (error as DOMException | undefined)?.name;
        if (attempt !== cameraAttemptRef.current || name === "NotAllowedError" || name === "PermissionDeniedError") throw error;
        // Fallback for devices/browsers that cannot satisfy facingMode constraint.
        stream = await getStream({ video: true });
      }

      if (attempt !== cameraAttemptRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      detectorRef.current = DetectorCtor
        ? new DetectorCtor({ formats: ["qr_code"] })
        : null;
      setCameraOpen(true);
      void refreshCameraDevices();

      const activeTrack = stream.getVideoTracks()[0];
      const activeDeviceId = activeTrack?.getSettings().deviceId;
      if (activeDeviceId) {
        setSelectedCameraId(activeDeviceId);
      }

      setTimeout(() => {
        const video = videoRef.current;
        if (!video || attempt !== cameraAttemptRef.current) return;
        video.srcObject = stream;
        void video.play().then(() => {
          if (attempt !== cameraAttemptRef.current) return;
          setCameraReady(true);
          void scanFrame();
        }).catch(() => {
          if (attempt !== cameraAttemptRef.current) return;
          stopCamera();
          setCameraError("ไม่สามารถแสดงภาพจากกล้องได้ กรุณาลองใหม่");
        });
      }, 0);
    } catch (error) {
      if (attempt !== cameraAttemptRef.current) return;
      stopCamera();
      const domError = error as DOMException | undefined;
      if (domError?.name === "NotAllowedError" || domError?.name === "PermissionDeniedError") {
        setCameraError("ไม่สามารถเปิดกล้องได้ กรุณาอนุญาตสิทธิ์กล้องในเบราว์เซอร์");
      } else if (domError?.name === "NotFoundError") {
        setCameraError("ไม่พบอุปกรณ์กล้องบนเครื่องนี้");
      } else if (domError?.name === "NotReadableError") {
        setCameraError("กล้องกำลังถูกใช้งานโดยแอปอื่น กรุณาปิดแอปนั้นแล้วลองใหม่");
      } else {
        setCameraError("ไม่สามารถเปิดกล้องได้ กรุณาตรวจสอบสิทธิ์และการเชื่อมต่อกล้อง");
      }
      setCameraOpen(true);
    } finally {
      if (attempt === cameraAttemptRef.current) setCameraLoading(false);
    }
  };

  const handleCameraSelection = (deviceId: string) => {
    setSelectedCameraId(deviceId);
    void openCameraScanner(deviceId);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const STEPS: { n: WizardStep; title: string; hint: string }[] = [
    { n: 1, title: "เครื่องจักร", hint: "สแกน QR" },
    { n: 2, title: "อาการเสีย", hint: "ปัญหาและความเร่งด่วน" },
    { n: 3, title: "การเข้าพื้นที่", hint: "เวลาและข้อจำกัด" },
    { n: 4, title: "ตรวจสอบและส่ง", hint: "ยืนยันข้อมูล" },
  ];

  const machineFields: Array<{
    id: string;
    label: string;
    value: string;
    set: (v: string) => void;
    placeholder: string;
  }> = [
    { id: "asset_id", label: "รหัสทรัพย์สิน", value: assetId, set: setAssetId, placeholder: "เช่น MCH-PR-2041" },
    { id: "asset_type", label: "ประเภทเครื่อง", value: assetType, set: setAssetType, placeholder: "เช่น Hydraulic Press" },
    { id: "machine_number", label: "เลขเครื่อง", value: machineNumber, set: setMachineNumber, placeholder: "เช่น HP-2041" },
    { id: "machine_zone", label: "โซน", value: machineZone, set: setMachineZone, placeholder: "เช่น ZONE-B2" },
    { id: "building", label: "อาคาร", value: locationBuilding, set: setLocationBuilding, placeholder: "เช่น อาคาร B" },
    { id: "floor", label: "ชั้น", value: locationFloor, set: setLocationFloor, placeholder: "เช่น ชั้น 2" },
    { id: "line", label: "ไลน์ผลิต", value: locationLine, set: setLocationLine, placeholder: "เช่น Line 3" },
  ];

  const hasLocation = [machineZone, locationBuilding, locationFloor, locationLine].some((value) => value.trim());
  const requiresMachineField = (id: string) =>
    !registeredMachineId || !["machine_zone", "building", "floor", "line"].includes(id);
  const machineComplete = machineFields.every(({ id, value }) => !requiresMachineField(id) || value.trim())
    && (!registeredMachineId || hasLocation);
  const step2Errors = {
    category: !category,
    issueMessage: !issueMessage.trim(),
    issueDescription: !issueDescription.trim(),
    priority: !priority,
  };
  const step2Complete = !Object.values(step2Errors).some(Boolean);

  const stepSummary = (n: WizardStep) => {
    if (n === 1) return assetId ? assetId : "สแกน QR";
    if (n === 2) return priority ? PRIORITY_LABEL[priority] : "ปัญหาและความเร่งด่วน";
    if (n === 3) return accessRequired ? "ต้องขออนุญาต" : "เข้าได้ทันที";
    return "ยืนยันข้อมูล";
  };

  const goToStep = (n: WizardStep) => {
    setStep(n);
    stepEnteredAtRef.current = Date.now();
    setShowErrors(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const goNext = () => {
    if (step === 1 && !machineComplete) {
      setShowErrors(true);
      notify.error(manualEntry ? "กรุณากรอกข้อมูลเครื่องจักรให้ครบทุกช่อง" : "กรุณาสแกน QR หรือกรอกข้อมูลเครื่องจักรก่อน");
      return;
    }
    if (step === 2 && !step2Complete) {
      setShowErrors(true);
      notify.error("กรุณากรอกข้อมูลที่มีเครื่องหมาย * ให้ครบ");
      return;
    }
    if (step < 4) goToStep((step + 1) as WizardStep);
  };

  // A step can be opened once every step before it is complete, so filled-in data can be browsed back and forth.
  const canReachStep = (n: WizardStep) =>
    n === 1 || (machineComplete && (n === 2 || step2Complete));

  /** Dev-only: fills all four steps with sample data for clicking through the flow. */
  const fillTestData = () => {
    const asset = QR_ASSET_CATALOG[0];
    setQrManualInput(asset.qr_code);
    setManualEntry(false);
    setCodeInputOpen(false);
    setAssetId(asset.asset_id);
    setAssetType(asset.asset_type);
    setMachineNumber(asset.machine_number);
    setMachineZone(asset.machine_zone);
    setLocationBuilding(asset.location_building);
    setLocationFloor(asset.location_floor);
    setLocationLine(asset.location_line);
    setMachineSource("qr");
    suggestedCategoryRef.current = asset.suggested_job_type;
    setReportedDateFromQr(asset.reported_date_from_qr);
    setReportedTimeFromQr(asset.reported_time_from_qr);
    setCategory("pneumatic-hydraulic");
    setSymptom("noise");
    setFrequency("repeated");
    setOperability("degraded");
    setPriority("high");
    setIssueMessage("เครื่องอัดมีเสียงกระแทกและแรงอัดตก");
    setIssueDescription(
      "มีเสียงกระแทกดังจากชุดไฮดรอลิกทุกครั้งที่กดลง แรงอัดไม่ถึงค่าที่ตั้งไว้ เกิดซ้ำตั้งแต่เช้า ลองรีสตาร์ทแล้วอาการยังอยู่",
    );
    setAccessRequired(true);
    setAccessTimeWindow("08:00-12:00");
    setAdditionalNote("[ข้อมูลทดสอบ] ต้องสวม PPE · ติดต่อหัวหน้ากะก่อนเข้า");
    setShowErrors(false);
    notify.info("กรอกข้อมูลทดสอบครบ 4 ขั้นตอนแล้ว", {
      description: "กดขั้นตอนด้านซ้ายหรือปุ่มถัดไปเพื่อดูแต่ละขั้น",
    });
  };

  const renderStepCircle = (s: { n: WizardStep; title: string }) => {
    const done = s.n < step;
    const current = s.n === step;
    const reachable = !current && canReachStep(s.n);
    return (
      <button
        type="button"
        disabled={!reachable}
        onClick={() => goToStep(s.n)}
        aria-current={current ? "step" : undefined}
        aria-label={`ขั้นตอนที่ ${s.n} ${s.title}${done ? " (เสร็จแล้ว แก้ไขได้)" : reachable ? " (ไปขั้นนี้ได้)" : ""}`}
        className={cn(
          "relative h-9 w-9 shrink-0 rounded-full grid place-items-center text-sm font-bold transition-colors disabled:cursor-default",
          done && "bg-success text-success-foreground hover:opacity-90",
          current && "bg-primary text-primary-foreground ring-4 ring-primary/15",
          !done && !current && "bg-card border-2 border-input text-muted-foreground",
          !done && reachable && "border-primary/50 text-primary hover:bg-primary/10",
        )}
      >
        {done ? <Check className="h-4 w-4" strokeWidth={3} /> : s.n}
      </button>
    );
  };

  const symptomLabel = SYMPTOM_OPTIONS.find((o) => o.value === symptom)?.label ?? "-";
  const frequencyLabel = FREQUENCY_OPTIONS.find((o) => o.value === frequency)?.label ?? "-";
  const operabilityLabel = OPERABILITY_OPTIONS.find((o) => o.value === operability)?.label ?? "-";
  const categoryLabel = CATEGORIES.find((c) => c.value === category)?.label ?? "-";

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Top bar */}
      <AppNavbar
        role="requester"
        profileSummary={[
          { label: "งานที่ฉันแจ้ง", value: myRequests.length, dot: "bg-slate-500" },
          { label: "งานวิกฤติ", value: myRequests.filter((request) => request.priority === "critical").length, dot: "bg-red-500" },
          { label: "แจ้งเตือนที่ยังไม่อ่าน", value: unreadCount, dot: "bg-blue-500" },
          { label: "เสร็จสิ้น", value: myRequests.filter((request) => request.status === "complete").length, dot: "bg-emerald-500" },
        ]}
        subtitle="Requester"
        title="แจ้งซ่อม"
        className="sticky top-0 z-20"
        actions={
          <div className="flex items-center gap-1 sm:gap-2">
            {useServerTrial ? (
              <Button type="button" variant="ghost" className="text-primary-foreground hover:bg-white/10"
                onClick={() => navigate("/work-orders")}>จัดการงานซ่อม</Button>
            ) : <Button
              variant="ghost"
              size="icon"
              className="text-primary-foreground hover:bg-white/10 relative"
              onClick={() => navigate("/notifications")}
              aria-label="ศูนย์แจ้งเตือน"
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 rounded-full bg-secondary text-secondary-foreground text-[10px] leading-4 text-center px-1">
                  {Math.min(unreadCount, 99)}
                </span>
              )}
            </Button>}
            <Button
              variant="ghost"
              size="icon"
              className="text-primary-foreground hover:bg-white/10 relative"
              onClick={() => setHistoryOpen((prev) => !prev)}
              aria-label="ดูประวัติรายการที่ฉันแจ้ง"
            >
              <History className="h-5 w-5" />
              {myRequests.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 rounded-full bg-secondary text-secondary-foreground text-[10px] leading-4 text-center px-1">
                  {Math.min(myRequests.length, 99)}
                </span>
              )}
            </Button>
          </div>
        }
      />

      {ordersError && <p role="alert" className="mx-auto mt-4 text-sm text-destructive">{ordersError}</p>}
      {submitted ? (
        <main className="flex-1 w-full max-w-xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
          <Card className="p-6 sm:p-10 shadow-card flex flex-col items-center text-center gap-5 animate-slide-up">
            <div className="h-20 w-20 rounded-full bg-success/10 grid place-items-center">
              <div className="h-14 w-14 rounded-full bg-success text-success-foreground grid place-items-center">
                <Check className="h-8 w-8" strokeWidth={2.5} />
              </div>
            </div>
            <div className="space-y-1.5">
              <h1 className="text-2xl font-semibold">ส่งใบแจ้งซ่อมเรียบร้อย</h1>
              <p className="text-muted-foreground">
                {useServerTrial ? "บันทึกใบแล้ว คุณเปิดใบนี้เพื่อมอบหมายงานหรือเปลี่ยนสถานะได้" : "งานถูกส่งเข้ากระดานช่างแล้ว คุณจะได้รับการแจ้งเตือนเมื่อมีความคืบหน้า"}
              </p>
            </div>
            <div className="rounded-xl bg-muted px-7 py-3.5">
              <div className="text-xs text-muted-foreground">เลขที่ใบแจ้งซ่อม</div>
              <div className="text-2xl font-semibold tracking-wide font-mono">{submitted.request_id}</div>
            </div>
            <div className="text-sm text-muted-foreground">
              {submitted.asset_name} · <PriorityBadge priority={submitted.priority} className="align-middle text-[10px] px-1.5 py-0.5" />
            </div>
            <div className="flex flex-col sm:flex-row gap-3 w-full pt-2">
              <Button type="button" size="lg" className="flex-1 h-12 text-base"
                onClick={() => useServerTrial ? navigate("/work-orders") : setHistoryOpen(true)}>
                <ClipboardList className="h-4 w-4" />
                {useServerTrial ? "จัดการงานซ่อม" : "ดูรายการที่ฉันแจ้ง"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="flex-1 h-12 text-base"
                onClick={() => {
                  setSubmitted(null);
                  goToStep(1);
                }}
              >
                แจ้งซ่อมรายการใหม่
              </Button>
            </div>
          </Card>
        </main>
      ) : (
        <form onSubmit={handleSubmit} className="flex-1 flex flex-col" noValidate>
          <div className={cn(WIZARD_GRID, "flex-1 pt-6 pb-8 lg:items-start")}>
          {/* Left: vertical stepper (desktop) */}
          <aside className="hidden lg:block sticky top-24">
            <nav aria-label="ขั้นตอนการแจ้งซ่อม" className="rounded-2xl border bg-card shadow-card p-5">
              <div className="text-xs font-bold tracking-wider text-muted-foreground mb-4">ขั้นตอนการแจ้งซ่อม</div>
              <ol>
                {STEPS.map((s, i) => {
                  const done = s.n < step;
                  const current = s.n === step;
                  return (
                    <li key={s.n} className="relative flex gap-3 pb-7 last:pb-0">
                      {i < STEPS.length - 1 && (
                        <span
                          aria-hidden="true"
                          className={cn(
                            "absolute left-[17px] top-11 bottom-1.5 w-[3px] rounded-full",
                            done ? "bg-success" : "bg-border",
                          )}
                        />
                      )}
                      {renderStepCircle(s)}
                      <div className="min-w-0 pt-1">
                        <div
                          className={cn(
                            "font-semibold leading-tight",
                            current ? "text-primary" : done ? "text-foreground" : "text-muted-foreground",
                          )}
                        >
                          {s.title}
                        </div>
                        <div className="text-sm text-muted-foreground leading-snug truncate">
                          {done || current ? stepSummary(s.n) : s.hint}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
              <div className="mt-5 pt-4 border-t space-y-2">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>ความคืบหน้า</span>
                  <span className="font-semibold text-foreground">{step - 1} / 4</span>
                </div>
                <div className="h-2 rounded-full bg-muted overflow-hidden">
                  <div className="h-full rounded-full bg-success transition-all" style={{ width: `${((step - 1) / 4) * 100}%` }} />
                </div>
              </div>
            </nav>
          </aside>

          <main className="min-w-0 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <h1 className="text-2xl font-semibold">แจ้งซ่อมใหม่</h1>
                <p className="text-muted-foreground">ทำทีละขั้นตอน ใช้เวลาประมาณ 1–2 นาที</p>
              </div>
              {import.meta.env.DEV && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 border-dashed border-amber-500 bg-amber-50 text-amber-800 hover:bg-amber-100 hover:text-amber-900"
                  onClick={fillTestData}
                >
                  <FlaskConical className="h-4 w-4" />
                  กรอกข้อมูลทดสอบ
                  <span className="rounded bg-amber-200 px-1.5 text-[10px] font-bold tracking-wider">DEV</span>
                </Button>
              )}
            </div>

            {/* Stepper (mobile / tablet) */}
            <nav aria-label="ขั้นตอนการแจ้งซ่อม" className="lg:hidden rounded-2xl border bg-card shadow-card px-2 py-4 sm:px-4">
              <ol className="flex">
                {STEPS.map((s, i) => {
                  const done = s.n < step;
                  const current = s.n === step;
                  return (
                    <li key={s.n} className="relative flex-1 flex flex-col items-center text-center gap-1.5">
                      {i < STEPS.length - 1 && (
                        <span
                          aria-hidden="true"
                          className={cn(
                            "absolute top-[18px] left-[calc(50%+26px)] right-[calc(-50%+26px)] h-[3px] rounded-full",
                            done ? "bg-success" : "bg-border",
                          )}
                        />
                      )}
                      {renderStepCircle(s)}
                      <span
                        className={cn(
                          "text-xs sm:text-sm font-semibold leading-tight",
                          current ? "text-primary" : done ? "text-foreground" : "text-muted-foreground",
                        )}
                      >
                        {s.title}
                      </span>
                      <span className="hidden sm:block text-xs text-muted-foreground leading-tight">
                        {done || current ? stepSummary(s.n) : s.hint}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </nav>

            <Card className="p-5 sm:p-7 shadow-card space-y-6 animate-slide-up" key={step}>
              <div className="space-y-1">
                <span className="text-xs font-bold tracking-wider text-primary">ขั้นตอนที่ {step} จาก 4</span>
                <h2 className="text-xl font-semibold">
                  {step === 1 && "เครื่องไหนมีปัญหา?"}
                  {step === 2 && "เกิดปัญหาอะไรกับเครื่อง?"}
                  {step === 3 && "ช่างเข้าไปที่เครื่องได้อย่างไร?"}
                  {step === 4 && "ตรวจสอบก่อนส่ง"}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {step === 1 && "สแกน QR ที่ติดบนตัวเครื่อง ระบบจะเติมรหัสทรัพย์สิน ประเภท และตำแหน่งให้อัตโนมัติ"}
                  {step === 2 && "ยิ่งระบุชัด ช่างยิ่งเตรียมเครื่องมือและอะไหล่ได้ถูกตั้งแต่ครั้งแรก"}
                  {step === 3 && "ช่วยให้ช่างวางแผนเข้าหน้างานได้โดยไม่ต้องโทรถามซ้ำ"}
                  {step === 4 && "กด \"แก้ไข\" เพื่อกลับไปแก้ขั้นตอนนั้น ข้อมูลส่วนอื่นจะยังอยู่ครบ"}
                </p>
              </div>

              {/* STEP 1 — Machine */}
              {step === 1 && (
                <div className="space-y-5">
                  {machineSource === "qr" && !manualEntry ? (
                    <div className="rounded-xl border border-success/30 bg-success/5 p-4 sm:p-5 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <span className="h-10 w-10 shrink-0 rounded-full bg-success text-success-foreground grid place-items-center">
                            <Check className="h-5 w-5" strokeWidth={3} />
                          </span>
                          <div>
                            <div className="text-sm font-bold text-success">พบเครื่องจักรแล้ว</div>
                            <div className="text-lg font-semibold leading-tight">
                              {assetId} · {assetType}
                            </div>
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          className="h-11"
                          onClick={() => {
                            clearMachine();
                            setQrManualInput("");
                          }}
                        >
                          ไม่ใช่เครื่องนี้? เปลี่ยน
                        </Button>
                      </div>
                      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {[
                          ["เลขเครื่อง", machineNumber],
                          ["โซน", machineZone],
                          ["อาคาร / ชั้น", `${locationBuilding} · ${locationFloor}`],
                          ["ไลน์ผลิต", locationLine],
                        ].map(([k, v]) => (
                          <div key={k} className="rounded-lg bg-card px-3.5 py-2.5">
                            <dt className="text-xs text-muted-foreground">{k}</dt>
                            <dd className="font-semibold">{v}</dd>
                          </div>
                        ))}
                      </dl>
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <QrCode className="h-3.5 w-3.5" />
                        ข้อมูลจาก QR · ไม่ต้องกรอกเอง
                      </p>
                    </div>
                  ) : !manualEntry ? (
                    <div
                      className={cn(
                        "rounded-xl border-2 border-dashed bg-primary/[0.03] p-5 sm:p-7 flex flex-col items-center text-center gap-4",
                        showErrors ? "border-destructive/60" : "border-primary/35",
                      )}
                    >
                      <span className="h-16 w-16 rounded-2xl bg-primary/10 text-primary grid place-items-center">
                        <QrCode className="h-8 w-8" />
                      </span>
                      <div className="space-y-0.5">
                        <div className="text-lg font-semibold">สแกน QR Code ที่ตัวเครื่อง</div>
                        <div className="text-sm text-muted-foreground">วิธีที่เร็วที่สุด · ไม่ต้องพิมพ์ข้อมูลเอง</div>
                      </div>
                      <Button
                        type="button"
                        size="lg"
                        className="h-12 px-7 text-base font-semibold"
                        disabled={cameraLoading}
                        onClick={() => void openCameraScanner()}
                      >
                        <Camera className="h-5 w-5" />
                        เปิดกล้องสแกน
                      </Button>
                      <div className="flex flex-wrap items-center justify-center gap-1">
                        <span className="text-sm text-muted-foreground">หรือ</span>
                        <input
                          ref={qrImageInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => void handlePickQrImage(e.target.files)}
                        />
                        <Button
                          type="button"
                          variant="link"
                          className="h-11 px-2"
                          disabled={imageScanLoading}
                          onClick={() => qrImageInputRef.current?.click()}
                        >
                          <ImagePlus className="h-4 w-4" />
                          {imageScanLoading ? "กำลังสแกนรูป..." : "อัปโหลดรูป QR"}
                        </Button>
                        <span className="text-muted-foreground" aria-hidden="true">·</span>
                        <Button
                          type="button"
                          variant="link"
                          className="h-11 px-2"
                          aria-expanded={codeInputOpen}
                          onClick={() => setCodeInputOpen((prev) => !prev)}
                        >
                          <Keyboard className="h-4 w-4" />
                          พิมพ์รหัสเครื่อง
                        </Button>
                      </div>
                      {codeInputOpen && (
                        <div className="w-full max-w-md text-left space-y-2">
                          <Label htmlFor="qr_code_input" className="sr-only">
                            รหัส QR หรือรหัสเครื่อง
                          </Label>
                          <div className="relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                            <Input
                              id="qr_code_input"
                              autoFocus
                              className="h-12 pl-9 text-base bg-card"
                              value={qrManualInput}
                              onChange={(e) => setQrManualInput(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  if (filteredQrAssets[0]) applyScanResult(filteredQrAssets[0].qr_code);
                                }
                              }}
                              placeholder="เช่น MCH-PR-2041 หรือ Line 3"
                            />
                          </div>
                          {qrManualInput.trim() && (
                            <div className="rounded-lg border bg-card divide-y overflow-hidden">
                              {filteredQrAssets.length === 0 ? (
                                <div className="px-3 py-3 text-sm text-muted-foreground">ไม่พบเครื่องที่ตรงกับคำค้น</div>
                              ) : (
                                filteredQrAssets.map((asset) => (
                                  <button
                                    key={asset.qr_code}
                                    type="button"
                                    onClick={() => applyScanResult(asset.qr_code)}
                                    className="w-full px-3.5 py-2.5 text-left hover:bg-muted transition-colors"
                                  >
                                    <div className="font-semibold">
                                      {asset.asset_id} · {asset.asset_type}
                                    </div>
                                    <div className="text-xs text-muted-foreground">
                                      {asset.location_building} / {asset.location_floor} / {asset.location_line}
                                    </div>
                                  </button>
                                ))
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/[0.05] px-4 py-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="h-10 w-10 shrink-0 rounded-lg bg-primary/10 text-primary grid place-items-center">
                            <QrCode className="h-5 w-5" />
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold">มี QR ที่ตัวเครื่องไหม?</div>
                            <div className="text-sm text-muted-foreground">สแกนแทนได้ เร็วกว่าและไม่ต้องพิมพ์เอง</div>
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          className="h-11 px-5 border-primary text-primary font-semibold hover:bg-primary hover:text-primary-foreground"
                          onClick={() => {
                            // Typed-in details are not QR data: clear them so they are not shown as "ข้อมูลจาก QR".
                            if (machineSource !== "qr") clearMachine();
                            setManualEntry(false);
                            setShowErrors(false);
                          }}
                        >
                          <Camera className="h-4 w-4" />
                          กลับไปสแกน QR
                        </Button>
                      </div>
                      <h3 className="font-semibold pt-1">กรอกข้อมูลเครื่องจักรเอง</h3>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="machine-search" className="text-xs">ค้นหาในทะเบียนเครื่องจักร</Label>
                          <Input id="machine-search" type="search" value={machineSearch} onChange={(e) => setMachineSearch(e.target.value)} placeholder="รหัส ชื่อ หรือสถานที่" />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="registered-machine" className="text-xs">เครื่องจักรจากทะเบียน</Label>
                          <select id="registered-machine" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={registeredMachineId} onChange={(e) => selectRegisteredMachine(e.target.value)}>
                            <option value="" disabled>เลือกเครื่องจักร</option>
                            {machines.filter((machine) => machine.id === registeredMachineId || matches(machineSearch, machine.code, machine.name, machine.location)).map((machine) => (
                              <option key={machine.id} value={machine.id}>{[machine.code, machine.name, machine.location].filter(Boolean).join(" · ")}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div className="grid sm:grid-cols-3 gap-4">
                        {machineFields.map((f) => {
                          const required = requiresMachineField(f.id);
                          const invalid = showErrors && !f.value.trim() && (required || (f.id === "machine_zone" && !hasLocation));
                          return (
                            <div key={f.id} className="space-y-1.5">
                              <Label htmlFor={f.id} className="font-semibold">
                                {f.label} {(required || (f.id === "machine_zone" && !hasLocation)) && <span className="text-destructive">*</span>}
                              </Label>
                              <Input
                                id={f.id}
                                value={f.value}
                                onChange={(e) => {
                                  f.set(e.target.value);
                                  if (required) setRegisteredMachineId("");
                                  setMachineSource("manual");
                                }}
                                placeholder={f.placeholder}
                                aria-invalid={invalid}
                                className={cn("h-11 bg-card", invalid && "border-destructive")}
                              />
                              {invalid && <p className="text-xs text-destructive">กรุณากรอก{f.label}</p>}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {!manualEntry && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/[0.05] px-4 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="h-10 w-10 shrink-0 rounded-lg bg-primary/10 text-primary grid place-items-center">
                          <Keyboard className="h-5 w-5" />
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold">ไม่มี QR หรือสแกนไม่ได้?</div>
                          <div className="text-sm text-muted-foreground">กรอกรหัสและตำแหน่งเครื่องเองได้</div>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        className="h-11 px-5 border-primary text-primary font-semibold hover:bg-primary hover:text-primary-foreground"
                        onClick={() => {
                          setManualEntry(true);
                          setShowErrors(false);
                        }}
                      >
                        <PencilLine className="h-4 w-4" />
                        กรอกข้อมูลเครื่องเอง
                      </Button>
                    </div>
                  )}

                  <p className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Info className="h-4 w-4 shrink-0" />
                    วันและเวลาแจ้งซ่อมจะบันทึกให้อัตโนมัติเมื่อกดส่ง
                  </p>
                </div>
              )}

              {/* STEP 2 — Issue */}
              {step === 2 && (
                <div className="space-y-7">
                  <div className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm w-fit max-w-full">
                    <QrCode className="h-4 w-4 text-muted-foreground shrink-0" />
                    <span className="font-semibold truncate">{assetId}</span>
                    <span className="text-muted-foreground truncate">· {locationLine}</span>
                    <button type="button" className="font-semibold text-primary hover:underline ml-1" onClick={() => goToStep(1)}>
                      เปลี่ยน
                    </button>
                  </div>

                  <fieldset className="space-y-3">
                    <legend className="font-semibold mb-3">
                      ประเภทงานซ่อม <span className="text-destructive">*</span>
                      {machineSource === "qr" && category && category === suggestedCategoryRef.current && (
                        <span className="ml-2 text-xs font-normal text-muted-foreground">(ระบบเลือกให้จาก QR · เปลี่ยนได้)</span>
                      )}
                    </legend>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                      {CATEGORIES.map((c) => {
                        const Icon = c.icon;
                        const active = category === c.value;
                        return (
                          <button
                            key={c.value}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setCategory(c.value)}
                            className={cn(
                              "min-h-[84px] p-3 rounded-xl border flex flex-col items-center justify-center gap-1.5 text-center transition-all duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25",
                              active
                                ? "border-2 border-primary bg-primary/5 text-primary ring-4 ring-primary/10"
                                : "group border-input bg-card hover:-translate-y-1 hover:border-primary/60 hover:shadow-[0_8px_18px_-8px_hsl(var(--foreground)/0.35)] motion-reduce:hover:translate-y-0",
                            )}
                          >
                            <Icon
                              className={cn(
                                "h-5 w-5 transition-transform duration-150 motion-reduce:transition-none",
                                active ? "text-primary" : "text-muted-foreground group-hover:text-primary group-hover:scale-[1.2]",
                              )}
                            />
                            {/* Thai has no spaces between words, so the browser may split mid-word;
                                keep each "/"-separated part whole and only wrap between parts. */}
                            <span className="text-sm font-medium leading-snug">
                              {c.label.split(" / ").map((part, i) => (
                                <span key={part}>
                                  {i > 0 && " "}
                                  <span className="whitespace-nowrap">
                                    {i > 0 && "/ "}
                                    {part}
                                  </span>
                                </span>
                              ))}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    {showErrors && step2Errors.category && <p className="text-xs text-destructive">กรุณาเลือกประเภทงานซ่อม</p>}
                  </fieldset>

                  <fieldset className="space-y-3">
                    <legend className="font-semibold mb-3">อาการที่พบ</legend>
                    <div className="flex flex-wrap gap-2.5">
                      {SYMPTOM_OPTIONS.map((o) => (
                        <ChoiceChip key={o.value} active={symptom === o.value} onClick={() => setSymptom(o.value)}>
                          {o.label}
                        </ChoiceChip>
                      ))}
                    </div>
                  </fieldset>

                  <div className="space-y-1.5">
                    <Label htmlFor="issue_message" className="font-semibold">
                      สรุปปัญหาสั้น ๆ <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="issue_message"
                      value={issueMessage}
                      onChange={(e) => setIssueMessage(e.target.value)}
                      placeholder="เช่น เครื่องอัดหยุดเองระหว่างทำงาน"
                      aria-invalid={showErrors && step2Errors.issueMessage}
                      className={cn("h-11 bg-card", showErrors && step2Errors.issueMessage && "border-destructive")}
                    />
                    {showErrors && step2Errors.issueMessage && <p className="text-xs text-destructive">กรุณาสรุปปัญหา</p>}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="issue" className="font-semibold">
                      อธิบายอาการ <span className="text-destructive">*</span>
                    </Label>
                    <Textarea
                      id="issue"
                      rows={4}
                      value={issueDescription}
                      onChange={(e) => setIssueDescription(e.target.value)}
                      placeholder="เช่น เกิดตอนไหน มีเสียง/กลิ่น/ไฟเตือนอะไร ลองแก้อะไรไปแล้วบ้าง"
                      aria-invalid={showErrors && step2Errors.issueDescription}
                      className={cn("bg-card text-base", showErrors && step2Errors.issueDescription && "border-destructive")}
                    />
                    {showErrors && step2Errors.issueDescription && <p className="text-xs text-destructive">กรุณาอธิบายอาการ</p>}
                  </div>

                  <div className="space-y-5">
                    <SegmentedControl<FrequencyType>
                      label="เกิดบ่อยแค่ไหน"
                      options={FREQUENCY_OPTIONS}
                      value={frequency}
                      onChange={setFrequency}
                    />
                    <SegmentedControl<OperabilityType>
                      label="สภาพเครื่องตอนนี้"
                      options={OPERABILITY_OPTIONS.map((o) => ({ ...o, dot: OPERABILITY_DOT[o.value] }))}
                      value={operability}
                      onChange={setOperability}
                    />
                  </div>

                  <fieldset className="space-y-3">
                    <legend className="font-semibold mb-3">
                      ความเร่งด่วน <span className="text-destructive">*</span>
                    </legend>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {PRIORITIES.map((p) => {
                        const active = priority === p;
                        return (
                          <button
                            key={p}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setPriority(p)}
                            className={cn(
                              "p-3.5 rounded-xl border text-left space-y-2 transition-all duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25",
                              active
                                ? PRIORITY_ACTIVE[p]
                                : cn(
                                    "group border-input bg-card hover:-translate-y-1 hover:shadow-[0_8px_18px_-8px_hsl(var(--foreground)/0.35)] motion-reduce:hover:translate-y-0",
                                    PRIORITY_HOVER[p],
                                  ),
                            )}
                          >
                            <span
                              className={cn(
                                "inline-block origin-left transition-transform duration-150 motion-reduce:transition-none",
                                !active && "group-hover:scale-110",
                              )}
                            >
                              <PriorityBadge priority={p} />
                            </span>
                            {/* Wrap only at the spaces in the hint, never inside a Thai word. */}
                            <div className="text-sm text-muted-foreground leading-snug">
                              {PRIORITY_HINT[p].split(" ").map((part, i) => (
                                <span key={part}>
                                  {i > 0 && " "}
                                  <span className="whitespace-nowrap">{part}</span>
                                </span>
                              ))}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    {showErrors && step2Errors.priority && <p className="text-xs text-destructive">กรุณาเลือกความเร่งด่วน</p>}
                  </fieldset>

                  {!useServerTrial && <div className="space-y-3">
                    <div>
                      <span className="font-semibold">รูปภาพ / เอกสาร</span>
                      <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary">แนะนำ</span>
                      <p className="text-sm text-muted-foreground mt-0.5">รูปช่วยให้ช่างประเมินงานได้เร็วกว่าข้อความ (สูงสุด {MAX_ATTACHMENTS} ไฟล์ · ไฟล์ละไม่เกิน {MAX_ATTACHMENT_BYTES / 1024 / 1024} MB)</p>
                    </div>
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept={ATTACHMENT_ACCEPT}
                      multiple
                      className="hidden"
                      onChange={(e) => handlePickPhotos(e.target.files)}
                    />
                    <div className="flex flex-wrap gap-3">
                      {attachments.map((attachment) => {
                        const isImg = isImageAttachment(attachment);
                        return (
                          <div
                            key={attachment.attachment_id}
                            className="relative h-28 w-28 sm:h-32 sm:w-32 rounded-xl overflow-hidden border bg-card group"
                          >
                            <button
                              type="button"
                              className="h-full w-full grid place-items-center p-1"
                              onClick={() => {
                                if (isImg) setPreviewImage({ url: attachment.url, name: attachment.name });
                                else window.open(attachment.url, "_blank");
                              }}
                              aria-label={`ดู ${attachment.name}`}
                            >
                              {isImg ? (
                                <img src={attachment.url} alt="" className="max-h-full max-w-full object-contain rounded-lg" />
                              ) : (
                                <span className="text-[11px] text-muted-foreground px-2 text-center">
                                  <FileText className="h-5 w-5 mx-auto mb-1 text-primary" />
                                  <span className="line-clamp-2">{attachment.name}</span>
                                </span>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => removeAttachment(attachment.attachment_id)}
                              className="absolute top-1.5 right-1.5 h-7 w-7 rounded-full bg-foreground/85 text-background grid place-items-center hover:bg-destructive"
                              aria-label={`ลบ ${attachment.name}`}
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })}
                      {attachments.length < MAX_ATTACHMENTS && (
                        <button
                          type="button"
                          onClick={() => photoInputRef.current?.click()}
                          className="h-28 w-28 sm:h-32 sm:w-32 rounded-xl border-2 border-dashed border-primary/40 bg-primary/[0.03] text-primary flex flex-col items-center justify-center gap-1.5 text-sm font-semibold hover:bg-primary/[0.06] transition-colors"
                        >
                          <Camera className="h-7 w-7" />
                          ถ่าย / เลือกรูป
                        </button>
                      )}
                    </div>
                  </div>}
                </div>
              )}

              {/* STEP 3 — Access */}
              {step === 3 && (
                <div className="space-y-7">
                  <div className="flex items-center gap-3 rounded-xl bg-muted px-4 py-3">
                    <span className="h-9 w-9 shrink-0 rounded-lg bg-card text-primary grid place-items-center">
                      <MapPin className="h-5 w-5" />
                    </span>
                    <div>
                      <div className="font-semibold">
                        {machineZone} · {locationBuilding} · {locationFloor} · {locationLine}
                      </div>
                      <div className="text-xs text-muted-foreground">{machineSource === "qr" ? "ตำแหน่งจาก QR" : "ตำแหน่งที่กรอก"}</div>
                    </div>
                  </div>

                  <fieldset>
                    <legend className="font-semibold mb-3">
                      ข้อจำกัดการเข้าพื้นที่ <span className="text-destructive">*</span>
                    </legend>
                    <div className="grid sm:grid-cols-2 gap-3" role="radiogroup">
                      {[
                        { value: false, title: "เข้าได้ทันที", hint: "ไม่ต้องขออนุญาต ช่างเข้าไปซ่อมได้เลย", icon: DoorOpen },
                        { value: true, title: "ต้องขออนุญาตก่อน", hint: "ช่างต้องติดต่อผู้รับผิดชอบพื้นที่ก่อนเข้า", icon: ShieldAlert },
                      ].map((o) => {
                        const active = accessRequired === o.value;
                        const Icon = o.icon;
                        return (
                          <button
                            key={o.title}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => setAccessRequired(o.value)}
                            className={cn(
                              "flex items-start gap-3.5 p-4 rounded-xl border text-left transition-all",
                              active ? "border-2 border-primary bg-primary/5 ring-4 ring-primary/10" : "border-input bg-card hover:border-primary/50",
                            )}
                          >
                            <span
                              className={cn(
                                "mt-0.5 h-5 w-5 shrink-0 rounded-full border-2 grid place-items-center",
                                active ? "border-primary" : "border-input",
                              )}
                            >
                              {active && <span className="h-2.5 w-2.5 rounded-full bg-primary" />}
                            </span>
                            <span className="space-y-1">
                              <span className={cn("flex items-center gap-2 font-bold", active && "text-primary")}>
                                <Icon className="h-4 w-4" />
                                {o.title}
                              </span>
                              <span className="block text-sm text-muted-foreground">{o.hint}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>

                  {accessRequired && (
                    <div className="rounded-xl border border-primary/20 bg-primary/[0.03] p-4 sm:p-5 space-y-3">
                      <span className="font-semibold">ช่วงเวลาที่ช่างเข้าได้</span>
                      <div className="flex flex-wrap gap-2.5">
                        {ACCESS_WINDOW_PRESETS.map((w) => (
                          <ChoiceChip key={w} active={accessTimeWindow === w} onClick={() => setAccessTimeWindow(w)}>
                            {w}
                          </ChoiceChip>
                        ))}
                      </div>
                      <div className="space-y-1.5 max-w-sm">
                        <Label htmlFor="access_time" className="text-sm text-muted-foreground">
                          หรือระบุเอง
                        </Label>
                        <Input
                          id="access_time"
                          value={accessTimeWindow}
                          onChange={(e) => setAccessTimeWindow(e.target.value)}
                          placeholder="เช่น 10:00-15:00 (ยกเว้นพักเที่ยง)"
                          className="h-11 bg-card"
                        />
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor="additional_note" className="font-semibold">
                      หมายเหตุถึงช่าง <span className="font-normal text-muted-foreground">(ไม่บังคับ)</span>
                    </Label>
                    <Textarea
                      id="additional_note"
                      rows={3}
                      value={additionalNote}
                      onChange={(e) => setAdditionalNote(e.target.value)}
                      placeholder="เช่น ต้องสวม PPE, ติดต่อหัวหน้ากะก่อนเข้า, ทางเข้าอยู่ฝั่งลานจอด"
                      className="bg-card text-base"
                    />
                  </div>
                </div>
              )}

              {/* STEP 4 — Review */}
              {step === 4 && (
                <div className="space-y-4">
                  <ReviewSection n={1} title="เครื่องจักร" onEdit={() => goToStep(1)}>
                    <ReviewItem k="รหัสทรัพย์สิน" v={assetId} />
                    <ReviewItem k="ประเภท / เลขเครื่อง" v={`${assetType} · ${machineNumber}`} />
                    <ReviewItem k="ตำแหน่ง" v={`${machineZone} · ${locationBuilding} · ${locationFloor} · ${locationLine}`} />
                  </ReviewSection>

                  <ReviewSection n={2} title="อาการเสีย" onEdit={() => goToStep(2)}>
                    <div className="sm:col-span-3 flex flex-wrap items-center gap-2">
                      {priority && <PriorityBadge priority={priority} />}
                      <span className="rounded-full bg-primary/10 text-primary px-3 py-0.5 text-sm font-semibold">{categoryLabel}</span>
                      <span className="rounded-full bg-muted px-3 py-0.5 text-sm font-medium">{symptomLabel}</span>
                    </div>
                    <div className="sm:col-span-3 space-y-1">
                      <div className="font-semibold">{issueMessage}</div>
                      <p className="text-sm text-muted-foreground whitespace-pre-line">{issueDescription}</p>
                    </div>
                    <ReviewItem k="ความถี่" v={frequencyLabel} />
                    <ReviewItem k="สถานะเครื่อง" v={operabilityLabel} />
                    {!useServerTrial && <ReviewItem k="ไฟล์แนบ" v={attachments.length ? `${attachments.length} ไฟล์` : "ไม่มี"} />}
                  </ReviewSection>

                  <ReviewSection n={3} title="การเข้าพื้นที่" onEdit={() => goToStep(3)}>
                    <ReviewItem k="ข้อจำกัด" v={accessRequired ? "ต้องขออนุญาตก่อน" : "เข้าได้ทันที"} />
                    {accessRequired && <ReviewItem k="เวลาที่เข้าได้" v={accessTimeWindow || "ไม่ได้ระบุ"} />}
                    <ReviewItem k="หมายเหตุ" v={additionalNote || "-"} />
                  </ReviewSection>

                  <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground">
                    <Info className="h-4 w-4 shrink-0" />
                    ผู้แจ้ง: <strong className="text-foreground">{currentUserName} · {currentDepartment}</strong>
                    · วันและเวลาแจ้งจะบันทึกอัตโนมัติเมื่อกดส่ง
                  </p>
                </div>
              )}
            </Card>
          </main>

          {/* Right: live summary + tips (wide screens) */}
          <aside className="hidden xl:block sticky top-24 space-y-4">
            <section className="rounded-2xl border bg-card shadow-card overflow-hidden">
              <header className="flex items-center gap-2 px-5 py-3.5 border-b bg-muted/60 font-semibold">
                <ClipboardList className="h-4 w-4 text-primary" />
                สรุปใบแจ้งซ่อม
              </header>
              <dl className="p-5 space-y-4">
                <SummaryRow
                  icon={<QrCode className="h-4 w-4" />}
                  label="เครื่องจักร"
                  value={assetId ? `${assetId}${assetType ? ` · ${assetType}` : ""}` : ""}
                />
                <SummaryRow
                  icon={<MapPin className="h-4 w-4" />}
                  label="ตำแหน่ง"
                  value={[locationBuilding, locationFloor, locationLine].filter(Boolean).join(" · ")}
                />
                <SummaryRow
                  icon={<Wrench className="h-4 w-4" />}
                  label="ปัญหา"
                  value={issueMessage.trim() ? `${issueMessage.trim()}${category ? ` (${categoryLabel})` : ""}` : ""}
                />
                <SummaryRow
                  icon={<Gauge className="h-4 w-4" />}
                  label="ความเร่งด่วน"
                  value={priority ? <PriorityBadge priority={priority} /> : ""}
                />
                <SummaryRow
                  icon={accessRequired ? <ShieldAlert className="h-4 w-4" /> : <DoorOpen className="h-4 w-4" />}
                  label="การเข้าพื้นที่"
                  value={
                    step >= 3
                      ? accessRequired
                        ? `ต้องขออนุญาต${accessTimeWindow ? ` · ${accessTimeWindow}` : ""}`
                        : "เข้าได้ทันที"
                      : ""
                  }
                />
                <SummaryRow
                  icon={<Paperclip className="h-4 w-4" />}
                  label="ไฟล์แนบ"
                  value={attachments.length ? `${attachments.length} ไฟล์` : ""}
                />
              </dl>
              <footer className="px-5 py-3 border-t text-sm text-muted-foreground">
                ผู้แจ้ง: <span className="font-semibold text-foreground">{currentUserName}</span> · {currentDepartment}
              </footer>
            </section>

            <section className="rounded-2xl border border-primary/20 bg-primary/[0.04] p-5 space-y-3">
              <h3 className="flex items-center gap-2 font-semibold text-primary">
                <Lightbulb className="h-4 w-4" />
                เคล็ดลับขั้นนี้
              </h3>
              <ul className="space-y-2.5">
                {STEP_TIPS[step].map((tip) => (
                  <li key={tip} className="flex gap-2 text-sm leading-relaxed">
                    <Check className="h-4 w-4 mt-0.5 shrink-0 text-primary" strokeWidth={2.5} />
                    {tip}
                  </li>
                ))}
              </ul>
            </section>
          </aside>
          </div>

          {/* Sticky action bar */}
          <div className="sticky bottom-0 z-10 border-t bg-card/95 backdrop-blur shadow-[0_-4px_16px_-6px_hsl(var(--foreground)/0.12)]">
            <div className={WIZARD_GRID}>
            <div className="lg:col-start-2 py-3 flex items-center justify-between gap-3">
              {step === 1 ? (
                <Button type="button" variant="outline" className="h-12 px-5" onClick={reset}>
                  ล้างข้อมูล
                </Button>
              ) : (
                <Button type="button" variant="outline" className="h-12 px-5" onClick={() => goToStep((step - 1) as WizardStep)}>
                  <ArrowLeft className="h-4 w-4" />
                  ย้อนกลับ
                </Button>
              )}
              <span className="hidden sm:block text-sm text-muted-foreground">ขั้นตอน {step} จาก 4</span>
              {step < 4 ? (
                <Button key="next" type="submit" className="h-12 px-6 text-base font-semibold">
                  ถัดไป<span className="hidden sm:inline">: {STEPS[step].title}</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              ) : (
                <Button key="send" type="submit" variant="hero" className="h-12 px-7 text-base" disabled={saving}>
                  <Send className="h-4 w-4" />
                  ส่งใบแจ้งซ่อม
                </Button>
              )}
            </div>
            </div>
          </div>
        </form>
      )}

      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle>ประวัติรายการที่ฉันแจ้ง</DialogTitle>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto pr-1 space-y-2">
            {myRequests.length === 0 ? (
              <Card className="p-6 text-center text-sm text-muted-foreground">
                <ClipboardList className="h-8 w-8 mx-auto mb-2 opacity-30" />
                ยังไม่มีคำขอที่แจ้ง
              </Card>
            ) : (
              myRequests.map((r) => (
                <Card
                  key={r.request_id}
                  className="p-3 space-y-1.5 animate-slide-up hover:shadow-card transition-shadow"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono text-muted-foreground truncate">
                      {r.request_id}
                    </span>
                    <PriorityBadge priority={r.priority} className="text-[10px] px-1.5 py-0.5" />
                  </div>
                  <div className="font-medium text-sm truncate">{r.asset_name}</div>
                  <div className="text-xs text-muted-foreground line-clamp-2">
                    {r.issue_summary}
                  </div>
                  {r.attachments.length > 0 && (
                    <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                      <Paperclip className="h-3 w-3" />
                      แนบไฟล์ {r.attachments.length}
                    </div>
                  )}
                  {r.requester_notifications[0] && (
                    <div className="rounded bg-muted/70 px-2 py-1 text-[11px] text-muted-foreground line-clamp-2">
                      {r.requester_notifications[0].message}
                    </div>
                  )}
                  <div className="flex items-center justify-between pt-1.5 border-t border-border/60">
                    <StatusBadge status={r.status} />
                    <span className="text-[10px] text-muted-foreground">
                      {timeAgo(r.reported_time)}
                    </span>
                  </div>
                </Card>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={cameraOpen}
        onOpenChange={(open) => {
          setCameraOpen(open);
          if (!open) {
            stopCamera();
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>สแกน QR Code จากกล้อง</DialogTitle>
          </DialogHeader>

          <div className="space-y-3">
            {cameraDevices.length > 1 && (
              <div className="space-y-1">
                <Label htmlFor="camera_select" className="text-xs">เลือกกล้องสำหรับสแกน</Label>
                <select
                  id="camera_select"
                  value={selectedCameraId}
                  onChange={(e) => handleCameraSelection(e.target.value)}
                  className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                  disabled={cameraLoading}
                >
                  {cameraDevices.map((device, index) => (
                    <option key={device.deviceId} value={device.deviceId}>
                      {device.label || `กล้อง ${index + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {cameraError ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {cameraError}
              </div>
            ) : (
              <div className="rounded-md overflow-hidden border bg-black">
                <video ref={videoRef} className="w-full h-64 object-cover" playsInline muted />
              </div>
            )}

            {!cameraError && (
              <p className="text-xs text-muted-foreground">
                {cameraLoading
                  ? "กำลังเปลี่ยน/เริ่มกล้อง..."
                  : cameraReady
                    ? "หันกล้องไปที่ QR Code เพื่อสแกนอัตโนมัติ"
                    : "กำลังเริ่มกล้อง..."}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setCameraOpen(false);
                  stopCamera();
                }}
              >
                ปิด
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Lightbox Image Preview Dialog */}
      <Dialog open={!!previewImage} onOpenChange={(open) => !open && setPreviewImage(null)}>
        <DialogContent className="max-w-2xl sm:max-w-3xl p-4 sm:p-5">
          <DialogHeader className="mb-2">
            <DialogTitle className="text-sm sm:text-base font-semibold flex items-center gap-2 pr-6 truncate">
              <Camera className="h-4 w-4 text-primary shrink-0" />
              <span className="truncate">{previewImage?.name || "รูปภาพแนบ"}</span>
            </DialogTitle>
          </DialogHeader>

          <div className="flex items-center justify-center max-h-[70vh] rounded-lg bg-muted/30 border p-2 overflow-hidden">
            {previewImage && (
              <img
                src={previewImage.url}
                alt={previewImage.name}
                className="max-h-[65vh] max-w-full w-auto object-contain rounded"
              />
            )}
          </div>

          <div className="flex items-center justify-between mt-2 pt-2 border-t text-xs text-muted-foreground">
            <span>ตรวจสอบความถูกต้องของรูปภาพ</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPreviewImage(null)}
            >
              ปิด
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default RequestForm;

function ChoiceChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1.5 min-h-11 px-4 rounded-full border text-[15px] transition-all duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25",
        active
          ? "border-2 border-primary bg-primary/5 text-primary font-semibold"
          : "border-input bg-card font-medium hover:-translate-y-0.5 hover:border-primary/60 hover:text-primary hover:shadow-[0_4px_10px_-4px_hsl(var(--foreground)/0.3)] motion-reduce:hover:translate-y-0",
      )}
    >
      {active && <Check className="h-4 w-4" strokeWidth={3} />}
      {children}
    </button>
  );
}

function ReviewSection({
  n,
  title,
  onEdit,
  children,
}: {
  n: number;
  title: string;
  onEdit: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border overflow-hidden">
      <header className="flex items-center justify-between gap-3 bg-muted px-4 py-2.5 border-b">
        <h3 className="flex items-center gap-2.5 font-bold">
          <span className="h-6 w-6 rounded-full bg-success text-success-foreground text-xs grid place-items-center">{n}</span>
          {title}
        </h3>
        <Button type="button" variant="link" className="h-10 px-1 font-semibold" onClick={onEdit}>
          <PencilLine className="h-4 w-4" />
          แก้ไข
        </Button>
      </header>
      <dl className="p-4 grid sm:grid-cols-3 gap-4">{children}</dl>
    </section>
  );
}

function ReviewItem({ k, v }: { k: string; v: string }) {
  return (
    <div className="space-y-0.5 min-w-0">
      <dt className="text-xs text-muted-foreground">{k}</dt>
      <dd className="font-semibold break-words">{v}</dd>
    </div>
  );
}

function SummaryRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
  const empty = value === "" || value === null || value === undefined;
  return (
    <div className="flex gap-3">
      <span
        className={cn(
          "mt-0.5 h-8 w-8 shrink-0 rounded-lg grid place-items-center",
          empty ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary",
        )}
      >
        {icon}
      </span>
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className={cn("text-sm break-words", empty ? "text-muted-foreground italic" : "font-semibold")}>
          {empty ? "ยังไม่ได้ระบุ" : value}
        </dd>
      </div>
    </div>
  );
}

function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string; dot?: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="font-semibold mb-3">{label}</legend>
      <div
        role="radiogroup"
        aria-label={label}
        className="grid grid-cols-1 sm:grid-cols-3 gap-1 rounded-xl bg-muted p-1"
      >
        {options.map((o) => {
          const active = value === o.value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(o.value)}
              className={cn(
                "min-h-11 rounded-lg px-3 py-2 flex items-center justify-center gap-2 text-center text-[15px] leading-tight transition-all",
                active
                  ? "bg-card text-primary font-semibold shadow-sm ring-1 ring-primary/40"
                  : "text-muted-foreground font-medium hover:bg-card/60 hover:text-foreground",
              )}
            >
              {o.dot ? (
                <span aria-hidden="true" className={cn("h-2.5 w-2.5 shrink-0 rounded-full", o.dot)} />
              ) : (
                active && <Check className="h-4 w-4 shrink-0" strokeWidth={3} />
              )}
              {o.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
