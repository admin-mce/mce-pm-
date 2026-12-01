import React, { useState } from 'react';
import { AlertTriangle, FileSpreadsheet, Loader2, X } from 'lucide-react';
import { ConfirmationRequest } from '../types/pm';

interface ConfirmSheetActionModalProps {
  request: ConfirmationRequest | null;
  onClose: () => void;
}

export const ConfirmSheetActionModal: React.FC<ConfirmSheetActionModalProps> = ({
  request,
  onClose,
}) => {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!request) return null;

  const isDanger = request.variant === 'danger';

  const handleConfirm = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await request.onConfirm();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลลง Google Sheets ได้');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-sheet-title"
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 shadow-xl overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                isDanger ? 'bg-red-50 text-red-700' : 'bg-blue-50 text-blue-700'
              }`}
            >
              {isDanger ? <AlertTriangle className="w-5 h-5" /> : <FileSpreadsheet className="w-5 h-5" />}
            </div>
            <div>
              <h3 id="confirm-sheet-title" className="text-base font-semibold text-slate-900">
                {request.title}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">{request.sheetTabSummary}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            aria-label="ปิด"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-slate-700 leading-relaxed">{request.description}</p>

          {request.details.length > 0 && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg divide-y divide-slate-200">
              {request.details.map((item, idx) => (
                <div key={idx} className="px-3.5 py-2.5 flex items-baseline justify-between gap-4 text-sm">
                  <span className="text-slate-500 shrink-0">{item.label}</span>
                  <span className="text-slate-900 font-medium text-right break-all">
                    {item.value || '—'}
                  </span>
                </div>
              ))}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}
        </div>

        <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className={`min-h-[44px] px-5 py-2 text-sm font-semibold text-white rounded-lg flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
              isDanger
                ? 'bg-red-600 hover:bg-red-700 disabled:bg-red-400'
                : 'bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400'
            }`}
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{submitting ? 'กำลังบันทึกลง Google Sheets...' : request.confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
