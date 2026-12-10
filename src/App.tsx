import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes, Navigate } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import Login from "./pages/Login.tsx";
import LoginSplit from "./pages/LoginSplit.tsx";
import TechnicianBoard from "./pages/TechnicianBoard.tsx";
import AssessmentForm from "./pages/AssessmentForm.tsx";
import RequestForm from "./pages/RequestForm.tsx";
import NotificationCenter from "./pages/NotificationCenter.tsx";
import NotFound from "./pages/NotFound.tsx";
import AdminDashboard from "./pages/AdminDashboard.tsx";
import SpareParts from "./pages/SpareParts.tsx";
// ── Admin ──
import AdminSpareRequests from "./pages/AdminSpareRequests.tsx";
import TechnicianDetail from "./pages/TechnicianDetail.tsx";
import TechnicianHistory from "./pages/TechnicianHistory.tsx";
import QCDashboard from "./pages/QCDashboard";
import QCRecordDetail from "./pages/QCRecordDetail";
import PMDashboard from "./pages/PMDashboard";
import { PMAlerts, PMChecksheets, PMPlanner } from "./features/maintenance/PMChecksheets";
import { AirJet } from "./features/maintenance/AirJet";
import { MachineRegister, StaffDirectory } from "./features/maintenance/Registers";
// ── Executive ──
import ExecutiveDashboard from "./pages/ExecutiveDashboard.tsx";
import ExecutivePurchaseApproval from "./pages/ExecutivePurchaseApproval.tsx";
import ExecutiveUserApproval from "./pages/ExecutiveUserApproval.tsx";
// ── Superadmin ──
import SuperadminDashboard from "./pages/SuperadminDashboard.tsx";
import SuperadminUserManagement from "./pages/SuperadminUserManagement.tsx";
import WorkOrderManagementUnified from "./pages/WorkOrderManagementUnified.tsx";

import ErrorBoundary from "./components/ErrorBoundary.tsx";
import { TrialGate } from "./components/TrialGate.tsx";
import { RequireRole } from "./components/RouteGuards.tsx";
import { ROUTE_ROLES } from "./lib/routeAccess.ts";
import TrialRolePicker from "./pages/TrialRolePicker.tsx";
import { DatabaseSession } from "@/components/DatabaseSession";
import { useServerTrial } from "@/lib/trialApi";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <ErrorBoundary>
        <BrowserRouter>
          <Routes>
            {/* หน้าเข้าสู่ระบบหลัก: แบ่งจอ 40/60 เปิดที่แท็บทดลองใช้ */}
            <Route path="/" element={<LoginSplit />} />
            <Route path="/admin" element={<Login />} />
            <Route path="/login/card" element={<Navigate to="/admin" replace />} />
            <Route path="/login/split" element={<Navigate to="/" replace />} />
            <Route path="/trial/roles" element={useServerTrial ? <DatabaseSession picker><TrialRolePicker /></DatabaseSession> : <TrialRolePicker />} />
            <Route path="/activate" element={<Navigate to="/" replace />} />
            {/* ทุกหน้าในระบบผ่านการตรวจสิทธิ์ทดลองใช้จากจุดเดียว */}
            <Route element={useServerTrial ? <DatabaseSession><TrialGate /></DatabaseSession> : <TrialGate />}>
            <Route element={<RequireRole roles={ROUTE_ROLES.board} />}>
              <Route path="/board" element={<TechnicianBoard />} />
            </Route>
            <Route element={<RequireRole roles={ROUTE_ROLES.anyone} />}>
              <Route path="/request" element={<RequestForm />} />
              <Route path="/notifications" element={<NotificationCenter />} />
            </Route>
            <Route element={<RequireRole roles={ROUTE_ROLES.assessment} />}>
              <Route path="/assessment/:id" element={<AssessmentForm />} />
            </Route>
            <Route element={<RequireRole roles={ROUTE_ROLES.admin} />}>
              <Route path="/admin/dashboard" element={<AdminDashboard />} />
              <Route path="/admin/spare-requests" element={<AdminDashboard defaultTab="spare-requests" />} />
              <Route path="/admin/technician-history" element={<AdminDashboard defaultTab="technician-history" />} />
              <Route path="/admin/technician/:id" element={<AdminDashboard />} />
              <Route path="/spare-parts" element={<SpareParts />} />
              <Route path="/admin/spare-parts" element={<SpareParts />} />
              <Route path="/checksheet" element={<AdminDashboard />} />
              <Route path="/admin/checksheet" element={<AdminDashboard />} />
            </Route>
            {/* QC */}
            <Route element={<RequireRole roles={ROUTE_ROLES.qc} />}>
              <Route path="/qc/dashboard" element={<QCDashboard />} />
              <Route path="/qc/schedule" element={<QCDashboard />} />
              <Route path="/qc/record/:id" element={<QCRecordDetail />} />
            </Route>
            <Route element={<RequireRole roles={ROUTE_ROLES.pm} />}>
              <Route path="/pm" element={<PMDashboard />}>
                <Route index element={<Navigate to="dashboard" replace />} />
                <Route path="dashboard" element={<PMPlanner />} />
                <Route path="checksheets" element={<PMChecksheets />} />
                <Route path="alerts" element={<PMAlerts />} />
                <Route path="air-jet" element={<AirJet />} />
                <Route path="machines" element={<MachineRegister />} />
                <Route path="staff" element={<StaffDirectory />} />
              </Route>
            </Route>
            {/* Executive */}
            <Route element={<RequireRole roles={ROUTE_ROLES.executive} />}>
              <Route path="/executive/dashboard" element={<ExecutiveDashboard />} />
              <Route path="/executive/purchase-approval" element={<ExecutivePurchaseApproval />} />
              <Route path="/executive/user-approval" element={<ExecutiveUserApproval />} />
            </Route>
            {/* Superadmin */}
            <Route element={<RequireRole roles={ROUTE_ROLES.superadmin} />}>
              <Route path="/superadmin/dashboard" element={<SuperadminDashboard />} />
              <Route path="/superadmin/users" element={<Navigate to="/superadmin/dashboard?tab=users" replace />} />
              <Route path="/superadmin/work-requests" element={<Navigate to="/superadmin/dashboard?tab=work-requests" replace />} />
              <Route path="/superadmin/spare-parts" element={<Navigate to="/superadmin/dashboard?tab=spare-parts" replace />} />
              <Route path="/superadmin/approvals" element={<Navigate to="/superadmin/dashboard?tab=approvals" replace />} />
              <Route path="/superadmin/settings" element={<Navigate to="/superadmin/dashboard?tab=settings" replace />} />
              <Route path="/superadmin/audit-log" element={<Navigate to="/superadmin/dashboard?tab=audit-log" replace />} />
              <Route path="/superadmin/pm" element={<Navigate to="/superadmin/dashboard?tab=pm" replace />} />
              <Route path="/superadmin/qc" element={<Navigate to="/superadmin/dashboard?tab=qc" replace />} />
            </Route>
            {/* Work Order Management (Unified Assign + Status) */}
            <Route element={<RequireRole roles={ROUTE_ROLES.workOrders} />}>
              <Route path="/work-orders" element={<WorkOrderManagementUnified />} />
              <Route path="/superadmin/work-orders" element={<WorkOrderManagementUnified />} />
              <Route path="/work-orders/unified" element={<WorkOrderManagementUnified />} />
              <Route path="/superadmin/work-orders-unified" element={<WorkOrderManagementUnified />} />
            </Route>
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
      </ErrorBoundary>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
