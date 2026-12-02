import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  ClipboardCheck,
  FileText,
  Plus,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { Customer, Machine, PMLog, TechUser, UserAccessContext } from '../types/pm';
import {
  doesLogBelongToUser,
  doesLogMatchAdminFilter,
  doesMachineBelongToUser,
  doesMachineMatchAdminFilter,
  formatAssignedTargetLabel,
  normalizeTeamCode,
  PM_TEAMS,
} from '../utils/access';
import { diffDaysFromToday, formatThaiDate, getTodayISO } from '../utils/date';
import { DueStateText, MachineStatusText, OverallResultText } from './StatusIndicator';

interface DashboardViewProps {
  customers: Customer[];
  machines: Machine[];
  logs: PMLog[];
  users: TechUser[];
  access: UserAccessContext;
  isLoading: boolean;
  onStartPMForMachine: (machineId: string) => void;
  onViewLog: (log: PMLog) => void;
  onNavigateTab: (tab: 'dashboard' | 'pm-form' | 'machines' | 'customers') => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  customers,
  machines,
  logs,
  users,
  access,
  isLoading,
  onStartPMForMachine,
  onViewLog,
  onNavigateTab,
}) => {
  const [adminTechFilter, setAdminTechFilter] = useState<string>('');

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

  const currentMonthPrefix = getTodayISO().slice(0, 7);
  const logsThisMonth = visibleLogs.filter((l) => l.PMDate.startsWith(currentMonthPrefix));
  const passLogsCount = visibleLogs.filter((l) => l.OverallResult === 'PASS').length;
  const passRate =
    visibleLogs.length > 0 ? Math.round((passLogsCount / visibleLogs.length) * 100) : 100;

  const dueOrOverdueMachines = visibleMachines
    .map((m) => ({
      machine: m,
      diff: diffDaysFromToday(m.NextPMDate),
    }))
    .filter((x) => x.diff === null || x.diff <= 14 || x.machine.Status !== 'Normal')
    .sort((a, b) => {
      const da = a.diff ?? -9999;
      const db = b.diff ?? -9999;
      return da - db;
    });

  const overdueCount = visibleMachines.filter((m) => {
    const d = diffDaysFromToday(m.NextPMDate);
    return d !== null && d < 0;
  }).length;

  const dueSoonCount = visibleMachines.filter((m) => {
    const d = diffDaysFromToday(m.NextPMDate);
    return d !== null && d >= 0 && d <= 14;
  }).length;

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
                ? 'สิทธิ์ผู้ดูแลระบบ — แสดงคิวงานเครื่องจักรและประวัติทั้งหมดในระบบ'
                : access.team
                ? `สิทธิ์ช่างเทคนิค (ทีม ${access.team}) — แสดงคิวงานเครื่องจักรและประวัติของทีม ${access.team} และงานของคุณ`
                : 'สิทธิ์ช่างเทคนิค — แสดงเฉพาะคิวงานเครื่องจักรที่ได้รับมอบหมายให้คุณ'}
            </div>
          </div>
        </div>

        {access.isAdmin && (
          <div className="flex items-center gap-2 shrink-0">
            <select
              value={adminTechFilter}
              onChange={(e) => setAdminTechFilter(e.target.value)}
              aria-label="กรองคิวงานตามทีมหรือช่างเทคนิค"
              className="h-10 px-3 text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">ดูงานทั้งหมด ({machines.length} เครื่อง)</option>
              <optgroup label="กรองตามทีม">
                {PM_TEAMS.map((teamCode) => (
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
          </div>
        )}
      </section>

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

        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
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
        </div>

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

      {/* Main 2-column Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Upcoming & Overdue PM Queue */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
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
                เครื่องจักรในความดูแลทั้งหมดอยู่ในรอบปกติ ยังไม่มีรายการเร่งด่วนภายใน 14 วัน
              </p>
              <p className="text-xs text-slate-500">
                คุณยังสามารถกดบันทึกการตรวจเช็ก PM นอกรอบได้ทุกเมื่อ
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {dueOrOverdueMachines.map(({ machine }) => {
                const customer = customerMap.get(machine.CusID);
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

        {/* Recent PM Logs */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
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
              {visibleLogs.slice(0, 8).map((log) => {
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
  );
};
