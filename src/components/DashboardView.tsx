import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Building2,
  CalendarClock,
  ClipboardCheck,
  Database,
  FileText,
  FileWarning,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { Customer, JobReport, Machine, PMLog, TechUser, UserAccessContext } from '../types/pm';
import {
  doesJobReportBelongToUser,
  doesJobReportMatchAdminFilter,
  doesLogBelongToUser,
  doesLogMatchAdminFilter,
  doesMachineBelongToUser,
  doesMachineMatchAdminFilter,
  formatAssignedTargetLabel,
  normalizeTeamCode,
  PM_FIELD_TEAMS,
} from '../utils/access';
import { diffDaysFromToday, formatThaiDate, getTodayISO } from '../utils/date';
import {
  buildMonthlyPMStats,
  buildTeamPerformanceStats,
  computeMonthlyPlanProgress,
  isFollowUpJobReport,
} from '../utils/reportAnalytics';
import { DEMO_SEED_SUMMARY } from '../utils/sampleDataSeed';
import { DueStateText, MachineStatusText, OverallResultText } from './StatusIndicator';
import { SparePartAlertMonitor } from './SparePartAlertMonitor';

interface DashboardViewProps {
  customers: Customer[];
  machines: Machine[];
  logs: PMLog[];
  jobReports: JobReport[];
  users: TechUser[];
  access: UserAccessContext;
  isLoading: boolean;
  demoStatsCount?: number;
  focusedAlertMachineQuery?: string;
  onClearFocusedAlertQuery?: () => void;
  onRefresh?: () => void;
  onSeedDemoData?: () => void;
  onClearDemoData?: () => void;
  onStartPMForMachine: (machineId: string) => void;
  onViewLog: (log: PMLog) => void;
  onViewJobReport: (report: JobReport) => void;
  onOpenJobReportHistory?: (monthOnly?: boolean) => void;
  onNavigateTab: (
    tab: 'dashboard' | 'reports' | 'pm-form' | 'job-report' | 'machines' | 'customers'
  ) => void;
}

type QueueQuickFilter = 'due_14' | 'overdue' | 'due_7' | 'problems';
type QueueGroupMode = 'list' | 'customer';

export const DashboardView: React.FC<DashboardViewProps> = ({
  customers,
  machines,
  logs,
  jobReports,
  users,
  access,
  isLoading,
  demoStatsCount = 0,
  focusedAlertMachineQuery = '',
  onClearFocusedAlertQuery,
  onRefresh,
  onSeedDemoData,
  onClearDemoData,
  onStartPMForMachine,
  onViewLog,
  onViewJobReport,
  onOpenJobReportHistory,
  onNavigateTab,
}) => {
  const [adminTechFilter, setAdminTechFilter] = useState<string>('');
  const [queueFilter, setQueueFilter] = useState<QueueQuickFilter>('due_14');
  const [queueGroupMode, setQueueGroupMode] = useState<QueueGroupMode>('list');
  const [queueSearch, setQueueSearch] = useState<string>('');

  const customerMap = useMemo(() => new Map(customers.map((c) => [c.CusID, c])), [customers]);
  const machineMap = useMemo(() => new Map(machines.map((m) => [m.MachineID, m])), [machines]);

  // Filter machines by user role (Admin sees all or selected team/tech; Technician sees own & team queues)
  const visibleMachines = useMemo(() => {
    if (access.isAdmin) {
      return machines.filter((m) => doesMachineMatchAdminFilter(m, adminTechFilter, users));
    }
    return machines.filter((m) => doesMachineBelongToUser(m, access, users));
  }, [machines, users, access, adminTechFilter]);

  const visibleMachineIds = useMemo(
    () => new Set(visibleMachines.map((m) => m.MachineID)),
    [visibleMachines]
  );

  // Filter logs by user role and team
  const visibleLogs = useMemo(() => {
    if (access.isAdmin) {
      return logs.filter((l) =>
        doesLogMatchAdminFilter(l, adminTechFilter, visibleMachineIds, users)
      );
    }
    return logs.filter((l) => doesLogBelongToUser(l, access, visibleMachineIds, users));
  }, [logs, users, access, adminTechFilter, visibleMachineIds]);

  const visibleJobReports = useMemo(() => {
    if (access.isAdmin) {
      return jobReports.filter((r) =>
        doesJobReportMatchAdminFilter(r, adminTechFilter, visibleMachineIds, users)
      );
    }
    return jobReports.filter((r) =>
      doesJobReportBelongToUser(r, access, visibleMachineIds, users)
    );
  }, [jobReports, access, adminTechFilter, visibleMachineIds, users]);

  const currentMonthPrefix = getTodayISO().slice(0, 7);
  const logsThisMonth = visibleLogs.filter((l) => l.PMDate.startsWith(currentMonthPrefix));
  const totalPrimaryJobReports = visibleJobReports.filter(
    (r) => !isFollowUpJobReport(r)
  ).length;
  const jobReportsThisMonth = visibleJobReports.filter((r) =>
    (r.ServiceDate || r.NotifyDate).startsWith(currentMonthPrefix)
  );
  const primaryJobReportsThisMonth = jobReportsThisMonth.filter((r) => !isFollowUpJobReport(r));
  const followUpJobReportsThisMonth =
    jobReportsThisMonth.length - primaryJobReportsThisMonth.length;
  const emergencyThisMonth = primaryJobReportsThisMonth.filter(
    (r) => r.ReportType === 'EMERGENCY'
  ).length;
  const inContractThisMonth = primaryJobReportsThisMonth.filter(
    (r) => r.ContractStatus === 'IN_CONTRACT'
  ).length;
  const outContractThisMonth = primaryJobReportsThisMonth.length - inContractThisMonth;
  const passLogsCount = visibleLogs.filter((l) => l.OverallResult === 'PASS').length;
  const passRate =
    visibleLogs.length > 0 ? Math.round((passLogsCount / visibleLogs.length) * 100) : 100;

  const overdueCount = visibleMachines.filter((m) => {
    const d = diffDaysFromToday(m.NextPMDate);
    return d !== null && d < 0;
  }).length;

  const dueSoonCount = visibleMachines.filter((m) => {
    const d = diffDaysFromToday(m.NextPMDate);
    return d !== null && d >= 0 && d <= 14;
  }).length;

  const attentionCount = visibleMachines.filter((m) => m.Status === 'Attention').length;
  const breakdownCount = visibleMachines.filter((m) => m.Status === 'Breakdown').length;
  const problemTotalCount = attentionCount + breakdownCount;

  // Admin-only analytics
  const monthlyProgress = useMemo(
    () => (access.isAdmin ? computeMonthlyPlanProgress(visibleMachines, visibleLogs) : null),
    [access.isAdmin, visibleMachines, visibleLogs]
  );
  const sixMonthStats = useMemo(
    () => (access.isAdmin ? buildMonthlyPMStats(visibleLogs, 6) : []),
    [access.isAdmin, visibleLogs]
  );
  const teamStats = useMemo(
    () => (access.isAdmin ? buildTeamPerformanceStats(machines, logs, users) : []),
    [access.isAdmin, machines, logs, users]
  );
  const maxMonthlyCount = Math.max(1, ...sixMonthStats.map((m) => m.total));

  const dueOrOverdueMachines = useMemo(() => {
    const q = access.isAdmin ? queueSearch.trim().toLowerCase() : '';
    const activeFilter: QueueQuickFilter = access.isAdmin ? queueFilter : 'due_14';

    return visibleMachines
      .map((m) => ({
        machine: m,
        diff: diffDaysFromToday(m.NextPMDate),
        customer: customerMap.get(m.CusID),
      }))
      .filter(({ machine, diff, customer }) => {
        if (q) {
          const hay = [
            machine.MachineID,
            machine.MachineName,
            machine.Model,
            machine.SerialNo,
            machine.Location,
            customer?.CusName ?? '',
            machine.CusID,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }

        if (activeFilter === 'overdue') {
          return diff !== null && diff < 0;
        }
        if (activeFilter === 'due_7') {
          return diff !== null && diff <= 7;
        }
        if (activeFilter === 'problems') {
          return machine.Status === 'Attention' || machine.Status === 'Breakdown';
        }
        return diff === null || diff <= 14 || machine.Status !== 'Normal';
      })
      .sort((a, b) => {
        const da = a.diff ?? -9999;
        const db = b.diff ?? -9999;
        return da - db;
      });
  }, [visibleMachines, customerMap, access.isAdmin, queueFilter, queueSearch]);

  const groupedByCustomer = useMemo(() => {
    const groups = new Map<
      string,
      { cusId: string; cusName: string; items: typeof dueOrOverdueMachines }
    >();
    dueOrOverdueMachines.forEach((item) => {
      const cusId = item.machine.CusID || 'OTHER';
      const cusName = item.customer?.CusName || item.machine.CusID || 'ไม่ระบุลูกค้า';
      let g = groups.get(cusId);
      if (!g) {
        g = { cusId, cusName, items: [] };
        groups.set(cusId, g);
      }
      g.items.push(item);
    });
    return Array.from(groups.values());
  }, [dueOrOverdueMachines]);

  if (isLoading && machines.length === 0) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-20 lg:pb-6">
      {/* User Identity & Role Scope Banner */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
              access.isAdmin ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-700'
            }`}
          >
            {access.isAdmin ? (
              <ShieldCheck className="w-5 h-5" />
            ) : (
              <UserCheck className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="text-sm font-semibold text-slate-900">{access.displayName}</span>
              {access.team && (
                <>
                  <span className="text-slate-300">·</span>
                  <span className="text-xs font-semibold text-amber-800">
                    ทีม {access.team}
                  </span>
                </>
              )}
              <span className="text-slate-300">·</span>
              <span
                className={`text-xs font-semibold ${
                  access.isAdmin ? 'text-blue-700' : 'text-slate-700'
                }`}
              >
                ตำแหน่ง: {access.roleLabel}
              </span>
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              {access.isAdmin
                ? 'สิทธิ์ผู้ดูแลระบบ — แสดงคิวงานเครื่องจักร ประวัติ และภาพรวมผู้บริหารทั้งหมด'
                : access.team
                ? `สิทธิ์ช่างเทคนิค (ทีม ${access.team}) — แสดงคิวงานเครื่องจักรและประวัติของทีม ${access.team} และงานของคุณ`
                : 'สิทธิ์ช่างเทคนิค — แสดงเฉพาะคิวงานเครื่องจักรที่ได้รับมอบหมายให้คุณ'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {access.isAdmin && (
            <>
              <select
                value={adminTechFilter}
                onChange={(e) => setAdminTechFilter(e.target.value)}
                aria-label="กรองคิวงานตามทีมหรือช่างเทคนิค"
                className="h-10 px-3 text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="">ดูงานทั้งหมด ({machines.length} เครื่อง)</option>
                <optgroup label="กรองตามทีม">
                  {PM_FIELD_TEAMS.map((teamCode) => (
                    <option key={teamCode} value={`__team__:${teamCode}`}>
                      คิวของ: ทีม {teamCode}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="กรองตามรายชื่อช่าง">
                  {users.map((u) => {
                    const teamCode = normalizeTeamCode(u.Team);
                    return (
                      <option key={u.UserID + u.rowNumber} value={u.users}>
                        คิวของ: {u.users}
                        {teamCode ? ` (และทีม ${teamCode})` : ''}
                      </option>
                    );
                  })}
                </optgroup>
                <option value="__unassigned__">ยังไม่ระบุทีม / ช่าง</option>
              </select>

              <button
                type="button"
                onClick={() => onNavigateTab('reports')}
                className="h-10 px-3.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <BarChart3 className="w-4 h-4" />
                <span>รายงานฉบับเต็ม</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => onNavigateTab('job-report')}
            className="h-10 px-3.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileWarning className="w-4 h-4" />
            <span>แจ้งซ่อม / Job Report</span>
          </button>
        </div>
      </section>

      {/* Admin Pre-Production Sample Data Quick Bar */}
      {access.isAdmin && onSeedDemoData && (
        <section className="p-3.5 sm:px-5 rounded-xl bg-blue-50/70 border border-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5 text-xs text-slate-700">
            <Database className="w-4 h-4 text-blue-700 shrink-0 mt-0.5 sm:mt-0" />
            <div>
              {demoStatsCount === 0 ? (
                <span>
                  <strong className="text-slate-900">ทดสอบระบบก่อนใช้งานจริง:</strong>{' '}
                  สร้างข้อมูลตัวอย่าง {DEMO_SEED_SUMMARY.total.toLocaleString()} รายการ (ลูกค้า{' '}
                  {DEMO_SEED_SUMMARY.customers} · เครื่องจักร {DEMO_SEED_SUMMARY.machines} · ประวัติ PM{' '}
                  {DEMO_SEED_SUMMARY.logs} · งานซ่อม {DEMO_SEED_SUMMARY.jobReports} — ไม่เพิ่ม User)
                </span>
              ) : demoStatsCount < DEMO_SEED_SUMMARY.total ? (
                <span>
                  <strong className="text-slate-900">
                    มีข้อมูลตัวอย่างทดสอบ (-DEMO-) อยู่ในระบบ {demoStatsCount.toLocaleString()} /{' '}
                    {DEMO_SEED_SUMMARY.total.toLocaleString()} รายการ
                  </strong>{' '}
                  · กดเพิ่มส่วนที่เหลืออีก {(DEMO_SEED_SUMMARY.total - demoStatsCount).toLocaleString()} รายการ
                  หรือลบเฉพาะข้อมูลตัวอย่างออกได้ (ไม่กระทบข้อมูลจริงและ Users)
                </span>
              ) : (
                <span>
                  <strong className="text-slate-900">
                    มีข้อมูลตัวอย่างทดสอบ (-DEMO-) อยู่ในระบบ {demoStatsCount.toLocaleString()} รายการ
                  </strong>{' '}
                  · สามารถลบเฉพาะข้อมูลตัวอย่างออกได้เมื่อทดสอบเสร็จ (ไม่กระทบข้อมูลจริงและ Users)
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {demoStatsCount < DEMO_SEED_SUMMARY.total && (
              <button
                type="button"
                onClick={onSeedDemoData}
                className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Database className="w-3.5 h-3.5" />
                <span>
                  {demoStatsCount === 0
                    ? `สร้างข้อมูลตัวอย่าง ${DEMO_SEED_SUMMARY.total.toLocaleString()} รายการ`
                    : `เพิ่มข้อมูลตัวอย่าง (+${(DEMO_SEED_SUMMARY.total - demoStatsCount).toLocaleString()} รายการ)`}
                </span>
              </button>
            )}
            {demoStatsCount > 0 && onClearDemoData && (
              <button
                type="button"
                onClick={onClearDemoData}
                className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-300 hover:bg-red-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>ล้างข้อมูลตัวอย่าง (-DEMO-)</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* Setup guidance if email not mapped yet */}
      {access.isAdmin && !access.hasEmailMapping && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900">
          <span>
            ยังไม่ได้ผูกอีเมล Google กับรายชื่อช่างและตำแหน่ง (Admin / Technician) ในแท็บ Users —
            เพิ่มอีเมลเพื่อให้ช่างแต่ละคนเห็นเฉพาะคิวงานของตัวเอง
          </span>
          <button
            type="button"
            onClick={() => onNavigateTab('customers')}
            className="px-3.5 py-2 font-semibold bg-white border border-amber-300 hover:bg-amber-100 rounded-lg whitespace-nowrap shrink-0"
          >
            ตั้งค่าผู้ใช้และอีเมล
          </button>
        </div>
      )}

      {!access.isAdmin && !access.matchedUser && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
          อีเมล <strong>{access.loginEmail}</strong> ยังไม่ถูกผูกกับรายชื่อช่างในแท็บ{' '}
          <code className="font-mono">Users</code> ของ Google Sheet กรุณาแจ้งผู้ดูแลระบบ (Admin)
          ให้เพิ่มอีเมลของคุณและมอบหมายเครื่องจักรครับ
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <section aria-label="สรุปสถานะ PM" className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">
            {access.isAdmin
              ? 'เครื่องจักรในระบบ'
              : access.team
              ? `เครื่องจักรทีม ${access.team}`
              : 'เครื่องจักรที่รับผิดชอบ'}
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
              {visibleMachines.length}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              {access.isAdmin ? `${customers.length} ลูกค้า` : 'เครื่อง'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            if (access.isAdmin) setQueueFilter('due_14');
          }}
          className={`text-left bg-white border border-slate-200 rounded-xl p-4 sm:p-5 ${
            access.isAdmin ? 'hover:border-slate-300 transition-colors' : 'cursor-default'
          }`}
        >
          <div className="text-xs font-medium text-slate-500">เกินกำหนด / ใกล้ถึงรอบ</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span
              className={`text-2xl sm:text-3xl font-bold tabular-nums ${
                overdueCount > 0 ? 'text-red-700' : 'text-slate-900'
              }`}
            >
              {overdueCount + dueSoonCount}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              เกิน {overdueCount} · ใกล้ถึง {dueSoonCount}
            </span>
          </div>
        </button>

        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">ตรวจ PM เดือนนี้</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
              {logsThisMonth.length}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              รวมทั้งหมด {visibleLogs.length} ครั้ง
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">อัตราผ่านเกณฑ์ปกติ</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-2xl sm:text-3xl font-bold text-emerald-700 tabular-nums">
              {passRate}%
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              {passLogsCount}/{visibleLogs.length || 0} ใบงาน
            </span>
          </div>
        </div>
      </section>

      {/* Admin-Only Progress, Problem Alert & Monthly Job Report Row */}
      {access.isAdmin && monthlyProgress && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  ความคืบหน้าแผนงาน PM ประจำเดือนนี้
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  เทียบกับแผนทั้งหมดในเดือนนี้
                </div>
              </div>
              <div className="text-right font-mono tabular-nums">
                <span className="text-lg font-bold text-blue-700">{monthlyProgress.percent}%</span>
                <span className="text-xs text-slate-500 ml-1.5">
                  ({monthlyProgress.completedMachines}/{monthlyProgress.plannedMachines})
                </span>
              </div>
            </div>
            <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-700 transition-all duration-300"
                style={{ width: `${monthlyProgress.percent}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              setQueueFilter((prev) => (prev === 'problems' ? 'due_14' : 'problems'))
            }
            className={`lg:col-span-4 text-left rounded-xl border p-4 sm:p-5 flex items-center justify-between gap-3 transition-colors ${
              queueFilter === 'problems'
                ? 'bg-amber-50 border-amber-400'
                : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                  problemTotalCount > 0
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900">
                  เครื่องต้องแก้ไข / หยุดใช้
                </div>
                <div className="text-xs text-slate-600 mt-0.5 tabular-nums">
                  {problemTotalCount > 0
                    ? `รอแก้ไข ${attentionCount} · หยุดใช้ ${breakdownCount}`
                    : 'เครื่องจักรทั้งหมดปกติ'}
                </div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div
                className={`text-2xl font-bold tabular-nums ${
                  breakdownCount > 0
                    ? 'text-red-700'
                    : attentionCount > 0
                    ? 'text-amber-700'
                    : 'text-emerald-700'
                }`}
              >
                {problemTotalCount}
              </div>
              <div className="text-[11px] font-medium text-blue-700 whitespace-nowrap">
                {queueFilter === 'problems' ? 'กำลังกรอง' : 'กดดูคิว'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              onOpenJobReportHistory
                ? onOpenJobReportHistory(jobReportsThisMonth.length > 0)
                : onNavigateTab('job-report')
            }
            className="lg:col-span-3 text-left rounded-xl border border-slate-200 bg-white hover:border-slate-300 p-4 sm:p-5 flex items-center justify-between gap-3 transition-colors"
          >
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-500">งานแจ้งซ่อม (Job) เดือนนี้</div>
              <div className="mt-1 flex items-baseline gap-2">
                <span
                  className={`text-2xl font-bold tabular-nums ${
                    emergencyThisMonth > 0 ? 'text-red-700' : 'text-slate-900'
                  }`}
                >
                  {primaryJobReportsThisMonth.length}
                </span>
                <span className="text-xs text-slate-500 tabular-nums">
                  ฉุกเฉิน {emergencyThisMonth}
                  {followUpJobReportsThisMonth > 0
                    ? ` · ติดตาม ${followUpJobReportsThisMonth}`
                    : ''}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1 tabular-nums truncate">
                {jobReportsThisMonth.length === 0 && totalPrimaryJobReports > 0
                  ? `เดือนอื่นในระบบ ${totalPrimaryJobReports} เคส`
                  : `ในสัญญา ${inContractThisMonth} · นอกสัญญา ${outContractThisMonth}`}
              </div>
            </div>
            <div className="flex flex-col items-end gap-1 shrink-0">
              <div className="w-9 h-9 rounded-lg bg-red-50 text-red-700 flex items-center justify-center">
                <FileWarning className="w-4 h-4" />
              </div>
              <span className="text-[11px] font-medium text-blue-700 whitespace-nowrap">
                ดูรายการ
              </span>
            </div>
          </button>
        </section>
      )}

      {/* Admin-Only Analytics Row: 6-Month Chart + Team Comparison */}
      {access.isAdmin && (
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
          <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  สถิติผลงาน PM 6 เดือนล่าสุด
                </h2>
                <div className="flex flex-wrap items-center gap-3 mt-1 text-[11px] text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
                    <span>ปกติ</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
                    <span>ต้องแก้ไข</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-red-600 inline-block" />
                    <span>หยุดใช้</span>
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('reports')}
                className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
              >
                ดูรายละเอียดทั้งหมด →
              </button>
            </div>

            <div className="grid grid-cols-6 gap-2 sm:gap-3 pt-2 items-end h-44">
              {sixMonthStats.map((m) => {
                const totalH =
                  m.total > 0 ? Math.max(10, Math.round((m.total / maxMonthlyCount) * 118)) : 4;
                const passH = m.total > 0 ? Math.round((m.pass / m.total) * totalH) : 0;
                const fixH = m.total > 0 ? Math.round((m.fix / m.total) * totalH) : 0;
                const stopH = Math.max(0, totalH - passH - fixH);
                return (
                  <div key={m.monthKey} className="flex flex-col items-center gap-1.5">
                    <div className="text-xs font-mono font-semibold text-slate-700 tabular-nums">
                      {m.total}
                    </div>
                    <div
                      className="w-full max-w-[40px] flex flex-col-reverse overflow-hidden rounded-t-md bg-slate-100"
                      style={{ height: `${totalH}px` }}
                      title={`${m.label}: ปกติ ${m.pass} · แก้ไข ${m.fix} · หยุด ${m.stop}`}
                    >
                      {passH > 0 && (
                        <div className="w-full bg-emerald-600" style={{ height: `${passH}px` }} />
                      )}
                      {fixH > 0 && (
                        <div className="w-full bg-amber-500" style={{ height: `${fixH}px` }} />
                      )}
                      {stopH > 0 && (
                        <div className="w-full bg-red-600" style={{ height: `${stopH}px` }} />
                      )}
                    </div>
                    <div className="text-[11px] font-medium text-slate-600 whitespace-nowrap">
                      {m.label}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                ภาพรวมคิวงานและผลงานรายทีม (กดแถวเพื่อกรอง)
              </h2>
              {adminTechFilter.startsWith('__team__:') && (
                <button
                  type="button"
                  onClick={() => setAdminTechFilter('')}
                  className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                >
                  ล้างตัวกรองทีม
                </button>
              )}
            </div>
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">ทีม</th>
                    <th className="py-2.5 px-3 font-semibold text-right">เครื่องดูแล</th>
                    <th className="py-2.5 px-3 font-semibold text-right">เสร็จเดือนนี้</th>
                    <th className="py-2.5 px-3 font-semibold text-right">เกินกำหนด</th>
                    <th className="py-2.5 px-4 font-semibold text-right">มีปัญหา</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {teamStats.map((t) => {
                    const filterVal =
                      t.teamCode === 'UNASSIGNED' ? '__unassigned__' : `__team__:${t.teamCode}`;
                    const isSelected = adminTechFilter === filterVal;
                    return (
                      <tr
                        key={t.teamCode}
                        onClick={() =>
                          setAdminTechFilter((prev) => (prev === filterVal ? '' : filterVal))
                        }
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                          {t.teamLabel}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {t.machineCount}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-blue-700">
                          {t.doneThisMonth}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                            t.overdueCount > 0 ? 'text-red-700' : 'text-slate-400'
                          }`}
                        >
                          {t.overdueCount}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${
                            t.problemCount > 0 ? 'text-amber-700' : 'text-slate-400'
                          }`}
                        >
                          {t.problemCount}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* Spare Part & PM Alert Engine Monitor */}
      <SparePartAlertMonitor
        machines={visibleMachines}
        logs={visibleLogs}
        customers={customers}
        focusedMachineQuery={focusedAlertMachineQuery}
        onClearFocusedQuery={onClearFocusedAlertQuery}
        onViewLog={onViewLog}
        onStartPMForMachine={onStartPMForMachine}
        onRefresh={onRefresh}
        isRefreshing={isLoading}
      />

      {/* Main 2-column Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Upcoming & Overdue PM Queue */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <CalendarClock className="w-4 h-4 text-slate-500 shrink-0" />
                <h2 className="text-base font-semibold text-slate-900">
                  {access.isAdmin
                    ? 'คิวงานตรวจเช็ก PM ทั้งหมด'
                    : access.team
                    ? `คิวงานตรวจเช็ก PM ทีม ${access.team}`
                    : 'คิวงานตรวจเช็ก PM ของคุณ'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('machines')}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>ดูเครื่องจักร</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {access.isAdmin && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      { id: 'due_14', label: 'เร่งด่วน 14 วัน' },
                      { id: 'overdue', label: 'เกินกำหนด' },
                      { id: 'due_7', label: 'ภายใน 7 วัน' },
                      { id: 'problems', label: 'มีปัญหา' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setQueueFilter(opt.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                        queueFilter === opt.id
                          ? 'bg-white text-slate-900 shadow-xs font-semibold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1 sm:w-44">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={queueSearch}
                      onChange={(e) => setQueueSearch(e.target.value)}
                      placeholder="ค้นหาเครื่อง / ลูกค้า..."
                      className="w-full h-8 pl-8 pr-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setQueueGroupMode((prev) => (prev === 'list' ? 'customer' : 'list'))
                    }
                    title="สลับการจัดกลุ่มคิวงานตามบริษัทลูกค้า"
                    className={`h-8 px-2.5 text-xs font-medium border rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                      queueGroupMode === 'customer'
                        ? 'bg-blue-50 border-blue-300 text-blue-700'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    <span>{queueGroupMode === 'customer' ? 'จัดกลุ่มลูกค้า' : 'เรียงตามวัน'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {visibleMachines.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-slate-600">
                {access.isAdmin
                  ? 'ยังไม่มีข้อมูลเครื่องจักรใน Google Sheet'
                  : access.team
                  ? `ยังไม่มีเครื่องจักรที่ได้รับมอบหมายให้ทีม ${access.team} ในขณะนี้`
                  : 'ยังไม่มีเครื่องจักรที่ได้รับมอบหมายให้คุณในขณะนี้'}
              </p>
              {access.isAdmin && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('machines')}
                  className="min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  <span>เพิ่มเครื่องจักรเครื่องแรก</span>
                </button>
              )}
            </div>
          ) : dueOrOverdueMachines.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-medium text-emerald-700">
                {access.isAdmin && (queueFilter !== 'due_14' || queueSearch.trim())
                  ? 'ไม่พบเครื่องจักรที่ตรงกับตัวกรองในขณะนี้'
                  : 'เครื่องจักรในความดูแลทั้งหมดอยู่ในรอบปกติ ยังไม่มีรายการเร่งด่วนภายใน 14 วัน'}
              </p>
              <p className="text-xs text-slate-500">
                คุณยังสามารถกดบันทึกการตรวจเช็ก PM นอกรอบได้ทุกเมื่อ
              </p>
            </div>
          ) : access.isAdmin && queueGroupMode === 'customer' ? (
            <div className="divide-y divide-slate-200">
              {groupedByCustomer.map((group) => (
                <div key={group.cusId} className="bg-white">
                  <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900">
                      {group.cusId} · {group.cusName}
                    </span>
                    <span className="font-mono text-slate-600 tabular-nums">
                      {group.items.length} เครื่อง
                    </span>
                  </div>
                  <div className="divide-y divide-slate-200">
                    {group.items.map(({ machine }) => (
                      <div
                        key={machine.MachineID + machine.rowNumber}
                        className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums">
                              {machine.MachineID}
                            </span>
                            <span className="text-slate-300">·</span>
                            <span className="text-sm font-semibold text-slate-900">
                              {machine.MachineName}
                            </span>
                          </div>
                          <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>{machine.Location || '—'}</span>
                            <span className="text-slate-300">·</span>
                            <span>{formatAssignedTargetLabel(machine.AssignedTech, users)}</span>
                            <span className="text-slate-300">·</span>
                            <DueStateText nextPMDate={machine.NextPMDate} />
                            <span className="text-slate-300">·</span>
                            <MachineStatusText status={machine.Status} />
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onStartPMForMachine(machine.MachineID)}
                          className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap"
                        >
                          <ClipboardCheck className="w-4 h-4" />
                          <span>เริ่มตรวจ PM</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {dueOrOverdueMachines.map(({ machine, customer }) => {
                return (
                  <div
                    key={machine.MachineID + machine.rowNumber}
                    className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums">
                          {machine.MachineID}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          {machine.MachineName}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>{customer ? customer.CusName : machine.CusID}</span>
                        {machine.Location && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span>{machine.Location}</span>
                          </>
                        )}
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-700 font-medium">
                          ผู้รับผิดชอบ: {formatAssignedTargetLabel(machine.AssignedTech, users)}
                        </span>
                      </div>
                      <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <DueStateText nextPMDate={machine.NextPMDate} />
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-xs text-slate-500 tabular-nums">
                          กำหนด {formatThaiDate(machine.NextPMDate)}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <MachineStatusText status={machine.Status} />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onStartPMForMachine(machine.MachineID)}
                      className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
                    >
                      <ClipboardCheck className="w-4 h-4" />
                      <span>เริ่มตรวจ PM</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Column: Recent Job Reports + Recent PM Logs */}
        <div className="xl:col-span-5 space-y-6">
          {/* Recent Emergency / Job Reports */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <FileWarning className="w-4 h-4 text-red-700 shrink-0" />
                <h2 className="text-base font-semibold text-slate-900">
                  งานแจ้งซ่อม (Job Report) ล่าสุด
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('job-report')}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
              >
                + แจ้งซ่อม
              </button>
            </div>

            {visibleJobReports.length === 0 ? (
              <div className="p-6 text-center space-y-2.5">
                <p className="text-xs sm:text-sm text-slate-600">
                  ยังไม่มีใบงานแจ้งซ่อมฉุกเฉิน / Job Report
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateTab('job-report')}
                  className="min-h-[40px] px-3.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg inline-flex items-center gap-1.5"
                >
                  <FileWarning className="w-3.5 h-3.5" />
                  <span>สร้างใบ Job Report</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {visibleJobReports.slice(0, 5).map((r) => (
                  <button
                    key={r.ReportID + r.rowNumber}
                    type="button"
                    onClick={() => onViewJobReport(r)}
                    className="w-full text-left p-4 sm:px-5 hover:bg-slate-50 transition-colors flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="font-mono font-semibold text-slate-700 tabular-nums">
                          {r.ReportID}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span
                          className={`font-semibold ${
                            r.ReportType === 'EMERGENCY' ? 'text-red-700' : 'text-blue-700'
                          }`}
                        >
                          {r.ReportType === 'EMERGENCY' ? 'EMERGENCY' : 'JOB'}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-500 tabular-nums">
                          {formatThaiDate(r.NotifyDate)}
                        </span>
                      </div>
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {r.CustomerName}
                        {r.Model ? ` · ${r.Model}` : ''}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {r.ReportedProblem || '—'}
                      </div>
                    </div>
                    <span className="text-[11px] font-medium text-slate-600 whitespace-nowrap shrink-0 mt-0.5">
                      {r.ContractStatus === 'IN_CONTRACT' ? 'ในสัญญา' : 'นอกสัญญา'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Recent PM Logs */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <FileText className="w-4 h-4 text-slate-500 shrink-0" />
                <h2 className="text-base font-semibold text-slate-900">
                  {access.isAdmin
                    ? 'ประวัติบันทึก PM ล่าสุด'
                    : access.team
                    ? `ประวัติ PM ทีม ${access.team} ล่าสุด`
                    : 'ประวัติ PM ของคุณล่าสุด'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('pm-form')}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
              >
                + บันทึกใหม่
              </button>
            </div>

            {visibleLogs.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm text-slate-600">ยังไม่มีประวัติการตรวจเช็ก PM</p>
                <button
                  type="button"
                  onClick={() => onNavigateTab('pm-form')}
                  className="min-h-[44px] px-4 py-2 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-2"
                >
                  <ClipboardCheck className="w-4 h-4" />
                  <span>บันทึกใบงาน PM แรก</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {visibleLogs.slice(0, 6).map((log) => {
                  const machine = machineMap.get(log.MachineID);
                  const customer = customerMap.get(log.CusID);
                  return (
                    <button
                      key={log.LogID + log.rowNumber}
                      type="button"
                      onClick={() => onViewLog(log)}
                      className="w-full text-left p-4 sm:px-5 hover:bg-slate-50 transition-colors flex items-center justify-between gap-3 min-h-[60px]"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono font-semibold text-slate-700 tabular-nums">
                            {log.LogID}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span className="text-slate-500 tabular-nums">
                            {formatThaiDate(log.PMDate)}
                          </span>
                        </div>
                        <div className="text-sm font-medium text-slate-900 truncate">
                          {machine ? `${machine.MachineID} · ${machine.MachineName}` : log.MachineID}
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {customer ? customer.CusName : log.CusID} · ผู้ตรวจ:{' '}
                          {log.Technician ? formatAssignedTargetLabel(log.Technician, users) : '—'}
                        </div>
                      </div>
                      <div className="shrink-0">
                        <OverallResultText result={log.OverallResult} />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
