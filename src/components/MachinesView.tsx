import React, { useMemo, useState } from 'react';
import {
  ClipboardCheck,
  Edit3,
  FileWarning,
  History,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ConfirmationRequest,
  Customer,
  JobReport,
  Machine,
  MachineStatus,
  PMLog,
  SpreadsheetMeta,
  TechUser,
  UserAccessContext,
} from '../types/pm';
import { deleteSheetRow, saveMachine } from '../services/sheetsApi';
import {
  doesMachineBelongToUser,
  doesMachineMatchAdminFilter,
  extractAssignedTeamCode,
  formatAssignedTargetLabel,
  normalizeTeamCode,
  PM_FIELD_TEAMS,
} from '../utils/access';
import { addDaysISO, diffDaysFromToday, formatThaiDate, getTodayISO } from '../utils/date';
import { DueStateText, MachineStatusText, OverallResultText } from './StatusIndicator';
import { ConsumablesAnalysisPanel } from './ConsumablesAnalysisPanel';

interface MachinesViewProps {
  meta: SpreadsheetMeta;
  customers: Customer[];
  machines: Machine[];
  logs: PMLog[];
  jobReports?: JobReport[];
  users: TechUser[];
  access: UserAccessContext;
  onStartPMForMachine: (machineId: string) => void;
  onStartJobReportForMachine?: (machineId: string) => void;
  onViewLog: (log: PMLog) => void;
  onViewJobReport?: (report: JobReport) => void;
  onRequestConfirmation: (req: ConfirmationRequest) => void;
  onDataUpdated: () => Promise<void>;
}

type FilterTab = 'all' | 'due' | 'normal' | 'issue';

export const MachinesView: React.FC<MachinesViewProps> = ({
  meta,
  customers,
  machines,
  logs,
  jobReports = [],
  users,
  access,
  onStartPMForMachine,
  onStartJobReportForMachine,
  onViewLog,
  onViewJobReport,
  onRequestConfirmation,
  onDataUpdated,
}) => {
  const [query, setQuery] = useState('');
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [customerFilter, setCustomerFilter] = useState('');
  const [techFilter, setTechFilter] = useState('');
  const [showAllForTech, setShowAllForTech] = useState(false);

  const [editingMachine, setEditingMachine] = useState<Machine | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [historyMachine, setHistoryMachine] = useState<Machine | null>(null);
  const [historyTab, setHistoryTab] = useState<'all' | 'job' | 'pm' | 'consumables'>('all');

  // Form states for Add/Edit Machine
  const [fMachineID, setFMachineID] = useState('');
  const [fCusID, setFCusID] = useState('');
  const [fMachineName, setFMachineName] = useState('');
  const [fModel, setFModel] = useState('');
  const [fSerialNo, setFSerialNo] = useState('');
  const [fLocation, setFLocation] = useState('');
  const [fCycleDays, setFCycleDays] = useState('90');
  const [fLastPMDate, setFLastPMDate] = useState('');
  const [fNextPMDate, setFNextPMDate] = useState('');
  const [fStatus, setFStatus] = useState<MachineStatus>('Normal');
  const [fBrand, setFBrand] = useState('KAESER');
  const [fPartNo, setFPartNo] = useState('');
  const [fPowerKW, setFPowerKW] = useState('');
  const [fVoltageV, setFVoltageV] = useState('400');
  const [fPressureBar, setFPressureBar] = useState('8.0');
  const [fAssignedTech, setFAssignedTech] = useState('');

  const customerMap = useMemo(
    () => new Map(customers.map((c) => [c.CusID, c])),
    [customers]
  );

  const filteredMachines = useMemo(() => {
    const q = query.trim().toLowerCase();
    return machines.filter((m) => {
      if (!access.isAdmin && !showAllForTech && !doesMachineBelongToUser(m, access, users)) {
        return false;
      }
      if (access.isAdmin && techFilter && !doesMachineMatchAdminFilter(m, techFilter, users)) {
        return false;
      }
      if (customerFilter && m.CusID !== customerFilter) return false;
      const diff = diffDaysFromToday(m.NextPMDate);
      if (filterTab === 'due' && !(diff === null || diff <= 14)) return false;
      if (filterTab === 'normal' && m.Status !== 'Normal') return false;
      if (filterTab === 'issue' && m.Status === 'Normal') return false;

      if (!q) return true;
      const cus = customerMap.get(m.CusID);
      return (
        m.MachineID.toLowerCase().includes(q) ||
        m.MachineName.toLowerCase().includes(q) ||
        m.Model.toLowerCase().includes(q) ||
        m.SerialNo.toLowerCase().includes(q) ||
        m.Location.toLowerCase().includes(q) ||
        (m.AssignedTech ?? '').toLowerCase().includes(q) ||
        (cus?.CusName.toLowerCase().includes(q) ?? false)
      );
    });
  }, [
    machines,
    users,
    access,
    showAllForTech,
    techFilter,
    customerFilter,
    filterTab,
    query,
    customerMap,
  ]);

  const openAddModal = () => {
    const nextIdx = machines.length + 1;
    const today = getTodayISO();
    setEditingMachine(null);
    setFMachineID(`MC-${String(nextIdx).padStart(3, '0')}`);
    setFCusID(customers[0]?.CusID ?? '');
    setFMachineName('');
    setFModel('');
    setFSerialNo('');
    setFLocation('');
    setFCycleDays('90');
    setFLastPMDate(today);
    setFNextPMDate(addDaysISO(today, 90));
    setFStatus('Normal');
    setFBrand('KAESER');
    setFPartNo('');
    setFPowerKW('');
    setFVoltageV('400');
    setFPressureBar('8.0');
    setFAssignedTech('');
    setIsModalOpen(true);
  };

  const openEditModal = (m: Machine) => {
    setEditingMachine(m);
    setFMachineID(m.MachineID);
    setFCusID(m.CusID);
    setFMachineName(m.MachineName);
    setFModel(m.Model);
    setFSerialNo(m.SerialNo);
    setFLocation(m.Location);
    setFCycleDays(String(m.PMCycleDays));
    setFLastPMDate(m.LastPMDate);
    setFNextPMDate(m.NextPMDate);
    setFStatus(m.Status);
    setFBrand(m.Brand ?? '');
    setFPartNo(m.PartNo ?? '');
    setFPowerKW(m.PowerKW ?? '');
    setFVoltageV(m.VoltageV ?? '');
    setFPressureBar(m.PressureBar ?? '');
    const teamCode = extractAssignedTeamCode(m.AssignedTech);
    setFAssignedTech(teamCode ? `ทีม ${teamCode}` : m.AssignedTech ?? '');
    setIsModalOpen(true);
  };

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cycle = Math.max(1, Number.parseInt(fCycleDays, 10) || 30);
    const cus = customerMap.get(fCusID);
    const isEdit = Boolean(editingMachine);

    onRequestConfirmation({
      title: isEdit ? 'ยืนยันการแก้ไขข้อมูลเครื่องจักร' : 'ยืนยันการเพิ่มเครื่องจักรใหม่',
      description: isEdit
        ? `อัปเดตข้อมูลเครื่องจักร ${fMachineID} ใน Google Sheets (แถวที่ ${editingMachine?.rowNumber})`
        : `เพิ่มเครื่องจักร ${fMachineID} ลงใน Google Sheets`,
      sheetTabSummary: `แท็บ: ${meta.tabs.machines}`,
      details: [
        { label: 'รหัสเครื่องจักร', value: fMachineID.trim() },
        { label: 'ชื่อเครื่องจักร', value: fMachineName.trim() },
        { label: 'ลูกค้า', value: cus ? `${cus.CusID} · ${cus.CusName}` : fCusID },
        { label: 'Serial No.', value: fSerialNo.trim() },
        { label: 'ผู้รับผิดชอบ', value: fAssignedTech.trim() || 'ยังไม่ระบุ' },
        { label: 'รอบ PM', value: `ทุก ${cycle} วัน (ถัดไป ${formatThaiDate(fNextPMDate)})` },
      ],
      confirmLabel: isEdit ? 'บันทึกการแก้ไข' : 'เพิ่มเครื่องจักร',
      onConfirm: async () => {
        await saveMachine(
          meta,
          {
            MachineID: fMachineID.trim(),
            CusID: fCusID.trim(),
            MachineName: fMachineName.trim(),
            Model: fModel.trim(),
            SerialNo: fSerialNo.trim(),
            Location: fLocation.trim(),
            PMCycleDays: cycle,
            LastPMDate: fLastPMDate,
            NextPMDate: fNextPMDate,
            Status: fStatus,
            Brand: fBrand.trim(),
            PartNo: fPartNo.trim(),
            PowerKW: fPowerKW.trim(),
            VoltageV: fVoltageV.trim(),
            PressureBar: fPressureBar.trim(),
            AssignedTech: fAssignedTech.trim(),
          },
          editingMachine?.rowNumber
        );
        setIsModalOpen(false);
        await onDataUpdated();
      },
    });
  };

  const handleDeleteMachine = (m: Machine) => {
    const sheetObj = meta.sheets.find((s) => s.title === meta.tabs.machines);
    if (!sheetObj) return;

    onRequestConfirmation({
      title: 'ยืนยันการลบข้อมูลเครื่องจักร',
      description: `ต้องการลบเครื่องจักร "${m.MachineName}" ออกจาก Google Sheets หรือไม่? การลบแถวในสเปรดชีตไม่สามารถย้อนกลับได้`,
      sheetTabSummary: `แท็บ: ${meta.tabs.machines} · แถวที่ ${m.rowNumber}`,
      details: [
        { label: 'รหัสเครื่อง', value: m.MachineID },
        { label: 'ชื่อเครื่องจักร', value: m.MachineName },
        { label: 'Serial No.', value: m.SerialNo },
      ],
      confirmLabel: 'ยืนยันลบเครื่องจักร',
      variant: 'danger',
      onConfirm: async () => {
        await deleteSheetRow(meta.spreadsheetId, sheetObj.sheetId, m.rowNumber);
        await onDataUpdated();
      },
    });
  };

  const machineLogs = useMemo(() => {
    if (!historyMachine) return [];
    return logs.filter((l) => l.MachineID === historyMachine.MachineID);
  }, [historyMachine, logs]);

  const machineJobReports = useMemo(() => {
    if (!historyMachine) return [];
    const targetSerial = historyMachine.SerialNo.trim().toLowerCase();
    return jobReports.filter((r) => {
      if (r.MachineID && r.MachineID === historyMachine.MachineID) return true;
      if (
        !r.MachineID &&
        targetSerial &&
        r.SerialNo.trim().toLowerCase() === targetSerial &&
        (!r.CusID || r.CusID === historyMachine.CusID)
      ) {
        return true;
      }
      return false;
    });
  }, [historyMachine, jobReports]);

  const combinedMachineHistory = useMemo(() => {
    type HistoryEntry =
      | { kind: 'pm'; date: string; sortTs: string; rowNumber: number; log: PMLog }
      | { kind: 'job'; date: string; sortTs: string; rowNumber: number; report: JobReport };

    const items: HistoryEntry[] = [];
    if (historyTab === 'all' || historyTab === 'job') {
      machineJobReports.forEach((report) => {
        items.push({
          kind: 'job',
          date: report.ServiceDate || report.NotifyDate || '',
          sortTs: report.Timestamp || '',
          rowNumber: report.rowNumber,
          report,
        });
      });
    }
    if (historyTab === 'all' || historyTab === 'pm') {
      machineLogs.forEach((log) => {
        items.push({
          kind: 'pm',
          date: log.PMDate || '',
          sortTs: log.Timestamp || '',
          rowNumber: log.rowNumber,
          log,
        });
      });
    }

    return items.sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      const tsCmp = b.sortTs.localeCompare(a.sortTs);
      if (tsCmp !== 0) return tsCmp;
      return b.rowNumber - a.rowNumber;
    });
  }, [historyTab, machineJobReports, machineLogs]);

  return (
    <div className="space-y-5 pb-20 lg:pb-6">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ค้นหารหัสเครื่อง, ชื่อเครื่อง, รุ่น, S/N, หรือลูกค้า..."
                className="w-full h-11 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <select
              value={customerFilter}
              onChange={(e) => setCustomerFilter(e.target.value)}
              className="h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 sm:w-56"
            >
              <option value="">ทุกลูกค้า ({customers.length})</option>
              {customers.map((c) => (
                <option key={c.CusID + c.rowNumber} value={c.CusID}>
                  {c.CusID} · {c.CusName}
                </option>
              ))}
            </select>

            {access.isAdmin && (
              <select
                value={techFilter}
                onChange={(e) => setTechFilter(e.target.value)}
                className="h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 sm:w-56"
              >
                <option value="">ผู้รับผิดชอบ / ทุกทีม</option>
                <optgroup label="กรองตามทีม">
                  {PM_FIELD_TEAMS.map((teamCode) => (
                    <option key={teamCode} value={`__team__:${teamCode}`}>
                      ทีม {teamCode}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="กรองตามรายชื่อช่าง">
                  {users.map((u) => {
                    const teamCode = normalizeTeamCode(u.Team);
                    return (
                      <option key={u.UserID + u.rowNumber} value={u.users}>
                        {u.users}
                        {teamCode ? ` (และทีม ${teamCode})` : ''}
                      </option>
                    );
                  })}
                </optgroup>
                <option value="__unassigned__">ยังไม่ระบุทีม / ช่าง</option>
              </select>
            )}
          </div>

          {access.isAdmin ? (
            <button
              type="button"
              onClick={openAddModal}
              className="min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>เพิ่มเครื่องจักร</span>
            </button>
          ) : (
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none min-h-[44px]">
              <input
                type="checkbox"
                checked={showAllForTech}
                onChange={(e) => setShowAllForTech(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-blue-700"
              />
              <span>แสดงเครื่องจักรทุกทีมในบริษัท</span>
            </label>
          )}
        </div>

        {/* Segmented filter tabs */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'all', label: `ทั้งหมด (${machines.length})` },
              { id: 'due', label: 'ถึงกำหนด / เกินกำหนด' },
              { id: 'normal', label: 'ทำงานปกติ' },
              { id: 'issue', label: 'ต้องแก้ไข / รอซ่อม' },
            ] as Array<{ id: FilterTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilterTab(t.id)}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filterTab === t.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Empty State */}
      {filteredMachines.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm text-slate-600">ไม่พบข้อมูลเครื่องจักรตามตัวกรองที่เลือก</p>
          {access.isAdmin && (
            <button
              type="button"
              onClick={openAddModal}
              className="min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>เพิ่มเครื่องจักรใหม่</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Desktop Data Table */}
          <div className="hidden lg:block bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">รหัส / เครื่องจักร</th>
                    <th className="py-3 px-4">ลูกค้า / จุดติดตั้ง</th>
                    <th className="py-3 px-4">รุ่น / Serial No.</th>
                    <th className="py-3 px-4">รอบ PM ถัดไป</th>
                    <th className="py-3 px-4">สถานะ</th>
                    <th className="py-3 px-4 text-right">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {filteredMachines.map((m) => {
                    const cus = customerMap.get(m.CusID);
                    return (
                      <tr key={m.MachineID + m.rowNumber} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-mono text-xs font-semibold text-slate-500 tabular-nums">
                            {m.MachineID}
                          </div>
                          <div className="font-semibold text-slate-900">{m.MachineName}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-slate-900">{cus ? cus.CusName : m.CusID}</div>
                          <div className="text-xs text-slate-500">
                            {m.Location || '—'} · ผู้รับผิดชอบ:{' '}
                            {formatAssignedTargetLabel(m.AssignedTech, users)}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className="text-slate-800">{m.Model || '—'}</div>
                          <div className="font-mono text-slate-500">{m.SerialNo || '—'}</div>
                        </td>
                        <td className="py-3 px-4">
                          <DueStateText nextPMDate={m.NextPMDate} />
                          <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                            {formatThaiDate(m.NextPMDate)} (ทุก {m.PMCycleDays} วัน)
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <MachineStatusText status={m.Status} />
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => onStartPMForMachine(m.MachineID)}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <ClipboardCheck className="w-3.5 h-3.5" />
                              <span>ตรวจ PM</span>
                            </button>
                            {onStartJobReportForMachine && (
                              <button
                                type="button"
                                onClick={() => onStartJobReportForMachine(m.MachineID)}
                                title="เปิดใบแจ้งซ่อม / Job Report"
                                className="px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <FileWarning className="w-3.5 h-3.5" />
                                <span>Job</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setHistoryTab('all');
                                setHistoryMachine(m);
                              }}
                              title="ประวัติ PM"
                              className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                            >
                              <History className="w-4 h-4" />
                            </button>
                            {access.isAdmin && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(m)}
                                  title="แก้ไข"
                                  className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMachine(m)}
                                  title="ลบ"
                                  className="p-2 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Card List */}
          <div className="lg:hidden space-y-3">
            {filteredMachines.map((m) => {
              const cus = customerMap.get(m.CusID);
              return (
                <div
                  key={m.MachineID + m.rowNumber}
                  className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-semibold text-slate-500 tabular-nums">
                        {m.MachineID} {m.SerialNo ? `· S/N ${m.SerialNo}` : ''}
                      </div>
                      <h3 className="text-base font-semibold text-slate-900 mt-0.5">
                        {m.MachineName}
                      </h3>
                      <div className="text-xs text-slate-600 mt-0.5">
                        {cus ? cus.CusName : m.CusID}
                        {m.Location ? ` · ${m.Location}` : ''}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        ผู้รับผิดชอบ: {formatAssignedTargetLabel(m.AssignedTech, users)}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 border-t border-slate-100">
                    <DueStateText nextPMDate={m.NextPMDate} />
                    <span className="text-slate-300">·</span>
                    <MachineStatusText status={m.Status} />
                  </div>

                  <div className="grid grid-cols-4 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onStartPMForMachine(m.MachineID)}
                      className="col-span-2 min-h-[44px] px-3 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center justify-center gap-1.5"
                    >
                      <ClipboardCheck className="w-4 h-4" />
                      <span>ตรวจ PM</span>
                    </button>
                    {onStartJobReportForMachine && (
                      <button
                        type="button"
                        onClick={() => onStartJobReportForMachine(m.MachineID)}
                        className="min-h-[44px] px-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg inline-flex items-center justify-center gap-1"
                      >
                        <FileWarning className="w-4 h-4" />
                        <span>Job</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                                setHistoryTab('all');
                                setHistoryMachine(m);
                              }}
                      className={`${
                        onStartJobReportForMachine
                          ? access.isAdmin
                            ? ''
                            : ''
                          : access.isAdmin
                          ? ''
                          : 'col-span-2'
                      } min-h-[44px] px-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center justify-center gap-1`}
                    >
                      <History className="w-4 h-4" />
                      <span>ประวัติ</span>
                    </button>
                    {access.isAdmin && (
                      <button
                        type="button"
                        onClick={() => openEditModal(m)}
                        className={`${
                          onStartJobReportForMachine ? 'col-span-4' : ''
                        } min-h-[44px] px-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center justify-center gap-1`}
                      >
                        <Edit3 className="w-4 h-4" />
                        <span>แก้ไขข้อมูลเครื่อง</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Add / Edit Machine Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveSubmit}
            className="w-full sm:max-w-xl max-h-[92vh] bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 shadow-xl flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">
                {editingMachine ? `แก้ไขเครื่องจักร · ${editingMachine.MachineID}` : 'เพิ่มเครื่องจักรใหม่'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    รหัสเครื่องจักร (MachineID) *
                  </label>
                  <input
                    type="text"
                    value={fMachineID}
                    onChange={(e) => setFMachineID(e.target.value)}
                    required
                    className="w-full h-11 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    ลูกค้า (CusID) *
                  </label>
                  <select
                    value={fCusID}
                    onChange={(e) => setFCusID(e.target.value)}
                    required
                    className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="">-- เลือกลูกค้า --</option>
                    {customers.map((c) => (
                      <option key={c.CusID + c.rowNumber} value={c.CusID}>
                        {c.CusID} · {c.CusName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  ชื่อเครื่องจักร *
                </label>
                <input
                  type="text"
                  value={fMachineName}
                  onChange={(e) => setFMachineName(e.target.value)}
                  required
                  placeholder="เช่น เครื่องปั๊มลมสกรู 30HP"
                  className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">ยี่ห้อ (BRAND)</label>
                  <input
                    type="text"
                    value={fBrand}
                    onChange={(e) => setFBrand(e.target.value)}
                    placeholder="เช่น KAESER"
                    className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">รุ่น (MODEL)</label>
                  <input
                    type="text"
                    value={fModel}
                    onChange={(e) => setFModel(e.target.value)}
                    placeholder="เช่น SK.24"
                    className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">SERIAL No.</label>
                  <input
                    type="text"
                    value={fSerialNo}
                    onChange={(e) => setFSerialNo(e.target.value)}
                    placeholder="เช่น 1640"
                    className="w-full h-11 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">PART No.</label>
                  <input
                    type="text"
                    value={fPartNo}
                    onChange={(e) => setFPartNo(e.target.value)}
                    placeholder="เช่น SK"
                    className="w-full h-11 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">POWER (KW.)</label>
                  <input
                    type="text"
                    value={fPowerKW}
                    onChange={(e) => setFPowerKW(e.target.value)}
                    placeholder="15"
                    className="w-full h-11 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">VOLTAGE (V.)</label>
                  <input
                    type="text"
                    value={fVoltageV}
                    onChange={(e) => setFVoltageV(e.target.value)}
                    placeholder="400"
                    className="w-full h-11 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">PRESSURE (BAR)</label>
                  <input
                    type="text"
                    value={fPressureBar}
                    onChange={(e) => setFPressureBar(e.target.value)}
                    placeholder="8.0"
                    className="w-full h-11 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    จุดติดตั้ง / แผนก
                  </label>
                  <input
                    type="text"
                    value={fLocation}
                    onChange={(e) => setFLocation(e.target.value)}
                    placeholder="เช่น อาคารผลิต A โซน 1"
                    className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    รอบการตรวจ PM (วัน)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={fCycleDays}
                    onChange={(e) => setFCycleDays(e.target.value)}
                    className="w-full h-11 px-3 text-sm tabular-nums bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    ตรวจ PM ล่าสุด
                  </label>
                  <input
                    type="date"
                    value={fLastPMDate}
                    onChange={(e) => setFLastPMDate(e.target.value)}
                    className="w-full h-11 px-3 text-sm tabular-nums bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    กำหนด PM ถัดไป
                  </label>
                  <input
                    type="date"
                    value={fNextPMDate}
                    onChange={(e) => setFNextPMDate(e.target.value)}
                    className="w-full h-11 px-3 text-sm tabular-nums bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">สถานะ</label>
                  <select
                    value={fStatus}
                    onChange={(e) => setFStatus(e.target.value as MachineStatus)}
                    className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="Normal">ทำงานปกติ</option>
                    <option value="Attention">ต้องติดตามแก้ไข</option>
                    <option value="Breakdown">หยุดใช้งาน / รอซ่อม</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  ทีม / ช่างผู้รับผิดชอบคิวงาน PM (AssignedTech)
                </label>
                <select
                  value={fAssignedTech}
                  onChange={(e) => setFAssignedTech(e.target.value)}
                  className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  <option value="">-- ยังไม่มอบหมายทีม / ช่าง --</option>
                  <optgroup label="มอบหมายให้ทีม (ไม่ระบุคน — ทุกคนในทีมเห็นและตรวจแทนกันได้)">
                    {PM_FIELD_TEAMS.map((teamCode) => (
                      <option key={teamCode} value={`ทีม ${teamCode}`}>
                        ทีม {teamCode}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="มอบหมายให้ช่างรายบุคคล">
                    {users.map((u) => {
                      const teamCode = normalizeTeamCode(u.Team);
                      return (
                        <option key={u.UserID + u.rowNumber} value={u.users}>
                          {u.users}
                          {teamCode ? ` · ทีม ${teamCode}` : ''}
                          {u.Role ? ` (${u.Role})` : ''}
                        </option>
                      );
                    })}
                  </optgroup>
                  {fAssignedTech &&
                    !PM_FIELD_TEAMS.some((t) => `ทีม ${t}` === fAssignedTech) &&
                    !users.some((u) => u.users === fAssignedTech) && (
                      <option value={fAssignedTech}>{fAssignedTech}</option>
                    )}
                </select>
              </div>
            </div>

            <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                {editingMachine ? 'บันทึกการแก้ไข' : 'เพิ่มเครื่องจักร'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Machine History Modal */}
      {historyMachine && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-2xl max-h-[88vh] bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 shadow-xl flex flex-col overflow-hidden">
            <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-200">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-semibold text-slate-900">
                    ประวัติเครื่องจักร · {historyMachine.MachineID}
                  </h3>
                  <MachineStatusText status={historyMachine.Status} />
                </div>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  {historyMachine.MachineName}
                  {historyMachine.SerialNo ? ` · S/N ${historyMachine.SerialNo}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryMachine(null)}
                className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
                {(
                  [
                    { id: 'all', label: `ทั้งหมด (${machineJobReports.length + machineLogs.length})` },
                    { id: 'job', label: `ใบแจ้งซ่อม & สถานะ (${machineJobReports.length})` },
                    { id: 'pm', label: `ตรวจ PM (${machineLogs.length})` },
                    { id: 'consumables', label: 'วิเคราะห์อะไหล่ (13,14,15,17)' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setHistoryTab(t.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                      historyTab === t.id
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {onStartJobReportForMachine && (
                <button
                  type="button"
                  onClick={() => {
                    const mId = historyMachine.MachineID;
                    setHistoryMachine(null);
                    onStartJobReportForMachine(mId);
                  }}
                  className="min-h-[34px] px-3 py-1 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <FileWarning className="w-3.5 h-3.5" />
                  <span>เปิดใบแจ้งซ่อม / อัปเดตสถานะ</span>
                </button>
              )}
            </div>

            <div className="overflow-y-auto divide-y divide-slate-200">
              {historyTab === 'consumables' ? (
                <ConsumablesAnalysisPanel
                  machineId={historyMachine.MachineID}
                  logs={logs}
                  onViewLog={(log) => {
                    setHistoryMachine(null);
                    onViewLog(log);
                  }}
                  compact
                />
              ) : combinedMachineHistory.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  ยังไม่มีประวัติการตรวจเช็กหรือใบแจ้งซ่อมสำหรับเครื่องจักรนี้
                </div>
              ) : (
                combinedMachineHistory.map((item) => {
                  if (item.kind === 'job') {
                    const r = item.report;
                    return (
                      <button
                        key={`job-${r.ReportID}-${r.rowNumber}`}
                        type="button"
                        onClick={() => {
                          setHistoryMachine(null);
                          onViewJobReport?.(r);
                        }}
                        className="w-full text-left p-4 sm:px-5 hover:bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-semibold text-red-700">
                              {r.ReportID}
                            </span>
                            <span className="font-semibold text-slate-700">
                              {r.ReportType === 'EMERGENCY' ? 'EMERGENCY JOB' : 'JOB REPORT'}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="text-slate-500 tabular-nums">
                              {formatThaiDate(r.ServiceDate || r.NotifyDate)}
                            </span>
                          </div>
                          <div className="text-sm font-medium text-slate-900 truncate">
                            ปัญหา: {r.ReportedProblem || '—'}
                          </div>
                          <div className="text-xs text-slate-600 line-clamp-2">
                            {r.ActionTaken ? `แก้ไข: ${r.ActionTaken}` : '—'}
                            {r.Technician ? ` · ช่าง: ${r.Technician}` : ''}
                          </div>
                        </div>
                        <div className="shrink-0 flex flex-col sm:items-end gap-1">
                          {r.MachineStatusAfter ? (
                            <MachineStatusText status={r.MachineStatusAfter} />
                          ) : (
                            <span className="text-xs text-slate-400">ไม่เปลี่ยนสถานะ</span>
                          )}
                        </div>
                      </button>
                    );
                  }

                  const log = item.log;
                  return (
                    <button
                      key={`pm-${log.LogID}-${log.rowNumber}`}
                      type="button"
                      onClick={() => {
                        setHistoryMachine(null);
                        onViewLog(log);
                      }}
                      className="w-full text-left p-4 sm:px-5 hover:bg-slate-50 flex items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="text-xs font-mono text-slate-500 tabular-nums">
                          {log.LogID} · {formatThaiDate(log.PMDate)}
                        </div>
                        <div className="text-sm font-medium text-slate-900 truncate">
                          {log.PMType} · ผู้ตรวจ: {log.Technician}
                        </div>
                        {log.Findings && (
                          <div className="text-xs text-slate-600 truncate">{log.Findings}</div>
                        )}
                      </div>
                      <OverallResultText result={log.OverallResult} />
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
