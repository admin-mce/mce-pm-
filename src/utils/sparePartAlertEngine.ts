import { MCE_SPEC_BY_ORDER } from '../data/mceChecklistSchema';
import { Customer, Machine, PMCheckItemEntry, PMLog } from '../types/pm';
import { parseCheckItemsField } from './checkItemsFormat';
import { diffDaysFromToday } from './date';

export type AlertSeverity = 'OVERDUE' | 'ENV_ALERT' | 'WARNING' | 'NORMAL';

export type SparePartAlertFilter =
  | 'ALL'
  | 'ALERTS'
  | 'OVERDUE'
  | 'WARNING'
  | 'ENV_ALERT';

export interface ParsedRemainingHours {
  numericHours: number | null;
  isValidNumber: boolean;
  rawText: string;
}

export interface SparePartStandardInterval {
  key: string;
  order?: number;
  name: string;
  standardText: string;
  notes?: string;
}

export const STANDARD_SPARE_PART_INTERVALS: SparePartStandardInterval[] = [
  {
    key: 'air_filter',
    order: 13,
    name: 'Air filter (ข้อ 13)',
    standardText: '3,000 Hr. หรือ 1 ปี หรือตามสภาพแวดล้อม',
  },
  {
    key: 'oil_filter',
    order: 14,
    name: 'Oil filter (ข้อ 14)',
    standardText: '3,000 Hr. หรือ 1 ปี (OIL MOH) · 5,000 Hr. หรือ 1 ปี (OIL S-570)',
  },
  {
    key: 'oil_separator',
    order: 15,
    name: 'Oil separator (ข้อ 15)',
    standardText: '6,000 Hr. หรือ 1 ปี (OIL MOH) · 5,000 Hr. หรือ 1 ปี (OIL S-570)',
  },
  {
    key: 'oil',
    order: 17,
    name: 'Oil / น้ำมันเครื่อง (ข้อ 17)',
    standardText:
      '3,000 Hr. / 1 ปี (MOH) · 5,000 Hr. / 1 ปี (S-570) · 1,000 Hr. (Run-in เครื่องใหม่)',
  },
  {
    key: 'v_belt',
    order: 8,
    name: 'V-belt (ข้อ 8)',
    standardText: '8,000 Hr. หรือ 1 ปี',
  },
  {
    key: 'filter_mat',
    order: 12,
    name: 'Filter elements / Filter mat (ข้อ 12)',
    standardText: '8,000 Hr. หรือ 1 ปี / ตามสภาพแวดล้อม',
  },
  {
    key: 'solenoid_valve',
    order: 3,
    name: 'Solenoid valve (ข้อ 3)',
    standardText: '500,000 ครั้ง (นับจาก Sigma Control)',
  },
  {
    key: 'coupling',
    order: 9,
    name: 'Coupling (ข้อ 9)',
    standardText: '12,000 Hr. (ASD–CSD) · 16,000 Hr. (DSD–ESD)',
  },
  {
    key: 'air_end',
    name: 'Air end',
    standardText: '25,000 Hr. หรือ 3 ปี',
  },
  {
    key: 'motor',
    order: 18,
    name: 'Motor',
    standardText: '25,000 Hr. (มีอัดจาระบี) · 12,000 Hr. (ไม่มีอัดจาระบี) หรือ 3 ปี',
  },
  {
    key: 'fan_motor',
    name: 'Fan motor',
    standardText: '12,000 Hr. หรือ 3 ปี',
  },
];

export const ALERT_SEVERITY_PRIORITY: Record<AlertSeverity, number> = {
  OVERDUE: 0,
  ENV_ALERT: 1,
  WARNING: 2,
  NORMAL: 3,
};

export const WARNING_REMAINING_HOURS_THRESHOLD = 1500;
export const WARNING_NEXT_PM_DAYS_THRESHOLD = 14;

const SKIP_ALL_NUMERIC_STATUS_REGEX = /^(n\/a|na)$/i;
const SKIP_EMPTY_OR_ZERO_STATUS_REGEX = /^(ยังไม่ถึงรอบ|clean)$/i;
const CHANGED_STATUS_REGEX = /^(changed|เปลี่ยนแล้ว|เปลี่ยนใหม่)$/i;

/**
 * Safely sanitizes & parses remaining hours entered by field technicians.
 * - Never coerces null/undefined/""/NaN/Infinity or non-numeric notes (e.g. "ลูกค้าจะเป๋าเอง") to 0.
 * - For "N/A", always returns { numericHours: null, isValidNumber: false }.
 * - For "ยังไม่ถึงรอบ" / "Clean", empty/non-numeric or 0 values return null (never falsely triggers OVERDUE),
 *   while positive finite numbers (e.g. item 17 "ยังไม่ถึงรอบ" with 180 hrs left) remain inspectable.
 */
export function parseRemainingHours(
  rawValue: unknown,
  status?: string
): ParsedRemainingHours {
  const rawText = rawValue == null ? '' : String(rawValue).trim();
  const normStatus = (status ?? '').trim();

  if (SKIP_ALL_NUMERIC_STATUS_REGEX.test(normStatus)) {
    return { numericHours: null, isValidNumber: false, rawText };
  }

  if (!rawText) {
    return { numericHours: null, isValidNumber: false, rawText };
  }

  // Strip commas and optional explicit hour suffix, but reject arbitrary text/sentences or oil codes
  const normalized = rawText.replace(/,/g, '').trim();
  const strictHoursMatch = normalized.match(
    /^(-?\d+(?:\.\d+)?)(?:\s*(?:hrs?\.?|hr\.?|ชม\.?|ชั่วโมง))?$/i
  );

  if (!strictHoursMatch) {
    return { numericHours: null, isValidNumber: false, rawText };
  }

  const num = Number(strictHoursMatch[1]);
  if (!Number.isFinite(num) || Number.isNaN(num)) {
    return { numericHours: null, isValidNumber: false, rawText };
  }

  // Guard against false OVERDUE (0) when technician selected "ยังไม่ถึงรอบ" or "Clean"
  if (SKIP_EMPTY_OR_ZERO_STATUS_REGEX.test(normStatus) && num <= 0) {
    return { numericHours: null, isValidNumber: false, rawText };
  }

  return {
    numericHours: num,
    isValidNumber: true,
    rawText,
  };
}

export interface SparePartAlertItem {
  id: string;
  machineKey: string;
  machineId: string;
  serialNo: string;
  cusId: string;
  customerName: string;
  brand: string;
  model: string;
  totalHrs: string;
  loadHrs: string;
  pmDate: string;
  nextPmDate: string;
  daysUntilNextPm: number | null;
  partKey: string;
  itemOrder: number | null;
  partName: string;
  standardInterval: string;
  oilType: string;
  status: string;
  parsedHours: ParsedRemainingHours;
  note: string;
  severity: AlertSeverity;
  alertReason: string;
  isChangedReset: boolean;
  latestLog: PMLog | null;
  machine: Machine | null;
}

export interface MachineAlertSummary {
  machineKey: string;
  machineId: string;
  serialNo: string;
  cusId: string;
  customerName: string;
  brand: string;
  model: string;
  totalHrs: string;
  loadHrs: string;
  pmDate: string;
  nextPmDate: string;
  daysUntilNextPm: number | null;
  oilType: string;
  findings: string;
  latestLog: PMLog | null;
  machine: Machine | null;
  highestSeverity: AlertSeverity;
  counts: {
    overdue: number;
    envAlert: number;
    warning: number;
    normal: number;
  };
  items: SparePartAlertItem[];
}

export interface SparePartAlertReport {
  machines: MachineAlertSummary[];
  allItems: SparePartAlertItem[];
  activeAlerts: SparePartAlertItem[];
  counts: {
    totalMachines: number;
    machinesWithAlerts: number;
    totalItems: number;
    overdue: number;
    envAlert: number;
    warning: number;
    normal: number;
    totalActiveAlerts: number;
  };
}

interface TrackedChecklistPartDef {
  partKey: string;
  order: number;
  partName: string;
  fieldKey: 'hrs' | 'hrsRemaining';
  getStandardInterval: (oilType: string) => string;
}

const TRACKED_PART_DEFS: TrackedChecklistPartDef[] = [
  {
    partKey: 'air_filter',
    order: 13,
    partName: 'Air filter (ข้อ 13)',
    fieldKey: 'hrs',
    getStandardInterval: () => '3,000 Hr. หรือ 1 ปี หรือตามสภาพแวดล้อม',
  },
  {
    partKey: 'oil_filter',
    order: 14,
    partName: 'Oil filter (ข้อ 14)',
    fieldKey: 'hrs',
    getStandardInterval: (oilType) => {
      if (/S-?570/i.test(oilType)) return '5,000 Hr. หรือ 1 ปี (OIL S-570)';
      if (/MOH/i.test(oilType)) return '3,000 Hr. หรือ 1 ปี (OIL MOH)';
      return '3,000 Hr. (MOH) / 5,000 Hr. (S-570) หรือ 1 ปี';
    },
  },
  {
    partKey: 'oil_separator',
    order: 15,
    partName: 'Oil separator (ข้อ 15)',
    fieldKey: 'hrs',
    getStandardInterval: (oilType) => {
      if (/S-?570/i.test(oilType)) return '5,000 Hr. หรือ 1 ปี (OIL S-570)';
      if (/MOH/i.test(oilType)) return '6,000 Hr. หรือ 1 ปี (OIL MOH)';
      return '6,000 Hr. (MOH) / 5,000 Hr. (S-570) หรือ 1 ปี';
    },
  },
  {
    partKey: 'oil',
    order: 17,
    partName: 'Oil / น้ำมันเครื่อง (ข้อ 17)',
    fieldKey: 'hrs',
    getStandardInterval: (oilType) => {
      if (/run-?in/i.test(oilType)) return '1,000 Hr. (Run-in เครื่องใหม่)';
      if (/S-?570/i.test(oilType)) return '5,000 Hr. หรือ 1 ปี (S-570)';
      if (/MOH/i.test(oilType)) return '3,000 Hr. หรือ 1 ปี (MOH)';
      if (oilType) return `ตามมาตรฐานน้ำมัน ${oilType} / 1 ปี`;
      return '3,000 Hr. (MOH) / 5,000 Hr. (S-570) / 1,000 Hr. (Run-in)';
    },
  },
  {
    partKey: 'v_belt',
    order: 8,
    partName: 'V-belt (ข้อ 8)',
    fieldKey: 'hrsRemaining',
    getStandardInterval: () => '8,000 Hr. หรือ 1 ปี',
  },
  {
    partKey: 'filter_mat',
    order: 12,
    partName: 'Filter elements / Filter mat (ข้อ 12)',
    fieldKey: 'hrs',
    getStandardInterval: () => '8,000 Hr. หรือ 1 ปี / ตามสภาพแวดล้อม',
  },
];

export function getStandardResetHours(
  partKey: string,
  oilType = ''
): number | null {
  switch (partKey) {
    case 'filter_mat':
      return 8000;
    case 'air_filter':
      return 3000;
    case 'oil_filter':
      return /S-?570/i.test(oilType) ? 5000 : 3000;
    case 'oil_separator':
      return /S-?570/i.test(oilType) ? 5000 : 6000;
    case 'oil':
      if (/run-?in/i.test(oilType)) return 1000;
      if (/S-?570/i.test(oilType)) return 5000;
      return 3000;
    case 'v_belt':
      return 8000;
    default:
      return null;
  }
}

export function getStandardResetHoursForOrder(
  order: number,
  oilType = ''
): { fieldKey: 'hrs' | 'hrsRemaining'; hours: number } | null {
  const def = TRACKED_PART_DEFS.find((d) => d.order === order);
  if (!def) return null;
  const hours = getStandardResetHours(def.partKey, oilType);
  if (hours === null) return null;
  return { fieldKey: def.fieldKey, hours };
}

function parseSortableTimestamp(ts: string): number {
  const clean = (ts ?? '').trim();
  if (!clean) return 0;
  const isoMs = Date.parse(clean);
  if (Number.isFinite(isoMs)) return isoMs;

  // Thai locale datetime e.g. "8/12/2569 14:30:00" or "08/12/2026, 14:30:00"
  const m = clean.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[\s,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/
  );
  if (m) {
    const day = Number(m[1]);
    const month = Number(m[2]) - 1;
    let year = Number(m[3]);
    if (year > 2400) year -= 543;
    const hour = Number(m[4] ?? 0);
    const min = Number(m[5] ?? 0);
    const sec = Number(m[6] ?? 0);
    return Date.UTC(year, month, day, hour, min, sec);
  }
  return 0;
}

function comparePMLogsNewestFirst(a: PMLog, b: PMLog): number {
  const dateCmp = (b.PMDate || '').localeCompare(a.PMDate || '');
  if (dateCmp !== 0) return dateCmp;
  const tsCmp = parseSortableTimestamp(b.Timestamp) - parseSortableTimestamp(a.Timestamp);
  if (tsCmp !== 0) return tsCmp;
  return b.rowNumber - a.rowNumber;
}

function resolveRawHoursInput(
  entry: PMCheckItemEntry | undefined,
  fieldKey: 'hrs' | 'hrsRemaining',
  oilType: string
): string {
  if (!entry) return '';
  const direct = (entry.measurements?.[fieldKey] ?? '').trim();
  if (direct) return direct;

  // Fallback for legacy measurementSummary rows
  const summary = (entry.measurementSummary ?? '').trim();
  if (!summary) return '';

  // Remove oil type tokens so "Type: S-570" never leaks into hours text
  let cleaned = summary
    .replace(/Type:\s*[^·]+/gi, '')
    .replace(/ระบุ Type อื่นๆ:\s*[^·]+/gi, '')
    .replace(/(?:ชั่วโมงคงเหลือ\s*\/\s*เปลี่ยน|ชั่วโมงคงเหลือ|ชั่วโมง)\s*:\s*/gi, '')
    .replace(/^[·\s]+|[·\s]+$/g, '')
    .trim();

  if (!cleaned && oilType && summary.includes(oilType)) {
    return '';
  }
  return cleaned;
}

function resolveItemStatusLabel(
  entry: PMCheckItemEntry | undefined,
  order: number
): string {
  if (!entry) return '';
  const choice = (entry.selectedChoice ?? '').trim();
  if (choice) return choice;
  const spec = MCE_SPEC_BY_ORDER.get(order);
  if (entry.result === 'PASS') return spec?.passLabel ?? 'O.K.';
  if (entry.result === 'FIX') return spec?.altLabel ?? 'แก้ไข';
  if (entry.result === 'NA') return 'N/A';
  return '';
}

export function evaluateSingleMachineAlert(
  machine: Machine | null,
  latestLog: PMLog | null,
  customer: Customer | undefined,
  machineKeyOverride?: string
): MachineAlertSummary {
  const machineId = machine?.MachineID || latestLog?.MachineID || '';
  const serialNo = (machine?.SerialNo ?? '').trim();
  const machineKey =
    machineKeyOverride || (serialNo ? `SN:${serialNo.toLowerCase()}` : `ID:${machineId}`);
  const cusId = machine?.CusID || latestLog?.CusID || '';
  const customerName = customer?.CusName || cusId || 'ไม่ระบุลูกค้า';
  const brand = (machine?.Brand ?? '').trim() || 'KAESER';
  const model = (machine?.Model || machine?.MachineName || machineId || '').trim();
  const totalHrs = (latestLog?.TotalHrs || latestLog?.MeterReading || '').trim();
  const loadHrs = (latestLog?.LoadHrs ?? '').trim();
  const pmDate = (latestLog?.PMDate || machine?.LastPMDate || '').trim();

  // Prefer latestLog.NextPMDate if latestLog is at least as recent as machine.LastPMDate
  const effectiveNextPmDate =
    latestLog?.NextPMDate && (!machine?.LastPMDate || latestLog.PMDate >= machine.LastPMDate)
      ? latestLog.NextPMDate
      : machine?.NextPMDate || latestLog?.NextPMDate || '';

  const daysUntilNextPm = effectiveNextPmDate
    ? diffDaysFromToday(effectiveNextPmDate)
    : null;
  const findings = (latestLog?.Findings ?? '').trim();

  const entries = latestLog ? parseCheckItemsField(latestLog.CheckItemsJSON) : [];
  const byOrder = new Map<number, PMCheckItemEntry>();
  entries.forEach((e, idx) => {
    byOrder.set(e.order ?? idx + 1, e);
  });

  // Extract Oil Type from Item 17
  const oilEntry = byOrder.get(17);
  const oilBase = (oilEntry?.measurements?.oilType ?? '').trim();
  const oilOther = (oilEntry?.measurements?.oilTypeOther ?? '').trim();
  const oilType = oilBase === 'อื่นๆ' && oilOther ? oilOther : oilBase;

  const items: SparePartAlertItem[] = [];

  if (latestLog) {
    TRACKED_PART_DEFS.forEach((def) => {
      const entry = byOrder.get(def.order);
      const status = resolveItemStatusLabel(entry, def.order);
      const isChangedReset =
        CHANGED_STATUS_REGEX.test(status) ||
        (entry?.result === 'FIX' && /changed|เปลี่ยน/i.test(status));

      const rawHoursInput = resolveRawHoursInput(
        entry,
        def.fieldKey,
        def.order === 17 ? oilType : ''
      );
      let parsedHours = parseRemainingHours(rawHoursInput, status);
      const itemNote = (entry?.note ?? '').trim();
      const nonNumericRawNote =
        !parsedHours.isValidNumber && parsedHours.rawText ? parsedHours.rawText : '';
      const combinedNote = [itemNote, nonNumericRawNote].filter(Boolean).join(' · ');

      const stdResetHours = isChangedReset
        ? getStandardResetHours(def.partKey, oilType)
        : null;
      const shouldResetZeroOrBlankToStandard =
        isChangedReset &&
        stdResetHours !== null &&
        ((parsedHours.isValidNumber && parsedHours.numericHours === 0) ||
          (!parsedHours.isValidNumber && !parsedHours.rawText));

      if (shouldResetZeroOrBlankToStandard && stdResetHours !== null) {
        parsedHours = {
          numericHours: stdResetHours,
          isValidNumber: true,
          rawText: String(stdResetHours),
        };
      }

      let severity: AlertSeverity = 'NORMAL';
      let alertReason = 'ชั่วโมงใช้งานและสภาพปกติ';

      if (parsedHours.isValidNumber && parsedHours.numericHours !== null) {
        if (shouldResetZeroOrBlankToStandard) {
          severity = 'NORMAL';
          alertReason = `เปลี่ยนอะไหล่ใหม่แล้ว (เริ่มนับตามมาตรฐาน ${parsedHours.numericHours.toLocaleString()} ชม.)`;
        } else if (parsedHours.numericHours <= 0) {
          severity = 'OVERDUE';
          alertReason = isChangedReset
            ? `ระบุเปลี่ยนใหม่แต่ชั่วโมงคงเหลือ ${parsedHours.numericHours.toLocaleString()} ชม.`
            : `ชั่วโมงคงเหลือครบกำหนด/ติดลบ (${parsedHours.numericHours.toLocaleString()} ชม.)`;
        } else if (parsedHours.numericHours <= WARNING_REMAINING_HOURS_THRESHOLD) {
          severity = 'WARNING';
          alertReason = `ชั่วโมงคงเหลือใกล้ครบกำหนด (${parsedHours.numericHours.toLocaleString()} ≤ ${WARNING_REMAINING_HOURS_THRESHOLD.toLocaleString()} ชม.)`;
        } else if (isChangedReset) {
          severity = 'NORMAL';
          alertReason = `เพิ่งเปลี่ยนอะไหล่ในรอบนี้ (เริ่มนับใหม่ ${parsedHours.numericHours.toLocaleString()} ชม.)`;
        } else {
          alertReason = `เหลือ ${parsedHours.numericHours.toLocaleString()} ชม.`;
        }
      } else if (isChangedReset) {
        severity = 'NORMAL';
        alertReason = 'เพิ่งเปลี่ยนอะไหล่ใหม่ในรอบ PM นี้ (รีเซ็ตตัวนับ)';
      } else if (status === 'N/A') {
        severity = 'NORMAL';
        alertReason = 'ไม่ใช้งานรายการนี้ (N/A)';
      } else if (combinedNote) {
        alertReason = combinedNote;
      } else if (status) {
        alertReason = `สถานะ: ${status}`;
      } else {
        alertReason = 'ยังไม่ได้ระบุชั่วโมงคงเหลือ';
      }

      // Trigger ENV_ALERT strictly when technician explicitly selects an abnormal/fix status (non-Changed FIX)
      if (severity === 'NORMAL' && !isChangedReset && entry?.result === 'FIX') {
        severity = 'ENV_ALERT';
        alertReason = combinedNote
          ? `สถานะผิดปกติ (${status || 'ต้องแก้ไข'}): ${combinedNote}`
          : `สถานะผิดปกติ (${status || 'ต้องแก้ไข'})`;
      }

      items.push({
        id: `${machineKey}-${def.partKey}`,
        machineKey,
        machineId,
        serialNo,
        cusId,
        customerName,
        brand,
        model,
        totalHrs,
        loadHrs,
        pmDate,
        nextPmDate: effectiveNextPmDate,
        daysUntilNextPm,
        partKey: def.partKey,
        itemOrder: def.order,
        partName: def.partName,
        standardInterval: def.getStandardInterval(oilType),
        oilType: def.order === 17 || def.order === 14 || def.order === 15 ? oilType : '',
        status: status || '—',
        parsedHours,
        note: combinedNote,
        severity,
        alertReason,
        isChangedReset,
        latestLog,
        machine,
      });
    });

    // Check explicit abnormal status selections in Airend Temp (1), Cooler (2), Controller Message (32), or OverallResult
    const tempEntry = byOrder.get(1);
    const coolerEntry = byOrder.get(2);
    const msgEntry = byOrder.get(32);
    const envNotes: string[] = [];
    if (tempEntry?.result === 'FIX') {
      envNotes.push(
        `อุณหภูมิหัวอัด (ข้อ 1): ${tempEntry.note?.trim() || tempEntry.selectedChoice || 'High Temp'}`
      );
    }
    if (coolerEntry?.result === 'FIX') {
      envNotes.push(
        `Air/Oil Cooler (ข้อ 2): ${
          coolerEntry.note?.trim() || coolerEntry.selectedChoice || 'Leak'
        }`
      );
    }
    if (msgEntry?.result === 'FIX') {
      const msgVal = msgEntry.measurements?.messageText?.trim();
      envNotes.push(
        `ข้อความหน้าจอ (ข้อ 32): ${
          msgVal || msgEntry.note?.trim() || msgEntry.selectedChoice || 'Has Message'
        }`
      );
    }

    const hasExplicitAbnormalStatus =
      latestLog.OverallResult !== 'PASS' || envNotes.length > 0;

    if (hasExplicitAbnormalStatus) {
      const combinedEnvNote = [
        ...envNotes,
        latestLog.OverallResult !== 'PASS' && findings ? `Recommend: ${findings}` : '',
        latestLog.OverallResult !== 'PASS' && !findings && latestLog.ActionTaken
          ? `แก้ไขเพิ่มเติม: ${latestLog.ActionTaken}`
          : '',
      ]
        .filter(Boolean)
        .join(' · ');

      const defaultStatusReason =
        latestLog.OverallResult === 'STOP_USE'
          ? 'สรุปผลตรวจ: ไม่ผ่าน — ระงับการใช้งาน'
          : latestLog.OverallResult === 'FIX_REQUIRED'
          ? 'สรุปผลตรวจ: ต้องติดตาม / แนะนำแก้ไขเพิ่มเติม'
          : 'พบหัวข้อตรวจเช็กที่ระบุสถานะผิดปกติ';

      items.push({
        id: `${machineKey}-env_recommend`,
        machineKey,
        machineId,
        serialNo,
        cusId,
        customerName,
        brand,
        model,
        totalHrs,
        loadHrs,
        pmDate,
        nextPmDate: effectiveNextPmDate,
        daysUntilNextPm,
        partKey: 'env_recommend',
        itemOrder: null,
        partName: 'สถานะผิดปกติ / สภาพหน้างาน',
        standardInterval: 'ประเมินตามสถานะที่ช่างเลือกในใบงาน PM',
        oilType: '',
        status:
          latestLog.OverallResult === 'STOP_USE'
            ? 'ระงับใช้งาน'
            : latestLog.OverallResult === 'FIX_REQUIRED'
            ? 'ต้องแก้ไข'
            : 'ผิดปกติเฉพาะข้อ',
        parsedHours: { numericHours: null, isValidNumber: false, rawText: '' },
        note: combinedEnvNote,
        severity: 'ENV_ALERT',
        alertReason: combinedEnvNote || defaultStatusReason,
        isChangedReset: false,
        latestLog,
        machine,
      });
    }
  }

  // Schedule Next PM Date evaluation
  if (daysUntilNextPm !== null) {
    let schedSeverity: AlertSeverity = 'NORMAL';
    let schedReason = `ครบกำหนดในอีก ${daysUntilNextPm} วัน`;
    if (daysUntilNextPm < 0) {
      schedSeverity = 'OVERDUE';
      schedReason = `เลยกำหนดนัดหมาย PM มาแล้ว ${Math.abs(daysUntilNextPm)} วัน`;
    } else if (daysUntilNextPm <= WARNING_NEXT_PM_DAYS_THRESHOLD) {
      schedSeverity = 'WARNING';
      schedReason =
        daysUntilNextPm === 0
          ? 'ครบกำหนดนัดหมาย PM วันนี้'
          : `ใกล้ถึงวันนัดหมาย PM ในอีก ${daysUntilNextPm} วัน`;
    }

    if (schedSeverity !== 'NORMAL' || !latestLog) {
      items.push({
        id: `${machineKey}-pm_schedule`,
        machineKey,
        machineId,
        serialNo,
        cusId,
        customerName,
        brand,
        model,
        totalHrs,
        loadHrs,
        pmDate,
        nextPmDate: effectiveNextPmDate,
        daysUntilNextPm,
        partKey: 'pm_schedule',
        itemOrder: null,
        partName: 'กำหนดนัดหมาย PM ถัดไป (Next PM)',
        standardInterval: machine?.PMCycleDays ? `รอบ PM ทุก ${machine.PMCycleDays} วัน` : 'ตามแผน PM',
        oilType: '',
        status: machine?.Status ?? 'Normal',
        parsedHours: { numericHours: null, isValidNumber: false, rawText: '' },
        note: schedReason,
        severity: schedSeverity,
        alertReason: schedReason,
        isChangedReset: false,
        latestLog,
        machine,
      });
    }
  } else if (!latestLog && machine && (machine.Status === 'Attention' || machine.Status === 'Breakdown')) {
    items.push({
      id: `${machineKey}-machine_status`,
      machineKey,
      machineId,
      serialNo,
      cusId,
      customerName,
      brand,
      model,
      totalHrs,
      loadHrs,
      pmDate,
      nextPmDate: effectiveNextPmDate,
      daysUntilNextPm: null,
      partKey: 'machine_status',
      itemOrder: null,
      partName: 'สถานะเครื่องจักรในทะเบียน',
      standardInterval: 'ตรวจสอบหน้างาน',
      oilType: '',
      status: machine.Status,
      parsedHours: { numericHours: null, isValidNumber: false, rawText: '' },
      note:
        machine.Status === 'Breakdown'
          ? 'เครื่องจักรอยู่ในสถานะ Breakdown (หยุดใช้งาน)'
          : 'เครื่องจักรอยู่ในสถานะ Attention (ต้องติดตามแก้ไข)',
      severity: 'ENV_ALERT',
      alertReason:
        machine.Status === 'Breakdown'
          ? 'เครื่องจักรอยู่ในสถานะ Breakdown (หยุดใช้งาน)'
          : 'เครื่องจักรอยู่ในสถานะ Attention (ต้องติดตามแก้ไข)',
      isChangedReset: false,
      latestLog: null,
      machine,
    });
  }

  // Sort items within machine by priority: OVERDUE -> ENV_ALERT -> WARNING -> NORMAL
  items.sort(
    (a, b) =>
      ALERT_SEVERITY_PRIORITY[a.severity] - ALERT_SEVERITY_PRIORITY[b.severity] ||
      (a.itemOrder ?? 999) - (b.itemOrder ?? 999)
  );

  const counts = {
    overdue: items.filter((i) => i.severity === 'OVERDUE').length,
    envAlert: items.filter((i) => i.severity === 'ENV_ALERT').length,
    warning: items.filter((i) => i.severity === 'WARNING').length,
    normal: items.filter((i) => i.severity === 'NORMAL').length,
  };

  const highestSeverity: AlertSeverity =
    counts.overdue > 0
      ? 'OVERDUE'
      : counts.envAlert > 0
      ? 'ENV_ALERT'
      : counts.warning > 0
      ? 'WARNING'
      : 'NORMAL';

  return {
    machineKey,
    machineId,
    serialNo,
    cusId,
    customerName,
    brand,
    model,
    totalHrs,
    loadHrs,
    pmDate,
    nextPmDate: effectiveNextPmDate,
    daysUntilNextPm,
    oilType,
    findings,
    latestLog,
    machine,
    highestSeverity,
    counts,
    items,
  };
}

export function evaluateSparePartAlerts(
  machines: Machine[],
  logs: PMLog[],
  customers: Customer[]
): SparePartAlertReport {
  const customerMap = new Map(customers.map((c) => [c.CusID, c]));

  // Group machines by SerialNo (primary key when present) or MachineID
  const machineGroups = new Map<string, Machine[]>();
  const machineIdToGroupKey = new Map<string, string>();

  machines.forEach((m) => {
    const sn = m.SerialNo.trim();
    const key = sn ? `SN:${sn.toLowerCase()}` : `ID:${m.MachineID}`;
    const list = machineGroups.get(key) ?? [];
    list.push(m);
    machineGroups.set(key, list);
    if (m.MachineID) {
      machineIdToGroupKey.set(m.MachineID, key);
    }
  });

  // Group logs by resolved machineKey (SerialNo group or MachineID fallback)
  const logsByGroupKey = new Map<string, PMLog[]>();
  logs.forEach((log) => {
    const key = machineIdToGroupKey.get(log.MachineID) ?? `ID:${log.MachineID}`;
    const list = logsByGroupKey.get(key) ?? [];
    list.push(log);
    logsByGroupKey.set(key, list);
  });

  const machineSummaries: MachineAlertSummary[] = [];
  const allKeys = new Set<string>([
    ...Array.from(machineGroups.keys()),
    ...Array.from(logsByGroupKey.keys()),
  ]);

  allKeys.forEach((key) => {
    const groupMachines = machineGroups.get(key) ?? [];
    const primaryMachine = groupMachines[0] ?? null;
    const groupLogs = (logsByGroupKey.get(key) ?? []).slice().sort(comparePMLogsNewestFirst);
    const latestLog = groupLogs[0] ?? null;
    const matchedMachine =
      (latestLog && groupMachines.find((m) => m.MachineID === latestLog.MachineID)) ||
      primaryMachine;
    const cusId = matchedMachine?.CusID || latestLog?.CusID || '';
    const customer = customerMap.get(cusId);

    machineSummaries.push(
      evaluateSingleMachineAlert(matchedMachine, latestLog, customer, key)
    );
  });

  // Sort machines: OVERDUE -> ENV_ALERT -> WARNING -> NORMAL, then by daysUntilNextPm asc
  machineSummaries.sort((a, b) => {
    const sevCmp =
      ALERT_SEVERITY_PRIORITY[a.highestSeverity] - ALERT_SEVERITY_PRIORITY[b.highestSeverity];
    if (sevCmp !== 0) return sevCmp;
    const da = a.daysUntilNextPm ?? 9999;
    const db = b.daysUntilNextPm ?? 9999;
    if (da !== db) return da - db;
    return (a.serialNo || a.machineId).localeCompare(b.serialNo || b.machineId);
  });

  const allItems = machineSummaries.flatMap((m) => m.items);
  const activeAlerts = allItems
    .filter((item) => item.severity !== 'NORMAL')
    .sort((a, b) => {
      const sevCmp = ALERT_SEVERITY_PRIORITY[a.severity] - ALERT_SEVERITY_PRIORITY[b.severity];
      if (sevCmp !== 0) return sevCmp;
      const ha = a.parsedHours.numericHours ?? 99999;
      const hb = b.parsedHours.numericHours ?? 99999;
      if (ha !== hb) return ha - hb;
      return (a.daysUntilNextPm ?? 9999) - (b.daysUntilNextPm ?? 9999);
    });

  const overdue = activeAlerts.filter((i) => i.severity === 'OVERDUE').length;
  const envAlert = activeAlerts.filter((i) => i.severity === 'ENV_ALERT').length;
  const warning = activeAlerts.filter((i) => i.severity === 'WARNING').length;
  const normal = allItems.filter((i) => i.severity === 'NORMAL').length;

  return {
    machines: machineSummaries,
    allItems,
    activeAlerts,
    counts: {
      totalMachines: machineSummaries.length,
      machinesWithAlerts: machineSummaries.filter((m) => m.highestSeverity !== 'NORMAL').length,
      totalItems: allItems.length,
      overdue,
      envAlert,
      warning,
      normal,
      totalActiveAlerts: activeAlerts.length,
    },
  };
}
