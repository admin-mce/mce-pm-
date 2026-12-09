import React, { useEffect, useState } from 'react';
import { CheckSquare, Download, Edit3, Loader2, Printer, RefreshCw, Square, X } from 'lucide-react';
import { JobReport } from '../types/pm';
import { formatThaiDate } from '../utils/date';
import { downloadJobReportPdf, printJobReportViaIframe } from '../utils/printJobReport';
import {
  parseSignature,
  SIGNATURE_VIEWBOX_HEIGHT,
  SIGNATURE_VIEWBOX_WIDTH,
} from '../utils/signature';
import { MachineStatusText } from './StatusIndicator';

interface JobReportDetailModalProps {
  report: JobReport | null;
  canEdit?: boolean;
  canDownload?: boolean;
  onEdit?: (report: JobReport) => void;
  onCreateFollowUp?: (report: JobReport) => void;
  onClose: () => void;
}

export const JobReportDetailModal: React.FC<JobReportDetailModalProps> = ({
  report,
  canEdit = false,
  canDownload = false,
  onEdit,
  onCreateFollowUp,
  onClose,
}) => {
  const [printNotice, setPrintNotice] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<'pdf' | 'print' | null>(null);

  useEffect(() => {
    setPrintNotice(null);
    setBusyAction(null);
  }, [report?.ReportID]);

  if (!report) return null;

  const parsedTechSig = parseSignature(report.TechnicianSignature);
  const parsedCustSig = parseSignature(report.SignatureName);
  const isEmergency = report.ReportType === 'EMERGENCY';
  const isInContract = report.ContractStatus === 'IN_CONTRACT';

  const handleDownloadPdf = async () => {
    if (!canDownload || busyAction) return;
    setBusyAction('pdf');
    setPrintNotice(null);
    try {
      const filename = await downloadJobReportPdf(report);
      setPrintNotice(`ดาวน์โหลดไฟล์ PDF ขนาด A4 (${filename}) เรียบร้อยแล้ว`);
    } catch (err) {
      setPrintNotice(
        err instanceof Error ? err.message : 'ไม่สามารถสร้างไฟล์ PDF ได้ กรุณาลองใหม่อีกครั้ง'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handlePrintClick = async () => {
    if (busyAction) return;
    setBusyAction('print');
    setPrintNotice(null);
    try {
      const res = await printJobReportViaIframe(report, {
        allowDownloadFallback: canDownload,
      });
      if (!res.printed) {
        if (res.fallbackPdfFilename) {
          setPrintNotice(
            `หน้าต่างนี้บล็อกการสั่งพิมพ์โดยตรง ระบบจึงดาวน์โหลดไฟล์ PDF ขนาด A4 (${res.fallbackPdfFilename}) ให้แทน`
          );
        } else {
          setPrintNotice(
            'หน้าต่างนี้บล็อกการสั่งพิมพ์โดยตรง กรุณาเปิดผ่านเบราว์เซอร์ปกติหรือติดต่อแอดมินเพื่อขอไฟล์ PDF'
          );
        }
      }
    } catch (err) {
      setPrintNotice(
        err instanceof Error
          ? err.message
          : canDownload
          ? 'ไม่สามารถสั่งพิมพ์เอกสารได้ กรุณาลองดาวน์โหลด PDF แทน'
          : 'ไม่สามารถสั่งพิมพ์เอกสารได้ กรุณาลองเปิดผ่านเบราว์เซอร์ปกติ'
      );
    } finally {
      setBusyAction(null);
    }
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
              {isEmergency ? 'EMERGENCY JOB REPORT' : 'JOB REPORT'} · {report.ReportID}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              รับแจ้ง {formatThaiDate(report.NotifyDate)} ·{' '}
              {isInContract ? 'ใน CONTRACT' : 'นอก CONTRACT'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canEdit && onCreateFollowUp && (
              <button
                type="button"
                onClick={() => onCreateFollowUp(report)}
                className="min-h-[40px] px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-300 hover:bg-amber-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>อัปเดตสถานะ / งานต่อเนื่อง</span>
              </button>
            )}
            {canEdit && onEdit && (
              <button
                type="button"
                onClick={() => onEdit(report)}
                className="min-h-[40px] px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Edit3 className="w-4 h-4" />
                <span>แก้ไขใบงาน</span>
              </button>
            )}
            {canDownload && (
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={busyAction !== null}
                className="min-h-[40px] px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {busyAction === 'pdf' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>ดาวน์โหลด PDF (A4)</span>
              </button>
            )}
            <button
              type="button"
              onClick={handlePrintClick}
              disabled={busyAction !== null}
              className="min-h-[40px] px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {busyAction === 'print' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Printer className="w-4 h-4" />
              )}
              <span>พิมพ์ A4</span>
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
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b-2 border-slate-900">
            <div className="flex items-start gap-3">
              <div className="px-2.5 py-1 border-2 border-slate-800 rounded text-xl font-black tracking-tighter text-slate-800 shrink-0">
                MCE
              </div>
              <div>
                <div className="text-base sm:text-lg font-bold tracking-tight text-slate-900">
                  บริษัท มาสเตอร์ คอม เอ็นจิเนียริ่ง จำกัด · Master Com Engineering Co., Ltd.
                </div>
                <div className="text-[11px] text-slate-600 leading-relaxed">
                  888 ถนนกัลปพฤกษ์ แขวงบางหว้า เขตภาษีเจริญ 10160 · Tel. (66-2) 455-0121-6 Fax. (66-2) 455-0127
                </div>
                <div className="text-[11px] text-slate-500">
                  Company email : mascom@mastercom.co.th · Service email : service@mastercom.co.th
                </div>
              </div>
            </div>
            <div className="text-left sm:text-right text-xs font-mono tabular-nums text-slate-600 shrink-0">
              <div className="font-semibold text-slate-900">{report.ReportID}</div>
              <div>Date: {formatThaiDate(report.ServiceDate || report.NotifyDate)}</div>
            </div>
          </div>

          {/* Paper Checkboxes */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold">
            <div className="flex flex-wrap items-center gap-6">
              <span className="inline-flex items-center gap-1.5 text-slate-900">
                {isEmergency ? (
                  <CheckSquare className="w-4 h-4 text-red-700" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400" />
                )}
                EMERGENCY JOB REPORT
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-900">
                {!isEmergency ? (
                  <CheckSquare className="w-4 h-4 text-blue-700" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400" />
                )}
                JOB REPORT
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-6">
              <span className="inline-flex items-center gap-1.5 text-slate-900">
                {!isInContract ? (
                  <CheckSquare className="w-4 h-4 text-amber-700" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400" />
                )}
                นอก CONTRACT
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-900">
                {isInContract ? (
                  <CheckSquare className="w-4 h-4 text-emerald-700" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400" />
                )}
                ใน CONTRACT
              </span>
            </div>
          </div>

          {/* Machine & Customer Nameplate Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2.5 p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs">
            <div className="col-span-2">
              <span className="text-slate-500">วันที่รับแจ้ง: </span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {formatThaiDate(report.NotifyDate)}
              </span>
            </div>
            <div className="col-span-2">
              <span className="text-slate-500">ชื่อผู้รับแจ้ง: </span>
              <span className="font-semibold text-slate-900">{report.ReceiverName || '—'}</span>
            </div>

            <div className="col-span-2">
              <span className="text-slate-500">CUSTOMER: </span>
              <span className="font-semibold text-slate-900">
                {report.CustomerName || report.CusID || '—'}
              </span>
            </div>
            <div>
              <span className="text-slate-500">ATTN: </span>
              <span className="font-medium text-slate-900">{report.ATTN || '—'}</span>
            </div>
            <div>
              <span className="text-slate-500">Tel.: </span>
              <span className="font-mono font-medium text-slate-900">{report.Tel || '—'}</span>
            </div>

            <div>
              <span className="text-slate-500">BRAND: </span>
              <span className="font-semibold text-slate-900">{report.Brand || '—'}</span>
            </div>
            <div>
              <span className="text-slate-500">MODEL: </span>
              <span className="font-semibold text-slate-900">{report.Model || '—'}</span>
            </div>
            <div>
              <span className="text-slate-500">SERIAL: </span>
              <span className="font-mono font-semibold text-slate-900">{report.SerialNo || '—'}</span>
            </div>
            <div>
              <span className="text-slate-500">PART: </span>
              <span className="font-mono font-medium text-slate-900">{report.PartNo || '—'}</span>
            </div>

            <div>
              <span className="text-slate-500">VOLTAGE: </span>
              <span className="font-mono tabular-nums text-slate-900">
                {report.VoltageV ? `${report.VoltageV} V.` : '—'}
              </span>
            </div>
            <div>
              <span className="text-slate-500">POWER: </span>
              <span className="font-mono tabular-nums text-slate-900">
                {report.PowerKW ? `${report.PowerKW} KW.` : '—'}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Pressure: </span>
              <span className="font-mono tabular-nums text-slate-900">
                {report.PressureBar ? `${report.PressureBar} bar.` : '—'}
              </span>
            </div>
            <div className="col-span-2 sm:col-span-1 flex flex-wrap gap-x-3">
              <span>
                <span className="text-slate-500">Total: </span>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {report.TotalHrs ? `${report.TotalHrs} Hrs.` : '—'}
                </span>
              </span>
              <span>
                <span className="text-slate-500">Load: </span>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {report.LoadHrs ? `${report.LoadHrs} Hrs.` : '—'}
                </span>
              </span>
            </div>
            {(report.MachineID || report.MachineStatusAfter) && (
              <div className="col-span-2 sm:col-span-4 pt-2 mt-0.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                {report.MachineID && (
                  <div>
                    <span className="text-slate-500">รหัสเครื่องในทะเบียน: </span>
                    <span className="font-mono font-semibold text-slate-900">
                      {report.MachineID}
                    </span>
                  </div>
                )}
                {report.MachineStatusAfter && (
                  <div className="inline-flex items-center gap-2">
                    <span className="text-slate-500">อัปเดตสถานะเครื่องหลังปิดงาน:</span>
                    <MachineStatusText status={report.MachineStatusAfter} />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Problem / Root Cause / Action Taken */}
          <div className="space-y-3">
            <div className="p-3.5 bg-white border border-slate-200 rounded-lg">
              <div className="text-xs font-semibold text-slate-700 mb-1 underline">
                ปัญหาเครื่องเสียที่รับแจ้ง
              </div>
              <div className="text-sm text-slate-900 whitespace-pre-wrap leading-relaxed">
                {report.ReportedProblem || '—'}
              </div>
            </div>

            <div className="p-3.5 bg-white border border-slate-200 rounded-lg">
              <div className="text-xs font-semibold text-slate-700 mb-1 underline">
                สาเหตุ / การวิเคราะห์เบื้องต้น
              </div>
              <div className="text-sm text-slate-900 whitespace-pre-wrap leading-relaxed">
                {report.RootCause || '—'}
              </div>
            </div>

            <div className="p-3.5 bg-white border border-slate-200 rounded-lg">
              <div className="text-xs font-semibold text-slate-700 mb-1 underline">
                การดำเนินการ / แก้ไข
              </div>
              <div className="text-sm text-slate-900 whitespace-pre-wrap leading-relaxed">
                {report.ActionTaken || '—'}
              </div>
            </div>
          </div>

          {/* Signatures & Kaeser Footer */}
          <div className="pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-600 items-end">
            <div>
              <div className="text-slate-500">Technician Signature</div>
              {parsedTechSig.paths.length > 0 ? (
                <div className="mt-1 space-y-1">
                  <div className="w-48 h-16 border-b border-slate-300 flex items-end">
                    <svg
                      viewBox={`0 0 ${SIGNATURE_VIEWBOX_WIDTH} ${SIGNATURE_VIEWBOX_HEIGHT}`}
                      className="w-full h-full"
                      aria-label="Technician Signature"
                    >
                      {parsedTechSig.paths.map((d, i) => (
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
                    ({report.Technician || parsedTechSig.signerName || '—'})
                  </div>
                </div>
              ) : parsedTechSig.legacyImageUrl ? (
                <div className="mt-1 space-y-1">
                  <img
                    src={parsedTechSig.legacyImageUrl}
                    alt="Technician Signature"
                    className="max-h-16 border-b border-slate-300"
                  />
                  {report.Technician && (
                    <div className="font-semibold text-slate-900">({report.Technician})</div>
                  )}
                </div>
              ) : (
                <div className="font-semibold text-slate-900 mt-1">{report.Technician || '—'}</div>
              )}
            </div>

            <div>
              <div className="text-slate-500">Customer Signature</div>
              {parsedCustSig.paths.length > 0 ? (
                <div className="mt-1 space-y-1">
                  <div className="w-48 h-16 border-b border-slate-300 flex items-end">
                    <svg
                      viewBox={`0 0 ${SIGNATURE_VIEWBOX_WIDTH} ${SIGNATURE_VIEWBOX_HEIGHT}`}
                      className="w-full h-full"
                      aria-label="Customer Signature"
                    >
                      {parsedCustSig.paths.map((d, i) => (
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
                  {parsedCustSig.signerName && (
                    <div className="font-semibold text-slate-900">
                      ({parsedCustSig.signerName})
                    </div>
                  )}
                </div>
              ) : parsedCustSig.legacyImageUrl ? (
                <div className="mt-1">
                  <img
                    src={parsedCustSig.legacyImageUrl}
                    alt="Customer Signature"
                    className="max-h-16 border-b border-slate-300"
                  />
                </div>
              ) : (
                <div className="font-semibold text-slate-900 mt-1">
                  {parsedCustSig.signerName || '____________________'}
                </div>
              )}
              <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                Date: {formatThaiDate(report.ServiceDate || report.NotifyDate)}
              </div>
            </div>

            <div className="sm:text-right">
              <div className="inline-block border-2 border-slate-900 px-3 py-1 text-center">
                <div className="text-sm font-black tracking-tight text-slate-900 leading-none">
                  KAESER
                </div>
                <div className="text-[9px] font-bold tracking-widest text-slate-700 mt-0.5">
                  KOMPRESSOREN
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
