import { Customer, Machine, PMCheckItemEntry, PMLog } from '../types/pm';
import { formatMeasurementsText } from './checkItemsFormat';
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

function getOverallResultLabel(result: PMLog['OverallResult']): {
  label: string;
  color: string;
} {
  if (result === 'FIX_REQUIRED') {
    return { label: 'ต้องติดตาม / แก้ไขเพิ่มเติม', color: '#b45309' };
  }
  if (result === 'STOP_USE') {
    return { label: 'ไม่ผ่าน — ระงับใช้งาน', color: '#b91c1c' };
  }
  return { label: 'ผ่านเกณฑ์ปกติ (พร้อมใช้งาน)', color: '#047857' };
}

export function buildMCEPrintableHtml(
  log: PMLog,
  machine: Machine | undefined,
  customer: Customer | undefined,
  items: PMCheckItemEntry[]
): string {
  const parsedSig = parseSignature(log.SignatureName);
  const parsedTechSig = parseSignature(log.TechnicianSignature);
  const overall = getOverallResultLabel(log.OverallResult);

  const rowsHtml = items
    .map((item, idx) => {
      const detailText = formatMeasurementsText(item, idx) || '—';
      let statusHtml = '<span style="color:#64748b;">บันทึกค่า</span>';
      if (item.result === 'PASS') {
        statusHtml = `<span style="color:#047857;font-weight:600;">${escapeHtml(
          item.selectedChoice || 'O.K.'
        )}</span>`;
      } else if (item.result === 'FIX') {
        statusHtml = `<span style="color:#b45309;font-weight:600;">${escapeHtml(
          item.selectedChoice || 'แก้ไข'
        )}</span>`;
      } else if (item.result === 'NA') {
        statusHtml = '<span style="color:#94a3b8;">N/A</span>';
      }

      return `
        <tr>
          <td style="text-align:center;font-family:monospace;color:#64748b;">${escapeHtml(
            String(item.order ?? idx + 1)
          )}</td>
          <td style="font-weight:500;color:#0f172a;">${escapeHtml(item.itemName)}</td>
          <td style="text-align:center;white-space:nowrap;">${statusHtml}</td>
          <td style="font-family:monospace;color:#334155;">${escapeHtml(detailText)}</td>
        </tr>
      `;
    })
    .join('');

  const buildSignatureMarkup = (
    sig: ReturnType<typeof parseSignature>,
    fallbackDisplay: string,
    alwaysShowDisplayBelowDrawn: string
  ) => {
    if (sig.paths.length > 0) {
      const pathsMarkup = sig.paths
        .map(
          (d) =>
            `<path d="${escapeHtml(
              d
            )}" fill="none" stroke="#0f172a" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />`
        )
        .join('');
      const caption = alwaysShowDisplayBelowDrawn || sig.signerName;
      return `
        <div style="width:190px;height:64px;border-bottom:1px solid #cbd5e1;display:flex;align-items:flex-end;margin-top:4px;">
          <svg viewBox="0 0 ${SIGNATURE_VIEWBOX_WIDTH} ${SIGNATURE_VIEWBOX_HEIGHT}" style="width:100%;height:100%;">
            ${pathsMarkup}
          </svg>
        </div>
        ${
          caption
            ? `<div style="margin-top:4px;font-weight:600;color:#0f172a;">(${escapeHtml(
                caption
              )})</div>`
            : ''
        }
      `;
    }
    if (sig.legacyImageUrl) {
      return `
        <div style="margin-top:4px;">
          <img src="${escapeHtml(
            sig.legacyImageUrl
          )}" alt="Signature" style="max-height:64px;border-bottom:1px solid #cbd5e1;" />
        </div>
        ${
          alwaysShowDisplayBelowDrawn
            ? `<div style="margin-top:4px;font-weight:600;color:#0f172a;">(${escapeHtml(
                alwaysShowDisplayBelowDrawn
              )})</div>`
            : ''
        }
      `;
    }
    return `<div style="margin-top:18px;font-weight:600;color:#0f172a;">${escapeHtml(
      fallbackDisplay || '____________________'
    )}</div>`;
  };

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

  return `<!doctype html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ใบรายงานผลตรวจเช็ก PM - ${escapeHtml(log.LogID)}</title>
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
      margin: 0 auto 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 10px 14px;
    }
    .btn-print {
      background: #1d4ed8;
      color: #ffffff;
      border: none;
      border-radius: 8px;
      padding: 9px 16px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .sheet {
      max-width: 820px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 22px;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      padding-bottom: 10px;
      border-bottom: 2px solid #0f172a;
      margin-bottom: 12px;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 8px 14px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 10px 12px;
      margin-bottom: 12px;
      font-size: 11px;
    }
    .col-2 { grid-column: span 2; }
    table {
      width: 100%;
      border-collapse: collapse;
      border: 1px solid #cbd5e1;
      margin-bottom: 12px;
      font-size: 11px;
    }
    th, td {
      border-bottom: 1px solid #e2e8f0;
      padding: 6px 8px;
      text-align: left;
      vertical-align: top;
    }
    th {
      background: #f1f5f9;
      font-weight: 600;
      color: #334155;
      border-bottom: 1px solid #cbd5e1;
    }
    .notes {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      margin-bottom: 14px;
    }
    .note-box {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 10px;
    }
    .footer {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 14px;
      padding-top: 12px;
      border-top: 1px solid #cbd5e1;
      font-size: 11px;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .toolbar { display: none !important; }
      .sheet { border: none; border-radius: 0; padding: 0; max-width: 100%; }
      tr { page-break-inside: avoid; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div style="font-size:12px;color:#475569;">
      ใบรายงานผลตรวจเช็ก PM · <strong>${escapeHtml(log.LogID)}</strong>
    </div>
    <button class="btn-print" onclick="window.print()">พิมพ์ / บันทึกเป็น PDF</button>
  </div>

  <div class="sheet">
    <div class="header">
      <div>
        <div style="font-size:16px;font-weight:700;">MCE · บริษัท มาสเตอร์ คอม เอ็นจิเนียริ่ง จำกัด</div>
        <div style="font-size:11px;color:#475569;">MASTER COM ENGINEERING CO., LTD. — Preventive Maintenance Service Report</div>
      </div>
      <div style="text-align:right;font-family:monospace;font-size:11px;color:#475569;">
        <div><strong>${escapeHtml(log.LogID)}</strong></div>
        <div>DATE: ${escapeHtml(formatThaiDate(log.PMDate))}</div>
      </div>
    </div>

    <div class="grid">
      <div class="col-2"><span style="color:#64748b;">CUSTOMER:</span> <strong>${escapeHtml(
        customer ? `${customer.CusID} ${customer.CusName}` : log.CusID
      )}</strong></div>
      <div><span style="color:#64748b;">ATTN:</span> ${escapeHtml(log.ATTN || '—')}</div>
      <div><span style="color:#64748b;">TERM:</span> ${escapeHtml(log.Term || '—')}</div>

      <div><span style="color:#64748b;">BRAND:</span> <strong>${escapeHtml(
        machine?.Brand || '—'
      )}</strong></div>
      <div><span style="color:#64748b;">MODEL:</span> <strong>${escapeHtml(
        machine?.Model || machine?.MachineName || log.MachineID
      )}</strong></div>
      <div><span style="color:#64748b;">SERIAL No.:</span> <strong>${escapeHtml(
        machine?.SerialNo || '—'
      )}</strong></div>
      <div><span style="color:#64748b;">PART No.:</span> ${escapeHtml(machine?.PartNo || '—')}</div>

      <div><span style="color:#64748b;">POWER:</span> ${escapeHtml(
        machine?.PowerKW ? `${machine.PowerKW} KW.` : '—'
      )}</div>
      <div><span style="color:#64748b;">VOLTAGE:</span> ${escapeHtml(
        machine?.VoltageV ? `${machine.VoltageV} V.` : '—'
      )}</div>
      <div><span style="color:#64748b;">PRESSURE:</span> ${escapeHtml(
        machine?.PressureBar ? `${machine.PressureBar} BAR.` : '—'
      )}</div>
      <div><span style="color:#64748b;">NEXT PM:</span> <strong>${escapeHtml(
        formatThaiDate(log.NextPMDate)
      )}</strong></div>

      <div class="col-2"><span style="color:#64748b;">TOTAL Hrs.:</span> <strong>${escapeHtml(
        log.TotalHrs || log.MeterReading || '—'
      )}</strong></div>
      <div class="col-2"><span style="color:#64748b;">LOAD Hrs.:</span> <strong>${escapeHtml(
        log.LoadHrs || '—'
      )}</strong></div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:36px;text-align:center;">#</th>
          <th>รายการตรวจเช็ก (Checklist Item)</th>
          <th style="width:96px;text-align:center;">สถานะ</th>
          <th>ค่าที่วัดได้ / หมายเหตุ</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <div class="notes">
      <div class="note-box">
        <div style="font-size:11px;font-weight:600;color:#334155;margin-bottom:4px;">RECOMMEND (คำแนะนำ)</div>
        <div style="white-space:pre-wrap;">${escapeHtml(log.Findings || '—')}</div>
      </div>
      <div class="note-box">
        <div style="font-size:11px;font-weight:600;color:#334155;margin-bottom:4px;">การดำเนินการเพิ่มเติม &amp; สรุปผล</div>
        <div style="font-weight:600;color:${overall.color};margin-bottom:4px;">${escapeHtml(
          overall.label
        )}</div>
        <div style="white-space:pre-wrap;color:#334155;">${escapeHtml(
          log.ActionTaken || 'ตรวจเช็กตามรอบมาตรฐาน MCE'
        )}</div>
      </div>
    </div>

    <div class="footer">
      <div>
        <div style="font-weight:600;color:#1e293b;">CUSTOMER SERVICE DEPARTMENT</div>
        <div style="font-family:monospace;margin-top:2px;">Tel : 0-2455-0121-6 Ext : 201-205</div>
        <div style="font-family:monospace;">Fax : 0-2455-0127</div>
      </div>
      <div>
        <div style="color:#64748b;">Technician Signature</div>
        ${techSignatureHtml}
        <div style="font-size:10px;color:#94a3b8;margin-top:2px;">Date: ${escapeHtml(
          formatThaiDate(log.PMDate)
        )}</div>
      </div>
      <div>
        <div style="color:#64748b;">Customer Signature</div>
        ${signatureHtml}
        <div style="font-size:10px;color:#94a3b8;margin-top:2px;">Date: ${escapeHtml(
          formatThaiDate(log.PMDate)
        )}</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

export function downloadMCEPrintableHtml(
  log: PMLog,
  machine: Machine | undefined,
  customer: Customer | undefined,
  items: PMCheckItemEntry[]
): string {
  const html = buildMCEPrintableHtml(log, machine, customer, items);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const filename = `MCE-PM-${log.LogID || 'report'}.html`;

  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return filename;
}
