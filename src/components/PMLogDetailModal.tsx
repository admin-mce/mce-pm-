import React, { useEffect, useState } from 'react';
import { Download, Edit3, Printer, X } from 'lucide-react';
import { Customer, Machine, PMLog } from '../types/pm';
import { formatMeasurementsText, parseCheckItemsField } from '../utils/checkItemsFormat';
import { formatThaiDate } from '../utils/date';
import { downloadMCEPrintableHtml } from '../utils/printReport';
import {
  parseSignature,
  SIGNATURE_VIEWBOX_HEIGHT,
  SIGNATURE_VIEWBOX_WIDTH,
} from '../utils/signature';
import { OverallResultText } from './StatusIndicator';

interface PMLogDetailModalProps {
  log: PMLog | null;
  machine?: Machine;
  customer?: Customer;
  canEdit?: boolean;
  onEdit?: (log: PMLog) => void;
  onClose: () => void;
}

export const PMLogDetailModal: React.FC<PMLogDetailModalProps> = ({
  log,
  machine,
  customer,
  canEdit = false,
  onEdit,
  onClose,
}) => {
  const [printNotice, setPrintNotice] = useState<string | null>(null);

  useEffect(() => {
    setPrintNotice(null);
  }, [log?.LogID]);

  if (!log) return null;

  const items = parseCheckItemsField(log.CheckItemsJSON);
  const parsedSignature = parseSignature(log.SignatureName);
  const parsedTechSignature = parseSignature(log.TechnicianSignature);

  const handleDownloadReport = () => {
    const filename = downloadMCEPrintableHtml(log, machine, customer, items);
    setPrintNotice(
      `ดาวน์โหลดไฟล์ใบงาน ${filename} เรียบร้อยแล้ว สามารถเปิดไฟล์แล้วกดพิมพ์หรือบันทึกเป็น PDF ได้ทันที`
    );
  };

  const handlePrintClick = () => {
    setPrintNotice(null);
    let printTriggered = false;
    const onBeforePrint = () => {
      printTriggered = true;
    };
    window.addEventListener('beforeprint', onBeforePrint, { once: true });

    try {
      window.print();
    } catch {
      printTriggered = false;
    }

    window.setTimeout(() => {
      window.removeEventListener('beforeprint', onBeforePrint);
      if (!printTriggered) {
        const filename = downloadMCEPrintableHtml(log, machine, customer, items);
        setPrintNotice(
          `หน้าต่างแสดงตัวอย่างนี้บล็อกหน้าต่างสั่งพิมพ์โดยตรง ระบบจึงดาวน์โหลดไฟล์ ${filename} ให้แทน — เปิดไฟล์ที่ดาวน์โหลดเพื่อสั่งพิมพ์/บันทึกเป็น PDF ได้เลย`
        );
      }
    }, 350);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4 print-modal-root"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-4xl max-h-[94vh] bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 shadow-xl flex flex-col overflow-hidden print-modal-card">
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 sm:px-5 py-3.5 border-b border-slate-200 no-print">
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-semibold text-slate-900 font-mono tabular-nums truncate">
              ใบรายงานผลตรวจเช็ก PM · {log.LogID}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              วันที่ตรวจ {formatThaiDate(log.PMDate)} · {log.PMType}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canEdit && onEdit && (
              <button
                type="button"
                onClick={() => onEdit(log)}
                className="min-h-[40px] px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Edit3 className="w-4 h-4" />
                <span>แก้ไขใบงาน</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadReport}
              className="min-h-[40px] px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>ดาวน์โหลดไฟล์พิมพ์</span>
            </button>
            <button
              type="button"
              onClick={handlePrintClick}
              className="min-h-[40px] px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              <span>พิมพ์ใบงาน MCE</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              aria-label="ปิด"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {printNotice && (
          <div className="px-4 sm:px-5 py-2.5 bg-blue-50 border-b border-blue-200 text-xs text-blue-900 no-print">
            {printNotice}
          </div>
        )}

        <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-sm print-modal-body">
          {/* MCE Company Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b-2 border-slate-900">
            <div>
              <div className="text-lg font-bold tracking-tight text-slate-900">
                MCE · บริษัท มาสเตอร์ คอม เอ็นจิเนียริ่ง จำกัด
              </div>
              <div className="text-xs font-medium text-slate-600">
                MASTER COM ENGINEERING CO., LTD. — Preventive Maintenance Service Report
              </div>
            </div>
            <div className="text-right text-xs font-mono tabular-nums text-slate-600">
              <div>{log.LogID}</div>
              <div>DATE: {formatThaiDate(log.PMDate)}</div>
            </div>
          </div>

          {/* Machine & Customer Nameplate Grid (Matches Paper Form) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2.5 p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs">
            <div className="col-span-2">
              <span className="text-slate-500">CUSTOMER: </span>
              <span className="font-semibold text-slate-900">
                {customer ? `${customer.CusID} ${customer.CusName}` : log.CusID}
              </span>
            </div>
            <div>
              <span className="text-slate-500">ATTN: </span>
              <span className="font-medium text-slate-900">{log.ATTN || '—'}</span>
            </div>
            <div>
              <span className="text-slate-500">TERM: </span>
              <span className="font-mono font-medium text-slate-900">{log.Term || '—'}</span>
            </div>

            <div>
              <span className="text-slate-500">BRAND: </span>
              <span className="font-semibold text-slate-900">{machine?.Brand || '—'}</span>
            </div>
            <div>
              <span className="text-slate-500">MODEL: </span>
              <span className="font-semibold text-slate-900">
                {machine?.Model || machine?.MachineName || log.MachineID}
              </span>
            </div>
            <div>
              <span className="text-slate-500">SERIAL No.: </span>
              <span className="font-mono font-semibold text-slate-900">
                {machine?.SerialNo || '—'}
              </span>
            </div>
            <div>
              <span className="text-slate-500">PART No.: </span>
              <span className="font-mono font-medium text-slate-900">
                {machine?.PartNo || '—'}
              </span>
            </div>

            <div>
              <span className="text-slate-500">POWER: </span>
              <span className="font-mono tabular-nums text-slate-900">
                {machine?.PowerKW ? `${machine.PowerKW} KW.` : '—'}
              </span>
            </div>
            <div>
              <span className="text-slate-500">VOLTAGE: </span>
              <span className="font-mono tabular-nums text-slate-900">
                {machine?.VoltageV ? `${machine.VoltageV} V.` : '—'}
              </span>
            </div>
            <div>
              <span className="text-slate-500">PRESSURE: </span>
              <span className="font-mono tabular-nums text-slate-900">
                {machine?.PressureBar ? `${machine.PressureBar} BAR.` : '—'}
              </span>
            </div>
            <div>
              <span className="text-slate-500">NEXT PM: </span>
              <span className="font-semibold tabular-nums text-slate-900">
                {formatThaiDate(log.NextPMDate)}
              </span>
            </div>

            <div className="col-span-2">
              <span className="text-slate-500">TOTAL Hrs.: </span>
              <span className="font-mono font-semibold tabular-nums text-slate-900">
                {log.TotalHrs || log.MeterReading || '—'}
              </span>
            </div>
            <div className="col-span-2">
              <span className="text-slate-500">LOAD Hrs.: </span>
              <span className="font-mono font-semibold tabular-nums text-slate-900">
                {log.LoadHrs || '—'}
              </span>
            </div>
          </div>

          {/* 32-item Checklist Table */}
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-200 text-xs text-slate-700">
                  <th className="py-2 px-3 w-10 text-center font-semibold">#</th>
                  <th className="py-2 px-3 font-semibold">รายการตรวจเช็ก (Checklist Item)</th>
                  <th className="py-2 px-3 w-28 text-center font-semibold">สถานะ</th>
                  <th className="py-2 px-3 font-semibold">ค่าที่วัดได้ / หมายเหตุ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {items.map((item, idx) => {
                  const detailText = formatMeasurementsText(item, idx);
                  return (
                    <tr key={idx}>
                      <td className="py-2 px-3 text-center font-mono text-slate-500 tabular-nums">
                        {item.order ?? idx + 1}
                      </td>
                      <td className="py-2 px-3 font-medium text-slate-900">{item.itemName}</td>
                      <td className="py-2 px-3 text-center font-semibold whitespace-nowrap">
                        {item.result === 'PASS' && (
                          <span className="text-emerald-700">
                            {item.selectedChoice || 'O.K.'}
                          </span>
                        )}
                        {item.result === 'FIX' && (
                          <span className="text-amber-700">
                            {item.selectedChoice || 'แก้ไข'}
                          </span>
                        )}
                        {item.result === 'NA' && <span className="text-slate-400">N/A</span>}
                        {!item.result && <span className="text-slate-500">บันทึกค่า</span>}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-700 tabular-nums">
                        {detailText || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* RECOMMEND & Action Taken */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-xs font-semibold text-slate-700 mb-1">RECOMMEND (คำแนะนำ)</div>
              <div className="text-sm text-slate-900 whitespace-pre-wrap">
                {log.Findings || '—'}
              </div>
            </div>
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-xs font-semibold text-slate-700 mb-1">
                การดำเนินการเพิ่มเติม & สรุปผล
              </div>
              <div className="mb-1.5">
                <OverallResultText result={log.OverallResult} />
              </div>
              <div className="text-xs text-slate-700 whitespace-pre-wrap">
                {log.ActionTaken || 'ตรวจเช็กตามรอบมาตรฐาน MCE'}
              </div>
            </div>
          </div>

          {/* MCE Footer & Signatures */}
          <div className="pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-600">
            <div>
              <div className="font-semibold text-slate-800">CUSTOMER SERVICE DEPARTMENT</div>
              <div className="font-mono tabular-nums mt-0.5">Tel : 0-2455-0121-6 Ext : 201-205</div>
              <div className="font-mono tabular-nums">Fax : 0-2455-0127</div>
            </div>
            <div>
              <div className="text-slate-500">Technician Signature</div>
              {parsedTechSignature.paths.length > 0 ? (
                <div className="mt-1 space-y-1">
                  <div className="w-48 h-16 border-b border-slate-300 flex items-end">
                    <svg
                      viewBox={`0 0 ${SIGNATURE_VIEWBOX_WIDTH} ${SIGNATURE_VIEWBOX_HEIGHT}`}
                      className="w-full h-full"
                      aria-label="Technician Signature"
                    >
                      {parsedTechSignature.paths.map((d, i) => (
                        <path
                          key={i}
                          d={d}
                          fill="none"
                          stroke="#0f172a"
                          strokeWidth={2.4}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      ))}
                    </svg>
                  </div>
                  <div className="font-semibold text-slate-900">
                    ({log.Technician || parsedTechSignature.signerName || '—'})
                  </div>
                </div>
              ) : parsedTechSignature.legacyImageUrl ? (
                <div className="mt-1 space-y-1">
                  <img
                    src={parsedTechSignature.legacyImageUrl}
                    alt="Technician Signature"
                    className="max-h-16 border-b border-slate-300"
                  />
                  {log.Technician && (
                    <div className="font-semibold text-slate-900">({log.Technician})</div>
                  )}
                </div>
              ) : (
                <div className="font-semibold text-slate-900 mt-1">{log.Technician || '—'}</div>
              )}
              <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                Date: {formatThaiDate(log.PMDate)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Customer Signature</div>
              {parsedSignature.paths.length > 0 ? (
                <div className="mt-1 space-y-1">
                  <div className="w-48 h-16 border-b border-slate-300 flex items-end">
                    <svg
                      viewBox={`0 0 ${SIGNATURE_VIEWBOX_WIDTH} ${SIGNATURE_VIEWBOX_HEIGHT}`}
                      className="w-full h-full"
                      aria-label="Customer Signature"
                    >
                      {parsedSignature.paths.map((d, i) => (
                        <path
                          key={i}
                          d={d}
                          fill="none"
                          stroke="#0f172a"
                          strokeWidth={2.4}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      ))}
                    </svg>
                  </div>
                  {parsedSignature.signerName && (
                    <div className="font-semibold text-slate-900">
                      ({parsedSignature.signerName})
                    </div>
                  )}
                </div>
              ) : parsedSignature.legacyImageUrl ? (
                <div className="mt-1">
                  <img
                    src={parsedSignature.legacyImageUrl}
                    alt="Customer Signature"
                    className="max-h-16 border-b border-slate-300"
                  />
                </div>
              ) : (
                <div className="font-semibold text-slate-900 mt-1">
                  {parsedSignature.signerName || '____________________'}
                </div>
              )}
              <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                Date: {formatThaiDate(log.PMDate)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
