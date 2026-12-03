import { JobReport } from '../types/pm';
import { formatThaiDate } from './date';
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

function checkboxMarkup(checked: boolean): string {
  return checked
    ? `<span style="display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border:1.5px solid #0f172a;font-size:12px;font-weight:700;line-height:1;background:#ffffff;color:#0f172a;">✓</span>`
    : `<span style="display:inline-block;width:16px;height:16px;border:1.5px solid #0f172a;background:#ffffff;"></span>`;
}

function buildSignatureMarkup(
  sig: ReturnType<typeof parseSignature>,
  fallbackDisplay: string,
  captionBelowDrawn: string
): string {
  if (sig.paths.length > 0) {
    const pathsMarkup = sig.paths
      .map(
        (d) =>
          `<path d="${escapeHtml(
            d
          )}" fill="none" stroke="#0f172a" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />`
      )
      .join('');
    const caption = captionBelowDrawn || sig.signerName;
    return `
      <div style="width:190px;height:52px;border-bottom:1px solid #475569;display:inline-flex;align-items:flex-end;vertical-align:bottom;">
        <svg viewBox="0 0 ${SIGNATURE_VIEWBOX_WIDTH} ${SIGNATURE_VIEWBOX_HEIGHT}" style="width:100%;height:100%;">
          ${pathsMarkup}
        </svg>
      </div>
      ${
        caption
          ? `<div style="margin-top:2px;font-size:11px;font-weight:600;color:#0f172a;">(${escapeHtml(
              caption
            )})</div>`
          : ''
      }
    `;
  }
  if (sig.legacyImageUrl) {
    return `
      <div style="display:inline-block;border-bottom:1px solid #475569;">
        <img src="${escapeHtml(sig.legacyImageUrl)}" alt="Signature" style="max-height:52px;" />
      </div>
      ${
        captionBelowDrawn
          ? `<div style="margin-top:2px;font-size:11px;font-weight:600;color:#0f172a;">(${escapeHtml(
              captionBelowDrawn
            )})</div>`
          : ''
      }
    `;
  }
  return `<span style="display:inline-block;min-width:190px;border-bottom:1px solid #475569;padding-bottom:2px;font-weight:600;color:#0f172a;">${escapeHtml(
    fallbackDisplay || ' '
  )}</span>`;
}

export function buildJobReportPrintableHtml(report: JobReport): string {
  const parsedTechSig = parseSignature(report.TechnicianSignature);
  const parsedCustSig = parseSignature(report.SignatureName);
  const techSigHtml = buildSignatureMarkup(
    parsedTechSig,
    report.Technician || '',
    report.Technician || ''
  );
  const custSigHtml = buildSignatureMarkup(
    parsedCustSig,
    parsedCustSig.signerName || '',
    parsedCustSig.signerName
  );

  const isEmergency = report.ReportType === 'EMERGENCY';
  const isInContract = report.ContractStatus === 'IN_CONTRACT';

  return `<!doctype html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${isEmergency ? 'EMERGENCY JOB REPORT' : 'JOB REPORT'} - ${escapeHtml(
    report.ReportID
  )}</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 20px;
      font-family: "IBM Plex Sans Thai", "Tahoma", "Sarabun", system-ui, sans-serif;
      font-size: 12px;
      color: #0f172a;
      background: #f8fafc;
    }
    .toolbar {
      max-width: 820px;
      margin: 0 auto 14px auto;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 10px 14px;
    }
    .btn {
      border: 1px solid #1d4ed8;
      background: #1d4ed8;
      color: #ffffff;
      font-weight: 600;
      font-size: 12px;
      padding: 8px 14px;
      border-radius: 8px;
      cursor: pointer;
    }
    .sheet {
      max-width: 820px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 22px 26px;
    }
    .header {
      display: flex;
      align-items: flex-start;
      gap: 14px;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 8px;
      margin-bottom: 10px;
    }
    .logo-box {
      font-size: 30px;
      font-weight: 900;
      letter-spacing: -1.5px;
      line-height: 1;
      color: #334155;
      border: 2px solid #334155;
      padding: 4px 8px;
      border-radius: 4px;
      flex-shrink: 0;
    }
    .company-info {
      flex: 1;
      text-align: center;
    }
    .company-th {
      font-size: 16px;
      font-weight: 700;
      color: #0f172a;
    }
    .company-en {
      font-size: 14px;
      font-weight: 700;
      color: #0f172a;
      margin-bottom: 4px;
    }
    .company-sub {
      font-size: 10px;
      color: #334155;
      line-height: 1.45;
    }
    .check-row {
      display: flex;
      align-items: center;
      gap: 28px;
      padding: 6px 0;
      font-size: 12px;
      font-weight: 600;
    }
    .check-item {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }
    .field-grid {
      margin-top: 8px;
      display: grid;
      gap: 7px;
      font-size: 12px;
    }
    .line-row {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: baseline;
    }
    .field-cell {
      display: flex;
      align-items: baseline;
      gap: 6px;
      flex: 1;
      min-width: 120px;
    }
    .field-label {
      font-weight: 700;
      white-space: nowrap;
      color: #0f172a;
    }
    .field-val {
      flex: 1;
      border-bottom: 1px solid #64748b;
      padding: 1px 4px;
      min-height: 18px;
      font-weight: 500;
    }
    .section-block {
      margin-top: 12px;
    }
    .section-title {
      font-weight: 700;
      font-size: 12px;
      margin-bottom: 4px;
      text-decoration: underline;
    }
    .section-box {
      border: 1px solid #94a3b8;
      border-radius: 4px;
      padding: 8px 10px;
      min-height: 62px;
      white-space: pre-wrap;
      line-height: 1.65;
      background: repeating-linear-gradient(
        to bottom,
        transparent,
        transparent 21px,
        #e2e8f0 22px
      );
    }
    .section-box-lg {
      min-height: 132px;
    }
    .footer-sign {
      margin-top: 20px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
      padding-top: 10px;
    }
    .kaeser-badge {
      border: 2px solid #0f172a;
      padding: 5px 10px;
      text-align: center;
      font-weight: 800;
      letter-spacing: 0.5px;
      line-height: 1.1;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .toolbar { display: none !important; }
      .sheet { border: none; padding: 0; max-width: 100%; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <span style="font-size:12px;color:#475569;">
      แบบฟอร์ม MCE — <strong>${escapeHtml(report.ReportID)}</strong>
    </span>
    <button type="button" class="btn" onclick="window.print()">พิมพ์ / บันทึกเป็น PDF</button>
  </div>

  <div class="sheet">
    <div class="header">
      <div class="logo-box">MCE</div>
      <div class="company-info">
        <div class="company-th">บริษัท มาสเตอร์ คอม เอ็นจิเนียริ่ง จำกัด</div>
        <div class="company-en">Master Com Engineering Co., Ltd.</div>
        <div class="company-sub">
          888 ถนนกัลปพฤกษ์ แขวงบางหว้า เขตภาษีเจริญ 10160 · 888 Kallapaphruek Rd., Bang Wa, Phasi Charoen, Bangkok 10160<br/>
          Tel. (66-2) 455-0121-6 Fax. (66-2) 455-0127 · Company email : mascom@mastercom.co.th · Service email : service@mastercom.co.th
        </div>
      </div>
      <div style="font-size:10px;font-family:monospace;color:#475569;text-align:right;">
        <div>${escapeHtml(report.ReportID)}</div>
      </div>
    </div>

    <div class="check-row" style="justify-content:center;gap:60px;">
      <div class="check-item">${checkboxMarkup(isEmergency)} <span>EMERGENCY JOB REPORT</span></div>
      <div class="check-item">${checkboxMarkup(!isEmergency)} <span>JOB REPORT</span></div>
    </div>

    <div class="check-row">
      <div class="check-item">${checkboxMarkup(!isInContract)} <span>นอก CONTRACT</span></div>
      <div class="check-item">${checkboxMarkup(isInContract)} <span>ใน CONTRACT</span></div>
    </div>

    <div class="field-grid">
      <div class="line-row">
        <div class="field-cell">
          <span class="field-label">วันที่รับแจ้ง</span>
          <span class="field-val">${escapeHtml(formatThaiDate(report.NotifyDate))}</span>
        </div>
        <div class="field-cell">
          <span class="field-label">ชื่อผู้รับแจ้ง</span>
          <span class="field-val">${escapeHtml(report.ReceiverName || '—')}</span>
        </div>
      </div>

      <div class="line-row">
        <div class="field-cell" style="flex:1.6;">
          <span class="field-label">CUSTOMER</span>
          <span class="field-val">${escapeHtml(
            report.CustomerName || report.CusID || '—'
          )}</span>
        </div>
        <div class="field-cell">
          <span class="field-label">ATTN</span>
          <span class="field-val">${escapeHtml(report.ATTN || '—')}</span>
        </div>
        <div class="field-cell">
          <span class="field-label">Tel.</span>
          <span class="field-val">${escapeHtml(report.Tel || '—')}</span>
        </div>
      </div>

      <div class="line-row">
        <div class="field-cell">
          <span class="field-label">BRAND</span>
          <span class="field-val">${escapeHtml(report.Brand || '—')}</span>
        </div>
        <div class="field-cell">
          <span class="field-label">MODEL</span>
          <span class="field-val">${escapeHtml(report.Model || '—')}</span>
        </div>
        <div class="field-cell">
          <span class="field-label">SERIAL</span>
          <span class="field-val" style="font-family:monospace;">${escapeHtml(
            report.SerialNo || '—'
          )}</span>
        </div>
        <div class="field-cell">
          <span class="field-label">PART</span>
          <span class="field-val" style="font-family:monospace;">${escapeHtml(
            report.PartNo || '—'
          )}</span>
        </div>
      </div>

      <div class="line-row">
        <div class="field-cell">
          <span class="field-label">VOLTAGE</span>
          <span class="field-val" style="font-family:monospace;">${escapeHtml(
            report.VoltageV || '—'
          )}</span>
          <span>V.</span>
        </div>
        <div class="field-cell">
          <span class="field-label">POWER</span>
          <span class="field-val" style="font-family:monospace;">${escapeHtml(
            report.PowerKW || '—'
          )}</span>
          <span>KW.</span>
        </div>
        <div class="field-cell">
          <span class="field-label">Pressure</span>
          <span class="field-val" style="font-family:monospace;">${escapeHtml(
            report.PressureBar || '—'
          )}</span>
          <span>bar.</span>
        </div>
        <div class="field-cell">
          <span class="field-label">Total Hrs.</span>
          <span class="field-val" style="font-family:monospace;">${escapeHtml(
            report.TotalHrs || '—'
          )}</span>
          <span>Hrs.</span>
        </div>
        <div class="field-cell">
          <span class="field-label">Load Hrs.</span>
          <span class="field-val" style="font-family:monospace;">${escapeHtml(
            report.LoadHrs || '—'
          )}</span>
          <span>Hrs.</span>
        </div>
      </div>
    </div>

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

    <div class="footer-sign">
      <div style="space-y:10px;line-height:1.8;">
        <div>
          <span style="font-weight:700;">Technician Signature : </span>
          ${techSigHtml}
        </div>
        <div style="margin-top:10px;">
          <span style="font-weight:700;">Customer Signature : </span>
          ${custSigHtml}
        </div>
        <div style="margin-top:8px;">
          <span style="font-weight:700;">Date : </span>
          <span style="display:inline-block;min-width:140px;border-bottom:1px solid #475569;padding:0 6px;font-family:monospace;">
            ${escapeHtml(formatThaiDate(report.ServiceDate || report.NotifyDate))}
          </span>
        </div>
      </div>
      <div class="kaeser-badge">
        <div style="font-size:15px;">KAESER</div>
        <div style="font-size:9px;letter-spacing:1px;">KOMPRESSOREN</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

export function downloadJobReportPrintableHtml(report: JobReport): string {
  const html = buildJobReportPrintableHtml(report);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const safeId = (report.ReportID || 'JOB-REPORT').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `MCE_${safeId}.html`;

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
