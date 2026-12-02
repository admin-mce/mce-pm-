export const SIGNATURE_VIEWBOX_WIDTH = 420;
export const SIGNATURE_VIEWBOX_HEIGHT = 150;

export interface SignaturePoint {
  x: number;
  y: number;
}

export interface ParsedSignature {
  signerName: string;
  paths: string[];
  legacyImageUrl?: string;
}

function fmtCoord(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function pointsToSvgPath(points: SignaturePoint[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0];
    return `M ${fmtCoord(p.x)} ${fmtCoord(p.y)} L ${fmtCoord(p.x + 0.6)} ${fmtCoord(p.y + 0.6)}`;
  }
  if (points.length === 2) {
    return `M ${fmtCoord(points[0].x)} ${fmtCoord(points[0].y)} L ${fmtCoord(points[1].x)} ${fmtCoord(points[1].y)}`;
  }

  let d = `M ${fmtCoord(points[0].x)} ${fmtCoord(points[0].y)}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const midX = (points[i].x + points[i + 1].x) / 2;
    const midY = (points[i].y + points[i + 1].y) / 2;
    d += ` Q ${fmtCoord(points[i].x)} ${fmtCoord(points[i].y)} ${fmtCoord(midX)} ${fmtCoord(midY)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${fmtCoord(last.x)} ${fmtCoord(last.y)}`;
  return d;
}

export function serializeSignature(signerName: string, paths: string[]): string {
  const cleanName = signerName.trim();
  const cleanPaths = paths.map((p) => p.trim()).filter(Boolean);
  if (cleanPaths.length === 0) {
    return cleanName;
  }
  return JSON.stringify({
    type: 'sig-v1',
    ...(cleanName ? { name: cleanName } : {}),
    paths: cleanPaths,
  });
}

export function parseSignature(raw?: string | null): ParsedSignature {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return { signerName: '', paths: [] };
  }

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        type?: string;
        name?: unknown;
        paths?: unknown;
      };
      if (parsed && parsed.type === 'sig-v1' && Array.isArray(parsed.paths)) {
        return {
          signerName: typeof parsed.name === 'string' ? parsed.name.trim() : '',
          paths: parsed.paths.filter((p): p is string => typeof p === 'string' && p.trim().length > 0),
        };
      }
    } catch {
      // Fallback to plain text
    }
  }

  if (trimmed.startsWith('data:image/')) {
    return { signerName: '', paths: [], legacyImageUrl: trimmed };
  }

  return { signerName: trimmed, paths: [] };
}

export function formatSignatureSummaryText(raw?: string | null): string {
  const parsed = parseSignature(raw);
  const hasDrawn = parsed.paths.length > 0 || Boolean(parsed.legacyImageUrl);
  if (hasDrawn && parsed.signerName) {
    return `มีลายเซ็น (${parsed.signerName})`;
  }
  if (hasDrawn) {
    return 'เซ็นชื่อเรียบร้อยแล้ว';
  }
  if (parsed.signerName) {
    return parsed.signerName;
  }
  return 'ยังไม่ได้เซ็น';
}
