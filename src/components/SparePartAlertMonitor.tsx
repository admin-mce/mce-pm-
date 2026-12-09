import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  RefreshCw,
  Search,
  ThermometerSun,
  Wrench,
  X,
} from 'lucide-react';
import { Customer, Machine, PMLog } from '../types/pm';
import { formatThaiDate } from '../utils/date';
import {
  evaluateSparePartAlerts,
  MachineAlertSummary,
  SparePartAlertFilter,
  SparePartAlertItem,
  STANDARD_SPARE_PART_INTERVALS,
} from '../utils/sparePartAlertEngine';
import { getSeverityStyle } from './AlertNotificationBell';

interface SparePartAlertMonitorProps {
  machines: Machine[];
  logs: PMLog[];
  customers: Customer[];
  focusedMachineQuery?: string;
  onClearFocusedQuery?: () => void;
  onViewLog: (log: PMLog) => void;
  onStartPMForMachine: (machineId: string) => void;
  onRefresh?: () => void;
  isRefreshing?: boolean;
}

type ViewMode = 'table' | 'cards';

export const SparePartAlertMonitor: React.FC<SparePartAlertMonitorProps> = ({
  machines,
  logs,
  customers,
  focusedMachineQuery = '',
  onClearFocusedQuery,
  onViewLog,
  onStartPMForMachine,
  onRefresh,
  isRefreshing = false,
}) => {
  const [filter, setFilter] = useState<SparePartAlertFilter>('ALERTS');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [showStandardsRef, setShowStandardsRef] = useState(false);

  useEffect(() => {
    if (focusedMachineQuery) {
      setSearchQuery(focusedMachineQuery);
      setFilter('ALL');
    }
  }, [focusedMachineQuery]);

  const report = useMemo(
    () => evaluateSparePartAlerts(machines, logs, customers),
    [machines, logs, customers]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return report.allItems.filter((item) => {
      if (filter === 'ALERTS' && item.severity === 'NORMAL') return false;
      if (filter === 'OVERDUE' && item.severity !== 'OVERDUE') return false;
      if (filter === 'WARNING' && item.severity !== 'WARNING') return false;
      if (filter === 'ENV_ALERT' && item.severity !== 'ENV_ALERT') return false;

      if (!q) return true;
      const hay = [
        item.customerName,
        item.cusId,
        item.brand,
        item.model,
        item.serialNo,
        item.machineId,
        item.partName,
        item.oilType,
        item.status,
        item.note,
        item.parsedHours.rawText,
        item.alertReason,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [report.allItems, filter, searchQuery]);

  const filteredMachines = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return report.machines.filter((m) => {
      if (filter === 'ALERTS' && m.highestSeverity === 'NORMAL') return false;
      if (filter === 'OVERDUE' && m.counts.overdue === 0) return false;
      if (filter === 'WARNING' && m.counts.warning === 0) return false;
      if (filter === 'ENV_ALERT' && m.counts.envAlert === 0) return false;

      if (!q) return true;
      const hay = [
        m.customerName,
        m.cusId,
        m.brand,
        m.model,
        m.serialNo,
        m.machineId,
        m.oilType,
        m.findings,
        ...m.items.map((i) => `${i.partName} ${i.note} ${i.parsedHours.rawText}`),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [report.machines, filter, searchQuery]);

  const renderRemainingHoursCell = (item: SparePartAlertItem) => {
    if (item.parsedHours.isValidNumber && item.parsedHours.numericHours !== null) {
      return (
        <span
          className={`font-mono font-semibold tabular-nums ${
            item.severity === 'OVERDUE'
              ? 'text-red-700'
              : item.severity === 'WARNING'
              ? 'text-amber-700'
              : 'text-slate-900'
          }`}
        >
          {item.parsedHours.numericHours.toLocaleString()} ชม.
        </span>
      );
    }

    if (item.parsedHours.rawText) {
      return (
        <span className="text-xs font-medium text-orange-900 bg-orange-50 border border-orange-200 px-2 py-0.5 rounded inline-block">
          {item.parsedHours.rawText}
        </span>
      );
    }

    return <span className="text-slate-400">—</span>;
  };

  const renderMachineCard = (m: MachineAlertSummary) => {
    const style = getSeverityStyle(m.highestSeverity);
    const visibleMachineItems = m.items.filter((i) => {
      if (filter === 'OVERDUE') return i.severity === 'OVERDUE';
      if (filter === 'WARNING') return i.severity === 'WARNING';
      if (filter === 'ENV_ALERT') return i.severity === 'ENV_ALERT';
      return true;
    });

    return (
      <div
        key={m.machineKey}
        className={`bg-white border border-slate-200 rounded-xl overflow-hidden ${style.borderLeftClass}`}
      >
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2 py-0.5 text-[11px] font-bold border rounded ${style.badgeClass}`}
              >
                {style.label}
              </span>
              <span className="text-sm font-semibold text-slate-900 truncate">
                {m.customerName}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 tabular-nums">
              <span className="font-semibold text-slate-800">
                {m.brand} / {m.model}
              </span>
              <span className="font-mono">
                S/N: <strong className="text-slate-900">{m.serialNo || '—'}</strong> ({m.machineId})
              </span>
              <span className="font-mono">
                TOTAL: <strong className="text-slate-900">{m.totalHrs || '—'}</strong>
                {m.loadHrs ? ` · LOAD: ${m.loadHrs}` : ''}
              </span>
              <span>PM ล่าสุด: {formatThaiDate(m.pmDate)}</span>
              <span>
                Next PM:{' '}
                <strong
                  className={
                    m.daysUntilNextPm !== null && m.daysUntilNextPm < 0
                      ? 'text-red-700'
                      : m.daysUntilNextPm !== null && m.daysUntilNextPm <= 14
                      ? 'text-amber-700'
                      : 'text-slate-900'
                  }
                >
                  {formatThaiDate(m.nextPmDate)}
                </strong>
              </span>
              {m.oilType && (
                <span className="font-semibold text-blue-700">ชนิดน้ำมัน: {m.oilType}</span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {m.latestLog && (
              <button
                type="button"
                onClick={() => onViewLog(m.latestLog!)}
                className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>ดูใบงานล่าสุด</span>
              </button>
            )}
            {m.machineId && (
              <button
                type="button"
                onClick={() => onStartPMForMachine(m.machineId)}
                className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>ตรวจ PM</span>
              </button>
            )}
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {visibleMachineItems.length === 0 ? (
            <div className="p-4 text-xs text-slate-500">
              ยังไม่มีข้อมูลชั่วโมงอะไหล่จากใบงาน PM ล่าสุด
            </div>
          ) : (
            visibleMachineItems.map((item) => {
              const itemStyle = getSeverityStyle(item.severity);
              return (
                <div
                  key={item.id}
                  className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${itemStyle.dotClass}`}
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-slate-900">{item.partName}</span>
                      {item.oilType && (
                        <span className="font-mono text-[11px] font-semibold text-blue-700">
                          ({item.oilType})
                        </span>
                      )}
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-600">สถานะ: {item.status}</span>
                    </div>
                    <div className="pl-4 text-[11px] text-slate-500">
                      มาตรฐาน: {item.standardInterval}
                      {item.note ? ` · หมายเหตุ: ${item.note}` : ''}
                    </div>
                  </div>
                  <div className="pl-4 sm:pl-0 flex items-center gap-3 shrink-0">
                    <div className="text-right">{renderRemainingHoursCell(item)}</div>
                    <span
                      className={`px-2 py-0.5 text-[10px] font-bold border rounded ${itemStyle.badgeClass}`}
                    >
                      {itemStyle.label}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  };

  return (
    <section
      id="spare-part-alert-monitor"
      aria-label="ระบบแจ้งเตือนอายุการใช้งานอะไหล่"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 sm:px-5 py-4 border-b border-slate-200 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Wrench className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                ติดตามอายุการใช้งานอะไหล่และแจ้งเตือน PM (Spare Part & PM Alert Engine)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                ประเมินจากระเบียนล่าสุดของแต่ละเครื่อง ({report.counts.totalMachines} เครื่อง) ·
                Overdue{' '}
                <strong className="text-red-700">{report.counts.overdue}</strong> · สภาพแวดล้อม{' '}
                <strong className="text-orange-700">{report.counts.envAlert}</strong> · Warning{' '}
                <strong className="text-amber-700">{report.counts.warning}</strong> · ปกติ{' '}
                <strong className="text-emerald-700">{report.counts.normal}</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowStandardsRef((prev) => !prev)}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-medium border rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap ${
                showStandardsRef
                  ? 'bg-blue-50 border-blue-300 text-blue-800'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>ตารางมาตรฐานอะไหล่</span>
            </button>

            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={isRefreshing}
                className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>อัปเดตจาก Sheets</span>
              </button>
            )}
          </div>
        </div>

        {/* Standard Reference Drawer */}
        {showStandardsRef && (
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-900">
                ตารางเกณฑ์มาตรฐานอายุการใช้งานอะไหล่ (KAESER / Master Com Engineering)
              </div>
              <button
                type="button"
                onClick={() => setShowStandardsRef(false)}
                className="text-xs text-slate-500 hover:text-slate-900"
              >
                ซ่อน
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-[11px]">
              {STANDARD_SPARE_PART_INTERVALS.map((std) => (
                <div
                  key={std.key}
                  className="p-2.5 bg-white border border-slate-200 rounded-lg space-y-0.5"
                >
                  <div className="font-semibold text-slate-900">{std.name}</div>
                  <div className="text-slate-600">{std.standardText}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Filter Tabs & Search */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                {
                  id: 'ALL',
                  label: `ทั้งหมด (${report.counts.totalItems})`,
                },
                {
                  id: 'ALERTS',
                  label: `ต้องแจ้งเตือน (${report.counts.totalActiveAlerts})`,
                },
                {
                  id: 'OVERDUE',
                  label: `เฉพาะ Overdue (${report.counts.overdue})`,
                },
                {
                  id: 'WARNING',
                  label: `เฉพาะ Warning (${report.counts.warning})`,
                },
                {
                  id: 'ENV_ALERT',
                  label: `เฉพาะตามสภาพแวดล้อม (${report.counts.envAlert})`,
                },
              ] as Array<{ id: SparePartAlertFilter; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  filter === opt.id
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (!e.target.value && onClearFocusedQuery) onClearFocusedQuery();
                }}
                placeholder="ค้นหาลูกค้า, รุ่น, Serial No., อะไหล่..."
                className="w-full h-9 pl-8 pr-8 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    onClearFocusedQuery?.();
                  }}
                  aria-label="ล้างคำค้นหา"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="hidden lg:inline-flex items-center p-0.5 bg-slate-100 rounded-lg text-xs">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`px-2.5 py-1 rounded-md font-medium ${
                  viewMode === 'table' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                ตารางอะไหล่
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`px-2.5 py-1 rounded-md font-medium ${
                  viewMode === 'cards' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                การ์ดรายเครื่อง
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Content */}
      {filteredItems.length === 0 ? (
        <div className="p-8 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
          <p className="text-sm font-medium text-slate-800">
            {filter === 'ALL'
              ? 'ไม่พบรายการอะไหล่ที่ตรงกับคำค้นหา'
              : 'ไม่มีรายการแจ้งเตือนในตัวกรองที่เลือก'}
          </p>
          {filter !== 'ALL' && report.counts.totalItems > 0 && (
            <button
              type="button"
              onClick={() => setFilter('ALL')}
              className="text-xs font-semibold text-blue-700 hover:underline"
            >
              แสดงรายการทั้งหมด ({report.counts.totalItems})
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Mobile / Tablet always uses Machine Cards; Desktop switches between Table and Cards */}
          <div className={viewMode === 'cards' ? 'p-4 space-y-4' : 'lg:hidden p-4 space-y-4'}>
            {filteredMachines.map(renderMachineCard)}
          </div>

          {viewMode === 'table' && (
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">ระดับ</th>
                    <th className="py-2.5 px-3 font-semibold">ลูกค้า / รุ่น / Serial No.</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                      TOTAL Hrs.
                    </th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">PM ล่าสุด / Next PM</th>
                    <th className="py-2.5 px-3 font-semibold">อะไหล่ / น้ำมัน</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">สถานะที่เลือก</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                      ชั่วโมงคงเหลือ
                    </th>
                    <th className="py-2.5 px-3 font-semibold">หมายเหตุ / แจ้งเตือน</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                      จัดการ
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredItems.map((item) => {
                    const style = getSeverityStyle(item.severity);
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/80 align-top">
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 text-[10px] font-bold border rounded inline-flex items-center gap-1 ${style.badgeClass}`}
                          >
                            {item.severity === 'OVERDUE' ? (
                              <AlertOctagon className="w-3 h-3" />
                            ) : item.severity === 'ENV_ALERT' ? (
                              <ThermometerSun className="w-3 h-3" />
                            ) : item.severity === 'WARNING' ? (
                              <AlertTriangle className="w-3 h-3" />
                            ) : (
                              <CheckCircle2 className="w-3 h-3" />
                            )}
                            <span>{style.label}</span>
                          </span>
                        </td>

                        <td className="py-2.5 px-3 min-w-[210px]">
                          <div className="font-semibold text-slate-900">{item.customerName}</div>
                          <div className="text-[11px] text-slate-600 mt-0.5">
                            {item.brand} / {item.model}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                            S/N: {item.serialNo || '—'} · {item.machineId}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-slate-900">
                            {item.totalHrs || '—'}
                          </div>
                          {item.loadHrs && (
                            <div className="text-[10px] text-slate-500">Load: {item.loadHrs}</div>
                          )}
                        </td>

                        <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                          <div className="text-slate-700">{formatThaiDate(item.pmDate)}</div>
                          <div
                            className={`text-[11px] font-semibold mt-0.5 ${
                              item.daysUntilNextPm !== null && item.daysUntilNextPm < 0
                                ? 'text-red-700'
                                : item.daysUntilNextPm !== null && item.daysUntilNextPm <= 14
                                ? 'text-amber-700'
                                : 'text-slate-500'
                            }`}
                          >
                            Next: {formatThaiDate(item.nextPmDate)}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 min-w-[170px]">
                          <div className="font-semibold text-slate-900">{item.partName}</div>
                          {item.oilType && (
                            <div className="text-[11px] font-semibold text-blue-700 mt-0.5">
                              ชนิดน้ำมัน: {item.oilType}
                            </div>
                          )}
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            {item.standardInterval}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold ${
                              item.isChangedReset
                                ? 'text-blue-700'
                                : item.status === 'N/A'
                                ? 'text-slate-400'
                                : 'text-slate-800'
                            }`}
                          >
                            {item.status}
                          </span>
                        </td>

                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {renderRemainingHoursCell(item)}
                        </td>

                        <td className="py-2.5 px-3 min-w-[190px] max-w-[260px]">
                          <div className="text-slate-800 break-words">{item.alertReason}</div>
                          {item.note && item.note !== item.alertReason && (
                            <div className="text-[11px] text-slate-500 mt-0.5 break-words">
                              หมายเหตุ: {item.note}
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {item.latestLog && (
                              <button
                                type="button"
                                onClick={() => onViewLog(item.latestLog!)}
                                title="ดูใบงาน PM ล่าสุด"
                                className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                              >
                                ใบงาน
                              </button>
                            )}
                            {item.machineId && (
                              <button
                                type="button"
                                onClick={() => onStartPMForMachine(item.machineId)}
                                title="บันทึกตรวจ PM ใหม่"
                                className="px-2 py-1 text-[11px] font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                              >
                                PM
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
};
