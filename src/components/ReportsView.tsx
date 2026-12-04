import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Building2,
  CalendarClock,
  ClipboardCheck,
  Download,
  ExternalLink,
  FileWarning,
  Printer,
  Wrench,
} from 'lucide-react';
import { Customer, JobReport, Machine, PMLog, TechUser } from '../types/pm';
import {
  doesLogMatchAdminFilter,
  doesMachineMatchAdminFilter,
  formatAssignedTargetLabel,
  PM_FIELD_TEAMS,
} from '../utils/access';
import { diffDaysFromToday, formatThaiDate, getTodayISO } from '../utils/date';
import {
  buildAllMonthsPMStats,
  buildDefectRankings,
  buildMonthlyPMStats,
  buildTeamPerformanceStats,
  computeMonthlyPlanProgress,
  downloadCSV,
  extractMachineTelemetrySeries,
  getLatestOilTypeForMachine,
  getParentCaseReportId,
  isFollowUpJobReport,
  MachineTelemetryPoint,
} from '../utils/reportAnalytics';
import { DueStateText, MachineStatusText, OverallResultText } from './StatusIndicator';

type ReportSubTab = 'monthly' | 'defects' | 'jobs' | 'telemetry' | 'forecast' | 'customer';

interface ReportsViewProps {
  customers: Customer[];
  machines: Machine[];
  logs: PMLog[];
  jobReports: JobReport[];
  users: TechUser[];
  onViewLog: (log: PMLog) => void;
  onViewJobReport: (report: JobReport) => void;
  onStartPMForMachine: (machineId: string) => void;
}

function escapeHtml(text: string | undefined | null): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

interface TrendSeries {
  label: string;
  color: string;
  values: Array<number | null>;
}

const SVGLineChart: React.FC<{
  title: string;
  unit: string;
  dates: string[];
  series: TrendSeries[];
}> = ({ title, unit, dates, series }) => {
  const numericValues = series
    .flatMap((s) => s.values)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  if (dates.length === 0 || numericValues.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
          <span className="text-xs text-slate-400 font-mono">{unit}</span>
        </div>
        <div className="h-40 flex items-center justify-center text-xs text-slate-500">
          ยังไม่มีข้อมูลตัวเลขที่บันทึกไว้สำหรับหัวข้อนี้
        </div>
      </div>
    );
  }

  const rawMin = Math.min(...numericValues);
  const rawMax = Math.max(...numericValues);
  const padding = rawMax === rawMin ? Math.max(1, rawMax * 0.1) : (rawMax - rawMin) * 0.15;
  const minY = Math.max(0, rawMin - padding);
  const maxY = rawMax + padding;
  const spanY = maxY - minY || 1;

  const width = 520;
  const height = 185;
  const padL = 44;
  const padR = 18;
  const padT = 16;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const xAt = (idx: number) =>
    dates.length === 1 ? padL + plotW / 2 : padL + (idx / (dates.length - 1)) * plotW;
  const yAt = (val: number) => padT + plotH - ((val - minY) / spanY) * plotH;

  const yTicks = [minY, minY + spanY * 0.5, maxY];

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
          <div className="flex flex-wrap items-center gap-3 mt-1 text-[11px] text-slate-600">
            {series.map((s) => (
              <span key={s.label} className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block w-2.5 h-2.5 rounded-xs"
                  style={{ backgroundColor: s.color }}
                />
                <span>{s.label}</span>
              </span>
            ))}
          </div>
        </div>
        <span className="text-xs font-mono text-slate-500">{unit}</span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-44 overflow-visible"
        role="img"
        aria-label={title}
      >
        {yTicks.map((t, i) => {
          const y = yAt(t);
          return (
            <g key={i}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="#e2e8f0"
                strokeDasharray={i === 0 ? undefined : '3 3'}
              />
              <text
                x={padL - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono"
              >
                {t >= 100 ? Math.round(t) : t.toFixed(1)}
              </text>
            </g>
          );
        })}

        {series.map((s) => {
          const pts = s.values
            .map((v, idx) => (v !== null ? { x: xAt(idx), y: yAt(v), v } : null))
            .filter((p): p is { x: number; y: number; v: number } => Boolean(p));

          const pathD = pts
            .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
            .join(' ');

          return (
            <g key={s.label}>
              {pts.length >= 2 && (
                <path
                  d={pathD}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {pts.map((p, idx) => (
                <g key={idx}>
                  <circle cx={p.x} cy={p.y} r="3.5" fill="#ffffff" stroke={s.color} strokeWidth="2" />
                  <title>{`${s.label}: ${p.v} ${unit}`}</title>
                </g>
              ))}
            </g>
          );
        })}

        {dates.map((d, idx) => {
          // Avoid overlapping x labels when many points exist
          if (dates.length > 8 && idx % 2 === 1 && idx !== dates.length - 1) return null;
          return (
            <text
              key={d + idx}
              x={xAt(idx)}
              y={height - 6}
              textAnchor="middle"
              className="fill-slate-500 text-[10px] font-mono"
            >
              {d.slice(2, 10)}
            </text>
          );
        })}
      </svg>
    </div>
  );
};

export const ReportsView: React.FC<ReportsViewProps> = ({
  customers,
  machines,
  logs,
  jobReports,
  users,
  onViewLog,
  onViewJobReport,
  onStartPMForMachine,
}) => {
  const [subTab, setSubTab] = useState<ReportSubTab>('monthly');
  const [teamFilter, setTeamFilter] = useState<string>('');
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [forecastDays, setForecastDays] = useState<number>(30);
  const [selectedMachineId, setSelectedMachineId] = useState<string>(() => {
    const withLogs = machines.find((m) => logs.some((l) => l.MachineID === m.MachineID));
    return withLogs?.MachineID || machines[0]?.MachineID || '';
  });
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(() => {
    return customers[0]?.CusID || '';
  });
  const [includeJobsInCustomerExport, setIncludeJobsInCustomerExport] = useState<boolean>(true);
  const [printNotice, setPrintNotice] = useState<string | null>(null);

  const customerMap = useMemo(() => new Map(customers.map((c) => [c.CusID, c])), [customers]);
  const machineMap = useMemo(() => new Map(machines.map((m) => [m.MachineID, m])), [machines]);

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    logs.forEach((l) => {
      const y = (l.PMDate || '').slice(0, 4);
      if (/^\d{4}$/.test(y)) set.add(y);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [logs]);

  const filteredMachines = useMemo(
    () => machines.filter((m) => doesMachineMatchAdminFilter(m, teamFilter, users)),
    [machines, teamFilter, users]
  );

  const filteredMachineIds = useMemo(
    () => new Set(filteredMachines.map((m) => m.MachineID)),
    [filteredMachines]
  );

  const filteredLogs = useMemo(() => {
    return logs.filter((l) => {
      if (!doesLogMatchAdminFilter(l, teamFilter, filteredMachineIds, users)) return false;
      if (yearFilter !== 'ALL' && !(l.PMDate || '').startsWith(yearFilter)) return false;
      return true;
    });
  }, [logs, teamFilter, filteredMachineIds, users, yearFilter]);

  const filteredJobReports = useMemo(() => {
    return jobReports.filter((r) => {
      if (yearFilter !== 'ALL') {
        const d = r.ServiceDate || r.NotifyDate || '';
        if (!d.startsWith(yearFilter)) return false;
      }
      if (!teamFilter) return true;
      if (r.MachineID && filteredMachineIds.has(r.MachineID)) return true;
      if (teamFilter === '__unassigned__') return !r.Technician.trim();
      const target = teamFilter.replace('__team__:', '').trim().toLowerCase();
      return (
        r.Technician.trim().toLowerCase() === target ||
        r.Technician.toLowerCase().includes(target)
      );
    });
  }, [jobReports, yearFilter, teamFilter, filteredMachineIds]);

  const jobStats = useMemo(() => {
    const primaryReports = filteredJobReports.filter((r) => !isFollowUpJobReport(r));
    const followUpCount = filteredJobReports.length - primaryReports.length;
    const emergencyCount = primaryReports.filter((r) => r.ReportType === 'EMERGENCY').length;
    const inContractCount = primaryReports.filter(
      (r) => r.ContractStatus === 'IN_CONTRACT'
    ).length;
    const outContractCount = primaryReports.length - inContractCount;

    const recurringMap = new Map<
      string,
      {
        customerName: string;
        machineLabel: string;
        totalCases: number;
        followUpVisits: number;
        emergencyJobs: number;
        outContractJobs: number;
        latestDate: string;
        latestProblem: string;
      }
    >();
    filteredJobReports.forEach((r) => {
      const cusKey = (r.CustomerName || r.CusID || 'ไม่ระบุ').trim();
      const machineLabel = [r.Brand, r.Model, r.SerialNo ? `S/N ${r.SerialNo}` : '']
        .filter(Boolean)
        .join(' ');
      const key = `${cusKey.toLowerCase()}||${machineLabel.toLowerCase()}`;
      const existing = recurringMap.get(key);
      const dateStr = r.ServiceDate || r.NotifyDate || '';
      const isFollowUp = isFollowUpJobReport(r);

      if (!existing) {
        recurringMap.set(key, {
          customerName: cusKey,
          machineLabel: machineLabel || 'ไม่ระบุรุ่นเครื่อง',
          totalCases: isFollowUp ? 0 : 1,
          followUpVisits: isFollowUp ? 1 : 0,
          emergencyJobs: !isFollowUp && r.ReportType === 'EMERGENCY' ? 1 : 0,
          outContractJobs: !isFollowUp && r.ContractStatus === 'OUT_CONTRACT' ? 1 : 0,
          latestDate: dateStr,
          latestProblem: r.ReportedProblem || '',
        });
      } else {
        if (isFollowUp) {
          existing.followUpVisits += 1;
        } else {
          existing.totalCases += 1;
          if (r.ReportType === 'EMERGENCY') existing.emergencyJobs += 1;
          if (r.ContractStatus === 'OUT_CONTRACT') existing.outContractJobs += 1;
        }
        if (dateStr.localeCompare(existing.latestDate) > 0) {
          existing.latestDate = dateStr;
          existing.latestProblem = r.ReportedProblem || existing.latestProblem;
        }
      }
    });

    const recurringSites = Array.from(recurringMap.values()).sort(
      (a, b) =>
        b.totalCases - a.totalCases ||
        b.emergencyJobs - a.emergencyJobs ||
        b.followUpVisits - a.followUpVisits
    );

    return {
      primaryCaseCount: primaryReports.length,
      followUpCount,
      emergencyCount,
      inContractCount,
      outContractCount,
      recurringSites,
    };
  }, [filteredJobReports]);

  const sixMonthStats = useMemo(() => buildMonthlyPMStats(filteredLogs, 6), [filteredLogs]);
  const allMonthStats = useMemo(() => buildAllMonthsPMStats(filteredLogs), [filteredLogs]);
  const teamStats = useMemo(
    () => buildTeamPerformanceStats(machines, logs, users),
    [machines, logs, users]
  );
  const monthlyProgress = useMemo(
    () => computeMonthlyPlanProgress(filteredMachines, filteredLogs),
    [filteredMachines, filteredLogs]
  );

  const passCount = filteredLogs.filter((l) => l.OverallResult === 'PASS').length;
  const fixCount = filteredLogs.filter((l) => l.OverallResult === 'FIX_REQUIRED').length;
  const stopCount = filteredLogs.filter((l) => l.OverallResult === 'STOP_USE').length;
  const passRate =
    filteredLogs.length > 0 ? Math.round((passCount / filteredLogs.length) * 100) : 100;

  // Defects & pending corrective actions
  const problemMachines = useMemo(() => {
    const latestLogByMachine = new Map<string, PMLog>();
    logs.forEach((l) => {
      const prev = latestLogByMachine.get(l.MachineID);
      if (!prev || (l.PMDate || '').localeCompare(prev.PMDate || '') > 0) {
        latestLogByMachine.set(l.MachineID, l);
      }
    });

    return filteredMachines
      .filter((m) => m.Status === 'Attention' || m.Status === 'Breakdown')
      .map((m) => ({
        machine: m,
        customer: customerMap.get(m.CusID),
        latestLog: latestLogByMachine.get(m.MachineID),
      }))
      .sort((a, b) => {
        if (a.machine.Status === 'Breakdown' && b.machine.Status !== 'Breakdown') return -1;
        if (a.machine.Status !== 'Breakdown' && b.machine.Status === 'Breakdown') return 1;
        return a.machine.MachineID.localeCompare(b.machine.MachineID);
      });
  }, [filteredMachines, logs, customerMap]);

  const defectRankings = useMemo(() => buildDefectRankings(filteredLogs), [filteredLogs]);

  // Machine Telemetry
  const effectiveMachineId = useMemo(() => {
    if (selectedMachineId && machineMap.has(selectedMachineId)) return selectedMachineId;
    const withLogs = machines.find((m) => logs.some((l) => l.MachineID === m.MachineID));
    return withLogs?.MachineID || machines[0]?.MachineID || '';
  }, [selectedMachineId, machineMap, machines, logs]);

  const telemetrySeries: MachineTelemetryPoint[] = useMemo(
    () => (effectiveMachineId ? extractMachineTelemetrySeries(effectiveMachineId, logs) : []),
    [effectiveMachineId, logs]
  );

  // Forecast & Spare Parts
  const forecastList = useMemo(() => {
    return filteredMachines
      .map((m) => ({
        machine: m,
        diff: diffDaysFromToday(m.NextPMDate),
        customer: customerMap.get(m.CusID),
        oilType: getLatestOilTypeForMachine(m.MachineID, logs),
      }))
      .filter((x) => {
        if (x.diff === null) return false;
        if (forecastDays === 0) return x.diff < 0;
        return x.diff <= forecastDays;
      })
      .sort((a, b) => (a.diff ?? 9999) - (b.diff ?? 9999));
  }, [filteredMachines, forecastDays, customerMap, logs]);

  const forecastOilSummary = useMemo(() => {
    const counts = new Map<string, number>();
    forecastList.forEach((item) => {
      const label = item.oilType || 'ยังไม่เคยระบุชนิดน้ำมันในใบงาน';
      counts.set(label, (counts.get(label) ?? 0) + 1);
    });
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [forecastList]);

  // Customer Fleet Summary
  const effectiveCustomerId = useMemo(() => {
    if (selectedCustomerId && customerMap.has(selectedCustomerId)) return selectedCustomerId;
    return customers[0]?.CusID || '';
  }, [selectedCustomerId, customerMap, customers]);

  const selectedCustomer = customerMap.get(effectiveCustomerId);
  const customerMachines = useMemo(
    () => machines.filter((m) => m.CusID === effectiveCustomerId),
    [machines, effectiveCustomerId]
  );
  const customerMachineIdSet = useMemo(
    () => new Set(customerMachines.map((m) => m.MachineID)),
    [customerMachines]
  );
  const customerLogs = useMemo(
    () => logs.filter((l) => l.CusID === effectiveCustomerId),
    [logs, effectiveCustomerId]
  );
  const customerJobReports = useMemo(() => {
    if (!effectiveCustomerId) return [];
    const targetName = (selectedCustomer?.CusName ?? '').trim().toLowerCase();
    return jobReports
      .filter((r) => {
        if (r.CusID && r.CusID === effectiveCustomerId) return true;
        if (r.MachineID && customerMachineIdSet.has(r.MachineID)) return true;
        if (!r.CusID && targetName && r.CustomerName.trim().toLowerCase() === targetName) {
          return true;
        }
        return false;
      })
      .sort((a, b) => {
        const dA = a.ServiceDate || a.NotifyDate || '';
        const dB = b.ServiceDate || b.NotifyDate || '';
        const dCmp = dB.localeCompare(dA);
        if (dCmp !== 0) return dCmp;
        return b.rowNumber - a.rowNumber;
      });
  }, [jobReports, effectiveCustomerId, selectedCustomer, customerMachineIdSet]);
  const customerPrimaryJobs = useMemo(
    () => customerJobReports.filter((r) => !isFollowUpJobReport(r)),
    [customerJobReports]
  );
  const customerFollowUpCount = customerJobReports.length - customerPrimaryJobs.length;
  const customerEmergencyCount = useMemo(
    () => customerPrimaryJobs.filter((r) => r.ReportType === 'EMERGENCY').length,
    [customerPrimaryJobs]
  );
  const customerOutContractCount = useMemo(
    () => customerPrimaryJobs.filter((r) => r.ContractStatus === 'OUT_CONTRACT').length,
    [customerPrimaryJobs]
  );

  // CSV Exports
  const handleExportMonthlyCSV = () => {
    downloadCSV(
      `pm-monthly-summary-${getTodayISO()}.csv`,
      ['เดือน', 'รหัสเดือน', 'ใบงานทั้งหมด', 'ปกติ (PASS)', 'ต้องแก้ไข (FIX)', 'หยุดใช้งาน (STOP)', 'อัตราผ่าน (%)'],
      allMonthStats.map((m) => [m.label, m.monthKey, m.total, m.pass, m.fix, m.stop, m.passRate])
    );
  };

  const handleExportDefectsCSV = () => {
    downloadCSV(
      `pm-pending-problems-${getTodayISO()}.csv`,
      ['รหัสเครื่อง', 'ชื่อเครื่อง', 'รุ่น', 'ลูกค้า', 'สถานะเครื่อง', 'ผู้รับผิดชอบ', 'วันที่ตรวจล่าสุด', 'สิ่งที่พบ (Findings)', 'การแก้ไข (Action Taken)'],
      problemMachines.map((p) => [
        p.machine.MachineID,
        p.machine.MachineName,
        p.machine.Model,
        p.customer?.CusName ?? p.machine.CusID,
        p.machine.Status,
        formatAssignedTargetLabel(p.machine.AssignedTech, users),
        p.latestLog?.PMDate ?? p.machine.LastPMDate,
        p.latestLog?.Findings ?? '',
        p.latestLog?.ActionTaken ?? '',
      ])
    );
  };

  const handleExportTelemetryCSV = () => {
    const m = machineMap.get(effectiveMachineId);
    downloadCSV(
      `pm-telemetry-${effectiveMachineId || 'machine'}-${getTodayISO()}.csv`,
      [
        'วันที่ PM',
        'LogID',
        'ช่างผู้ตรวจ',
        'Total Hrs',
        'Load Hrs',
        'Load Temp (°C)',
        'Idle Temp (°C)',
        'On-load Pressure',
        'Idle Pressure',
        'Volt L1-L2 (V)',
        'Amp L1 Load (A)',
        'Amp L2 Load (A)',
        'Amp L3 Load (A)',
        'ชนิดน้ำมัน',
        'ผลสรุป',
      ],
      telemetrySeries.map((pt) => [
        pt.pmDate,
        pt.log.LogID,
        pt.log.Technician,
        pt.totalHrs ?? '',
        pt.loadHrs ?? '',
        pt.loadTemp ?? '',
        pt.idleTemp ?? '',
        pt.onLoadBar ?? '',
        pt.idleBar ?? '',
        pt.vL1L2 ?? '',
        pt.aL1Load ?? '',
        pt.aL2Load ?? '',
        pt.aL3Load ?? '',
        pt.oilType,
        pt.log.OverallResult,
      ])
    );
    void m;
  };

  const handleExportForecastCSV = () => {
    downloadCSV(
      `pm-schedule-forecast-${getTodayISO()}.csv`,
      ['กำหนด PM', 'คงเหลือ (วัน)', 'รหัสเครื่อง', 'เครื่องจักร', 'รุ่น', 'S/N', 'ลูกค้า', 'ทีม/ช่างรับผิดชอบ', 'น้ำมันล่าสุด (ข้อ 17)', 'สถานะ'],
      forecastList.map((f) => [
        f.machine.NextPMDate,
        f.diff ?? '',
        f.machine.MachineID,
        f.machine.MachineName,
        f.machine.Model,
        f.machine.SerialNo,
        f.customer?.CusName ?? f.machine.CusID,
        formatAssignedTargetLabel(f.machine.AssignedTech, users),
        f.oilType,
        f.machine.Status,
      ])
    );
  };

  const handleExportCustomerHTML = () => {
    if (!selectedCustomer) return;
    const html = `<!doctype html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <title>Fleet Summary - ${escapeHtml(selectedCustomer.CusName)}</title>
  <style>
    body { font-family: "Sarabun", "Noto Sans Thai", sans-serif; color: #0f172a; margin: 24px; line-height: 1.5; }
    h1 { font-size: 20px; margin: 0 0 4px; }
    .sub { font-size: 12px; color: #475569; margin-bottom: 16px; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; vertical-align: top; }
    th { background: #f1f5f9; font-weight: 700; }
    .num { font-family: monospace; white-space: nowrap; }
    @media print { .no-print { display: none; } body { margin: 10mm; } }
  </style>
</head>
<body>
  <div class="no-print" style="margin-bottom:14px;">
    <button onclick="window.print()" style="padding:8px 14px;background:#1d4ed8;color:#fff;border:none;border-radius:6px;cursor:pointer;">พิมพ์ / บันทึกเป็น PDF</button>
  </div>
  <h1>รายงานสรุปสุขภาพเครื่องจักรประจำโรงงาน (PM Fleet Summary)</h1>
  <div class="sub">
    <strong>MASTER COM ENGINEERING CO., LTD.</strong> · ลูกค้า: ${escapeHtml(selectedCustomer.CusID)} — ${escapeHtml(selectedCustomer.CusName)} · วันที่ออกรายงาน: ${escapeHtml(formatThaiDate(getTodayISO()))}
  </div>
  <div class="sub">${escapeHtml(selectedCustomer.Address)} · โทร: ${escapeHtml(selectedCustomer.Tel)}</div>

  <h2 style="font-size:15px;margin-top:18px;">1. รายการเครื่องจักรในความดูแล (${customerMachines.length} เครื่อง)</h2>
  <table>
    <thead>
      <tr>
        <th>รหัสเครื่อง</th>
        <th>ชื่อเครื่อง / รุ่น</th>
        <th>S/N</th>
        <th>จุดติดตั้ง</th>
        <th>PM ล่าสุด</th>
        <th>PM ถัดไป</th>
        <th>สถานะ</th>
      </tr>
    </thead>
    <tbody>
      ${customerMachines
        .map(
          (m) => `<tr>
        <td class="num">${escapeHtml(m.MachineID)}</td>
        <td>${escapeHtml(m.MachineName)}${m.Model ? ` (${escapeHtml(m.Model)})` : ''}</td>
        <td class="num">${escapeHtml(m.SerialNo)}</td>
        <td>${escapeHtml(m.Location)}</td>
        <td class="num">${escapeHtml(formatThaiDate(m.LastPMDate))}</td>
        <td class="num">${escapeHtml(formatThaiDate(m.NextPMDate))}</td>
        <td>${escapeHtml(m.Status)}</td>
      </tr>`
        )
        .join('')}
    </tbody>
  </table>

  <h2 style="font-size:15px;margin-top:22px;">2. ประวัติการเข้าตรวจเช็ก PM (${customerLogs.length} ครั้ง)</h2>
  <table>
    <thead>
      <tr>
        <th>วันที่ PM</th>
        <th>เลขที่ใบงาน</th>
        <th>เครื่องจักร</th>
        <th>Total / Load Hrs</th>
        <th>ผลตรวจ</th>
        <th>สิ่งที่พบ / การแก้ไข</th>
        <th>ช่างผู้ตรวจ</th>
      </tr>
    </thead>
    <tbody>
      ${customerLogs
        .slice(0, 50)
        .map(
          (l) => `<tr>
        <td class="num">${escapeHtml(formatThaiDate(l.PMDate))}</td>
        <td class="num">${escapeHtml(l.LogID)}</td>
        <td class="num">${escapeHtml(l.MachineID)}</td>
        <td class="num">${escapeHtml(l.TotalHrs || '—')} / ${escapeHtml(l.LoadHrs || '—')}</td>
        <td>${escapeHtml(l.OverallResult)}</td>
        <td>${escapeHtml([l.Findings, l.ActionTaken].filter(Boolean).join(' · ') || 'ปกติ')}</td>
        <td>${escapeHtml(l.Technician)}</td>
      </tr>`
        )
        .join('')}
    </tbody>
  </table>

  ${
    includeJobsInCustomerExport
      ? `<h2 style="font-size:15px;margin-top:22px;">3. ประวัติการแจ้งซ่อมและแก้ไขปัญหา (${customerJobReports.length} ครั้ง)</h2>
  ${
    customerJobReports.length === 0
      ? `<p style="font-size:12px;color:#64748b;">ยังไม่มีประวัติใบแจ้งซ่อมสำหรับลูกค้ารายนี้</p>`
      : `<table>
    <thead>
      <tr>
        <th>วันที่แจ้ง / ปิดงาน</th>
        <th>เลขที่ใบงาน</th>
        <th>ประเภท / สัญญา</th>
        <th>เครื่องจักร</th>
        <th>ปัญหาที่แจ้ง</th>
        <th>สาเหตุ / การแก้ไข</th>
        <th>สถานะหลังปิดงาน</th>
        <th>ช่างผู้ปฏิบัติงาน</th>
      </tr>
    </thead>
    <tbody>
      ${customerJobReports
        .slice(0, 50)
        .map(
          (r) => `<tr>
        <td class="num">${escapeHtml(formatThaiDate(r.ServiceDate || r.NotifyDate))}</td>
        <td class="num">${escapeHtml(r.ReportID)}</td>
        <td>${r.ReportType === 'EMERGENCY' ? 'EMERGENCY' : 'JOB REPORT'} · ${
          r.ContractStatus === 'IN_CONTRACT' ? 'ในสัญญา' : 'นอกสัญญา'
        }</td>
        <td>${escapeHtml(
          [r.MachineID, r.Brand, r.Model, r.SerialNo ? `S/N ${r.SerialNo}` : '']
            .filter(Boolean)
            .join(' ') || '—'
        )}</td>
        <td>${escapeHtml(r.ReportedProblem || '—')}</td>
        <td>${escapeHtml([r.RootCause, r.ActionTaken].filter(Boolean).join(' · ') || '—')}</td>
        <td>${escapeHtml(r.MachineStatusAfter || '—')}</td>
        <td>${escapeHtml(r.Technician || '—')}</td>
      </tr>`
        )
        .join('')}
    </tbody>
  </table>`
  }`
      : ''
  }
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `PM-Fleet-${selectedCustomer.CusID}-${getTodayISO()}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setPrintNotice(
      `ดาวน์โหลดไฟล์รายงานของ "${selectedCustomer.CusName}" (.html) เรียบร้อยแล้ว สามารถเปิดเพื่อพิมพ์หรือ Save as PDF ส่งให้ลูกค้าได้ทันที`
    );
  };

  const maxMonthlyCount = Math.max(1, ...sixMonthStats.map((m) => m.total));

  return (
    <div className="space-y-6 pb-20 lg:pb-6">
      {/* Header & Global Filters */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900">
            รายงานผู้บริหารและวิเคราะห์งานบริการ PM
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            ข้อมูลวิเคราะห์แบบเรียลไทม์จาก Google Sheets สำหรับผู้ดูแลระบบและหัวหน้าทีมวิศวกรรม
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            aria-label="กรองรายงานตามทีม"
            className="h-10 px-3 text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg"
          >
            <option value="">ทุกทีม ({machines.length} เครื่อง)</option>
            {PM_FIELD_TEAMS.map((t) => (
              <option key={t} value={`__team__:${t}`}>
                ทีม {t}
              </option>
            ))}
            <option value="__unassigned__">ยังไม่ระบุทีม</option>
          </select>

          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            aria-label="กรองรายงานตามปี"
            className="h-10 px-3 text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg font-mono"
          >
            <option value="ALL">ทุกปี ({logs.length} ใบงาน)</option>
            {availableYears.map((y) => (
              <option key={y} value={y}>
                ปี {Number(y) + 543} ({y})
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Report Tab Selector */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl w-full overflow-x-auto">
        <button
          type="button"
          onClick={() => setSubTab('monthly')}
          className={`min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
            subTab === 'monthly' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>สรุป PM รายเดือน & ทีม</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('defects')}
          className={`min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
            subTab === 'defects' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <AlertTriangle className="w-4 h-4" />
          <span>เครื่องมีปัญหา & จุดเสียบ่อย ({problemMachines.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('jobs')}
          className={`min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
            subTab === 'jobs' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FileWarning className="w-4 h-4" />
          <span>
            งานแจ้งซ่อม & Emergency ({jobStats.primaryCaseCount} เคส
            {jobStats.followUpCount > 0 ? ` · ติดตาม ${jobStats.followUpCount}` : ''})
          </span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('telemetry')}
          className={`min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
            subTab === 'telemetry' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Activity className="w-4 h-4" />
          <span>แนวโน้มค่าตรวจวัดรายเครื่อง</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('forecast')}
          className={`min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
            subTab === 'forecast' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <CalendarClock className="w-4 h-4" />
          <span>แผน PM ล่วงหน้า & น้ำมัน</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('customer')}
          className={`min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
            subTab === 'customer' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Building2 className="w-4 h-4" />
          <span>สรุปรายลูกค้า</span>
        </button>
      </div>

      {/* TAB 1: Monthly & Team Summary */}
      {subTab === 'monthly' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="text-xs font-medium text-slate-500">ใบงาน PM ตามตัวกรอง</div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                  {filteredLogs.length}
                </span>
                <span className="text-xs text-slate-500 tabular-nums">
                  {new Set(filteredLogs.map((l) => l.MachineID)).size} เครื่อง
                </span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="text-xs font-medium text-slate-500">อัตราตรวจผ่านปกติ</div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="text-2xl sm:text-3xl font-bold text-emerald-700 tabular-nums">
                  {passRate}%
                </span>
                <span className="text-xs text-slate-500 tabular-nums">
                  ปกติ {passCount} ใบงาน
                </span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="text-xs font-medium text-slate-500">พบปัญหาต้องแก้ไข / หยุดใช้</div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span
                  className={`text-2xl sm:text-3xl font-bold tabular-nums ${
                    fixCount + stopCount > 0 ? 'text-amber-700' : 'text-slate-900'
                  }`}
                >
                  {fixCount + stopCount}
                </span>
                <span className="text-xs text-slate-500 tabular-nums">
                  แก้ไข {fixCount} · หยุด {stopCount}
                </span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="text-xs font-medium text-slate-500">ความคืบหน้าแผนเดือนนี้</div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="text-2xl sm:text-3xl font-bold text-blue-700 tabular-nums">
                  {monthlyProgress.percent}%
                </span>
                <span className="text-xs text-slate-500 tabular-nums">
                  {monthlyProgress.completedMachines}/{monthlyProgress.plannedMachines} เครื่อง
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* 6-Month Chart */}
            <section className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    สถิติการเข้าตรวจ PM 6 เดือนล่าสุด
                  </h3>
                  <div className="flex flex-wrap items-center gap-3 mt-1 text-[11px] text-slate-600">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
                      <span>ปกติ (PASS)</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
                      <span>ต้องแก้ไข (FIX)</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-red-600 inline-block" />
                      <span>หยุดใช้งาน (STOP)</span>
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-6 gap-2 sm:gap-3 pt-4 items-end h-52">
                {sixMonthStats.map((m) => {
                  const totalH = m.total > 0 ? Math.max(10, Math.round((m.total / maxMonthlyCount) * 140)) : 4;
                  const passH = m.total > 0 ? Math.round((m.pass / m.total) * totalH) : 0;
                  const fixH = m.total > 0 ? Math.round((m.fix / m.total) * totalH) : 0;
                  const stopH = Math.max(0, totalH - passH - fixH);
                  return (
                    <div key={m.monthKey} className="flex flex-col items-center gap-1.5">
                      <div className="text-xs font-mono font-semibold text-slate-700 tabular-nums">
                        {m.total}
                      </div>
                      <div
                        className="w-full max-w-[44px] flex flex-col-reverse overflow-hidden rounded-t-md bg-slate-100"
                        style={{ height: `${totalH}px` }}
                        title={`${m.label}: ปกติ ${m.pass} · แก้ไข ${m.fix} · หยุด ${m.stop}`}
                      >
                        {passH > 0 && <div className="w-full bg-emerald-600" style={{ height: `${passH}px` }} />}
                        {fixH > 0 && <div className="w-full bg-amber-500" style={{ height: `${fixH}px` }} />}
                        {stopH > 0 && <div className="w-full bg-red-600" style={{ height: `${stopH}px` }} />}
                      </div>
                      <div className="text-[11px] font-medium text-slate-600 whitespace-nowrap">
                        {m.label}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Team Performance Matrix */}
            <section className="xl:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  สรุปภาระงานและผลงานรายทีม (เดือนปัจจุบัน)
                </h3>
                <span className="text-xs text-slate-500">{teamStats.length} กลุ่ม</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">ทีม</th>
                      <th className="py-2.5 px-3 font-semibold text-right">ดูแล</th>
                      <th className="py-2.5 px-3 font-semibold text-right">ทำเดือนนี้</th>
                      <th className="py-2.5 px-3 font-semibold text-right">เกินกำหนด</th>
                      <th className="py-2.5 px-4 font-semibold text-right">มีปัญหา</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {teamStats.map((t) => (
                      <tr key={t.teamCode} className="hover:bg-slate-50">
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
                            t.overdueCount > 0 ? 'text-red-700' : 'text-slate-500'
                          }`}
                        >
                          {t.overdueCount}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${
                            t.problemCount > 0 ? 'text-amber-700' : 'text-slate-500'
                          }`}
                        >
                          {t.problemCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* All Months Table + Export */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-slate-900">
                ตารางสรุปผลการตรวจ PM รายเดือนทั้งหมด ({allMonthStats.length} เดือน)
              </h3>
              <button
                type="button"
                onClick={handleExportMonthlyCSV}
                disabled={allMonthStats.length === 0}
                className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>ส่งออก Excel (CSV)</span>
              </button>
            </div>
            {allMonthStats.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">ยังไม่มีข้อมูลใบงาน PM ตามตัวกรองนี้</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">เดือน</th>
                      <th className="py-2.5 px-4 font-semibold text-right">ใบงานรวม</th>
                      <th className="py-2.5 px-4 font-semibold text-right">ปกติ (PASS)</th>
                      <th className="py-2.5 px-4 font-semibold text-right">ต้องแก้ไข (FIX)</th>
                      <th className="py-2.5 px-4 font-semibold text-right">หยุดใช้ (STOP)</th>
                      <th className="py-2.5 px-4 font-semibold text-right">อัตราผ่าน (%)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {allMonthStats.map((m) => (
                      <tr key={m.monthKey} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-semibold text-slate-900">
                          {m.label} <span className="font-mono text-slate-400 font-normal">({m.monthKey})</span>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                          {m.total}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700">
                          {m.pass}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-700">
                          {m.fix}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-700">
                          {m.stop}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {m.passRate}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: Defects & Pending Corrective Actions */}
      {subTab === 'defects' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  เครื่องจักรที่สถานะผิดปกติ / รอติดตามแก้ไข ({problemMachines.length} เครื่อง)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  ใช้สำหรับหัวหน้าช่างและฝ่ายขายติดตามเสนอราคาซ่อมหรือเปลี่ยนอะไหล่
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportDefectsCSV}
                disabled={problemMachines.length === 0}
                className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>ส่งออกรายการปัญหา CSV</span>
              </button>
            </div>

            {problemMachines.length === 0 ? (
              <div className="p-8 text-center text-sm text-emerald-700 font-medium">
                ไม่พบเครื่องจักรที่ติดสถานะต้องแก้ไขหรือหยุดใช้งานตามตัวกรองนี้
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {problemMachines.map(({ machine, customer, latestLog }) => (
                  <div
                    key={machine.MachineID + machine.rowNumber}
                    className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums">
                          {machine.MachineID}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="text-sm font-semibold text-slate-900">
                          {machine.MachineName}
                        </span>
                        <span className="text-slate-300">·</span>
                        <MachineStatusText status={machine.Status} />
                      </div>
                      <div className="text-xs text-slate-600">
                        {customer?.CusName ?? machine.CusID} · ผู้รับผิดชอบ:{' '}
                        {formatAssignedTargetLabel(machine.AssignedTech, users)} · PM ล่าสุด:{' '}
                        <span className="font-mono tabular-nums">
                          {formatThaiDate(latestLog?.PMDate ?? machine.LastPMDate)}
                        </span>
                      </div>
                      {latestLog && (latestLog.Findings || latestLog.ActionTaken) && (
                        <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-0.5">
                          {latestLog.Findings && (
                            <div>
                              <strong className="text-amber-800">สิ่งที่พบ:</strong> {latestLog.Findings}
                            </div>
                          )}
                          {latestLog.ActionTaken && (
                            <div>
                              <strong className="text-slate-800">การแก้ไข:</strong>{' '}
                              {latestLog.ActionTaken}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {latestLog && (
                        <button
                          type="button"
                          onClick={() => onViewLog(latestLog)}
                          className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>ดูใบงานล่าสุด</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onStartPMForMachine(machine.MachineID)}
                        className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        <span>ตรวจซ้ำ / ปิดงาน</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Top 10 Defect Items */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wrench className="w-4 h-4 text-slate-500" />
                <h3 className="text-sm font-semibold text-slate-900">
                  อันดับหัวข้อ 32 ข้อที่พบความผิดปกติ / ต้องเปลี่ยนบ่อยที่สุด
                </h3>
              </div>
              <span className="text-xs text-slate-500">วิเคราะห์จาก {filteredLogs.length} ใบงาน</span>
            </div>

            {defectRankings.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                ยังไม่พบหัวข้อที่ถูกบันทึกเป็นแก้ไข/เปลี่ยน ในช่วงข้อมูลที่เลือก
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {defectRankings.slice(0, 12).map((d, idx) => (
                  <div key={d.order} className="p-4 sm:px-5 space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                      <div className="text-sm font-medium text-slate-900">
                        <span className="font-mono text-xs text-slate-500 mr-2">#{idx + 1}</span>
                        <span>
                          ข้อ {d.order}. {d.itemName}
                        </span>
                      </div>
                      <div className="text-xs font-mono tabular-nums text-amber-800 font-semibold shrink-0">
                        พบ {d.fixCount} ครั้ง ({d.fixRate}% จาก {d.totalChecked} ครั้งที่ตรวจ)
                      </div>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-amber-600"
                        style={{ width: `${Math.min(100, Math.max(4, d.fixRate))}%` }}
                      />
                    </div>
                    {d.recentNotes.length > 0 && (
                      <div className="text-xs text-slate-500">
                        รายละเอียดที่พบบ่อย: {d.recentNotes.join(' / ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: Machine Health Telemetry Trends */}
      {subTab === 'telemetry' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 flex-1 max-w-xl">
              <label className="block text-xs font-semibold text-slate-700">
                เลือกเครื่องจักรเพื่อดูแนวโน้มค่าตรวจวัดย้อนหลัง
              </label>
              <select
                value={effectiveMachineId}
                onChange={(e) => setSelectedMachineId(e.target.value)}
                className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg"
              >
                {machines.map((m) => {
                  const cus = customerMap.get(m.CusID);
                  const count = logs.filter((l) => l.MachineID === m.MachineID).length;
                  return (
                    <option key={m.MachineID + m.rowNumber} value={m.MachineID}>
                      {m.MachineID} · {m.MachineName} ({cus?.CusName ?? m.CusID}) [{count} ใบงาน]
                    </option>
                  );
                })}
              </select>
            </div>

            <button
              type="button"
              onClick={handleExportTelemetryCSV}
              disabled={telemetrySeries.length === 0}
              className="min-h-[42px] px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 self-start sm:self-end whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>ส่งออกประวัติค่าที่วัดได้ CSV</span>
            </button>
          </section>

          {telemetrySeries.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
              เครื่องจักรนี้ยังไม่มีประวัติบันทึกผล PM สำหรับสร้างกราฟแนวโน้ม
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <SVGLineChart
                  title="ชั่วโมงเดินเครื่องสะสม (Total Hrs & Load Hrs)"
                  unit="Hrs"
                  dates={telemetrySeries.map((t) => t.pmDate)}
                  series={[
                    {
                      label: 'Total Hrs',
                      color: '#1d4ed8',
                      values: telemetrySeries.map((t) => t.totalHrs),
                    },
                    {
                      label: 'Load Hrs',
                      color: '#059669',
                      values: telemetrySeries.map((t) => t.loadHrs),
                    },
                  ]}
                />

                <SVGLineChart
                  title="อุณหภูมิหัวอัด Airend (ข้อ 1)"
                  unit="°C"
                  dates={telemetrySeries.map((t) => t.pmDate)}
                  series={[
                    {
                      label: 'Load Temp',
                      color: '#dc2626',
                      values: telemetrySeries.map((t) => t.loadTemp),
                    },
                    {
                      label: 'Idle Temp',
                      color: '#d97706',
                      values: telemetrySeries.map((t) => t.idleTemp),
                    },
                  ]}
                />

                <SVGLineChart
                  title="แรงดันลม On-Load / Idle (ข้อ 25)"
                  unit="bar/psi"
                  dates={telemetrySeries.map((t) => t.pmDate)}
                  series={[
                    {
                      label: 'On-load',
                      color: '#1d4ed8',
                      values: telemetrySeries.map((t) => t.onLoadBar),
                    },
                    {
                      label: 'Idle',
                      color: '#64748b',
                      values: telemetrySeries.map((t) => t.idleBar),
                    },
                  ]}
                />

                <SVGLineChart
                  title="กระแสไฟฟ้ามอเตอร์ขณะ On-Load (ข้อ 24)"
                  unit="A."
                  dates={telemetrySeries.map((t) => t.pmDate)}
                  series={[
                    {
                      label: 'L1',
                      color: '#1d4ed8',
                      values: telemetrySeries.map((t) => t.aL1Load),
                    },
                    {
                      label: 'L2',
                      color: '#059669',
                      values: telemetrySeries.map((t) => t.aL2Load),
                    },
                    {
                      label: 'L3',
                      color: '#d97706',
                      values: telemetrySeries.map((t) => t.aL3Load),
                    },
                  ]}
                />
              </div>

              <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">
                    ตารางเทียบค่าตรวจวัดย้อนหลัง ({telemetrySeries.length} ครั้ง)
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-2.5 px-4 font-semibold">วันที่ PM</th>
                        <th className="py-2.5 px-3 font-semibold">LogID</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Total / Load Hrs</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Temp Load/Idle</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Pressure</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Load Amp (L1/L2/L3)</th>
                        <th className="py-2.5 px-3 font-semibold">น้ำมัน</th>
                        <th className="py-2.5 px-4 font-semibold">ผลสรุป</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {telemetrySeries.map((pt) => (
                        <tr key={pt.log.LogID + pt.log.rowNumber} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                            {formatThaiDate(pt.pmDate)}
                          </td>
                          <td className="py-2.5 px-3 font-mono">
                            <button
                              type="button"
                              onClick={() => onViewLog(pt.log)}
                              className="text-blue-700 hover:underline font-semibold"
                            >
                              {pt.log.LogID}
                            </button>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {pt.totalHrs ?? '—'} / {pt.loadHrs ?? '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {pt.loadTemp ?? '—'} / {pt.idleTemp ?? '—'} °C
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {pt.onLoadBar ?? '—'} / {pt.idleBar ?? '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {pt.aL1Load ?? '—'} / {pt.aL2Load ?? '—'} / {pt.aL3Load ?? '—'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">{pt.oilType || '—'}</td>
                          <td className="py-2.5 px-4">
                            <OverallResultText result={pt.log.OverallResult} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </div>
      )}

      {/* TAB 4: Forecast & Spare Parts */}
      {subTab === 'forecast' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {[
                { label: 'เกินกำหนดค้างอยู่', days: 0 },
                { label: 'ภายใน 30 วัน', days: 30 },
                { label: 'ภายใน 60 วัน', days: 60 },
                { label: 'ภายใน 90 วัน', days: 90 },
              ].map((opt) => (
                <button
                  key={opt.days}
                  type="button"
                  onClick={() => setForecastDays(opt.days)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
                    forecastDays === opt.days
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleExportForecastCSV}
              disabled={forecastList.length === 0}
              className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>ส่งออกแผน PM ล่วงหน้า CSV</span>
            </button>
          </section>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <section className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  กำหนดการตรวจ PM ที่จะถึง ({forecastList.length} เครื่อง)
                </h3>
              </div>
              {forecastList.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  ไม่มีเครื่องจักรที่ครบกำหนดในช่วงเวลานี้
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-2.5 px-4 font-semibold">กำหนด PM</th>
                        <th className="py-2.5 px-3 font-semibold">เครื่องจักร</th>
                        <th className="py-2.5 px-3 font-semibold">ลูกค้า</th>
                        <th className="py-2.5 px-3 font-semibold">ทีมรับผิดชอบ</th>
                        <th className="py-2.5 px-3 font-semibold">น้ำมันล่าสุด</th>
                        <th className="py-2.5 px-4 font-semibold">สถานะเวลา</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {forecastList.map((item) => (
                        <tr key={item.machine.MachineID + item.machine.rowNumber} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                            {formatThaiDate(item.machine.NextPMDate)}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-slate-900">
                              {item.machine.MachineID} · {item.machine.MachineName}
                            </div>
                            <div className="text-slate-500">
                              {item.machine.Model || '—'} {item.machine.SerialNo ? `· S/N ${item.machine.SerialNo}` : ''}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">
                            {item.customer?.CusName ?? item.machine.CusID}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                            {formatAssignedTargetLabel(item.machine.AssignedTech, users)}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">{item.oilType || '—'}</td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <DueStateText nextPMDate={item.machine.NextPMDate} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="xl:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <h3 className="text-sm font-semibold text-slate-900">
                  สรุปชนิดน้ำมันที่ต้องเตรียม (อ้างอิงจากข้อ 17)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  นับจากเครื่องที่จะถึงกำหนดในช่วงนี้
                </p>
              </div>
              {forecastOilSummary.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">ยังไม่มีรายการ</div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {forecastOilSummary.map(([oilName, count]) => (
                    <div key={oilName} className="px-5 py-3 flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-800 font-medium">{oilName}</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {count} เครื่อง
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* TAB 5: Customer Fleet Summary */}
      {subTab === 'customer' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="space-y-1 flex-1 max-w-xl">
              <label className="block text-xs font-semibold text-slate-700">
                เลือกบริษัทลูกค้าเพื่อออกรายงานสรุปประจำโรงงาน
              </label>
              <select
                value={effectiveCustomerId}
                onChange={(e) => {
                  setSelectedCustomerId(e.target.value);
                  setPrintNotice(null);
                }}
                className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg"
              >
                {customers.map((c) => {
                  const mCount = machines.filter((m) => m.CusID === c.CusID).length;
                  const jCount = jobReports.filter(
                    (r) =>
                      r.CusID === c.CusID ||
                      (!r.CusID &&
                        r.CustomerName.trim().toLowerCase() === c.CusName.trim().toLowerCase())
                  ).length;
                  return (
                    <option key={c.CusID + c.rowNumber} value={c.CusID}>
                      {c.CusID} · {c.CusName} ({mCount} เครื่อง
                      {jCount > 0 ? ` · แจ้งซ่อม ${jCount}` : ''})
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeJobsInCustomerExport}
                  onChange={(e) => setIncludeJobsInCustomerExport(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                <span>รวมประวัติแจ้งซ่อมในรายงานส่งลูกค้า</span>
              </label>

              <button
                type="button"
                onClick={handleExportCustomerHTML}
                disabled={!selectedCustomer}
                className="min-h-[42px] px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Printer className="w-4 h-4" />
                <span>ดาวน์โหลดรายงานสำหรับส่งลูกค้า (.html / PDF)</span>
              </button>
            </div>
          </section>

          {printNotice && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
              {printNotice}
            </div>
          )}

          {selectedCustomer && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs text-slate-500">เครื่องจักรทั้งหมดของลูกค้า</div>
                  <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                    {customerMachines.length}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs text-slate-500">สถานะปกติ (Normal)</div>
                  <div className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
                    {customerMachines.filter((m) => m.Status === 'Normal').length}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs text-slate-500">ต้องแก้ไข / หยุดใช้</div>
                  <div className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
                    {customerMachines.filter((m) => m.Status !== 'Normal').length}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs text-slate-500">ประวัติตรวจ PM สะสม</div>
                  <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                    {customerLogs.length} ครั้ง
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4 col-span-2 sm:col-span-1">
                  <div className="text-xs text-slate-500">เคสแจ้งซ่อม / Emergency</div>
                  <div className="text-2xl font-bold text-red-700 mt-1 tabular-nums">
                    {customerPrimaryJobs.length} เคส
                  </div>
                  {customerJobReports.length > 0 && (
                    <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                      ฉุกเฉิน {customerEmergencyCount} · นอกสัญญา {customerOutContractCount}
                      {customerFollowUpCount > 0 ? ` · ติดตามผล ${customerFollowUpCount}` : ''}
                    </div>
                  )}
                </div>
              </div>

              <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900">
                    เครื่องจักรของ {selectedCustomer.CusName}
                  </h3>
                </div>
                {customerMachines.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    ยังไม่มีทะเบียนเครื่องจักรสำหรับลูกค้ารายนี้
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="py-2.5 px-4 font-semibold">รหัสเครื่อง</th>
                          <th className="py-2.5 px-3 font-semibold">เครื่องจักร / รุ่น</th>
                          <th className="py-2.5 px-3 font-semibold">S/N</th>
                          <th className="py-2.5 px-3 font-semibold">PM ล่าสุด</th>
                          <th className="py-2.5 px-3 font-semibold">PM ถัดไป</th>
                          <th className="py-2.5 px-4 font-semibold">สถานะ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {customerMachines.map((m) => (
                          <tr key={m.MachineID + m.rowNumber} className="hover:bg-slate-50">
                            <td className="py-2.5 px-4 font-mono font-semibold">{m.MachineID}</td>
                            <td className="py-2.5 px-3 text-slate-900">
                              {m.MachineName} {m.Model ? `(${m.Model})` : ''}
                            </td>
                            <td className="py-2.5 px-3 font-mono">{m.SerialNo || '—'}</td>
                            <td className="py-2.5 px-3 font-mono tabular-nums">
                              {formatThaiDate(m.LastPMDate)}
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums">
                              {formatThaiDate(m.NextPMDate)}
                            </td>
                            <td className="py-2.5 px-4">
                              <MachineStatusText status={m.Status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    ประวัติการแจ้งซ่อม & ติดตามงานของลูกค้า ({customerPrimaryJobs.length} เคส
                    {customerFollowUpCount > 0 ? ` · ${customerJobReports.length} ใบงาน` : ''})
                  </h3>
                  {customerPrimaryJobs.length > 0 && (
                    <span className="text-xs text-slate-500 tabular-nums">
                      ในสัญญา {customerPrimaryJobs.length - customerOutContractCount} · นอกสัญญา{' '}
                      {customerOutContractCount}
                    </span>
                  )}
                </div>
                {customerJobReports.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    ยังไม่มีประวัติใบแจ้งซ่อมสำหรับลูกค้ารายนี้
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {customerJobReports.slice(0, 30).map((r) => (
                      <button
                        key={r.ReportID + r.rowNumber}
                        type="button"
                        onClick={() => onViewJobReport(r)}
                        className="w-full text-left p-4 sm:px-5 hover:bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-semibold text-slate-900">
                              {r.ReportID}
                            </span>
                            <span
                              className={`font-semibold ${
                                r.ReportType === 'EMERGENCY' ? 'text-red-700' : 'text-blue-700'
                              }`}
                            >
                              {r.ReportType === 'EMERGENCY' ? 'EMERGENCY' : 'JOB REPORT'}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="text-slate-600 tabular-nums">
                              {formatThaiDate(r.ServiceDate || r.NotifyDate)}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="text-slate-600">
                              {r.ContractStatus === 'IN_CONTRACT' ? 'ในสัญญา' : 'นอกสัญญา'}
                            </span>
                            {(r.MachineID || r.Model || r.SerialNo) && (
                              <>
                                <span className="text-slate-400">·</span>
                                <span className="font-mono text-slate-600">
                                  {[r.MachineID, r.Brand, r.Model, r.SerialNo ? `S/N ${r.SerialNo}` : '']
                                    .filter(Boolean)
                                    .join(' ')}
                                </span>
                              </>
                            )}
                          </div>
                          <div className="text-sm font-medium text-slate-900 truncate">
                            ปัญหา: {r.ReportedProblem || '—'}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {r.ActionTaken ? `แก้ไข: ${r.ActionTaken}` : '—'}
                            {r.Technician ? ` · ช่าง: ${r.Technician}` : ''}
                          </div>
                        </div>
                        <div className="shrink-0 flex flex-col sm:items-end gap-1">
                          {r.MachineStatusAfter ? (
                            <MachineStatusText status={r.MachineStatusAfter} />
                          ) : (
                            <span className="text-xs font-semibold text-blue-700 whitespace-nowrap">
                              เปิดดูใบงาน →
                            </span>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </section>

              <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900">
                    ประวัติการตรวจเช็ก PM ของลูกค้า ({customerLogs.length} ครั้ง)
                  </h3>
                </div>
                {customerLogs.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    ยังไม่มีประวัติตรวจ PM สำหรับลูกค้ารายนี้
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {customerLogs.slice(0, 30).map((log) => (
                      <button
                        key={log.LogID + log.rowNumber}
                        type="button"
                        onClick={() => onViewLog(log)}
                        className="w-full text-left p-4 sm:px-5 hover:bg-slate-50 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-xs font-mono text-slate-600">
                            {log.LogID} · {formatThaiDate(log.PMDate)} · {log.MachineID}
                          </div>
                          <div className="text-sm font-medium text-slate-900 truncate">
                            {log.Findings || 'ตรวจตามรอบปกติ ไม่พบความผิดปกติ'}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            ผู้ตรวจ: {log.Technician || '—'} · Total {log.TotalHrs || '—'} Hrs
                          </div>
                        </div>
                        <OverallResultText result={log.OverallResult} />
                      </button>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}

      {/* TAB 6: Emergency & Job Reports */}
      {subTab === 'jobs' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="text-xs font-medium text-slate-500">เคสแจ้งซ่อมจริง</div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                  {jobStats.primaryCaseCount}
                </span>
                <span className="text-xs text-slate-500 tabular-nums">
                  {jobStats.followUpCount > 0
                    ? `+ติดตามผล ${jobStats.followUpCount} (รวม ${filteredJobReports.length} ใบ)`
                    : `รวม ${filteredJobReports.length} ใบงาน`}
                </span>
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="text-xs font-medium text-slate-500">เคสฉุกเฉิน (EMERGENCY)</div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="text-2xl sm:text-3xl font-bold text-red-700 tabular-nums">
                  {jobStats.emergencyCount}
                </span>
                <span className="text-xs text-slate-500 tabular-nums">
                  งานปกติ {jobStats.primaryCaseCount - jobStats.emergencyCount}
                </span>
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="text-xs font-medium text-slate-500">ในสัญญา (IN CONTRACT)</div>
              <div className="mt-2 text-2xl sm:text-3xl font-bold text-emerald-700 tabular-nums">
                {jobStats.inContractCount}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="text-xs font-medium text-slate-500">นอกสัญญา (OUT CONTRACT)</div>
              <div className="mt-2 text-2xl sm:text-3xl font-bold text-amber-700 tabular-nums">
                {jobStats.outContractCount}
              </div>
            </div>
          </div>

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  สรุปลูกค้าและเครื่องจักรที่แจ้งซ่อมบ่อย (โอกาสเสนอ Overhaul / Contract)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  แยกนับเฉพาะเคสแจ้งซ่อมใหม่ ไม่นับซ้ำใบอัปเดต/ติดตามผลจากเคสเดิม
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  downloadCSV(
                    `job-reports-${getTodayISO()}.csv`,
                    [
                      'เลขที่ใบงาน',
                      'สถานะเอกสาร',
                      'ประเภท',
                      'สัญญา',
                      'วันที่รับแจ้ง',
                      'ผู้รับแจ้ง',
                      'ลูกค้า',
                      'ยี่ห้อ/รุ่น',
                      'Serial',
                      'Total Hrs',
                      'Load Hrs',
                      'ปัญหาที่รับแจ้ง',
                      'สาเหตุ',
                      'การแก้ไข',
                      'ช่าง',
                    ],
                    filteredJobReports.map((r) => {
                      const parentId = getParentCaseReportId(r);
                      return [
                        r.ReportID,
                        parentId ? `ติดตามผลจาก ${parentId}` : 'เคสแจ้งซ่อมหลัก',
                        r.ReportType === 'EMERGENCY' ? 'EMERGENCY JOB REPORT' : 'JOB REPORT',
                        r.ContractStatus === 'IN_CONTRACT' ? 'ใน CONTRACT' : 'นอก CONTRACT',
                        r.NotifyDate,
                        r.ReceiverName,
                        r.CustomerName,
                        [r.Brand, r.Model].filter(Boolean).join(' '),
                        r.SerialNo,
                        r.TotalHrs,
                        r.LoadHrs,
                        r.ReportedProblem,
                        r.RootCause,
                        r.ActionTaken,
                        r.Technician,
                      ];
                    })
                  );
                }}
                className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>ส่งออก CSV</span>
              </button>
            </div>

            {jobStats.recurringSites.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                ยังไม่มีประวัติใบงานแจ้งซ่อมในระบบ
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">ลูกค้า</th>
                      <th className="py-2.5 px-3 font-semibold">เครื่องจักร / รุ่น / S/N</th>
                      <th className="py-2.5 px-3 text-right font-semibold">เคสแจ้งซ่อม</th>
                      <th className="py-2.5 px-3 text-right font-semibold">ติดตาม/อัปเดต</th>
                      <th className="py-2.5 px-3 text-right font-semibold">ฉุกเฉิน</th>
                      <th className="py-2.5 px-3 text-right font-semibold">นอกสัญญา</th>
                      <th className="py-2.5 px-4 font-semibold">อาการล่าสุด</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {jobStats.recurringSites.map((site, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-semibold text-slate-900">
                          {site.customerName}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">{site.machineLabel}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums">
                          {site.totalCases}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-500 tabular-nums">
                          {site.followUpVisits > 0 ? `+${site.followUpVisits}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-red-700 tabular-nums">
                          {site.emergencyJobs}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-amber-700 tabular-nums">
                          {site.outContractJobs}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 max-w-xs truncate">
                          {site.latestProblem || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {filteredJobReports.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  รายการใบงาน Job Report ({jobStats.primaryCaseCount} เคส
                  {jobStats.followUpCount > 0 ? ` · รวมติดตามผล ${filteredJobReports.length} ใบ` : ''})
                </h3>
              </div>
              <div className="divide-y divide-slate-200">
                {filteredJobReports.map((r) => {
                  const parentId = getParentCaseReportId(r);
                  return (
                    <button
                      key={r.ReportID + r.rowNumber}
                      type="button"
                      onClick={() => onViewJobReport(r)}
                      className="w-full text-left p-4 sm:px-5 hover:bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono font-semibold text-slate-900">{r.ReportID}</span>
                          <span
                            className={`font-semibold ${
                              r.ReportType === 'EMERGENCY' ? 'text-red-700' : 'text-blue-700'
                            }`}
                          >
                            {r.ReportType === 'EMERGENCY' ? 'EMERGENCY' : 'JOB REPORT'}
                          </span>
                          {parentId && (
                            <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                              ติดตามผลจาก {parentId}
                            </span>
                          )}
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-500 tabular-nums">
                            {formatThaiDate(r.NotifyDate)}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-600">
                            {r.ContractStatus === 'IN_CONTRACT' ? 'ในสัญญา' : 'นอกสัญญา'}
                          </span>
                        </div>
                        <div className="text-sm font-medium text-slate-900 truncate">
                          {r.CustomerName} — {[r.Brand, r.Model].filter(Boolean).join(' ')}
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          ปัญหา: {r.ReportedProblem || '—'} · ช่าง: {r.Technician || '—'}
                        </div>
                      </div>
                      <span className="text-xs font-semibold text-blue-700 shrink-0 whitespace-nowrap">
                        เปิดดู / พิมพ์ →
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
