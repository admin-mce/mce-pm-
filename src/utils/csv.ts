import { Customer } from '../types/pm';

/**
 * RFC4180-compatible CSV parser supporting quoted commas and Thai UTF-8 text.
 */
export function parseCSV(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, ''); // Strip UTF-8 BOM if present
  const rows: string[][] = [];
  let row: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const char = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (char === '"' && next === '"') {
        current += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        current += char;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
      } else if (char === ',') {
        row.push(current.trim());
        current = '';
      } else if (char === '\r' && next === '\n') {
        row.push(current.trim());
        rows.push(row);
        row = [];
        current = '';
        i++;
      } else if (char === '\n' || char === '\r') {
        row.push(current.trim());
        rows.push(row);
        row = [];
        current = '';
      } else {
        current += char;
      }
    }
  }

  if (current.length > 0 || row.length > 0) {
    row.push(current.trim());
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.length > 0));
}

export function parseCustomersFromCSV(csvText: string): Array<Omit<Customer, 'rowNumber'>> {
  const rows = parseCSV(csvText);
  if (rows.length === 0) return [];

  const header = rows[0].map((h) => h.toLowerCase().trim());
  const hasHeader = header.includes('cusid') || header.includes('cusname');
  const dataRows = hasHeader ? rows.slice(1) : rows;

  const idxCusID = hasHeader ? Math.max(0, header.indexOf('cusid')) : 0;
  const idxCusName = hasHeader ? Math.max(1, header.indexOf('cusname')) : 1;
  const idxAddress = hasHeader ? header.indexOf('address') : 2;
  const idxTel = hasHeader ? header.indexOf('tel') : 3;
  const idxTel2 = hasHeader ? header.indexOf('tel2') : 4;
  const idxFax = hasHeader ? header.indexOf('fax') : 5;

  return dataRows
    .map((cols) => ({
      CusID: (cols[idxCusID] ?? '').trim(),
      CusName: (cols[idxCusName] ?? '').trim(),
      Address: idxAddress >= 0 ? (cols[idxAddress] ?? '').trim() : '',
      Tel: idxTel >= 0 ? (cols[idxTel] ?? '').trim() : '',
      Tel2: idxTel2 >= 0 ? (cols[idxTel2] ?? '').trim() : '',
      FAX: idxFax >= 0 ? (cols[idxFax] ?? '').trim() : '',
    }))
    .filter((c) => c.CusID || c.CusName);
}
