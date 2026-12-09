import { Customer, Machine, PMCheckItemEntry, PMLog } from '../types/pm';
import { formatMeasurementsText } from './checkItemsFormat';
import { formatThaiDate } from './date';
import {
  downloadPdfFromA4Html,
  printA4HtmlViaIframe,
  renderA4HtmlToPdfFile,
  triggerBlobDownload,
} from './pdfExport';
import {
  parseSignature,
  SIGNATURE_VIEWBOX_HEIGHT,
  SIGNATURE_VIEWBOX_WIDTH,
} from './signature';

function escapeHtml(value: string | undefined | null): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getOverallResultLabel(result: PMLog['OverallResult']): {
  label: string;
  color: string;
  bg: string;
  border: string;
} {
  if (result === 'FIX_REQUIRED') {
    return {
      label: 'ต้องติดตาม / แก้ไขเพิ่มเติม',
      color: '#b45309',
      bg: '#fffbeb',
      border: '#fcd34d',
    };
  }
  if (result === 'STOP_USE') {
    return {
      label: 'ไม่ผ่าน — ระงับใช้งาน',
      color: '#b91c1c',
      bg: '#fef2f2',
      border: '#fca5a5',
    };
  }
  return {
    label: 'ผ่านเกณฑ์ปกติ (พร้อมใช้งาน)',
    color: '#047857',
    bg: '#ecfdf5',
    border: '#6ee7b7',
  };
}

export function buildPdfFilename(log: Pick<PMLog, 'LogID' | 'MachineID'>): string {
  const raw = (log.LogID || log.MachineID || 'PM-REPORT').trim();
  const safe = raw.replace(/[^a-zA-Z0-9_-]/g, '_');
  const prefix = safe.toUpperCase().startsWith('MCE') ? '' : 'MCE-';
  return `${prefix}${safe}.pdf`;
}

function buildMceLogoDataUri(width = 58, height = 34, fontSize = 16.5): string {
  const baselineY = (height / 2 + fontSize * 0.358).toFixed(2);
  const centerX = (width / 2).toFixed(1);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect x="1.25" y="1.25" width="${width - 2.5}" height="${height - 2.5}" rx="4" fill="#ffffff" stroke="#0f172a" stroke-width="2.2"/><text x="${centerX}" y="${baselineY}" fill="#0f172a" font-family="Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="800" letter-spacing="0.4" text-anchor="middle">MCE</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function buildSignatureDataUri(paths: string[]): string {
  const pathsMarkup = paths
    .map(
      (d) =>
        `<path d="${escapeHtml(
          d
        )}" fill="none" stroke="#0f172a" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />`
    )
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="165" height="44" viewBox="0 0 ${SIGNATURE_VIEWBOX_WIDTH} ${SIGNATURE_VIEWBOX_HEIGHT}">${pathsMarkup}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function buildSignatureMarkup(
  sig: ReturnType<typeof parseSignature>,
  fallbackDisplay: string,
  alwaysShowDisplayBelowDrawn: string
): string {
  if (sig.paths.length > 0) {
    const svgUri = buildSignatureDataUri(sig.paths);
    const caption = alwaysShowDisplayBelowDrawn || sig.signerName;
    return `
      <div style="width:165px;height:44px;margin:4px auto 0;border-bottom:1px solid #94a3b8;text-align:center;">
        <img src="${svgUri}" alt="Signature" width="165" height="44" style="width:165px;height:44px;object-fit:contain;display:inline-block;vertical-align:bottom;" />
      </div>
      ${
        caption
          ? `<div style="margin-top:4px;font-size:10px;font-weight:700;color:#0f172a;line-height:1.4;">(${escapeHtml(
              caption
            )})</div>`
          : ''
      }
    `;
  }
  if (sig.legacyImageUrl) {
    return `
      <div style="width:165px;height:44px;margin:4px auto 0;border-bottom:1px solid #94a3b8;text-align:center;">
        <img src="${escapeHtml(
          sig.legacyImageUrl
        )}" alt="Signature" style="max-width:165px;max-height:42px;object-fit:contain;display:inline-block;vertical-align:bottom;" />
      </div>
      ${
        alwaysShowDisplayBelowDrawn
          ? `<div style="margin-top:4px;font-size:10px;font-weight:700;color:#0f172a;line-height:1.4;">(${escapeHtml(
              alwaysShowDisplayBelowDrawn
            )})</div>`
          : ''
      }
    `;
  }
  return `<div style="width:165px;margin:26px auto 0;padding-bottom:3px;border-bottom:1px solid #94a3b8;font-size:10px;font-weight:700;color:#0f172a;line-height:1.4;text-align:center;">${escapeHtml(
    fallbackDisplay || ' '
  )}</div>`;
}

export function buildMCEPrintableHtml(
  log: PMLog,
  machine: Machine | undefined,
  customer: Customer | undefined,
  items: PMCheckItemEntry[],
  options?: { forCapture?: boolean }
): string {
  const forCapture = Boolean(options?.forCapture);
  const parsedSig = parseSignature(log.SignatureName);
  const parsedTechSig = parseSignature(log.TechnicianSignature);
  const overall = getOverallResultLabel(log.OverallResult);

  const passCount = items.filter((e) => e.result === 'PASS').length;
  const fixCount = items.filter((e) => e.result === 'FIX').length;
  const naCount = items.filter((e) => e.result === 'NA').length;

  const rowsHtml = items
    .map((item, idx) => {
      const detailText = formatMeasurementsText(item, idx) || '—';
      let statusHtml = '<span style="color:#64748b;">บันทึกค่า</span>';
      let rowBg = idx % 2 === 1 ? '#f8fafc' : '#ffffff';

      if (item.result === 'PASS') {
        statusHtml = `<span style="color:#047857;font-weight:700;">${escapeHtml(
          item.selectedChoice || 'O.K.'
        )}</span>`;
      } else if (item.result === 'FIX') {
        statusHtml = `<span style="color:#b45309;font-weight:700;">${escapeHtml(
          item.selectedChoice || 'แก้ไข'
        )}</span>`;
        rowBg = '#fffbeb';
      } else if (item.result === 'NA') {
        statusHtml = '<span style="color:#94a3b8;">N/A</span>';
      }

      const detailColor = detailText === '—' ? '#94a3b8' : '#1e293b';

      return `
        <tr style="background:${rowBg};">
          <td class="c-num">${escapeHtml(String(item.order ?? idx + 1))}</td>
          <td class="c-item">${escapeHtml(item.itemName)}</td>
          <td class="c-status">${statusHtml}</td>
          <td class="c-detail" style="color:${detailColor};">${escapeHtml(detailText)}</td>
        </tr>
      `;
    })
    .join('');

  const techSignatureHtml = buildSignatureMarkup(
    parsedTechSig,
    log.Technician || '—',
    log.Technician || ''
  );
  const signatureHtml = buildSignatureMarkup(
    parsedSig,
    parsedSig.signerName || '____________________',
    parsedSig.signerName
  );

  const customerLabel = customer
    ? `${customer.CusID ? `${customer.CusID} · ` : ''}${customer.CusName}`
    : log.CusID || '—';

  return `<!doctype html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ใบรายงานผลตรวจเช็ก PM - ${escapeHtml(log.LogID)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;600;700&display=swap" rel="stylesheet" />
  <style>
    @page {
      size: A4 portrait;
      margin: 6mm;
    }
    * {
      box-sizing: border-box;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: ${forCapture ? '#ffffff' : '#f1f5f9'};
      color: #0f172a;
      font-family: "IBM Plex Sans Thai", "Tahoma", "Sarabun", sans-serif;
      font-variant-numeric: tabular-nums;
      font-size: 10px;
      line-height: 1.42;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .toolbar {
      width: 794px;
      margin: 12px auto 10px;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 10px 14px;
    }
    .btn-print {
      background: #1d4ed8;
      color: #ffffff;
      border: none;
      border-radius: 6px;
      padding: 8px 14px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
    }
    .a4-sheet {
      width: 794px;
      margin: ${forCapture ? '0' : '0 auto 20px'};
      background: #ffffff;
      ${forCapture ? '' : 'border: 1px solid #cbd5e1; box-shadow: 0 2px 10px rgba(15,23,42,0.06);'}
      padding: 18px 24px 16px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }
    .header-table {
      border-bottom: 2px solid #0f172a;
      margin-bottom: 8px;
    }
    .header-table td {
      padding: 0 0 8px 0;
      vertical-align: middle;
    }
    .doc-box {
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      border-radius: 5px;
      padding: 5px 10px;
      text-align: right;
      font-size: 9.5px;
      line-height: 1.4;
    }
    .meta-table {
      border: 1px solid #cbd5e1;
      margin-bottom: 8px;
      font-size: 9.8px;
      line-height: 1.4;
    }
    .meta-table td {
      border: 1px solid #e2e8f0;
      padding: 4px 7px;
      background: #ffffff;
      vertical-align: top;
      word-wrap: break-word;
    }
    .meta-lbl {
      color: #64748b;
      font-weight: 600;
    }
    .meta-val {
      color: #0f172a;
      font-weight: 700;
    }
    .checklist-table {
      border: 1px solid #94a3b8;
      margin-bottom: 8px;
      font-size: 9.5px;
      line-height: 1.4;
    }
    .checklist-table th {
      background: #e2e8f0;
      color: #1e293b;
      font-weight: 700;
      padding: 4.5px 6px;
      border-bottom: 1px solid #94a3b8;
      border-right: 1px solid #cbd5e1;
      text-align: left;
      vertical-align: top;
    }
    .checklist-table th:last-child {
      border-right: none;
    }
    .checklist-table td {
      padding: 3px 6px;
      border-bottom: 1px solid #e2e8f0;
      border-right: 1px solid #e2e8f0;
      vertical-align: top;
      word-wrap: break-word;
    }
    .checklist-table td:last-child {
      border-right: none;
    }
    .checklist-table tr:last-child td {
      border-bottom: none;
    }
    .c-num {
      text-align: center !important;
      color: #475569;
      font-weight: 600;
    }
    .c-item {
      color: #0f172a;
      font-weight: 600;
    }
    .c-status {
      text-align: center !important;
      white-space: nowrap;
    }
    .c-detail {
      color: #334155;
      font-weight: 400;
    }
    .notes-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 8px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .notes-box-cell {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      padding: 7px 10px;
      vertical-align: top;
      font-size: 9.8px;
      line-height: 1.44;
      word-wrap: break-word;
    }
    .footer-table {
      border-top: 1px solid #94a3b8;
      margin-top: 4px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .footer-table td {
      padding-top: 8px;
      vertical-align: bottom;
      font-size: 9.5px;
      line-height: 1.42;
    }
    @media print {
      html, body {
        background: #ffffff !important;
        padding: 0 !important;
        margin: 0 !important;
      }
      .toolbar {
        display: none !important;
      }
      .a4-sheet {
        width: 100% !important;
        max-width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        border: none !important;
        box-shadow: none !important;
      }
      tr {
        break-inside: avoid;
        page-break-inside: avoid;
      }
    }
  </style>
</head>
<body>
  ${
    forCapture
      ? ''
      : `<table class="toolbar"><tr>
          <td style="font-size:12px;color:#475569;">ใบรายงานผลตรวจเช็ก PM (ขนาด A4) · <strong>${escapeHtml(log.LogID)}</strong></td>
          <td style="text-align:right;"><button class="btn-print" onclick="window.print()">พิมพ์ A4 / บันทึกเป็น PDF</button></td>
        </tr></table>`
  }

  <div class="a4-sheet">
    <!-- Company Header -->
    <table class="header-table">
      <colgroup>
        <col style="width:68px;" />
        <col />
        <col style="width:175px;" />
      </colgroup>
      <tr>
        <td style="vertical-align:middle;">
          <img src="${buildMceLogoDataUri(58, 34, 16.5)}" alt="MCE" width="58" height="34" style="display:block;width:58px;height:34px;" />
        </td>
        <td style="vertical-align:middle;padding-right:10px;">
          <div style="font-size:14px;font-weight:700;color:#0f172a;line-height:1.3;">
            บริษัท มาสเตอร์ คอม เอ็นจิเนียริ่ง จำกัด
          </div>
          <div style="font-size:10px;font-weight:600;color:#334155;line-height:1.35;">
            MASTER COM ENGINEERING CO., LTD. — Preventive Maintenance Service Report
          </div>
          <div style="font-size:8.8px;color:#64748b;line-height:1.35;">
            888 ถนนกัลปพฤกษ์ แขวงบางหว้า เขตภาษีเจริญ กรุงเทพฯ 10160 · Tel. (66-2) 455-0121-6 · Fax. (66-2) 455-0127
          </div>
        </td>
        <td style="vertical-align:middle;">
          <div class="doc-box">
            <div style="font-weight:700;color:#0f172a;font-size:10.5px;">${escapeHtml(log.LogID)}</div>
            <div style="color:#475569;">DATE: ${escapeHtml(formatThaiDate(log.PMDate))}</div>
            <div style="color:#475569;">${escapeHtml(log.PMType || 'PM ตามรอบปกติ')}</div>
          </div>
        </td>
      </tr>
    </table>

    <!-- Customer & Machine Nameplate -->
    <table class="meta-table">
      <colgroup>
        <col style="width:26%;" />
        <col style="width:24%;" />
        <col style="width:25%;" />
        <col style="width:25%;" />
      </colgroup>
      <tr>
        <td colspan="2"><span class="meta-lbl">CUSTOMER: </span><span class="meta-val">${escapeHtml(customerLabel)}</span></td>
        <td><span class="meta-lbl">ATTN: </span><span class="meta-val">${escapeHtml(log.ATTN || '—')}</span></td>
        <td><span class="meta-lbl">TERM: </span><span class="meta-val">${escapeHtml(log.Term || '—')}</span></td>
      </tr>
      <tr>
        <td><span class="meta-lbl">BRAND: </span><span class="meta-val">${escapeHtml(machine?.Brand || '—')}</span></td>
        <td><span class="meta-lbl">MODEL: </span><span class="meta-val">${escapeHtml(
          machine?.Model || machine?.MachineName || log.MachineID
        )}</span></td>
        <td><span class="meta-lbl">SERIAL No.: </span><span class="meta-val">${escapeHtml(
          machine?.SerialNo || '—'
        )}</span></td>
        <td><span class="meta-lbl">PART No.: </span><span class="meta-val">${escapeHtml(
          machine?.PartNo || '—'
        )}</span></td>
      </tr>
      <tr>
        <td><span class="meta-lbl">POWER: </span><span class="meta-val">${escapeHtml(
          machine?.PowerKW ? `${machine.PowerKW} KW.` : '—'
        )}</span></td>
        <td><span class="meta-lbl">VOLTAGE: </span><span class="meta-val">${escapeHtml(
          machine?.VoltageV ? `${machine.VoltageV} V.` : '—'
        )}</span></td>
        <td><span class="meta-lbl">PRESSURE: </span><span class="meta-val">${escapeHtml(
          machine?.PressureBar ? `${machine.PressureBar} BAR.` : '—'
        )}</span></td>
        <td><span class="meta-lbl">NEXT PM: </span><span class="meta-val" style="color:#1d4ed8;">${escapeHtml(
          formatThaiDate(log.NextPMDate)
        )}</span></td>
      </tr>
      <tr>
        <td><span class="meta-lbl">TOTAL Hrs.: </span><span class="meta-val">${escapeHtml(
          log.TotalHrs || log.MeterReading || '—'
        )}</span></td>
        <td><span class="meta-lbl">LOAD Hrs.: </span><span class="meta-val">${escapeHtml(
          log.LoadHrs || '—'
        )}</span></td>
        <td colspan="2"><span class="meta-lbl">TECHNICIAN: </span><span class="meta-val">${escapeHtml(
          log.Technician || '—'
        )}</span></td>
      </tr>
    </table>

    <!-- 32-Item Checklist -->
    <table class="checklist-table">
      <colgroup>
        <col style="width:30px;" />
        <col style="width:262px;" />
        <col style="width:96px;" />
        <col />
      </colgroup>
      <thead>
        <tr>
          <th style="text-align:center;">#</th>
          <th>รายการตรวจเช็ก (Checklist Item)</th>
          <th style="text-align:center;">สถานะ</th>
          <th>ค่าที่วัดได้ / หมายเหตุ</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <!-- Recommend & Overall Summary -->
    <table class="notes-table">
      <colgroup>
        <col style="width:49%;" />
        <col style="width:2%;" />
        <col style="width:49%;" />
      </colgroup>
      <tr>
        <td class="notes-box-cell">
          <div style="font-size:9.8px;font-weight:700;color:#1e293b;margin-bottom:3px;">
            RECOMMEND (คำแนะนำ / ข้อเสนอแนะหน้างาน)
          </div>
          <div style="white-space:pre-wrap;color:#0f172a;">${escapeHtml(log.Findings || '—')}</div>
        </td>
        <td style="border:none;background:transparent;padding:0;"></td>
        <td class="notes-box-cell">
          <div style="margin-bottom:4px;">
            <span style="font-size:9.8px;font-weight:700;color:#1e293b;">สรุปผล &amp; การดำเนินการ</span>
            <span style="font-size:8.8px;color:#64748b;margin-left:6px;">(ปกติ ${passCount} · แก้ไข ${fixCount} · N/A ${naCount})</span>
          </div>
          <div style="display:block;width:100%;padding:6px 10px 5px;border-radius:4px;font-size:9.8px;font-weight:700;line-height:1.25;text-align:center;color:${overall.color};background:${overall.bg};border:1px solid ${overall.border};margin-bottom:5px;">
            ${escapeHtml(overall.label)}
          </div>
          <div style="white-space:pre-wrap;color:#334155;">${escapeHtml(
            log.ActionTaken || 'ตรวจเช็กตามรอบมาตรฐาน MCE'
          )}</div>
        </td>
      </tr>
    </table>

    <!-- Footer & Signatures -->
    <table class="footer-table">
      <colgroup>
        <col style="width:34%;" />
        <col style="width:33%;" />
        <col style="width:33%;" />
      </colgroup>
      <tr>
        <td style="vertical-align:top;">
          <div style="font-weight:700;color:#1e293b;">CUSTOMER SERVICE DEPARTMENT</div>
          <div style="margin-top:3px;color:#334155;">Tel : 0-2455-0121-6 Ext : 201-205</div>
          <div style="color:#334155;">Fax : 0-2455-0127</div>
          <div style="font-size:8.8px;color:#64748b;margin-top:2px;">service@mastercom.co.th</div>
        </td>
        <td style="text-align:center;">
          <div style="color:#64748b;font-size:9.2px;">Technician Signature</div>
          ${techSignatureHtml}
          <div style="font-size:8.8px;color:#64748b;margin-top:2px;">Date: ${escapeHtml(
            formatThaiDate(log.PMDate)
          )}</div>
        </td>
        <td style="text-align:center;">
          <div style="color:#64748b;font-size:9.2px;">Customer Signature</div>
          ${signatureHtml}
          <div style="font-size:8.8px;color:#64748b;margin-top:2px;">Date: ${escapeHtml(
            formatThaiDate(log.PMDate)
          )}</div>
        </td>
      </tr>
    </table>
  </div>
</body>
</html>`;
}

export async function generateMCEPdfFile(
  log: PMLog,
  machine: Machine | undefined,
  customer: Customer | undefined,
  items: PMCheckItemEntry[]
): Promise<{ blob: Blob; file: File; filename: string }> {
  const html = buildMCEPrintableHtml(log, machine, customer, items, { forCapture: true });
  return renderA4HtmlToPdfFile(html, buildPdfFilename(log));
}

export async function downloadMCEPdf(
  log: PMLog,
  machine: Machine | undefined,
  customer: Customer | undefined,
  items: PMCheckItemEntry[]
): Promise<string> {
  const html = buildMCEPrintableHtml(log, machine, customer, items, { forCapture: true });
  return downloadPdfFromA4Html(html, buildPdfFilename(log));
}

export async function printMCEViaIframe(
  log: PMLog,
  machine: Machine | undefined,
  customer: Customer | undefined,
  items: PMCheckItemEntry[],
  options?: { allowDownloadFallback?: boolean }
): Promise<{ printed: boolean; fallbackPdfFilename?: string }> {
  const captureHtml = buildMCEPrintableHtml(log, machine, customer, items, { forCapture: true });
  return printA4HtmlViaIframe(captureHtml, captureHtml, buildPdfFilename(log), options);
}

export function downloadMCEPrintableHtml(
  log: PMLog,
  machine: Machine | undefined,
  customer: Customer | undefined,
  items: PMCheckItemEntry[]
): string {
  const html = buildMCEPrintableHtml(log, machine, customer, items);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const filename = `MCE-PM-${log.LogID || 'report'}.html`;
  triggerBlobDownload(blob, filename);
  return filename;
}
