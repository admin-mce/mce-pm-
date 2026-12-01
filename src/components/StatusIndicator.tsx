import React from 'react';
import { AlertCircle, CheckCircle2, Clock, Wrench } from 'lucide-react';
import { MachineStatus, OverallPMResult } from '../types/pm';
import { getDueBadgeState } from '../utils/date';

export const MachineStatusText: React.FC<{ status: MachineStatus }> = ({ status }) => {
  if (status === 'Breakdown') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 whitespace-nowrap">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        <span>หยุดใช้งาน / รอซ่อม</span>
      </span>
    );
  }
  if (status === 'Attention') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
        <Wrench className="w-3.5 h-3.5 shrink-0" />
        <span>ต้องติดตามแก้ไข</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
      <span>ทำงานปกติ</span>
    </span>
  );
};

export const DueStateText: React.FC<{ nextPMDate: string }> = ({ nextPMDate }) => {
  const state = getDueBadgeState(nextPMDate);
  if (state.kind === 'overdue') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 tabular-nums whitespace-nowrap">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{state.label}</span>
      </span>
    );
  }
  if (state.kind === 'due_soon') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 tabular-nums whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>{state.label}</span>
      </span>
    );
  }
  if (state.kind === 'scheduled') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 tabular-nums whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0 text-slate-400" />
        <span>{state.label}</span>
      </span>
    );
  }
  return <span className="text-xs text-slate-400">ยังไม่กำหนด</span>;
};

export const OverallResultText: React.FC<{ result: OverallPMResult }> = ({ result }) => {
  if (result === 'STOP_USE') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        <span>ไม่ผ่าน — ระงับใช้งาน</span>
      </span>
    );
  }
  if (result === 'FIX_REQUIRED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap">
        <Wrench className="w-3.5 h-3.5 shrink-0" />
        <span>ต้องแก้ไขเพิ่มเติม</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
      <span>ผ่านเกณฑ์ปกติ</span>
    </span>
  );
};
