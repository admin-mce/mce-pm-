import React from 'react';
import {
  ArrowRight,
  CalendarClock,
  ClipboardCheck,
  FileText,
  Plus,
} from 'lucide-react';
import { Customer, Machine, PMLog } from '../types/pm';
import { diffDaysFromToday, formatThaiDate, getTodayISO } from '../utils/date';
import { DueStateText, MachineStatusText, OverallResultText } from './StatusIndicator';

interface DashboardViewProps {
  customers: Customer[];
  machines: Machine[];
  logs: PMLog[];
  isLoading: boolean;
  onStartPMForMachine: (machineId: string) => void;
  onViewLog: (log: PMLog) => void;
  onNavigateTab: (tab: 'dashboard' | 'pm-form' | 'machines' | 'customers') => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  customers,
  machines,
  logs,
  isLoading,
  onStartPMForMachine,
  onViewLog,
  onNavigateTab,
}) => {
  const customerMap = new Map(customers.map((c) => [c.CusID, c]));
  const machineMap = new Map(machines.map((m) => [m.MachineID, m]));

  const currentMonthPrefix = getTodayISO().slice(0, 7); // YYYY-MM
  const logsThisMonth = logs.filter((l) => l.PMDate.startsWith(currentMonthPrefix));
  const passLogsCount = logs.filter((l) => l.OverallResult === 'PASS').length;
  const passRate = logs.length > 0 ? Math.round((passLogsCount / logs.length) * 100) : 100;

  const dueOrOverdueMachines = machines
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

  const overdueCount = machines.filter((m) => {
    const d = diffDaysFromToday(m.NextPMDate);
    return d !== null && d < 0;
  }).length;

  const dueSoonCount = machines.filter((m) => {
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
    <div className="space-y-6">
      {/* 4-Column KPI Strip */}
      <section aria-label="สรุปสถานะ PM" className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">เครื่องจักรในระบบ</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
              {machines.length}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">{customers.length} ลูกค้า</span>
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
            <span className="text-xs text-slate-500 tabular-nums">รวมทั้งหมด {logs.length} ครั้ง</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">อัตราผ่านเกณฑ์ปกติ</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-2xl sm:text-3xl font-bold text-emerald-700 tabular-nums">
              {passRate}%
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              {passLogsCount}/{logs.length || 0} ใบงาน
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
                คิวงานตรวจเช็ก PM ที่ต้องดำเนินการ
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('machines')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>ดูทั้งหมด</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {machines.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-slate-600">ยังไม่มีข้อมูลเครื่องจักรใน Google Sheet</p>
              <button
                type="button"
                onClick={() => onNavigateTab('machines')}
                className="min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>เพิ่มเครื่องจักรเครื่องแรก</span>
              </button>
            </div>
          ) : dueOrOverdueMachines.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-medium text-emerald-700">
                เครื่องจักรทั้งหมดอยู่ในรอบปกติ ยังไม่มีรายการเร่งด่วนภายใน 14 วัน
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
              <h2 className="text-base font-semibold text-slate-900">ประวัติบันทึก PM ล่าสุด</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('pm-form')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
            >
              + บันทึกใหม่
            </button>
          </div>

          {logs.length === 0 ? (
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
              {logs.slice(0, 8).map((log) => {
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
                        {customer ? customer.CusName : log.CusID} · ผู้ตรวจ: {log.Technician || '—'}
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
