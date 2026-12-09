import { MCE_SPEC_BY_ORDER } from '../data/mceChecklistSchema';
import { Customer, JobReport, Machine, PMCheckItemEntry, PMLog, TechUser } from '../types/pm';
import { parseCheckItemsField } from './checkItemsFormat';
import { addDaysISO, diffDaysFromToday, getTodayISO } from './date';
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

export const CONSUMABLE_ITEM_SPECS = [
  { order: 13, shortLabel: 'ข้อ 13 กรองอากาศ', fullLabel: '13. Air Filter Cartridge' },
  { order: 14, shortLabel: 'ข้อ 14 กรองน้ำมัน', fullLabel: '14. Oil Filter Cartridge' },
  { order: 15, shortLabel: 'ข้อ 15 ตัวแยกน้ำมัน', fullLabel: '15. Oil Separator Cartridge' },
  { order: 17, shortLabel: 'ข้อ 17 เปลี่ยนน้ำมัน', fullLabel: '17. Oil Change' },
] as const;

export type ConsumableOrder = (typeof CONSUMABLE_ITEM_SPECS)[number]['order'];

export interface ConsumableCellSnapshot {
  order: ConsumableOrder;
  remainingHrs: number | null;
  choice: string;
  isChanged: boolean;
  oilType?: string;
  note?: string;
  stepFlag: 'ok' | 'changed' | 'mismatch' | 'increased' | 'unchanged' | 'none';
  stepMessage?: string;
}

export interface ConsumableVisitRow {
  log: PMLog;
  pmDate: string;
  totalHrs: number | null;
  deltaTotalHrs: number | null;
  daysSincePrev: number | null;
  items: Record<ConsumableOrder, ConsumableCellSnapshot>;
}

export interface ConsumableItemSummary {
  order: ConsumableOrder;
  shortLabel: string;
  fullLabel: string;
  latestRecordedHrs: number | null;
  latestRecordedDate: string;
  latestChoice: string;
  oilType: string;
  estimatedRemainingNow: number | null;
  targetTotalHrs: number | null;
  estimatedDaysLeft: number | null;
  estimatedDueDate: string | null;
  severity: 'DUE_NOW' | 'SOON' | 'OK' | 'UNKNOWN';
  anomalies: string[];
}

export interface MachineConsumablesAnalysis {
  machineId: string;
  visitCount: number;
  latestTotalHrs: number | null;
  latestPmDate: string;
  avgHrsPerDay: number | null;
  visits: ConsumableVisitRow[];
  summaries: ConsumableItemSummary[];
}

function diffDaysBetweenISO(fromISO: string, toISO: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromISO) || !/^\d{4}-\d{2}-\d{2}$/.test(toISO)) {
    return null;
  }
  const t1 = Date.parse(`${fromISO}T00:00:00Z`);
  const t2 = Date.parse(`${toISO}T00:00:00Z`);
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) return null;
  return Math.round((t2 - t1) / 86_400_000);
}

function extractConsumableRemainingHrs(entry: PMCheckItemEntry | undefined): number | null {
  if (!entry) return null;
  const direct = parseNumeric(entry.measurements?.hrs);
  if (direct !== null) return direct;

  // Fallback for legacy summary text: match explicit hours numbers only (avoids oil codes like S-570 / S-460)
  const summary = (entry.measurementSummary ?? '').trim();
  if (summary) {
    const labeledMatch = summary.match(
      /(?:ชั่วโมงคงเหลือ|ชั่วโมง|hrs?\.?)\s*:?\s*(-?\d[\d,]*(?:\.\d+)?)/i
    );
    if (labeledMatch) {
      return parseNumeric(labeledMatch[1]);
    }
    const unitMatch = summary.match(/(-?\d[\d,]*(?:\.\d+)?)\s*(?:hrs?\.?|ชม\.?|ชั่วโมง)/i);
    if (unitMatch) {
      return parseNumeric(unitMatch[1]);
    }
    if (/^\d[\d,]*(?:\.\d+)?$/.test(summary)) {
      return parseNumeric(summary);
    }
  }
  return null;
}

export function analyzeMachineConsumablesHours(
  machineId: string,
  logs: PMLog[]
): MachineConsumablesAnalysis {
  const sortedLogs = logs
    .filter((l) => l.MachineID === machineId)
    .sort((a, b) => (a.PMDate || '').localeCompare(b.PMDate || '') || a.rowNumber - b.rowNumber);

  const visits: ConsumableVisitRow[] = [];

  sortedLogs.forEach((log, idx) => {
    const prevVisit = idx > 0 ? visits[idx - 1] : undefined;
    const totalHrs = parseNumeric(log.TotalHrs || log.MeterReading);
    const deltaTotalHrs =
      prevVisit && totalHrs !== null && prevVisit.totalHrs !== null
        ? totalHrs - prevVisit.totalHrs
        : null;
    const daysSincePrev = prevVisit ? diffDaysBetweenISO(prevVisit.pmDate, log.PMDate) : null;

    const entries = parseCheckItemsField(log.CheckItemsJSON);
    const byOrder = new Map<number, PMCheckItemEntry>();
    entries.forEach((e, eIdx) => {
      byOrder.set(e.order ?? eIdx + 1, e);
    });

    const items = {} as Record<ConsumableOrder, ConsumableCellSnapshot>;

    CONSUMABLE_ITEM_SPECS.forEach(({ order }) => {
      const entry = byOrder.get(order);
      const remainingHrs = extractConsumableRemainingHrs(entry);
      const choice = (entry?.selectedChoice ?? '').trim();
      const isChanged =
        entry?.result === 'FIX' || /changed|เปลี่ยน|refilled/i.test(choice);
      const oilBase = (entry?.measurements?.oilType ?? '').trim();
      const oilOther = (entry?.measurements?.oilTypeOther ?? '').trim();
      const oilType = oilBase === 'อื่นๆ' && oilOther ? oilOther : oilBase;

      let stepFlag: ConsumableCellSnapshot['stepFlag'] = 'none';
      let stepMessage: string | undefined;

      if (isChanged) {
        stepFlag = 'changed';
        stepMessage = 'ระบุเปลี่ยน/Changed ในรอบนี้';
      } else if (prevVisit && remainingHrs !== null) {
        const prevSnap = prevVisit.items[order];
        if (prevSnap.remainingHrs !== null) {
          if (remainingHrs > prevSnap.remainingHrs + 50) {
            stepFlag = 'increased';
            stepMessage = `ชั่วโมงคงเหลือเพิ่มขึ้น (+${Math.round(
              remainingHrs - prevSnap.remainingHrs
            )} ชม.) โดยไม่ได้ระบุ Changed`;
          } else if (deltaTotalHrs !== null && deltaTotalHrs >= 50) {
            const actualDrop = prevSnap.remainingHrs - remainingHrs;
            if (actualDrop === 0 && remainingHrs > 0) {
              stepFlag = 'unchanged';
              stepMessage = `Total Hrs. เพิ่ม +${Math.round(
                deltaTotalHrs
              )} ชม. แต่ชั่วโมงคงเหลือไม่ลดลง (ยังเท่าเดิม ${remainingHrs} ชม.)`;
            } else if (
              deltaTotalHrs >= 100 &&
              Math.abs(actualDrop - deltaTotalHrs) > Math.max(150, deltaTotalHrs * 0.35)
            ) {
              stepFlag = 'mismatch';
              stepMessage = `Total Hrs. เพิ่ม +${Math.round(
                deltaTotalHrs
              )} ชม. แต่ชั่วโมงคงเหลือลดลง ${Math.round(actualDrop)} ชม.`;
            } else {
              stepFlag = 'ok';
            }
          } else {
            stepFlag = 'ok';
          }
        }
      }

      items[order] = {
        order,
        remainingHrs,
        choice,
        isChanged,
        oilType: oilType || undefined,
        note: entry?.note?.trim() || undefined,
        stepFlag,
        stepMessage,
      };
    });

    visits.push({
      log,
      pmDate: log.PMDate,
      totalHrs,
      deltaTotalHrs,
      daysSincePrev,
      items,
    });
  });

  // Compute overall average operating hours per day from Total Hrs span
  const validHrsVisits = visits.filter(
    (v) => v.totalHrs !== null && /^\d{4}-\d{2}-\d{2}$/.test(v.pmDate)
  );
  let avgHrsPerDay: number | null = null;
  if (validHrsVisits.length >= 2) {
    const first = validHrsVisits[0];
    const last = validHrsVisits[validHrsVisits.length - 1];
    const spanDays = diffDaysBetweenISO(first.pmDate, last.pmDate);
    const spanHrs = (last.totalHrs ?? 0) - (first.totalHrs ?? 0);
    if (spanDays !== null && spanDays >= 1 && spanHrs > 0) {
      avgHrsPerDay = Math.round((spanHrs / spanDays) * 10) / 10;
    }
  }

  const latestVisit = visits[visits.length - 1];
  const latestTotalHrs =
    [...visits].reverse().find((v) => v.totalHrs !== null)?.totalHrs ?? null;
  const latestPmDate = latestVisit?.pmDate ?? '';

  const summaries: ConsumableItemSummary[] = CONSUMABLE_ITEM_SPECS.map((spec) => {
    const anomalies: string[] = [];
    visits.forEach((v) => {
      const snap = v.items[spec.order];
      if (snap.stepMessage && snap.stepFlag !== 'changed' && snap.stepFlag !== 'ok') {
        anomalies.push(`${v.pmDate}: ${snap.stepMessage}`);
      }
    });

    // Find most recent visit with recorded remainingHrs for this item
    const latestWithHrs = [...visits]
      .reverse()
      .find((v) => v.items[spec.order].remainingHrs !== null);
    const latestWithOil = [...visits]
      .reverse()
      .find((v) => Boolean(v.items[spec.order].oilType));

    let supersededByChange = false;
    if (latestWithHrs) {
      const idxRec = visits.indexOf(latestWithHrs);
      supersededByChange = visits
        .slice(idxRec + 1)
        .some((v) => v.items[spec.order].isChanged);
    }

    const latestRecordedHrs =
      supersededByChange || !latestWithHrs
        ? null
        : latestWithHrs.items[spec.order].remainingHrs;
    const latestRecordedDate =
      supersededByChange || !latestWithHrs ? '' : latestWithHrs.pmDate;
    const latestChoice = latestVisit?.items[spec.order].choice ?? '';
    const oilType = latestWithOil?.items[spec.order].oilType ?? '';

    let estimatedRemainingNow: number | null = latestRecordedHrs;
    let targetTotalHrs: number | null = null;

    if (latestRecordedHrs !== null && latestWithHrs) {
      if (latestWithHrs.totalHrs !== null) {
        targetTotalHrs = Math.round(latestWithHrs.totalHrs + latestRecordedHrs);
        if (latestTotalHrs !== null) {
          estimatedRemainingNow = Math.round(targetTotalHrs - latestTotalHrs);
        }
      } else if (latestTotalHrs !== null) {
        targetTotalHrs = Math.round(latestTotalHrs + latestRecordedHrs);
      }
    }

    let estimatedDaysLeft: number | null = null;
    let estimatedDueDate: string | null = null;
    if (
      estimatedRemainingNow !== null &&
      avgHrsPerDay !== null &&
      avgHrsPerDay > 0 &&
      /^\d{4}-\d{2}-\d{2}$/.test(latestPmDate)
    ) {
      estimatedDaysLeft = Math.round(estimatedRemainingNow / avgHrsPerDay);
      estimatedDueDate = addDaysISO(latestPmDate, estimatedDaysLeft);
    }

    let severity: ConsumableItemSummary['severity'] = 'UNKNOWN';
    if (estimatedRemainingNow !== null) {
      if (estimatedRemainingNow <= 0) severity = 'DUE_NOW';
      else if (estimatedRemainingNow <= 500) severity = 'SOON';
      else severity = 'OK';
    }

    return {
      order: spec.order,
      shortLabel: spec.shortLabel,
      fullLabel: spec.fullLabel,
      latestRecordedHrs,
      latestRecordedDate,
      latestChoice,
      oilType,
      estimatedRemainingNow,
      targetTotalHrs,
      estimatedDaysLeft,
      estimatedDueDate,
      severity,
      anomalies,
    };
  });

  return {
    machineId,
    visitCount: visits.length,
    latestTotalHrs,
    latestPmDate,
    avgHrsPerDay,
    visits,
    summaries,
  };
}


