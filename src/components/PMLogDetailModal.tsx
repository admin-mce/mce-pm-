import React from 'react';
import { Printer, X } from 'lucide-react';
import { MCE_SPEC_BY_ID, MCE_SPEC_BY_ORDER } from '../data/mceChecklistSchema';
import { Customer, Machine, PMCheckItemEntry, PMLog } from '../types/pm';
import { formatThaiDate } from '../utils/date';
import { OverallResultText } from './StatusIndicator';

interface PMLogDetailModalProps {
  log: PMLog | null;
  machine?: Machine;
  customer?: Customer;
  onClose: () => void;
}

function formatMeasurementsText(entry: PMCheckItemEntry, index: number): string {
  const m = entry.measurements ?? {};
  const spec =
    MCE_SPEC_BY_ID.get(entry.templateId) ??
    MCE_SPEC_BY_ORDER.get(entry.order ?? index + 1);

  const parts: string[] = [];
  if (spec) {
    spec.fields.forEach((f) => {
      const val = m[f.key]?.trim();
      if (val) {
        parts.push(`${f.label}: ${val}${f.unit ? ` ${f.unit}` : ''}`);
      }
    });
  } else {
    Object.entries(m).forEach(([k, v]) => {
      if (v?.trim()) parts.push(`${k}: ${v.trim()}`);
    });
  }

  if (entry.note?.trim()) {
    parts.push(entry.note.trim());
  }

  return parts.join(' · ');
}

export const PMLogDetailModal: React.FC<PMLogDetailModalProps> = ({
  log,
  machine,
  customer,
  onClose,
}) => {
  if (!log) return null;

  let items: PMCheckItemEntry[] = [];
  try {
    const parsed = JSON.parse(log.CheckItemsJSON || '[]');
    if (Array.isArray(parsed)) {
      items = parsed;
    }
  } catch {
    items = [];
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-4xl max-h-[94vh] bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 shadow-xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-200 no-print">
          <div>
            <h3 className="text-base font-semibold text-slate-900 font-mono tabular-nums">
              ใบรายงานผลตรวจเช็ก PM · {log.LogID}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              วันที่ตรวจ {formatThaiDate(log.PMDate)} · {log.PMType}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[40px] px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              <span>พิมพ์ใบงาน MCE</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              aria-label="ปิด"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-sm">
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
              <div className="font-semibold text-slate-900 mt-1">{log.Technician || '—'}</div>
              <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                Date: {formatThaiDate(log.PMDate)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Customer Signature</div>
              <div className="font-semibold text-slate-900 mt-1">
                {log.SignatureName || '____________________'}
              </div>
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
