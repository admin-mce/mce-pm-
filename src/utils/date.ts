export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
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
