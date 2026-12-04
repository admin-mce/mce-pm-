export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizeSheetDateToISO(raw: string | undefined | null): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';

  const ymdMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
  if (ymdMatch) {
    let y = Number.parseInt(ymdMatch[1], 10);
    const m = Number.parseInt(ymdMatch[2], 10);
    const d = Number.parseInt(ymdMatch[3], 10);
    if (y >= 2400) y -= 543;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?:\s.*)?$/);
  if (dmyMatch) {
    const first = Number.parseInt(dmyMatch[1], 10);
    const second = Number.parseInt(dmyMatch[2], 10);
    let y = Number.parseInt(dmyMatch[3], 10);
    if (y < 100) {
      y = y >= 60 ? 2500 + y - 543 : 2000 + y;
    } else if (y >= 2400) {
      y -= 543;
    }
    let day = first;
    let month = second;
    if (second > 12 && first <= 12) {
      month = first;
      day = second;
    }
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${String(y).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  return trimmed;
}

export function addDaysISO(baseDateISO: string, days: number): string {
  const parsed = new Date(`${baseDateISO}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return getTodayISO();
  }
  parsed.setDate(parsed.getDate() + days);
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function diffDaysFromToday(targetDateISO: string): number | null {
  if (!targetDateISO) return null;
  const today = new Date(`${getTodayISO()}T00:00:00`);
  const target = new Date(`${targetDateISO}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const msPerDay = 1000 * 60 * 60 * 24;
  return Math.round((target.getTime() - today.getTime()) / msPerDay);
}

export function formatThaiDate(dateISO: string): string {
  if (!dateISO) return '—';
  const parsed = new Date(`${dateISO}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateISO;
  return parsed.toLocaleDateString('th-TH', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function getDueBadgeState(nextPMDate: string): {
  kind: 'overdue' | 'due_soon' | 'scheduled' | 'unset';
  label: string;
  daysDiff: number | null;
} {
  const diff = diffDaysFromToday(nextPMDate);
  if (diff === null) {
    return { kind: 'unset', label: 'ยังไม่กำหนดวัน PM', daysDiff: null };
  }
  if (diff < 0) {
    return {
      kind: 'overdue',
      label: `เกินกำหนด ${Math.abs(diff)} วัน`,
      daysDiff: diff,
    };
  }
  if (diff === 0) {
    return { kind: 'due_soon', label: 'ครบกำหนดวันนี้', daysDiff: 0 };
  }
  if (diff <= 14) {
    return { kind: 'due_soon', label: `อีก ${diff} วัน`, daysDiff: diff };
  }
  return { kind: 'scheduled', label: `อีก ${diff} วัน`, daysDiff: diff };
}
