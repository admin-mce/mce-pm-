import React, { useEffect, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Bell,
  CheckCircle2,
  RefreshCw,
  ThermometerSun,
  X,
} from 'lucide-react';
import { formatThaiDate } from '../utils/date';
import {
  AlertSeverity,
  SparePartAlertItem,
  SparePartAlertReport,
} from '../utils/sparePartAlertEngine';

interface AlertNotificationBellProps {
  report: SparePartAlertReport;
  isRefreshing?: boolean;
  onRefresh?: () => void;
  onSelectAlert: (alert: SparePartAlertItem) => void;
}

export function getSeverityStyle(severity: AlertSeverity): {
  label: string;
  badgeClass: string;
  dotClass: string;
  borderLeftClass: string;
} {
  switch (severity) {
    case 'OVERDUE':
      return {
        label: 'OVERDUE',
        badgeClass: 'bg-red-100 text-red-800 border-red-200',
        dotClass: 'bg-red-600',
        borderLeftClass: 'border-l-4 border-l-red-600',
      };
    case 'ENV_ALERT':
      return {
        label: 'ENV ALERT',
        badgeClass: 'bg-orange-100 text-orange-800 border-orange-200',
        dotClass: 'bg-orange-500',
        borderLeftClass: 'border-l-4 border-l-orange-500',
      };
    case 'WARNING':
      return {
        label: 'WARNING',
        badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
        dotClass: 'bg-amber-500',
        borderLeftClass: 'border-l-4 border-l-amber-500',
      };
    default:
      return {
        label: 'NORMAL',
        badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        dotClass: 'bg-emerald-600',
        borderLeftClass: 'border-l-4 border-l-emerald-500',
      };
  }
}

export const AlertNotificationBell: React.FC<AlertNotificationBellProps> = ({
  report,
  isRefreshing = false,
  onRefresh,
  onSelectAlert,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  const { overdue, envAlert, warning, totalActiveAlerts } = report.counts;

  const badgeTone =
    overdue > 0
      ? 'bg-red-600 text-white'
      : envAlert > 0
      ? 'bg-orange-500 text-white'
      : warning > 0
      ? 'bg-amber-500 text-slate-950'
      : 'bg-slate-200 text-slate-700';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={`แจ้งเตือนอะไหล่และกำหนด PM (${totalActiveAlerts} รายการ)`}
        aria-expanded={isOpen}
        className="relative min-h-[36px] lg:min-h-[40px] min-w-[40px] px-2.5 py-1.5 text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors"
      >
        <Bell className={`w-4 h-4 ${overdue > 0 ? 'text-red-700' : 'text-slate-700'}`} />
        <span className="hidden xl:inline text-xs font-medium">แจ้งเตือน</span>
        {totalActiveAlerts > 0 && (
          <span
            className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold font-mono tabular-nums inline-flex items-center justify-center ${badgeTone}`}
          >
            {totalActiveAlerts > 99 ? '99+' : totalActiveAlerts}
          </span>
        )}
      </button>

      {isOpen && (
        <>
          <div
            className="fixed inset-0 bg-slate-950/30 z-40 sm:hidden"
            onClick={() => setIsOpen(false)}
          />
          <div
            role="dialog"
            aria-label="รายการแจ้งเตือนอะไหล่และกำหนด PM"
            className="fixed inset-x-3 top-14 sm:absolute sm:inset-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[440px] max-h-[82vh] bg-white border border-slate-200 rounded-xl shadow-2xl z-50 flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900">
                  แจ้งเตือนอายุอะไหล่ & กำหนด PM
                </div>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] mt-0.5 tabular-nums">
                  <span className="font-semibold text-red-700">Overdue {overdue}</span>
                  <span className="text-slate-300">·</span>
                  <span className="font-semibold text-orange-700">สภาพแวดล้อม {envAlert}</span>
                  <span className="text-slate-300">·</span>
                  <span className="font-semibold text-amber-700">Warning {warning}</span>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {onRefresh && (
                  <button
                    type="button"
                    onClick={onRefresh}
                    disabled={isRefreshing}
                    title="รีเฟรชข้อมูลจาก Google Sheets"
                    className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-200/70 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="ปิดหน้าต่างแจ้งเตือน"
                  className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto divide-y divide-slate-200 flex-1">
              {report.activeAlerts.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                  <div className="text-sm font-semibold text-slate-900">
                    ไม่มีรายการแจ้งเตือนเร่งด่วน
                  </div>
                  <p className="text-xs text-slate-500">
                    อะไหล่และกำหนด PM ล่าสุดของทุกเครื่องอยู่ในเกณฑ์ปกติ
                  </p>
                </div>
              ) : (
                report.activeAlerts.map((alert) => {
                  const style = getSeverityStyle(alert.severity);
                  const hoursDisplay =
                    alert.parsedHours.isValidNumber && alert.parsedHours.numericHours !== null
                      ? `${alert.parsedHours.numericHours.toLocaleString()} ชม.`
                      : alert.parsedHours.rawText || '';

                  return (
                    <button
                      key={alert.id}
                      type="button"
                      onClick={() => {
                        setIsOpen(false);
                        onSelectAlert(alert);
                      }}
                      className={`w-full text-left p-3.5 hover:bg-slate-50 transition-colors space-y-1.5 ${style.borderLeftClass}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {alert.severity === 'OVERDUE' ? (
                            <AlertOctagon className="w-3.5 h-3.5 text-red-600 shrink-0" />
                          ) : alert.severity === 'ENV_ALERT' ? (
                            <ThermometerSun className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          )}
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {alert.partName}
                          </span>
                        </div>
                        <span
                          className={`px-1.5 py-0.5 text-[10px] font-bold border rounded shrink-0 ${style.badgeClass}`}
                        >
                          {style.label}
                        </span>
                      </div>

                      <div className="text-xs font-medium text-slate-800 truncate">
                        {alert.customerName}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 font-mono tabular-nums">
                        <span>{alert.model || alert.machineId}</span>
                        {alert.serialNo && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span>S/N {alert.serialNo}</span>
                          </>
                        )}
                        {hoursDisplay && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span className="font-semibold text-slate-900">
                              คงเหลือ: {hoursDisplay}
                            </span>
                          </>
                        )}
                        {alert.oilType && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span className="font-semibold text-blue-700">OIL {alert.oilType}</span>
                          </>
                        )}
                      </div>

                      <div className="text-[11px] text-slate-600 line-clamp-2">
                        {alert.alertReason}
                        {alert.nextPmDate
                          ? ` · Next PM: ${formatThaiDate(alert.nextPmDate)}`
                          : ''}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
