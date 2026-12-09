import { MCE_SPEC_BY_ORDER } from '../data/mceChecklistSchema';
import { Customer, JobReport, Machine, PMCheckItemEntry, PMLog, TechUser } from '../types/pm';
import { parseCheckItemsField } from './checkItemsFormat';
import { diffDaysFromToday, getTodayISO } from './date';
import {
  extractAssignedTeamCode,
  normalizeTeamCode,
  PM_FIELD_TEAMS,
} from './access';

export interface MonthlyPMStat {
  monthKey: string; // YYYY-MM
  label: string; // ม.ค. 2569
  total: number;
  pass: number;
  fix: number;
  stop: number;
  passRate: number;
}

export interface TeamPerformanceStat {
  teamCode: string;
  teamLabel: string;
  machineCount: number;
  doneThisMonth: number;
  overdueCount: number;
  dueSoonCount: number;
  problemCount: number;
  logsCount: number;
}

export interface DefectItemStat {
  order: number;
  templateId: string;
  itemName: string;
  category: string;
  fixCount: number;
  totalChecked: number;
  fixRate: number;
  recentNotes: string[];
}

export interface MachineTelemetryPoint {
  log: PMLog;
  pmDate: string;
  totalHrs: number | null;
  loadHrs: number | null;
  loadTemp: number | null;
  idleTemp: number | null;
  onLoadBar: number | null;
  idleBar: number | null;
  aL1Load: number | null;
  aL2Load: number | null;
  aL3Load: number | null;
  vL1L2: number | null;
  oilType: string;
  dutyPercent: number | null;
}

const THAI_SHORT_MONTHS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

export function formatThaiMonthLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number.parseInt(yStr, 10);
  const m = Number.parseInt(mStr, 10);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) {
    return monthKey;
  }
  const beShort = String((y + 543) % 100).padStart(2, '0');
  return `${THAI_SHORT_MONTHS[m - 1]} ${beShort}`;
}

export function getRecentMonthKeys(count: number, anchorISO = getTodayISO()): string[] {
  const [yStr, mStr] = anchorISO.split('-');
  let y = Number.parseInt(yStr, 10) || new Date().getFullYear();
  let m = Number.parseInt(mStr, 10) || new Date().getMonth() + 1;
  const keys: string[] = [];
  for (let i = 0; i < count; i += 1) {
    keys.unshift(`${y}-${String(m).padStart(2, '0')}`);
    m -= 1;
    if (m < 1) {
      m = 12;
      y -= 1;
    }
  }
  return keys;
}

export function buildMonthlyPMStats(logs: PMLog[], monthsBack = 6): MonthlyPMStat[] {
  const monthKeys = getRecentMonthKeys(monthsBack);
  const map = new Map<string, MonthlyPMStat>();
  monthKeys.forEach((key) => {
    map.set(key, {
      monthKey: key,
      label: formatThaiMonthLabel(key),
      total: 0,
      pass: 0,
      fix: 0,
      stop: 0,
      passRate: 0,
    });
  });

  logs.forEach((log) => {
    const key = (log.PMDate || '').slice(0, 7);
    const bucket = map.get(key);
    if (!bucket) return;
    bucket.total += 1;
    if (log.OverallResult === 'STOP_USE') {
      bucket.stop += 1;
    } else if (log.OverallResult === 'FIX_REQUIRED') {
      bucket.fix += 1;
    } else {
      bucket.pass += 1;
    }
  });

  return monthKeys.map((key) => {
    const b = map.get(key)!;
    b.passRate = b.total > 0 ? Math.round((b.pass / b.total) * 100) : 0;
    return b;
  });
}

export function buildAllMonthsPMStats(logs: PMLog[]): MonthlyPMStat[] {
  const map = new Map<string, MonthlyPMStat>();
  logs.forEach((log) => {
    const key = (log.PMDate || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(key)) return;
    let bucket = map.get(key);
    if (!bucket) {
      bucket = {
        monthKey: key,
        label: formatThaiMonthLabel(key),
        total: 0,
        pass: 0,
        fix: 0,
        stop: 0,
        passRate: 0,
      };
      map.set(key, bucket);
    }
    bucket.total += 1;
    if (log.OverallResult === 'STOP_USE') {
      bucket.stop += 1;
    } else if (log.OverallResult === 'FIX_REQUIRED') {
      bucket.fix += 1;
    } else {
      bucket.pass += 1;
    }
  });

  return Array.from(map.values())
    .sort((a, b) => b.monthKey.localeCompare(a.monthKey))
    .map((b) => ({
      ...b,
      passRate: b.total > 0 ? Math.round((b.pass / b.total) * 100) : 0,
    }));
}

export function resolveMachineTeamCode(machine: Machine, users: TechUser[]): string {
  const raw = (machine.AssignedTech ?? '').trim();
  if (!raw) return 'UNASSIGNED';

  const explicit = extractAssignedTeamCode(raw);
  if (explicit) return explicit === 'MCE' ? 'UNASSIGNED' : explicit;

  const lower = raw.toLowerCase();
  const matchedUser = users.find(
    (u) =>
      u.users.trim().toLowerCase() === lower ||
      (u.Email && u.Email.trim().toLowerCase() === lower)
  );
  const userTeam = normalizeTeamCode(matchedUser?.Team);
  if (!userTeam || userTeam === 'MCE') return 'UNASSIGNED';
  return userTeam;
}

export function resolveLogTeamCode(
  log: PMLog,
  machineMap: Map<string, Machine>,
  users: TechUser[]
): string {
  const techRaw = (log.Technician ?? '').trim();
  if (techRaw) {
    const explicit = extractAssignedTeamCode(techRaw);
    if (explicit && explicit !== 'MCE') return explicit;
    const lower = techRaw.toLowerCase();
    const matchedUser = users.find(
      (u) =>
        u.users.trim().toLowerCase() === lower ||
        (u.Email && u.Email.trim().toLowerCase() === lower)
    );
    const userTeam = normalizeTeamCode(matchedUser?.Team);
    if (userTeam && userTeam !== 'MCE') return userTeam;
  }

  const machine = machineMap.get(log.MachineID);
  if (machine) {
    return resolveMachineTeamCode(machine, users);
  }
  return 'UNASSIGNED';
}

export function buildTeamPerformanceStats(
  machines: Machine[],
  logs: PMLog[],
  users: TechUser[],
  monthPrefix = getTodayISO().slice(0, 7)
): TeamPerformanceStat[] {
  const machineMap = new Map(machines.map((m) => [m.MachineID, m]));
  const buckets = new Map<string, TeamPerformanceStat>();

  const ensureBucket = (code: string): TeamPerformanceStat => {
    let b = buckets.get(code);
    if (!b) {
      b = {
        teamCode: code,
        teamLabel: code === 'UNASSIGNED' ? 'ยังไม่ระบุทีม' : `ทีม ${code}`,
        machineCount: 0,
        doneThisMonth: 0,
        overdueCount: 0,
        dueSoonCount: 0,
        problemCount: 0,
        logsCount: 0,
      };
      buckets.set(code, b);
    }
    return b;
  };

  PM_FIELD_TEAMS.forEach((code) => ensureBucket(code));

  machines.forEach((m) => {
    const code = resolveMachineTeamCode(m, users);
    const b = ensureBucket(code);
    b.machineCount += 1;
    const diff = diffDaysFromToday(m.NextPMDate);
    if (diff !== null && diff < 0) b.overdueCount += 1;
    else if (diff !== null && diff <= 14) b.dueSoonCount += 1;
    if (m.Status === 'Attention' || m.Status === 'Breakdown') b.problemCount += 1;
  });

  const doneMachineByTeam = new Map<string, Set<string>>();
  logs.forEach((l) => {
    const code = resolveLogTeamCode(l, machineMap, users);
    const b = ensureBucket(code);
    b.logsCount += 1;
    if ((l.PMDate || '').startsWith(monthPrefix) && l.MachineID) {
      let set = doneMachineByTeam.get(code);
      if (!set) {
        set = new Set<string>();
        doneMachineByTeam.set(code, set);
      }
      set.add(l.MachineID);
    }
  });

  doneMachineByTeam.forEach((set, code) => {
    const b = buckets.get(code);
    if (b) b.doneThisMonth = set.size;
  });

  const orderedCodes: string[] = [...PM_FIELD_TEAMS];
  Array.from(buckets.keys()).forEach((k) => {
    if (k !== 'MCE' && !orderedCodes.includes(k)) orderedCodes.push(k);
  });

  return orderedCodes
    .map((k) => buckets.get(k)!)
    .filter(
      (b) =>
        b.teamCode !== 'MCE' &&
        (b.teamCode !== 'UNASSIGNED' || b.machineCount > 0 || b.logsCount > 0)
    );
}

export function computeMonthlyPlanProgress(
  machines: Machine[],
  logs: PMLog[],
  monthPrefix = getTodayISO().slice(0, 7)
): { completedMachines: number; plannedMachines: number; percent: number } {
  const completedSet = new Set<string>();
  logs.forEach((l) => {
    if ((l.PMDate || '').startsWith(monthPrefix) && l.MachineID) {
      completedSet.add(l.MachineID);
    }
  });

  const plannedSet = new Set<string>(completedSet);
  machines.forEach((m) => {
    if (!m.MachineID) return;
    const nextMonth = (m.NextPMDate || '').slice(0, 7);
    const diff = diffDaysFromToday(m.NextPMDate);
    if (nextMonth === monthPrefix || (diff !== null && diff < 0)) {
      plannedSet.add(m.MachineID);
    }
  });

  const plannedMachines = plannedSet.size;
  const completedMachines = completedSet.size;
  const percent =
    plannedMachines > 0 ? Math.min(100, Math.round((completedMachines / plannedMachines) * 100)) : 100;

  return { completedMachines, plannedMachines, percent };
}

export function buildDefectRankings(logs: PMLog[]): DefectItemStat[] {
  const map = new Map<number, DefectItemStat>();

  logs.forEach((log) => {
    const entries: PMCheckItemEntry[] = parseCheckItemsField(log.CheckItemsJSON);
    entries.forEach((entry, idx) => {
      const order = entry.order ?? idx + 1;
      const spec = MCE_SPEC_BY_ORDER.get(order);
      if (!entry.result || entry.result === 'NA') return;

      let stat = map.get(order);
      if (!stat) {
        stat = {
          order,
          templateId: entry.templateId || spec?.templateId || `MCE-${String(order).padStart(2, '0')}`,
          itemName: spec?.itemName || entry.itemName,
          category: spec?.category || entry.category,
          fixCount: 0,
          totalChecked: 0,
          fixRate: 0,
          recentNotes: [],
        };
        map.set(order, stat);
      }

      stat.totalChecked += 1;
      if (entry.result === 'FIX') {
        stat.fixCount += 1;
        const detail = [entry.selectedChoice, entry.note].filter(Boolean).join(' · ');
        if (detail && stat.recentNotes.length < 3 && !stat.recentNotes.includes(detail)) {
          stat.recentNotes.push(detail);
        }
      }
    });
  });

  return Array.from(map.values())
    .filter((s) => s.fixCount > 0)
    .map((s) => ({
      ...s,
      fixRate: s.totalChecked > 0 ? Math.round((s.fixCount / s.totalChecked) * 100) : 0,
    }))
    .sort((a, b) => b.fixCount - a.fixCount || a.order - b.order);
}

function parseNumeric(raw: string | undefined | null): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  if (!cleaned) return null;
  const num = Number.parseFloat(cleaned[0]);
  return Number.isFinite(num) ? num : null;
}

export function extractMachineTelemetrySeries(
  machineId: string,
  logs: PMLog[]
): MachineTelemetryPoint[] {
  const matching = logs
    .filter((l) => l.MachineID === machineId)
    .sort((a, b) => (a.PMDate || '').localeCompare(b.PMDate || '') || a.rowNumber - b.rowNumber);

  return matching.map((log) => {
    const entries = parseCheckItemsField(log.CheckItemsJSON);
    const byOrder = new Map<number, PMCheckItemEntry>();
    entries.forEach((e, idx) => {
      byOrder.set(e.order ?? idx + 1, e);
    });

    const m1 = byOrder.get(1)?.measurements ?? {};
    const m17 = byOrder.get(17)?.measurements ?? {};
    const m23 = byOrder.get(23)?.measurements ?? {};
    const m24 = byOrder.get(24)?.measurements ?? {};
    const m25 = byOrder.get(25)?.measurements ?? {};
    const m31 = byOrder.get(31)?.measurements ?? {};

    const oilBase = (m17.oilType ?? '').trim();
    const oilOther = (m17.oilTypeOther ?? '').trim();

    return {
      log,
      pmDate: log.PMDate,
      totalHrs: parseNumeric(log.TotalHrs),
      loadHrs: parseNumeric(log.LoadHrs),
      loadTemp: parseNumeric(m1.loadTemp),
      idleTemp: parseNumeric(m1.idleTemp),
      onLoadBar: parseNumeric(m25.onLoadBar),
      idleBar: parseNumeric(m25.idleBar),
      aL1Load: parseNumeric(m24.aL1Load),
      aL2Load: parseNumeric(m24.aL2Load),
      aL3Load: parseNumeric(m24.aL3Load),
      vL1L2: parseNumeric(m23.vL1L2),
      oilType: oilBase === 'อื่นๆ' && oilOther ? oilOther : oilBase,
      dutyPercent: parseNumeric(m31.dutyPercent),
    };
  });
}

export function getLatestOilTypeForMachine(machineId: string, logs: PMLog[]): string {
  const latest = logs
    .filter((l) => l.MachineID === machineId)
    .sort((a, b) => (b.PMDate || '').localeCompare(a.PMDate || '') || b.rowNumber - a.rowNumber)[0];
  if (!latest) return '';
  const entries = parseCheckItemsField(latest.CheckItemsJSON);
  const item17 = entries.find((e) => (e.order ?? 0) === 17);
  if (!item17) return '';
  const oil = (item17.measurements?.oilType ?? '').trim();
  const other = (item17.measurements?.oilTypeOther ?? '').trim();
  return oil === 'อื่นๆ' && other ? other : oil;
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCSV(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  // UTF-8 BOM ensures Excel opens Thai text properly
  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function getParentCaseReportId(
  report: Pick<JobReport, 'ReportedProblem'>
): string | null {
  const text = (report.ReportedProblem || '').trim();
  if (!text) return null;
  const match = text.match(
    /^(?:\[(?:ติดตามผลจาก|อ้างอิง)\s+([^\]]+)\]|ติดตามงานจาก\s+(\S+))/i
  );
  const parentId = (match?.[1] || match?.[2] || '').trim();
  return parentId || null;
}

export function isFollowUpJobReport(
  report: Pick<JobReport, 'ReportedProblem'>
): boolean {
  return Boolean(getParentCaseReportId(report));
}


