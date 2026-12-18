import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  BarChart3,
  Building2,
  ClipboardCheck,
  Cog,
  ExternalLink,
  FileWarning,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  getAccessToken,
  getSheetsBackendStatus,
  googleSignIn,
  initAuth,
  logout,
  SheetsBackendStatus,
} from './services/auth';
import {
  deleteLegacyLogItemsTabs,
  fetchSpreadsheetMeta,
  findLegacyLogItemsSheets,
  loadAllPMData,
  SheetsAuthError,
  upgradePMLogsToDualFormat,
} from './services/sheetsApi';
import {
  ChecklistTemplateItem,
  ConfirmationRequest,
  Customer,
  JobReport,
  Machine,
  PMLog,
  SpreadsheetMeta,
  TechUser,
} from './types/pm';
import { AuthLandingView } from './components/AuthLandingView';
import { SheetSetupScreen } from './components/SheetSetupScreen';
import { DashboardView } from './components/DashboardView';
import { ReportsView } from './components/ReportsView';
import { PMFormView } from './components/PMFormView';
import { JobReportView } from './components/JobReportView';
import { MachinesView } from './components/MachinesView';
import { CustomersAndSettingsView } from './components/CustomersAndSettingsView';
import { ConfirmSheetActionModal } from './components/ConfirmSheetActionModal';
import { PMLogDetailModal } from './components/PMLogDetailModal';
import { JobReportDetailModal } from './components/JobReportDetailModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { AlertNotificationBell } from './components/AlertNotificationBell';
import {
  doesJobReportBelongToUser,
  doesLogBelongToUser,
  doesMachineBelongToUser,
  resolveUserAccess,
} from './utils/access';
import {
  deleteDemoSampleData,
  DEMO_ID_REGEX,
  DEMO_SEED_SUMMARY,
  seedSampleTestData,
} from './utils/sampleDataSeed';
import {
  evaluateSparePartAlerts,
  SparePartAlertItem,
} from './utils/sparePartAlertEngine';

type AppTab = 'dashboard' | 'reports' | 'pm-form' | 'job-report' | 'machines' | 'customers';

const LAST_SPREADSHEET_STORAGE_KEY = 'pm_machine_flow_spreadsheet_id';
const DEFAULT_COMPANY_SPREADSHEET_ID = '1bbXV2pr2woOwKzlUFLRDzClOGZBBNQ5UHoroq-uMiFE';

export default function App() {
  const [needsAuth, setNeedsAuth] = useState(true);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [justLoggedOut, setJustLoggedOut] = useState(false);
  const [backendStatus, setBackendStatus] = useState<SheetsBackendStatus | null>(null);
  const didAutoRestoreRef = useRef(false);

  const [spreadsheetMeta, setSpreadsheetMeta] = useState<SpreadsheetMeta | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [machines, setMachines] = useState<Machine[]>([]);
  const [logs, setLogs] = useState<PMLog[]>([]);
  const [jobReports, setJobReports] = useState<JobReport[]>([]);
  const [checklists, setChecklists] = useState<ChecklistTemplateItem[]>([]);
  const [users, setUsers] = useState<TechUser[]>([]);

  const [isLoadingData, setIsLoadingData] = useState(false);
  const [isRestoringSheet, setIsRestoringSheet] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [preselectedMachineId, setPreselectedMachineId] = useState<string | null>(null);
  const [preselectedJobMachineId, setPreselectedJobMachineId] = useState<string | null>(null);
  const [selectedLog, setSelectedLog] = useState<PMLog | null>(null);
  const [editingLog, setEditingLog] = useState<PMLog | null>(null);
  const [selectedJobReport, setSelectedJobReport] = useState<JobReport | null>(null);
  const [editingJobReport, setEditingJobReport] = useState<JobReport | null>(null);
  const [followUpJobReport, setFollowUpJobReport] = useState<JobReport | null>(null);
  const [jobReportNavIntent, setJobReportNavIntent] = useState<{
    subTab: 'form' | 'history';
    monthOnly: boolean;
    nonce: number;
  } | null>(null);
  const [confirmationRequest, setConfirmationRequest] =
    useState<ConfirmationRequest | null>(null);
  const [focusedAlertMachineQuery, setFocusedAlertMachineQuery] = useState<string>('');

  const [dualStorageStatus, setDualStorageStatus] = useState<{
    hasWideLogColumns: boolean;
    logsNeedingMigrationCount: number;
  } | null>(null);

  const userAccess = useMemo(
    () => resolveUserAccess(user?.email, users, user?.displayName),
    [user?.email, users, user?.displayName]
  );

  const assignedMachineIdsForAccess = useMemo(
    () =>
      new Set(
        machines.filter((m) => doesMachineBelongToUser(m, userAccess, users)).map((m) => m.MachineID)
      ),
    [machines, userAccess, users]
  );

  const bellAlertReport = useMemo(() => {
    const scopedMachines = userAccess.isAdmin
      ? machines
      : machines.filter((m) => doesMachineBelongToUser(m, userAccess, users));
    const scopedMachineIds = new Set(scopedMachines.map((m) => m.MachineID));
    const scopedLogs = userAccess.isAdmin
      ? logs
      : logs.filter((l) => doesLogBelongToUser(l, userAccess, scopedMachineIds, users));
    return evaluateSparePartAlerts(scopedMachines, scopedLogs, customers);
  }, [machines, logs, customers, userAccess, users]);

  const needsDualUpgrade = Boolean(
    dualStorageStatus &&
      (!dualStorageStatus.hasWideLogColumns ||
        dualStorageStatus.logsNeedingMigrationCount > 0)
  );

  const legacyLogItemsSheets = useMemo(
    () => (spreadsheetMeta ? findLegacyLogItemsSheets(spreadsheetMeta) : []),
    [spreadsheetMeta]
  );

  const getPreferredSpreadsheetId = useCallback((): string => {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('sheetId')?.trim();
    if (fromUrl) {
      localStorage.setItem(LAST_SPREADSHEET_STORAGE_KEY, fromUrl);
      return fromUrl;
    }
    const fromStorage = localStorage.getItem(LAST_SPREADSHEET_STORAGE_KEY)?.trim();
    if (fromStorage) return fromStorage;
    const fromEnv = (import.meta.env.VITE_DEFAULT_SPREADSHEET_ID as string | undefined)?.trim();
    return fromEnv || DEFAULT_COMPANY_SPREADSHEET_ID;
  }, []);

  const refreshAllData = useCallback(async (meta: SpreadsheetMeta) => {
    setIsLoadingData(true);
    setDataError(null);
    try {
      const data = await loadAllPMData(meta);
      setCustomers(data.customers);
      setMachines(data.machines);
      setLogs(data.logs);
      setJobReports(data.jobReports);
      setChecklists(data.checklists);
      setUsers(data.users);
      setDualStorageStatus(data.dualStorageStatus);
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        setNeedsAuth(true);
        setAuthError(err.message);
      } else {
        setDataError(
          err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลจาก Google Sheets ได้'
        );
      }
    } finally {
      setIsLoadingData(false);
    }
  }, []);

  const tryRestoreLastSpreadsheet = useCallback(async () => {
    const targetId = getPreferredSpreadsheetId();
    if (!targetId) return;
    setIsRestoringSheet(true);
    setRestoreError(null);
    try {
      const meta = await fetchSpreadsheetMeta(targetId);
      const existingTitles = new Set(meta.sheets.map((s) => s.title));
      const hasAllTabs =
        existingTitles.has(meta.tabs.customers) &&
        existingTitles.has(meta.tabs.machines) &&
        existingTitles.has(meta.tabs.logs) &&
        existingTitles.has(meta.tabs.checklists) &&
        existingTitles.has(meta.tabs.users);

      if (!hasAllTabs) {
        setSpreadsheetMeta(null);
        setRestoreError(
          `เชื่อมต่อไฟล์ "${meta.title}" ได้แล้ว แต่ยังไม่มีแท็บฐานข้อมูล PM ครบถ้วน กรุณากดปุ่ม "ตรวจสอบและเชื่อมต่อไฟล์นี้" ด้านล่างเพื่อสร้างแท็บที่ขาดให้อัตโนมัติ`
        );
        return;
      }

      localStorage.setItem(LAST_SPREADSHEET_STORAGE_KEY, meta.spreadsheetId);
      setSpreadsheetMeta(meta);
      await refreshAllData(meta);
    } catch (err) {
      // Keep targetId in localStorage so user can retry or see why access failed (e.g. sheet not shared yet)
      setSpreadsheetMeta(null);
      setRestoreError(
        err instanceof Error
          ? `ไม่สามารถเปิด Google Sheet ที่ตั้งไว้ได้: ${err.message}`
          : 'ไม่สามารถเชื่อมต่อ Google Sheet ที่ตั้งไว้ได้'
      );
    } finally {
      setIsRestoringSheet(false);
    }
  }, [getPreferredSpreadsheetId, refreshAllData]);

  useEffect(() => {
    // Capture ?sheetId=... immediately even before login completes
    getPreferredSpreadsheetId();
    void getSheetsBackendStatus().then((status) => setBackendStatus(status));

    const unsubscribe = initAuth(
      async (authedUser) => {
        setUser(authedUser);
        setNeedsAuth(false);
        setAuthReady(true);
        const status = await getSheetsBackendStatus(false, authedUser);
        setBackendStatus(status);
      },
      (firebaseUser) => {
        setUser(firebaseUser);
        setNeedsAuth(true);
        setAuthReady(true);
      }
    );
    return () => unsubscribe();
  }, [getPreferredSpreadsheetId]);

  // Automatically restore connected Google Sheet when a persistent session is restored on startup
  useEffect(() => {
    if (
      authReady &&
      !needsAuth &&
      user &&
      !spreadsheetMeta &&
      !didAutoRestoreRef.current
    ) {
      didAutoRestoreRef.current = true;
      void tryRestoreLastSpreadsheet();
    }
  }, [authReady, needsAuth, user, spreadsheetMeta, tryRestoreLastSpreadsheet]);

  const handleLogin = async (forceSelectAccount = false) => {
    setIsLoggingIn(true);
    setAuthError(null);
    const shouldForceSelect = forceSelectAccount || justLoggedOut;
    try {
      const res = await googleSignIn({
        loginHint: shouldForceSelect ? null : user?.email,
        forceSelectAccount: shouldForceSelect,
      });
      if (res) {
        didAutoRestoreRef.current = true;
        setJustLoggedOut(false);
        setUser(res.user);
        setNeedsAuth(false);
        const status = await getSheetsBackendStatus(true, res.user);
        setBackendStatus(status);
        await tryRestoreLastSpreadsheet();
      }
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    didAutoRestoreRef.current = false;
    setJustLoggedOut(true);
    setUser(null);
    setNeedsAuth(true);
    setSpreadsheetMeta(null);
    setCustomers([]);
    setMachines([]);
    setLogs([]);
    setJobReports([]);
    setChecklists([]);
    setUsers([]);
  };

  const handleSpreadsheetReady = async (meta: SpreadsheetMeta) => {
    setRestoreError(null);
    localStorage.setItem(LAST_SPREADSHEET_STORAGE_KEY, meta.spreadsheetId);
    setSpreadsheetMeta(meta);
    await refreshAllData(meta);
  };

  const handleSwitchSpreadsheet = () => {
    setRestoreError(null);
    localStorage.removeItem(LAST_SPREADSHEET_STORAGE_KEY);
    setSpreadsheetMeta(null);
    setCustomers([]);
    setMachines([]);
    setLogs([]);
    setJobReports([]);
    setChecklists([]);
    setUsers([]);
  };

  const handleStartPMForMachine = (machineId: string) => {
    setEditingLog(null);
    setPreselectedMachineId(machineId);
    setActiveTab('pm-form');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartJobReportForMachine = (machineId: string) => {
    setEditingJobReport(null);
    setJobReportNavIntent({ subTab: 'form', monthOnly: false, nonce: Date.now() });
    setPreselectedJobMachineId(machineId);
    setActiveTab('job-report');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenJobReportHistory = (monthOnly = false) => {
    setEditingJobReport(null);
    setPreselectedJobMachineId(null);
    setJobReportNavIntent({ subTab: 'history', monthOnly, nonce: Date.now() });
    setActiveTab('job-report');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRefreshClick = async () => {
    const token = await getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    if (spreadsheetMeta) {
      try {
        const freshMeta = await fetchSpreadsheetMeta(spreadsheetMeta.spreadsheetId);
        setSpreadsheetMeta(freshMeta);
        await refreshAllData(freshMeta);
      } catch {
        await refreshAllData(spreadsheetMeta);
      }
    }
  };

  const handleUpgradeDualStorage = () => {
    if (!spreadsheetMeta) return;
    const pendingCount = dualStorageStatus?.logsNeedingMigrationCount ?? logs.length;
    setConfirmationRequest({
      title: 'อัปเกรดคอลัมน์ 32 ข้อในแท็บ PM_Logs',
      description:
        'ระบบจะเพิ่มคอลัมน์ข้อ 1–32 แยกเป็น 32 คอลัมน์ต่อท้าย (คอลัมน์ S–AX) ในแท็บ PM_Logs เพื่อให้อ่านและกรองข้อมูลได้สะดวกในแท็บเดียว',
      sheetTabSummary: `แท็บ: ${spreadsheetMeta.tabs.logs} (S–AX)`,
      details: [
        {
          label: 'คอลัมน์ใน PM_Logs',
          value: 'เพิ่มคอลัมน์ข้อ 1 ถึง 32 (คอลัมน์ S–AX)',
        },
        {
          label: 'ใบงานเดิมที่จะอัปเดตคอลัมน์',
          value: `${pendingCount} ใบงาน`,
        },
      ],
      confirmLabel: 'อัปเกรดคอลัมน์ทันที',
      onConfirm: async () => {
        const { updatedMeta } = await upgradePMLogsToDualFormat(
          spreadsheetMeta,
          logs,
          machines,
          customers
        );
        setSpreadsheetMeta(updatedMeta);
        await refreshAllData(updatedMeta);
      },
    });
  };

  const handleDeleteLegacyLogItemsTab = () => {
    if (!spreadsheetMeta || legacyLogItemsSheets.length === 0) return;
    const tabNames = legacyLogItemsSheets.map((s) => s.title).join(', ');
    setConfirmationRequest({
      title: `ลบแท็บ ${tabNames} ออกจาก Google Sheet`,
      description:
        'แอปได้เปลี่ยนมาเก็บและอ่านข้อมูลจากแท็บ PM_Logs เพียงแท็บเดียวแล้ว การลบแท็บนี้จะช่วยประหยัดพื้นที่ไฟล์ Google Sheet โดยไม่กระทบข้อมูลใบงาน PM ที่มีอยู่',
      sheetTabSummary: `ไฟล์: ${spreadsheetMeta.title}`,
      details: [
        { label: 'แท็บที่จะลบถาวร', value: tabNames },
        { label: 'แท็บหลักที่ยังอยู่ครบ', value: `${spreadsheetMeta.tabs.logs}, ${spreadsheetMeta.tabs.machines}, ${spreadsheetMeta.tabs.customers}` },
      ],
      confirmLabel: 'ลบแท็บ PM_Log_Items ทันที',
      variant: 'danger',
      onConfirm: async () => {
        const { updatedMeta } = await deleteLegacyLogItemsTabs(spreadsheetMeta);
        setSpreadsheetMeta(updatedMeta);
        await refreshAllData(updatedMeta);
      },
    });
  };

  const demoCounts = useMemo(() => {
    const cus = customers.filter((c) => DEMO_ID_REGEX.test(c.CusID)).length;
    const mc = machines.filter((m) => DEMO_ID_REGEX.test(m.MachineID)).length;
    const pm = logs.filter((l) => DEMO_ID_REGEX.test(l.LogID)).length;
    const job = jobReports.filter((j) => DEMO_ID_REGEX.test(j.ReportID)).length;
    return { cus, mc, pm, job, total: cus + mc + pm + job };
  }, [customers, machines, logs, jobReports]);

  const handleSeedDemoData = () => {
    if (!spreadsheetMeta) return;
    const remainingToAdd = Math.max(0, DEMO_SEED_SUMMARY.total - demoCounts.total);
    const isIncremental = demoCounts.total > 0 && remainingToAdd > 0;
    setConfirmationRequest({
      title: isIncremental
        ? `เพิ่มข้อมูลตัวอย่างทดสอบอีก ${remainingToAdd.toLocaleString()} รายการ (รวม ${DEMO_SEED_SUMMARY.total.toLocaleString()} รายการ — ไม่เพิ่ม User)`
        : `สร้างข้อมูลตัวอย่างทดสอบระบบ (${DEMO_SEED_SUMMARY.total.toLocaleString()} รายการ — ไม่เพิ่ม User)`,
      description: isIncremental
        ? 'ระบบจะข้ามรหัส -DEMO- ที่มีอยู่แล้ว และเพิ่มเฉพาะข้อมูลตัวอย่างชุดใหม่ลงใน Google Sheet โดยไม่แก้ไขข้อมูลจริงและแท็บ Users'
        : 'ระบบจะเพิ่มข้อมูลจำลองครบทุกหน้าจอลงใน Google Sheet เพื่อทดสอบก่อนใช้งานจริง โดยไม่เพิ่มหรือแก้ไขข้อมูลในแท็บ Users',
      sheetTabSummary: `ไฟล์: ${spreadsheetMeta.title}`,
      details: [
        { label: 'ลูกค้า (Customers)', value: `${DEMO_SEED_SUMMARY.customers} รายการ (CUS-DEMO-01..50)` },
        { label: 'เครื่องจักร (Machines)', value: `${DEMO_SEED_SUMMARY.machines} เครื่อง (MC-DEMO-001..090)` },
        { label: 'บันทึกตรวจ PM (PM_Logs)', value: `${DEMO_SEED_SUMMARY.logs} ใบงาน + รายการตรวจ 32 ข้อ/ใบ` },
        { label: 'ใบแจ้งซ่อม/Job (Job_Reports)', value: `${DEMO_SEED_SUMMARY.jobReports} ใบงาน (รวมเคสติดตามผล & เดือนนี้)` },
        { label: 'แท็บ Users', value: 'ไม่เพิ่ม / ไม่เปลี่ยนแปลงข้อมูลผู้ใช้' },
      ],
      confirmLabel: isIncremental
        ? `เพิ่มข้อมูลตัวอย่างอีก ${remainingToAdd.toLocaleString()} รายการ`
        : `สร้างข้อมูลตัวอย่าง ${DEMO_SEED_SUMMARY.total.toLocaleString()} รายการ`,
      onConfirm: async () => {
        const res = await seedSampleTestData(spreadsheetMeta, users);
        setSpreadsheetMeta(res.updatedMeta);
        await refreshAllData(res.updatedMeta);
      },
    });
  };

  const handleClearDemoData = () => {
    if (!spreadsheetMeta) return;
    setConfirmationRequest({
      title: 'ล้างเฉพาะข้อมูลตัวอย่าง (-DEMO-) ออกจาก Google Sheet',
      description:
        'ระบบจะลบเฉพาะแถวที่มีรหัสขึ้นต้นด้วย CUS-DEMO-, MC-DEMO-, PM-DEMO-, EMR-DEMO-, JOB-DEMO- เท่านั้น ข้อมูลจริงและแท็บ Users จะไม่ถูกลบ',
      sheetTabSummary: `พบข้อมูลตัวอย่าง ${demoCounts.total} รายการ`,
      details: [
        { label: 'ลูกค้าตัวอย่าง', value: `${demoCounts.cus} รายการ` },
        { label: 'เครื่องจักรตัวอย่าง', value: `${demoCounts.mc} เครื่อง` },
        { label: 'ประวัติ PM ตัวอย่าง', value: `${demoCounts.pm} ใบงาน` },
        { label: 'Job Report ตัวอย่าง', value: `${demoCounts.job} ใบงาน` },
      ],
      confirmLabel: 'ลบเฉพาะข้อมูลตัวอย่าง (-DEMO-)',
      variant: 'danger',
      onConfirm: async () => {
        await deleteDemoSampleData(spreadsheetMeta);
        await refreshAllData(spreadsheetMeta);
      },
    });
  };

  // Show loading shell briefly until Firebase checks initial state
  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-500">กำลังโหลดระบบ...</div>
      </div>
    );
  }

  // Screen 1: Google Sign-In required
  if (needsAuth) {
    return (
      <AuthLandingView
        onLogin={handleLogin}
        isLoggingIn={isLoggingIn}
        rememberedEmail={user?.email ?? null}
        errorMessage={authError}
        isServiceAccountMode={backendStatus?.mode === 'service_account'}
      />
    );
  }

  // Restoring saved Google Sheet connection right after sign-in
  if (isRestoringSheet) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 p-6">
        <RefreshCw className="w-6 h-6 text-blue-700 animate-spin" />
        <div className="text-sm font-medium text-slate-700">
          กำลังเชื่อมต่อฐานข้อมูล Google Sheets ที่บันทึกไว้...
        </div>
      </div>
    );
  }

  // Screen 2: Connect or Create Google Sheet Database
  if (!spreadsheetMeta) {
    const preferredRaw = getPreferredSpreadsheetId();
    const formattedInitialUrl = preferredRaw.includes('/spreadsheets/d/')
      ? preferredRaw
      : `https://docs.google.com/spreadsheets/d/${preferredRaw}`;

    return (
      <>
        <SheetSetupScreen
          userEmail={user?.email ?? ''}
          userName={user?.displayName ?? ''}
          initialSpreadsheetInput={formattedInitialUrl}
          initialError={restoreError}
          backendStatus={backendStatus}
          onSpreadsheetReady={handleSpreadsheetReady}
          onRequestConfirmation={setConfirmationRequest}
          onLogout={handleLogout}
        />
        <ConfirmSheetActionModal
          request={confirmationRequest}
          onClose={() => setConfirmationRequest(null)}
        />
      </>
    );
  }

  const effectiveTab: AppTab =
    !userAccess.isAdmin && activeTab === 'reports' ? 'dashboard' : activeTab;

  const navItems: Array<{ id: AppTab; label: string; shortLabel: string; icon: React.ReactNode }> = [
    {
      id: 'dashboard',
      label: 'ภาพรวมแผน PM',
      shortLabel: 'ภาพรวม',
      icon: <LayoutDashboard className="w-5 h-5" />,
    },
    ...(userAccess.isAdmin
      ? [
          {
            id: 'reports' as AppTab,
            label: 'รายงานผู้บริหาร',
            shortLabel: 'รายงาน',
            icon: <BarChart3 className="w-5 h-5" />,
          },
        ]
      : []),
    {
      id: 'pm-form',
      label: 'บันทึกตรวจ PM',
      shortLabel: 'ตรวจ PM',
      icon: <ClipboardCheck className="w-5 h-5" />,
    },
    {
      id: 'job-report',
      label: 'ใบแจ้งซ่อม (Job Report)',
      shortLabel: userAccess.isAdmin ? 'แจ้งซ่อม' : 'Job Report',
      icon: <FileWarning className="w-5 h-5" />,
    },
    {
      id: 'machines',
      label: 'ทะเบียนเครื่องจักร',
      shortLabel: userAccess.isAdmin ? 'เครื่อง' : 'เครื่องจักร',
      icon: <Cog className="w-5 h-5" />,
    },
    {
      id: 'customers',
      label: userAccess.isAdmin ? 'ลูกค้า & ฐานข้อมูล' : 'ข้อมูลลูกค้า & ทีมช่าง',
      shortLabel: userAccess.isAdmin ? 'ตั้งค่า' : 'ลูกค้า/ช่าง',
      icon: <Building2 className="w-5 h-5" />,
    },
  ];

  const pageTitles: Record<AppTab, string> = {
    dashboard: 'ภาพรวมการบำรุงรักษาเครื่องจักร',
    reports: 'รายงานผู้บริหารและวิเคราะห์งานบริการ PM',
    'pm-form': editingLog ? `แก้ไขใบงาน PM · ${editingLog.LogID}` : 'บันทึกผลตรวจเช็ก PM หน้างาน',
    'job-report': editingJobReport
      ? `แก้ไข Job Report · ${editingJobReport.ReportID}`
      : 'แบบฟอร์มแจ้งซ่อม / Emergency Job Report',
    machines: 'ทะเบียนเครื่องจักรและกำหนดการ PM',
    customers: userAccess.isAdmin
      ? 'ฐานข้อมูลลูกค้าและตั้งค่า Google Sheet'
      : 'ข้อมูลลูกค้าและรายชื่อทีมช่าง',
  };

  const selectedLogMachine = selectedLog
    ? machines.find((m) => m.MachineID === selectedLog.MachineID)
    : undefined;
  const selectedLogCustomer = selectedLog
    ? customers.find((c) => c.CusID === selectedLog.CusID)
    : undefined;
  const canEditSelectedLog = Boolean(
    selectedLog &&
      (userAccess.isAdmin ||
        doesLogBelongToUser(selectedLog, userAccess, assignedMachineIdsForAccess, users))
  );
  const canEditSelectedJobReport = Boolean(
    selectedJobReport &&
      (userAccess.isAdmin ||
        doesJobReportBelongToUser(
          selectedJobReport,
          userAccess,
          assignedMachineIdsForAccess,
          users
        ))
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30 no-print">
        <div className="h-16 px-5 border-b border-slate-200 flex items-center">
          <span className="font-display font-bold text-lg tracking-tight text-slate-900 whitespace-nowrap">
            PM Machine Flow
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const active = effectiveTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'job-report') {
                    setJobReportNavIntent({ subTab: 'form', monthOnly: false, nonce: Date.now() });
                  }
                  setActiveTab(item.id);
                }}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-lg text-sm font-medium flex items-center gap-3 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 text-blue-700 font-semibold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          {userAccess.isAdmin && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="text-[11px] font-medium text-slate-500">Google Sheet ที่เชื่อมต่อ</div>
              <div className="text-xs font-semibold text-slate-900 truncate" title={spreadsheetMeta.title}>
                {spreadsheetMeta.title}
              </div>
              <a
                href={spreadsheetMeta.spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-medium text-blue-700 hover:underline inline-flex items-center gap-1"
              >
                <span>เปิดสเปรดชีต</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs font-semibold text-slate-900 truncate">
                {userAccess.displayName}
              </div>
              <div
                className={`inline-flex items-center gap-1 text-[11px] font-medium truncate ${
                  userAccess.isAdmin ? 'text-blue-700' : 'text-slate-600'
                }`}
              >
                {userAccess.isAdmin ? (
                  <ShieldCheck className="w-3 h-3 shrink-0" />
                ) : (
                  <UserCheck className="w-3 h-3 shrink-0" />
                )}
                <span className="truncate">
                  {userAccess.roleLabel}
                  {userAccess.team ? ` · ทีม ${userAccess.team}` : ''}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 truncate">{user?.email}</div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="ออกจากระบบ"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0 no-print">
        {/* Top Bar (Compact 48px on mobile to respect <=15% sticky height cap) */}
        <header className="sticky top-0 z-20 h-12 lg:h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="text-sm sm:text-base font-semibold text-slate-900 truncate">
              {pageTitles[effectiveTab]}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <AlertNotificationBell
              report={bellAlertReport}
              isRefreshing={isLoadingData}
              onRefresh={handleRefreshClick}
              onSelectAlert={(alert: SparePartAlertItem) => {
                setFocusedAlertMachineQuery(alert.serialNo || alert.machineId);
                setActiveTab('dashboard');
                window.setTimeout(() => {
                  document
                    .getElementById('spare-part-alert-monitor')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 80);
              }}
            />
            <PWAInstallButton />
            <button
              type="button"
              onClick={handleRefreshClick}
              disabled={isLoadingData}
              className="min-h-[36px] lg:min-h-[40px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingData ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">ซิงก์ข้อมูล</span>
            </button>

            {effectiveTab !== 'pm-form' && (
              <button
                type="button"
                onClick={() => {
                  setEditingLog(null);
                  setPreselectedMachineId(null);
                  setActiveTab('pm-form');
                }}
                className="min-h-[36px] lg:min-h-[40px] px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>บันทึก PM</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleLogout}
              title={`ออกจากระบบ (${user?.email ?? ''})`}
              aria-label="ออกจากระบบ"
              className="lg:hidden min-h-[36px] min-w-[36px] px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 bg-white border border-slate-300 hover:border-red-300 hover:bg-red-50 rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">ออกจากระบบ</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-5 sm:py-6 max-w-7xl w-full mx-auto">
          {dataError && (
            <div className="mb-5 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 flex items-center justify-between gap-4">
              <span>{dataError}</span>
              <button
                type="button"
                onClick={handleRefreshClick}
                className="px-3 py-1.5 text-xs font-semibold bg-white border border-red-300 rounded-lg shrink-0"
              >
                ลองใหม่
              </button>
            </div>
          )}

          {userAccess.isAdmin && legacyLogItemsSheets.length > 0 && (
            <div className="mb-5 p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span>
                พบแท็บเก่า{' '}
                <strong className="font-mono">
                  {legacyLogItemsSheets.map((s) => s.title).join(', ')}
                </strong>{' '}
                ค้างอยู่ในไฟล์ Google Sheet — ระบบเลิกใช้งานแท็บนี้แล้ว (ข้อมูลครบใน{' '}
                <strong className="font-mono">{spreadsheetMeta.tabs.logs}</strong>) สามารถลบเพื่อลดขนาดไฟล์ได้ทันที
              </span>
              <button
                type="button"
                onClick={handleDeleteLegacyLogItemsTab}
                className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg shrink-0 self-start sm:self-center"
              >
                ลบแท็บ {legacyLogItemsSheets[0].title}
              </button>
            </div>
          )}

          {userAccess.isAdmin && needsDualUpgrade && (
            <div className="mb-5 p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span>
                อัปเกรด Google Sheet ให้มีคอลัมน์ <strong>แยก 32 ข้อ (S–AX)</strong> ในแท็บ{' '}
                <strong className="font-mono">{spreadsheetMeta.tabs.logs}</strong>
                {(dualStorageStatus?.logsNeedingMigrationCount ?? 0) > 0
                  ? ` — พบ ${dualStorageStatus?.logsNeedingMigrationCount} ใบงานเดิมที่รอแยกข้อมูล`
                  : ''}
              </span>
              <button
                type="button"
                onClick={handleUpgradeDualStorage}
                className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg shrink-0 self-start sm:self-center"
              >
                แยก 32 คอลัมน์ใน PM_Logs
              </button>
            </div>
          )}

          {effectiveTab === 'dashboard' && (
            <DashboardView
              customers={customers}
              machines={machines}
              logs={logs}
              jobReports={jobReports}
              users={users}
              access={userAccess}
              isLoading={isLoadingData}
              demoStatsCount={demoCounts.total}
              focusedAlertMachineQuery={focusedAlertMachineQuery}
              onClearFocusedAlertQuery={() => setFocusedAlertMachineQuery('')}
              onRefresh={handleRefreshClick}
              onSeedDemoData={handleSeedDemoData}
              onClearDemoData={handleClearDemoData}
              onStartPMForMachine={handleStartPMForMachine}
              onViewLog={setSelectedLog}
              onViewJobReport={setSelectedJobReport}
              onOpenJobReportHistory={handleOpenJobReportHistory}
              onNavigateTab={(tab) => {
                if (tab === 'job-report') {
                  setJobReportNavIntent({ subTab: 'form', monthOnly: false, nonce: Date.now() });
                }
                setActiveTab(tab);
              }}
            />
          )}

          {userAccess.isAdmin && effectiveTab === 'reports' && (
            <ReportsView
              customers={customers}
              machines={machines}
              logs={logs}
              jobReports={jobReports}
              users={users}
              onViewLog={setSelectedLog}
              onViewJobReport={setSelectedJobReport}
              onStartPMForMachine={handleStartPMForMachine}
            />
          )}

          {effectiveTab === 'pm-form' && (
            <PMFormView
              meta={spreadsheetMeta}
              customers={customers}
              machines={machines}
              checklists={checklists}
              users={users}
              access={userAccess}
              defaultTechnician={
                userAccess.matchedUser?.users || user?.displayName || user?.email || ''
              }
              preselectedMachineId={preselectedMachineId}
              editingLog={editingLog}
              allLogs={logs}
              onCancelEdit={() => setEditingLog(null)}
              onRequestConfirmation={setConfirmationRequest}
              onSavedSuccess={async (updatedMeta, savedRecord) => {
                if (savedRecord) {
                  setLogs((prev) => {
                    const exists = prev.some((l) => l.LogID === savedRecord.log.LogID);
                    if (exists) {
                      return prev.map((l) =>
                        l.LogID === savedRecord.log.LogID ? savedRecord.log : l
                      );
                    }
                    return [savedRecord.log, ...prev];
                  });
                  setMachines((prev) =>
                    prev.map((m) =>
                      m.MachineID === savedRecord.machine.MachineID ? savedRecord.machine : m
                    )
                  );
                }
                const targetMeta = updatedMeta ?? spreadsheetMeta;
                if (updatedMeta && updatedMeta !== spreadsheetMeta) {
                  setSpreadsheetMeta(updatedMeta);
                }
                await refreshAllData(targetMeta);
                setPreselectedMachineId(null);
                setEditingLog(null);
              }}
            />
          )}

          {effectiveTab === 'job-report' && (
            <JobReportView
              meta={spreadsheetMeta}
              customers={customers}
              machines={machines}
              jobReports={jobReports}
              logs={logs}
              users={users}
              access={userAccess}
              defaultTechnician={
                userAccess.matchedUser?.users || user?.displayName || user?.email || ''
              }
              preselectedMachineId={preselectedJobMachineId}
              editingReport={editingJobReport}
              followUpReport={followUpJobReport}
              navIntent={jobReportNavIntent}
              onCancelEdit={() => setEditingJobReport(null)}
              onClearFollowUp={() => setFollowUpJobReport(null)}
              onViewReport={setSelectedJobReport}
              onRequestConfirmation={setConfirmationRequest}
              onSavedSuccess={async (updatedMeta) => {
                const targetMeta = updatedMeta ?? spreadsheetMeta;
                if (updatedMeta && updatedMeta !== spreadsheetMeta) {
                  setSpreadsheetMeta(updatedMeta);
                }
                await refreshAllData(targetMeta);
                setPreselectedJobMachineId(null);
                setEditingJobReport(null);
                setFollowUpJobReport(null);
              }}
            />
          )}

          {effectiveTab === 'machines' && (
            <MachinesView
              meta={spreadsheetMeta}
              customers={customers}
              machines={machines}
              logs={logs}
              jobReports={jobReports}
              users={users}
              access={userAccess}
              onStartPMForMachine={handleStartPMForMachine}
              onStartJobReportForMachine={handleStartJobReportForMachine}
              onViewLog={setSelectedLog}
              onViewJobReport={setSelectedJobReport}
              onRequestConfirmation={setConfirmationRequest}
              onDataUpdated={async () => {
                await refreshAllData(spreadsheetMeta);
              }}
            />
          )}

          {effectiveTab === 'customers' && (
            <CustomersAndSettingsView
              meta={spreadsheetMeta}
              customers={customers}
              machines={machines}
              logs={logs}
              jobReports={jobReports}
              checklists={checklists}
              users={users}
              access={userAccess}
              backendStatus={backendStatus}
              isRefreshing={isLoadingData}
              onRefresh={handleRefreshClick}
              onSwitchSpreadsheet={handleSwitchSpreadsheet}
              onLogout={handleLogout}
              onRequestConfirmation={setConfirmationRequest}
              onDataUpdated={async () => {
                await refreshAllData(spreadsheetMeta);
              }}
              onMetaUpdated={async (updatedMeta) => {
                setSpreadsheetMeta(updatedMeta);
                await refreshAllData(updatedMeta);
              }}
            />
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Tab Bar (56px height) */}
      <nav
        aria-label="เมนูหลักบนมือถือ"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 no-print"
      >
        <div
          className={`grid ${
            navItems.length >= 6
              ? 'grid-cols-6'
              : navItems.length === 5
              ? 'grid-cols-5'
              : 'grid-cols-4'
          } h-14`}
        >
          {navItems.map((item) => {
            const active = effectiveTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'job-report') {
                    setJobReportNavIntent({ subTab: 'form', monthOnly: false, nonce: Date.now() });
                  }
                  setActiveTab(item.id);
                }}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] px-0.5 transition-colors ${
                  active ? 'text-blue-700' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {item.icon}
                <span className="text-[10px] font-medium tracking-tight leading-none mt-0.5 whitespace-nowrap">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals */}
      <ConfirmSheetActionModal
        request={confirmationRequest}
        onClose={() => setConfirmationRequest(null)}
      />

      <PMLogDetailModal
        log={selectedLog}
        machine={selectedLogMachine}
        customer={selectedLogCustomer}
        canEdit={canEditSelectedLog}
        canDownload={userAccess.isAdmin}
        onEdit={(logToEdit) => {
          setSelectedLog(null);
          setEditingLog(logToEdit);
          setActiveTab('pm-form');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onClose={() => setSelectedLog(null)}
      />

      <JobReportDetailModal
        report={selectedJobReport}
        canEdit={canEditSelectedJobReport}
        canDownload={userAccess.isAdmin}
        onCreateFollowUp={(reportToFollowUp) => {
          setSelectedJobReport(null);
          setPreselectedJobMachineId(null);
          setEditingJobReport(null);
          setFollowUpJobReport(reportToFollowUp);
          setActiveTab('job-report');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onEdit={(reportToEdit) => {
          setSelectedJobReport(null);
          setFollowUpJobReport(null);
          setEditingJobReport(reportToEdit);
          setActiveTab('job-report');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onClose={() => setSelectedJobReport(null)}
      />
    </div>
  );
}
