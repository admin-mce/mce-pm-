import React, { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Wrench } from 'lucide-react';
import { PMLog } from '../types/pm';
import { formatThaiDate } from '../utils/date';
import {
  analyzeMachineConsumablesHours,
  CONSUMABLE_ITEM_SPECS,
  ConsumableItemSummary,
} from '../utils/reportAnalytics';

interface ConsumablesAnalysisPanelProps {
  machineId: string;
  logs: PMLog[];
  onViewLog?: (log: PMLog) => void;
  compact?: boolean;
}

function getSeverityDisplay(summary: ConsumableItemSummary): {
  label: string;
  textClass: string;
  borderClass: string;
  bgClass: string;
} {
  if (summary.severity === 'DUE_NOW') {
    return {
      label: 'ถึง / เกินกำหนดเปลี่ยนแล้ว',
      textClass: 'text-red-700',
      borderClass: 'border-red-200',
      bgClass: 'bg-red-50/60',
    };
  }
  if (summary.severity === 'SOON') {
    return {
      label: 'ใกล้ครบกำหนด (≤ 500 ชม.)',
      textClass: 'text-amber-700',
      borderClass: 'border-amber-200',
      bgClass: 'bg-amber-50/60',
    };
  }
  if (summary.severity === 'OK') {
    return {
      label: 'ชั่วโมงยังเหลือปกติ',
      textClass: 'text-emerald-700',
      borderClass: 'border-slate-200',
      bgClass: 'bg-white',
    };
  }
  return {
    label: 'ยังไม่พบตัวเลขชั่วโมงคงเหลือ',
    textClass: 'text-slate-500',
    borderClass: 'border-slate-200',
    bgClass: 'bg-slate-50',
  };
}

export const ConsumablesAnalysisPanel: React.FC<ConsumablesAnalysisPanelProps> = ({
  machineId,
  logs,
  onViewLog,
  compact = false,
}) => {
  const analysis = useMemo(
    () => analyzeMachineConsumablesHours(machineId, logs),
    [machineId, logs]
  );

  if (analysis.visitCount === 0) {
    return (
      <div className="p-6 text-center text-xs sm:text-sm text-slate-500 bg-white border border-slate-200 rounded-xl">
        เครื่อง {machineId} ยังไม่มีประวัติบันทึกผล PM สำหรับวิเคราะห์ชั่วโมงอะไหล่ข้อ 13, 14, 15, 17
      </div>
    );
  }

  const allAnomalies = analysis.summaries.flatMap((s) =>
    s.anomalies.map((msg) => ({ order: s.order, label: s.shortLabel, msg }))
  );

  return (
    <section
      className={`bg-white border border-slate-200 rounded-xl overflow-hidden ${
        compact ? 'border-0 rounded-none' : ''
      }`}
    >
      <div className="px-4 sm:px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start sm:items-center gap-2.5">
          <Wrench className="w-4 h-4 text-blue-700 shrink-0 mt-0.5 sm:mt-0" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              วิเคราะห์ชั่วโมงคงเหลืออะไหล่ (ข้อ 13, 14, 15, 17) เทียบค่า Total Hrs.
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              วิเคราะห์จากประวัติ PM ทั้งหมด {analysis.visitCount} ครั้ง
              {analysis.latestTotalHrs !== null
                ? ` · Total Hrs. ล่าสุด ${analysis.latestTotalHrs.toLocaleString()} ชม.`
                : ''}
              {analysis.avgHrsPerDay !== null
                ? ` · เฉลี่ยใช้งาน ${analysis.avgHrsPerDay} ชม./วัน`
                : ''}
            </p>
          </div>
        </div>
      </div>

      <div className="p-4 sm:p-5 space-y-5">
        {/* 4 Consumable Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {analysis.summaries.map((item) => {
            const sev = getSeverityDisplay(item);
            return (
              <div
                key={item.order}
                className={`p-3.5 rounded-xl border ${sev.borderClass} ${sev.bgClass} space-y-2`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">{item.shortLabel}</span>
                  {item.severity === 'OK' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : item.severity === 'DUE_NOW' || item.severity === 'SOON' ? (
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 ${
                        item.severity === 'DUE_NOW' ? 'text-red-600' : 'text-amber-600'
                      }`}
                    />
                  ) : (
                    <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                </div>

                <div>
                  <div className="text-xl font-bold text-slate-900 font-mono tabular-nums">
                    {item.estimatedRemainingNow !== null
                      ? `${item.estimatedRemainingNow.toLocaleString()} ชม.`
                      : '—'}
                  </div>
                  <div className={`text-[11px] font-semibold mt-0.5 ${sev.textClass}`}>
                    {sev.label}
                  </div>
                </div>

                <div className="pt-1.5 border-t border-slate-200/80 space-y-1 text-[11px] text-slate-600 tabular-nums">
                  <div className="flex justify-between gap-2">
                    <span>Total Hrs. ที่ต้องเปลี่ยน:</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {item.targetTotalHrs !== null
                        ? `${item.targetTotalHrs.toLocaleString()} ชม.`
                        : '—'}
                    </span>
                  </div>
                  {item.estimatedDaysLeft !== null && (
                    <div className="flex justify-between gap-2">
                      <span>คาดว่าครบกำหนด:</span>
                      <span className="font-semibold text-slate-800">
                        {item.estimatedDaysLeft <= 0
                          ? 'ถึงกำหนดแล้ว'
                          : item.estimatedDueDate
                          ? `อีก ~${item.estimatedDaysLeft} วัน (${formatThaiDate(
                              item.estimatedDueDate
                            )})`
                          : `อีก ~${item.estimatedDaysLeft} วัน`}
                      </span>
                    </div>
                  )}
                  {item.order === 17 && item.oilType && (
                    <div className="flex justify-between gap-2">
                      <span>ชนิดน้ำมัน:</span>
                      <span className="font-semibold text-slate-900">{item.oilType}</span>
                    </div>
                  )}
                  {item.latestChoice && (
                    <div className="flex justify-between gap-2">
                      <span>สถานะรอบล่าสุด:</span>
                      <span className="font-medium text-slate-800">{item.latestChoice}</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Cross-check Anomalies vs Total Hrs */}
        {allAnomalies.length > 0 && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5 text-xs text-amber-950">
            <div className="font-semibold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>ข้อสังเกตความสอดคล้องระหว่างค่าชั่วโมงคงเหลือกับ Total Hrs.:</span>
            </div>
            <ul className="list-disc pl-5 space-y-1 text-amber-900">
              {allAnomalies.map((a, idx) => (
                <li key={`${a.order}-${idx}`}>
                  <strong>{a.label}:</strong> {a.msg}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Historical Table across all PM visits */}
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
            ตารางเปรียบเทียบ Total Hrs. และชั่วโมงคงเหลือข้อ 13, 14, 15, 17 รายครั้ง
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">วันที่ PM</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">ใบงาน</th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                    Total Hrs. (เพิ่มจากรอบก่อน)
                  </th>
                  {CONSUMABLE_ITEM_SPECS.map((spec) => (
                    <th key={spec.order} className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                      {spec.shortLabel}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {analysis.visits.map((v) => (
                  <tr key={v.log.LogID + v.log.rowNumber} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                      {formatThaiDate(v.pmDate)}
                    </td>
                    <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                      {onViewLog ? (
                        <button
                          type="button"
                          onClick={() => onViewLog(v.log)}
                          className="text-blue-700 hover:underline font-semibold"
                        >
                          {v.log.LogID}
                        </button>
                      ) : (
                        <span className="font-semibold text-slate-800">{v.log.LogID}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <span className="font-semibold text-slate-900">
                        {v.totalHrs !== null ? v.totalHrs.toLocaleString() : '—'}
                      </span>
                      {v.deltaTotalHrs !== null && (
                        <span className="ml-1.5 text-[11px] text-slate-500">
                          ({v.deltaTotalHrs >= 0 ? `+${v.deltaTotalHrs.toLocaleString()}` : v.deltaTotalHrs.toLocaleString()})
                        </span>
                      )}
                    </td>
                    {CONSUMABLE_ITEM_SPECS.map((spec) => {
                      const cell = v.items[spec.order];
                      const isFlagged =
                        cell.stepFlag === 'increased' ||
                        cell.stepFlag === 'unchanged' ||
                        cell.stepFlag === 'mismatch';
                      return (
                        <td
                          key={spec.order}
                          className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap"
                          title={cell.stepMessage || cell.note || ''}
                        >
                          <div
                            className={`font-semibold ${
                              cell.isChanged
                                ? 'text-blue-700'
                                : isFlagged
                                ? 'text-amber-700'
                                : cell.remainingHrs !== null && cell.remainingHrs <= 0
                                ? 'text-red-700'
                                : 'text-slate-900'
                            }`}
                          >
                            {cell.remainingHrs !== null
                              ? `${cell.remainingHrs.toLocaleString()} ชม.`
                              : cell.choice || '—'}
                          </div>
                          <div className="text-[10px] font-sans text-slate-500">
                            {cell.choice}
                            {spec.order === 17 && cell.oilType ? ` · ${cell.oilType}` : ''}
                            {isFlagged ? ' ⚠' : ''}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
};
