import { JobReport } from '../types/pm';
import { formatThaiDate } from './date';
import {
  downloadPdfFromA4Html,
  printA4HtmlViaIframe,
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

export function buildJobReportPdfFilename(report: Pick<JobReport, 'ReportID'>): string {
  const safeId = (report.ReportID || 'JOB-REPORT').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  const prefix = safeId.toUpperCase().startsWith('MCE') ? '' : 'MCE_';
  return `${prefix}${safeId}.pdf`;
}

function buildMceLogoDataUri(width = 68, height = 38, fontSize = 19.5): string {
  const baselineY = (height / 2 + fontSize * 0.358).toFixed(2);
  const centerX = (width / 2).toFixed(1);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect x="1.25" y="1.25" width="${width - 2.5}" height="${height - 2.5}" rx="4" fill="#ffffff" stroke="#0f172a" stroke-width="2.2"/><text x="${centerX}" y="${baselineY}" fill="#0f172a" font-family="Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="800" letter-spacing="0.5" text-anchor="middle">MCE</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function checkboxMarkup(checked: boolean): string {
  const tick = checked
    ? `<polyline points="4.1,8.3 6.9,11.1 12.1,5.1" fill="none" stroke="#0f172a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
    : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><rect x="1" y="1" width="14" height="14" rx="2" fill="#ffffff" stroke="#0f172a" stroke-width="1.6"/>${tick}</svg>`;
  const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  return `<img src="${uri}" alt="${checked ? 'checked' : 'unchecked'}" width="16" height="16" style="display:inline-block;width:16px;height:16px;vertical-align:middle;margin-right:7px;" />`;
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

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="175" height="46" viewBox="0 0 ${SIGNATURE_VIEWBOX_WIDTH} ${SIGNATURE_VIEWBOX_HEIGHT}">${pathsMarkup}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function buildSignatureMarkup(
  sig: ReturnType<typeof parseSignature>,
  fallbackDisplay: string,
  captionBelowDrawn: string
): string {
  if (sig.paths.length > 0) {
    const svgUri = buildSignatureDataUri(sig.paths);
    const caption = captionBelowDrawn || sig.signerName;
    return `
      <div style="width:175px;height:46px;margin:4px auto 0;border-bottom:1px solid #64748b;text-align:center;">
        <img src="${svgUri}" alt="Signature" width="175" height="46" style="width:175px;height:46px;object-fit:contain;display:inline-block;vertical-align:bottom;" />
      </div>
      ${
        caption
          ? `<div style="margin-top:4px;font-size:10.5px;font-weight:700;color:#0f172a;line-height:1.4;">(${escapeHtml(
              caption
            )})</div>`
          : ''
      }
    `;
  }
  if (sig.legacyImageUrl) {
    return `
      <div style="width:175px;height:46px;margin:4px auto 0;border-bottom:1px solid #64748b;text-align:center;">
        <img src="${escapeHtml(
          sig.legacyImageUrl
        )}" alt="Signature" style="max-width:175px;max-height:44px;object-fit:contain;display:inline-block;vertical-align:bottom;" />
      </div>
      ${
        captionBelowDrawn
          ? `<div style="margin-top:4px;font-size:10.5px;font-weight:700;color:#0f172a;line-height:1.4;">(${escapeHtml(
              captionBelowDrawn
            )})</div>`
          : ''
      }
    `;
  }
  return `<div style="width:175px;margin:28px auto 0;padding-bottom:3px;border-bottom:1px solid #64748b;font-size:10.5px;font-weight:700;color:#0f172a;line-height:1.4;text-align:center;">${escapeHtml(
    fallbackDisplay || '____________________'
  )}</div>`;
}

export function buildJobReportPrintableHtml(
  report: JobReport,
  options?: { forCapture?: boolean }
): string {
  const forCapture = Boolean(options?.forCapture);
  const parsedTechSig = parseSignature(report.TechnicianSignature);
  const parsedCustSig = parseSignature(report.SignatureName);
  const techSigHtml = buildSignatureMarkup(
    parsedTechSig,
    report.Technician || '—',
    report.Technician || ''
  );
  const custSigHtml = buildSignatureMarkup(
    parsedCustSig,
    parsedCustSig.signerName || '____________________',
    parsedCustSig.signerName
  );

  const isEmergency = report.ReportType === 'EMERGENCY';
  const isInContract = report.ContractStatus === 'IN_CONTRACT';

  const statusAfterLabel =
    report.MachineStatusAfter === 'Normal'
      ? 'Normal (ทำงานปกติ)'
      : report.MachineStatusAfter === 'Attention'
      ? 'Attention (ต้องติดตามแก้ไข)'
      : report.MachineStatusAfter === 'Breakdown'
      ? 'Breakdown (หยุดใช้งาน / รอซ่อม)'
      : '';

  return `<!doctype html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${isEmergency ? 'EMERGENCY JOB REPORT' : 'JOB REPORT'} - ${escapeHtml(
    report.ReportID
  )}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;600;700&display=swap" rel="stylesheet" />
  <style>
    @page {
      size: A4 portrait;
      margin: 8mm;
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
      font-size: 11px;
      line-height: 1.48;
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
    .btn {
      border: none;
      background: #1d4ed8;
      color: #ffffff;
      font-weight: 700;
      font-size: 12px;
      padding: 8px 14px;
      border-radius: 6px;
      cursor: pointer;
    }
    .a4-sheet {
      width: 794px;
      min-height: 1080px;
      margin: ${forCapture ? '0' : '0 auto 20px'};
      background: #ffffff;
      ${forCapture ? '' : 'border: 1px solid #cbd5e1; box-shadow: 0 2px 10px rgba(15,23,42,0.06);'}
      padding: 24px 28px 20px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }
    .header-table {
      border-bottom: 2px solid #0f172a;
      margin-bottom: 12px;
    }
    .header-table td {
      padding-bottom: 10px;
      vertical-align: middle;
    }
    .doc-box {
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      border-radius: 5px;
      padding: 6px 10px;
      text-align: right;
      font-size: 10px;
      line-height: 1.45;
    }
    .check-table {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 5px;
      margin-bottom: 12px;
      font-size: 11.5px;
      font-weight: 700;
    }
    .check-table td {
      padding: 7px 12px;
      border-bottom: 1px solid #e2e8f0;
      vertical-align: middle;
    }
    .check-table tr:last-child td {
      border-bottom: none;
    }
    .meta-table {
      border: 1px solid #cbd5e1;
      margin-bottom: 14px;
      font-size: 10.5px;
      line-height: 1.45;
    }
    .meta-table td {
      border: 1px solid #e2e8f0;
      padding: 5.5px 8px;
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
    .section-block {
      margin-bottom: 12px;
    }
    .section-title {
      font-weight: 700;
      font-size: 11.5px;
      color: #0f172a;
      margin-bottom: 5px;
      text-decoration: underline;
    }
    .section-box {
      border: 1px solid #94a3b8;
      border-radius: 5px;
      background: #ffffff;
      padding: 10px 12px;
      min-height: 92px;
      white-space: pre-wrap;
      line-height: 1.65;
      font-size: 11px;
      color: #0f172a;
      word-wrap: break-word;
    }
    .section-box-lg {
      min-height: 185px;
    }
    .footer-table {
      margin-top: 16px;
      border-top: 1px solid #94a3b8;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .footer-table td {
      padding-top: 12px;
      vertical-align: bottom;
      font-size: 10.5px;
      line-height: 1.45;
    }
    .kaeser-badge {
      display: inline-block;
      border: 2px solid #0f172a;
      padding: 6px 12px;
      text-align: center;
      font-weight: 700;
      line-height: 1.15;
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
        min-height: auto !important;
        max-width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        border: none !important;
        box-shadow: none !important;
      }
    }
  </style>
</head>
<body>
  ${
    forCapture
      ? ''
      : `<table class="toolbar"><tr>
          <td style="font-size:12px;color:#475569;">แบบฟอร์ม MCE (ขนาด A4) — <strong>${escapeHtml(report.ReportID)}</strong></td>
          <td style="text-align:right;"><button type="button" class="btn" onclick="window.print()">พิมพ์ A4 / บันทึกเป็น PDF</button></td>
        </tr></table>`
  }

  <div class="a4-sheet">
    <!-- Company Header -->
    <table class="header-table">
      <colgroup>
        <col style="width:78px;" />
        <col />
        <col style="width:165px;" />
      </colgroup>
      <tr>
        <td><img src="${buildMceLogoDataUri(68, 38, 19.5)}" alt="MCE" width="68" height="38" style="display:block;width:68px;height:38px;" /></td>
        <td style="padding-right:10px;">
          <div style="font-size:15.5px;font-weight:700;color:#0f172a;line-height:1.3;">
            บริษัท มาสเตอร์ คอม เอ็นจิเนียริ่ง จำกัด
          </div>
          <div style="font-size:11.5px;font-weight:700;color:#1e293b;line-height:1.3;">
            Master Com Engineering Co., Ltd.
          </div>
          <div style="font-size:9px;color:#475569;line-height:1.4;margin-top:2px;">
            888 ถนนกัลปพฤกษ์ แขวงบางหว้า เขตภาษีเจริญ กรุงเทพฯ 10160 · Tel. (66-2) 455-0121-6 · Fax. (66-2) 455-0127<br/>
            Company email : mascom@mastercom.co.th · Service email : service@mastercom.co.th
          </div>
        </td>
        <td>
          <div class="doc-box">
            <div style="font-weight:700;color:#0f172a;font-size:11px;">${escapeHtml(report.ReportID)}</div>
            <div style="color:#475569;">Date: ${escapeHtml(
              formatThaiDate(report.ServiceDate || report.NotifyDate)
            )}</div>
          </div>
        </td>
      </tr>
    </table>

    <!-- Type & Contract Checkboxes -->
    <table class="check-table">
      <colgroup>
        <col style="width:50%;" />
        <col style="width:50%;" />
      </colgroup>
      <tr>
        <td>${checkboxMarkup(isEmergency)}<span style="vertical-align:middle;">EMERGENCY JOB REPORT</span></td>
        <td>${checkboxMarkup(!isEmergency)}<span style="vertical-align:middle;">JOB REPORT</span></td>
      </tr>
      <tr>
        <td>${checkboxMarkup(!isInContract)}<span style="vertical-align:middle;">นอก CONTRACT</span></td>
        <td>${checkboxMarkup(isInContract)}<span style="vertical-align:middle;">ใน CONTRACT</span></td>
      </tr>
    </table>

    <!-- Customer & Machine Nameplate -->
    <table class="meta-table">
      <colgroup>
        <col style="width:25%;" />
        <col style="width:25%;" />
        <col style="width:25%;" />
        <col style="width:25%;" />
      </colgroup>
      <tr>
        <td colspan="2"><span class="meta-lbl">วันที่รับแจ้ง: </span><span class="meta-val">${escapeHtml(
          formatThaiDate(report.NotifyDate)
        )}</span></td>
        <td colspan="2"><span class="meta-lbl">ชื่อผู้รับแจ้ง: </span><span class="meta-val">${escapeHtml(
          report.ReceiverName || '—'
        )}</span></td>
      </tr>
      <tr>
        <td colspan="2"><span class="meta-lbl">CUSTOMER: </span><span class="meta-val">${escapeHtml(
          report.CustomerName || report.CusID || '—'
        )}</span></td>
        <td><span class="meta-lbl">ATTN: </span><span class="meta-val">${escapeHtml(
          report.ATTN || '—'
        )}</span></td>
        <td><span class="meta-lbl">Tel.: </span><span class="meta-val">${escapeHtml(
          report.Tel || '—'
        )}</span></td>
      </tr>
      <tr>
        <td><span class="meta-lbl">BRAND: </span><span class="meta-val">${escapeHtml(
          report.Brand || '—'
        )}</span></td>
        <td><span class="meta-lbl">MODEL: </span><span class="meta-val">${escapeHtml(
          report.Model || '—'
        )}</span></td>
        <td><span class="meta-lbl">SERIAL: </span><span class="meta-val">${escapeHtml(
          report.SerialNo || '—'
        )}</span></td>
        <td><span class="meta-lbl">PART: </span><span class="meta-val">${escapeHtml(
          report.PartNo || '—'
        )}</span></td>
      </tr>
      <tr>
        <td><span class="meta-lbl">VOLTAGE: </span><span class="meta-val">${escapeHtml(
          report.VoltageV ? `${report.VoltageV} V.` : '—'
        )}</span></td>
        <td><span class="meta-lbl">POWER: </span><span class="meta-val">${escapeHtml(
          report.PowerKW ? `${report.PowerKW} KW.` : '—'
        )}</span></td>
        <td><span class="meta-lbl">Pressure: </span><span class="meta-val">${escapeHtml(
          report.PressureBar ? `${report.PressureBar} bar.` : '—'
        )}</span></td>
        <td>
          <span class="meta-lbl">Total: </span><span class="meta-val">${escapeHtml(
            report.TotalHrs ? `${report.TotalHrs} Hrs.` : '—'
          )}</span>
          <span class="meta-lbl" style="margin-left:6px;">Load: </span><span class="meta-val">${escapeHtml(
            report.LoadHrs ? `${report.LoadHrs} Hrs.` : '—'
          )}</span>
        </td>
      </tr>
      ${
        report.MachineID || statusAfterLabel
          ? `<tr>
              <td colspan="2"><span class="meta-lbl">รหัสเครื่องในทะเบียน: </span><span class="meta-val">${escapeHtml(
                report.MachineID || '—'
              )}</span></td>
              <td colspan="2"><span class="meta-lbl">สถานะเครื่องหลังปิดงาน: </span><span class="meta-val">${escapeHtml(
                statusAfterLabel || '—'
              )}</span></td>
            </tr>`
          : ''
      }
    </table>

    <!-- Problem / Root Cause / Action Taken -->
    <div class="section-block">
      <div class="section-title">ปัญหาเครื่องเสียที่รับแจ้ง</div>
      <div class="section-box">${escapeHtml(report.ReportedProblem || '—')}</div>
    </div>

    <div class="section-block">
      <div class="section-title">สาเหตุ / การวิเคราะห์เบื้องต้น</div>
      <div class="section-box">${escapeHtml(report.RootCause || '—')}</div>
    </div>

    <div class="section-block">
      <div class="section-title">การดำเนินการ / แก้ไข</div>
      <div class="section-box section-box-lg">${escapeHtml(report.ActionTaken || '—')}</div>
    </div>

    <!-- Signatures & Kaeser Footer -->
    <table class="footer-table">
      <colgroup>
        <col style="width:36%;" />
        <col style="width:36%;" />
        <col style="width:28%;" />
      </colgroup>
      <tr>
        <td style="text-align:center;">
          <div style="color:#64748b;font-size:10px;">Technician Signature</div>
          ${techSigHtml}
          <div style="font-size:9.5px;color:#64748b;margin-top:2px;">Date: ${escapeHtml(
            formatThaiDate(report.ServiceDate || report.NotifyDate)
          )}</div>
        </td>
        <td style="text-align:center;">
          <div style="color:#64748b;font-size:10px;">Customer Signature</div>
          ${custSigHtml}
          <div style="font-size:9.5px;color:#64748b;margin-top:2px;">Date: ${escapeHtml(
            formatThaiDate(report.ServiceDate || report.NotifyDate)
          )}</div>
        </td>
        <td style="text-align:right;vertical-align:bottom;">
          <div class="kaeser-badge">
            <div style="font-size:16px;color:#0f172a;">KAESER</div>
            <div style="font-size:9px;color:#334155;">KOMPRESSOREN</div>
          </div>
        </td>
      </tr>
    </table>
  </div>
</body>
</html>`;
}

export async function downloadJobReportPdf(report: JobReport): Promise<string> {
  const html = buildJobReportPrintableHtml(report, { forCapture: true });
  return downloadPdfFromA4Html(html, buildJobReportPdfFilename(report));
}

export async function printJobReportViaIframe(
  report: JobReport,
  options?: { allowDownloadFallback?: boolean }
): Promise<{ printed: boolean; fallbackPdfFilename?: string }> {
  const html = buildJobReportPrintableHtml(report, { forCapture: true });
  return printA4HtmlViaIframe(html, html, buildJobReportPdfFilename(report), options);
}

export function downloadJobReportPrintableHtml(report: JobReport): string {
  const html = buildJobReportPrintableHtml(report);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const safeId = (report.ReportID || 'JOB-REPORT').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `MCE_${safeId}.html`;
  triggerBlobDownload(blob, filename);
  return filename;
}
