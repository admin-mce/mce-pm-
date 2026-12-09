import {
  MCE_CHECKLIST_SPECS,
  MCE_SPEC_BY_ID,
  MCE_SPEC_BY_ORDER,
} from '../data/mceChecklistSchema';
import {
  CheckItemResult,
  Customer,
  Machine,
  PMCheckItemEntry,
  PMLog,
} from '../types/pm';

export function formatMeasurementsOnly(entry: PMCheckItemEntry, index: number): string {
  if (entry.measurementSummary?.trim()) {
    return entry.measurementSummary.trim();
  }

  const m = entry.measurements ?? {};
  const spec =
    MCE_SPEC_BY_ID.get(entry.templateId) ??
    MCE_SPEC_BY_ORDER.get(entry.order ?? index + 1);

  const parts: string[] = [];
  if (spec) {
    const seenKeys = new Set<string>();
    spec.fields.forEach((f) => {
      seenKeys.add(f.key);
      if (f.showWhen && (m[f.showWhen.key] ?? '') !== f.showWhen.equals) {
        return;
      }
      if (f.showWhenResult && f.showWhenResult !== entry.result) {
        return;
      }
      const val = m[f.key]?.trim();
      if (val) {
        parts.push(`${f.label}: ${val}${f.unit ? ` ${f.unit}` : ''}`);
      }
    });
    Object.entries(m).forEach(([k, v]) => {
      if (!seenKeys.has(k) && v?.trim()) {
        parts.push(`${k}: ${v.trim()}`);
      }
    });
  } else {
    Object.entries(m).forEach(([k, v]) => {
      if (v?.trim()) parts.push(`${k}: ${v.trim()}`);
    });
  }

  return parts.join(' · ');
}

export function formatMeasurementsText(entry: PMCheckItemEntry, index: number): string {
  const parts: string[] = [];
  const meas = formatMeasurementsOnly(entry, index);
  if (meas) parts.push(meas);
  if (entry.note?.trim()) parts.push(entry.note.trim());
  return parts.join(' · ');
}

export function formatSingleItemCell(entry: PMCheckItemEntry, index: number): string {
  const meas = formatMeasurementsOnly(entry, index);
  const note = entry.note?.trim() ?? '';

  const details: string[] = [];
  if (meas) details.push(meas);
  if (note) details.push(`หมายเหตุ: ${note}`);

  if (!entry.result) {
    return details.join(' · ');
  }

  const choice =
    entry.selectedChoice?.trim() ||
    (entry.result === 'PASS' ? 'O.K.' : entry.result === 'FIX' ? 'แก้ไข' : 'N/A');

  if (details.length === 0) {
    return choice;
  }
  return `${choice} (${details.join(' · ')})`;
}

export function buildWideItemCells(entries: PMCheckItemEntry[]): string[] {
  const byOrder = new Map<number, { entry: PMCheckItemEntry; idx: number }>();
  entries.forEach((entry, idx) => {
    const order = entry.order ?? idx + 1;
    byOrder.set(order, { entry, idx });
  });

  return MCE_CHECKLIST_SPECS.map((spec, specIdx) => {
    const found = byOrder.get(spec.order);
    if (!found) return '';
    return formatSingleItemCell(found.entry, found.idx >= 0 ? found.idx : specIdx);
  });
}

export function buildLogItemRows(
  log: Pick<PMLog, 'LogID' | 'PMDate' | 'CusID' | 'MachineID' | 'Technician'>,
  machine: Pick<Machine, 'Model' | 'MachineName'> | undefined,
  customer: Pick<Customer, 'CusName'> | undefined,
  entries: PMCheckItemEntry[]
): string[][] {
  const modelLabel = machine?.Model || machine?.MachineName || '';
  const cusName = customer?.CusName || '';

  return entries.map((entry, idx) => {
    const order = entry.order ?? idx + 1;
    const spec = MCE_SPEC_BY_ID.get(entry.templateId) ?? MCE_SPEC_BY_ORDER.get(order);
    const meas = formatMeasurementsOnly(entry, idx);
    const note = entry.note?.trim() ?? '';
    const resultLabel = !entry.result
      ? spec?.hasChoiceButtons === false || meas || note
        ? 'บันทึกค่า'
        : ''
      : entry.selectedChoice?.trim() ||
        (entry.result === 'PASS' ? 'O.K.' : entry.result === 'FIX' ? 'แก้ไข' : 'N/A');
    const statusGroup =
      entry.result || (spec?.hasChoiceButtons === false ? 'MEASUREMENT' : '');

    return [
      log.LogID,
      log.PMDate,
      log.CusID,
      cusName,
      log.MachineID,
      modelLabel,
      log.Technician,
      String(order),
      entry.category,
      entry.itemName,
      resultLabel,
      statusGroup,
      meas,
      note,
    ];
  });
}

export function formatCheckItemsForSheet(entries: PMCheckItemEntry[]): string {
  const passCount = entries.filter((e) => e.result === 'PASS').length;
  const fixCount = entries.filter((e) => e.result === 'FIX').length;
  const naCount = entries.filter((e) => e.result === 'NA').length;

  const lines: string[] = [
    `สรุป: ผ่าน ${passCount} · แก้ไข/เปลี่ยน ${fixCount} · N/A ${naCount}`,
  ];

  entries.forEach((entry, index) => {
    const order = entry.order ?? index + 1;
    const spec = MCE_SPEC_BY_ID.get(entry.templateId) ?? MCE_SPEC_BY_ORDER.get(order);
    const choice = !entry.result
      ? spec?.hasChoiceButtons === false
        ? 'บันทึกค่า'
        : 'ยังไม่ตรวจ'
      : entry.selectedChoice?.trim() ||
        (entry.result === 'PASS' ? 'O.K.' : entry.result === 'FIX' ? 'แก้ไข' : 'N/A');

    const statusBadge =
      entry.result === 'PASS'
        ? `[ผ่าน: ${choice}]`
        : entry.result === 'FIX'
        ? `[แก้ไข: ${choice}]`
        : entry.result === 'NA'
        ? '[N/A]'
        : spec?.hasChoiceButtons === false
        ? '[บันทึกค่า]'
        : '[ยังไม่ตรวจ]';

    const meas = formatMeasurementsOnly(entry, index);
    const segments = [`${order}. ${entry.itemName} — ${statusBadge}`];
    if (meas) segments.push(meas);
    if (entry.note?.trim()) segments.push(`หมายเหตุ: ${entry.note.trim()}`);

    lines.push(segments.join(' | '));
  });

  return lines.join('\n');
}

export function parseCheckItemsField(raw: string | undefined | null): PMCheckItemEntry[] {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return [];

  // Backward compatibility: legacy rows stored as JSON array
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    } catch {
      return [];
    }
  }

  // Parse human-readable multi-line format
  const lineRegex =
    /^(\d+)\.\s+(.+?)\s+—\s+\[(ผ่าน|แก้ไข|N\/A|บันทึกค่า|ยังไม่ตรวจ)(?::\s*([^\]]+))?\](?:\s*\|\s*(.*))?$/;

  const entries: PMCheckItemEntry[] = [];
  const lines = trimmed.split(/\r?\n/);

  for (const line of lines) {
    const clean = line.trim();
    if (!clean || clean.startsWith('สรุป:')) continue;

    const match = clean.match(lineRegex);
    if (!match) continue;

    const order = Number.parseInt(match[1], 10);
    const itemName = match[2].trim();
    const statusWord = match[3];
    const result: CheckItemResult =
      statusWord === 'ผ่าน'
        ? 'PASS'
        : statusWord === 'แก้ไข'
        ? 'FIX'
        : statusWord === 'N/A'
        ? 'NA'
        : '';
    const selectedChoice = (match[4] ?? (result === 'NA' ? 'N/A' : '')).trim();
    const tail = (match[5] ?? '').trim();

    let measurementSummary = '';
    let note = '';
    if (tail) {
      const noteMarker = ' | หมายเหตุ: ';
      const markerIdx = tail.indexOf(noteMarker);
      if (markerIdx >= 0) {
        measurementSummary = tail.slice(0, markerIdx).trim();
        note = tail.slice(markerIdx + noteMarker.length).trim();
      } else if (tail.startsWith('หมายเหตุ: ')) {
        note = tail.slice('หมายเหตุ: '.length).trim();
      } else {
        measurementSummary = tail;
      }
    }

    const spec = MCE_SPEC_BY_ORDER.get(order);
    const measurements: Record<string, string> = {};

    if (measurementSummary && spec) {
      const segments = measurementSummary.split(' · ');
      segments.forEach((seg) => {
        const cleanSeg = seg.trim();
        for (const field of spec.fields) {
          const candidateLabels =
            field.key === 'hrs'
              ? [field.label, 'ชั่วโมง']
              : field.key === 'hrsRemaining'
              ? [field.label, 'ชั่วโมงคงเหลือ / เปลี่ยน']
              : [field.label];
          const matchedPrefix = candidateLabels
            .map((lbl) => `${lbl}: `)
            .find((prefix) => cleanSeg.startsWith(prefix));
          if (matchedPrefix) {
            let val = cleanSeg.slice(matchedPrefix.length).trim();
            if (field.unit && val.endsWith(` ${field.unit}`)) {
              val = val.slice(0, -(field.unit.length + 1)).trim();
            }
            measurements[field.key] = val;
            break;
          }
        }
      });
    }

    entries.push({
      templateId: spec?.templateId ?? `MCE-${String(order).padStart(2, '0')}`,
      order,
      category: spec?.category ?? 'รายการตรวจเช็ก PM',
      itemName,
      result,
      selectedChoice,
      measurements,
      measurementSummary,
      note,
    });
  }

  return entries;
}
