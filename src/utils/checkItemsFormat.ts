import { MCE_SPEC_BY_ID, MCE_SPEC_BY_ORDER } from '../data/mceChecklistSchema';
import { CheckItemResult, PMCheckItemEntry } from '../types/pm';

export function formatMeasurementsText(entry: PMCheckItemEntry, index: number): string {
  const parts: string[] = [];

  if (entry.measurementSummary?.trim()) {
    parts.push(entry.measurementSummary.trim());
  } else {
    const m = entry.measurements ?? {};
    const spec =
      MCE_SPEC_BY_ID.get(entry.templateId) ??
      MCE_SPEC_BY_ORDER.get(entry.order ?? index + 1);

    if (spec) {
      const seenKeys = new Set<string>();
      spec.fields.forEach((f) => {
        seenKeys.add(f.key);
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
  }

  if (entry.note?.trim()) {
    parts.push(entry.note.trim());
  }

  return parts.join(' · ');
}

export function formatCheckItemsForSheet(entries: PMCheckItemEntry[]): string {
  const passCount = entries.filter((e) => e.result === 'PASS').length;
  const fixCount = entries.filter((e) => e.result === 'FIX').length;
  const naCount = entries.length - passCount - fixCount;

  const lines: string[] = [
    `สรุป: ผ่าน ${passCount} · แก้ไข/เปลี่ยน ${fixCount} · N/A ${naCount}`,
  ];

  entries.forEach((entry, index) => {
    const order = entry.order ?? index + 1;
    const choice =
      entry.selectedChoice?.trim() ||
      (entry.result === 'PASS' ? 'O.K.' : entry.result === 'FIX' ? 'แก้ไข' : 'N/A');

    const statusBadge =
      entry.result === 'PASS'
        ? `[ผ่าน: ${choice}]`
        : entry.result === 'FIX'
        ? `[แก้ไข: ${choice}]`
        : '[N/A]';

    const m = entry.measurements ?? {};
    const spec =
      MCE_SPEC_BY_ID.get(entry.templateId) ?? MCE_SPEC_BY_ORDER.get(order);

    const measParts: string[] = [];
    if (spec) {
      spec.fields.forEach((f) => {
        const val = m[f.key]?.trim();
        if (val) {
          measParts.push(`${f.label}: ${val}${f.unit ? ` ${f.unit}` : ''}`);
        }
      });
    } else {
      Object.entries(m).forEach(([k, v]) => {
        if (v?.trim()) measParts.push(`${k}: ${v.trim()}`);
      });
    }

    const segments = [`${order}. ${entry.itemName} — ${statusBadge}`];
    if (measParts.length > 0) {
      segments.push(measParts.join(' · '));
    }
    if (entry.note?.trim()) {
      segments.push(`หมายเหตุ: ${entry.note.trim()}`);
    }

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
    /^(\d+)\.\s+(.+?)\s+—\s+\[(ผ่าน|แก้ไข|N\/A)(?::\s*([^\]]+))?\](?:\s*\|\s*(.*))?$/;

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
      statusWord === 'ผ่าน' ? 'PASS' : statusWord === 'แก้ไข' ? 'FIX' : 'NA';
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
    entries.push({
      templateId: spec?.templateId ?? `MCE-${String(order).padStart(2, '0')}`,
      order,
      category: spec?.category ?? 'รายการตรวจเช็ก PM',
      itemName,
      result,
      selectedChoice,
      measurements: {},
      measurementSummary,
      note,
    });
  }

  return entries;
}
