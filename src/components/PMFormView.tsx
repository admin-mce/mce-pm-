import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Loader2,
  MapPin,
  MessageSquarePlus,
  Phone,
  Printer,
  Search,
  ThermometerSun,
  Wrench,
  X,
} from 'lucide-react';
import {
  MCE_CHECKLIST_SPECS,
  MCE_SPEC_BY_ID,
  MCE_SPEC_BY_ORDER,
  MCEChecklistSpec,
} from '../data/mceChecklistSchema';
import {
  CheckItemResult,
  ChecklistTemplateItem,
  ConfirmationRequest,
  Customer,
  Machine,
  OverallPMResult,
  PMCheckItemEntry,
  SpreadsheetMeta,
  TechUser,
  UserAccessContext,
} from '../types/pm';
import {
  submitPMLogAndSyncMachine,
  updatePMLogAndSyncMachine,
} from '../services/sheetsApi';
import {
  doesMachineBelongToUser,
  extractAssignedTeamCode,
  formatAssignedTargetLabel,
  normalizeTeamCode,
  PM_FIELD_TEAMS,
} from '../utils/access';
import {
  formatCheckItemsForSheet,
  parseCheckItemsField,
} from '../utils/checkItemsFormat';
import { formatSignatureSummaryText } from '../utils/signature';
import { formatThaiDate, getTodayISO } from '../utils/date';
import { downloadMCEPdf, printMCEViaIframe } from '../utils/printReport';
import {
  evaluateSingleMachineAlert,
  getStandardResetHoursForOrder,
  MachineAlertSummary,
} from '../utils/sparePartAlertEngine';
import { MachineStatus, PMLog } from '../types/pm';
import { SignaturePad } from './SignaturePad';

interface PMFormViewProps {
  meta: SpreadsheetMeta;
  customers: Customer[];
  machines: Machine[];
  checklists: ChecklistTemplateItem[];
  users: TechUser[];
  access: UserAccessContext;
  defaultTechnician: string;
  preselectedMachineId?: string | null;
  editingLog?: PMLog | null;
  allLogs?: PMLog[];
  onCancelEdit?: () => void;
  onRequestConfirmation: (req: ConfirmationRequest) => void;
  onSavedSuccess: (
    updatedMeta?: SpreadsheetMeta,
    savedRecord?: { log: PMLog; machine: Machine }
  ) => Promise<void>;
}

interface ResolvedChecklistRow {
  templateId: string;
  order: number;
  category: string;
  itemName: string;
  spec?: MCEChecklistSpec;
}

export const PMFormView: React.FC<PMFormViewProps> = ({
  meta,
  customers,
  machines,
  checklists,
  users,
  access,
  defaultTechnician,
  preselectedMachineId,
  editingLog = null,
  allLogs = [],
  onCancelEdit,
  onRequestConfirmation,
  onSavedSuccess,
}) => {
  const [selectedCusID, setSelectedCusID] = useState<string>('');
  const [selectedMachineID, setSelectedMachineID] = useState<string>('');
  const [machineQuery, setMachineQuery] = useState<string>('');
  const [showAllMachinesForTech, setShowAllMachinesForTech] = useState<boolean>(false);

  const [pmDate, setPmDate] = useState<string>(getTodayISO());
  const [pmType, setPmType] = useState<string>('PM ตามรอบปกติ');
  const [attn, setAttn] = useState<string>('');
  const [term, setTerm] = useState<string>('');
  const [totalHrs, setTotalHrs] = useState<string>('');
  const [loadHrs, setLoadHrs] = useState<string>('');
  const [technician, setTechnician] = useState<string>(
    users[0]?.users || defaultTechnician
  );
  const [isCustomTechnician, setIsCustomTechnician] = useState<boolean>(false);
  const [overallResult, setOverallResult] = useState<OverallPMResult | ''>('');
  const [findings, setFindings] = useState<string>('');
  const [actionTaken, setActionTaken] = useState<string>('');
  const [nextPMDate, setNextPMDate] = useState<string>('');
  const [nextAssignedTech, setNextAssignedTech] = useState<string>('');
  const [hasManuallySetNextTeam, setHasManuallySetNextTeam] = useState<boolean>(false);
  const [signatureName, setSignatureName] = useState<string>('');
  const [technicianSignature, setTechnicianSignature] = useState<string>('');
  const [expandedNotes, setExpandedNotes] = useState<Record<number, boolean>>({});
  const [showValidation, setShowValidation] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [lastSavedSnapshot, setLastSavedSnapshot] = useState<{
    log: PMLog;
    machine?: Machine;
    customer?: Customer;
    items: PMCheckItemEntry[];
  } | null>(null);
  const [lastSavedAlertSummary, setLastSavedAlertSummary] =
    useState<MachineAlertSummary | null>(null);
  const [pdfBusyAction, setPdfBusyAction] = useState<'pdf' | 'print' | null>(null);
  const [postSaveNotice, setPostSaveNotice] = useState<string | null>(null);

  // Merge Google Sheet checklist rows with MCE structured measurement specs
  const resolvedRows: ResolvedChecklistRow[] = useMemo(() => {
    const source = checklists.length > 0 ? checklists : [];
    if (source.length === 0) {
      return MCE_CHECKLIST_SPECS.map((s) => ({
        templateId: s.templateId,
        order: s.order,
        category: s.category,
        itemName: s.itemName,
        spec: s,
      }));
    }

    return source.map((item, idx) => {
      const order = item.ItemOrder || idx + 1;
      const spec = MCE_SPEC_BY_ID.get(item.TemplateID) ?? MCE_SPEC_BY_ORDER.get(order);
      return {
        templateId: item.TemplateID || `ITEM-${order}`,
        order,
        category: item.Category,
        itemName: item.ItemName,
        spec,
      };
    });
  }, [checklists]);

  const [checkEntries, setCheckEntries] = useState<PMCheckItemEntry[]>([]);

  useEffect(() => {
    if (editingLog) {
      const parsedItems = parseCheckItemsField(editingLog.CheckItemsJSON);
      const byOrder = new Map<number, PMCheckItemEntry>();
      const byId = new Map<string, PMCheckItemEntry>();
      parsedItems.forEach((it, idx) => {
        if (it.order) byOrder.set(it.order, it);
        else byOrder.set(idx + 1, it);
        if (it.templateId) byId.set(it.templateId, it);
      });

      const hydrated = resolvedRows.map((row) => {
        const prev = byId.get(row.templateId) ?? byOrder.get(row.order);
        if (prev) {
          return {
            templateId: row.templateId,
            order: row.order,
            category: row.category,
            itemName: row.itemName,
            result: prev.result,
            selectedChoice:
              prev.selectedChoice ||
              (prev.result === 'PASS'
                ? row.spec?.passLabel ?? 'O.K.'
                : prev.result === 'FIX'
                ? row.spec?.altLabel ?? 'แก้ไข'
                : prev.result === 'NA'
                ? 'N/A'
                : ''),
            measurements: prev.measurements ?? {},
            note: prev.note ?? '',
          };
        }
        return {
          templateId: row.templateId,
          order: row.order,
          category: row.category,
          itemName: row.itemName,
          result: '' as CheckItemResult,
          selectedChoice: '',
          measurements: {},
          note: '',
        };
      });

      setCheckEntries(hydrated);
      setSelectedCusID(editingLog.CusID);
      setSelectedMachineID(editingLog.MachineID);
      setPmDate(editingLog.PMDate || getTodayISO());
      setPmType(editingLog.PMType || 'PM ตามรอบปกติ');
      setAttn(editingLog.ATTN ?? '');
      setTerm(editingLog.Term ?? '');
      setTotalHrs(editingLog.TotalHrs ?? '');
      setLoadHrs(editingLog.LoadHrs ?? '');
      setOverallResult(editingLog.OverallResult);
      setFindings(editingLog.Findings ?? '');
      setActionTaken(editingLog.ActionTaken ?? '');
      setNextPMDate(editingLog.NextPMDate || '');
      setSignatureName(editingLog.SignatureName ?? '');
      setTechnicianSignature(editingLog.TechnicianSignature ?? '');
      const techName = editingLog.Technician || defaultTechnician;
      setTechnician(techName);
      setIsCustomTechnician(
        Boolean(users.length > 0 && techName && !users.some((u) => u.users === techName))
      );
      setShowValidation(false);
      setFormError(null);
      return;
    }

    setOverallResult('');
    setShowValidation(false);
    setCheckEntries(
      resolvedRows.map((row) => ({
        templateId: row.templateId,
        order: row.order,
        category: row.category,
        itemName: row.itemName,
        result: '',
        selectedChoice: '',
        measurements: {},
        note: '',
      }))
    );
  }, [resolvedRows, editingLog, users, defaultTechnician]);

  useEffect(() => {
    if (editingLog) return;
    if (access.matchedUser && !isCustomTechnician) {
      setTechnician(access.matchedUser.users);
      return;
    }
    if (users.length > 0 && !isCustomTechnician) {
      const stillValid = users.some((u) => u.users === technician);
      if (!stillValid) {
        const matchedDefault = users.find(
          (u) => u.users.toLowerCase() === defaultTechnician.toLowerCase()
        );
        setTechnician(matchedDefault?.users ?? users[0].users);
      }
    }
  }, [editingLog, access.matchedUser, users, defaultTechnician, isCustomTechnician, technician]);

  const resolveDefaultNextTeam = (machine?: Machine, techName?: string): string => {
    if (machine?.AssignedTech) {
      const directTeam = extractAssignedTeamCode(machine.AssignedTech);
      if (directTeam) return `ทีม ${directTeam}`;
      const matchedOwner = users.find(
        (u) => u.users.trim().toLowerCase() === machine.AssignedTech!.trim().toLowerCase()
      );
      const ownerTeam = normalizeTeamCode(matchedOwner?.Team);
      if (ownerTeam) return `ทีม ${ownerTeam}`;
      return machine.AssignedTech.trim();
    }
    const activeTechName = (techName ?? technician).trim().toLowerCase();
    const matchedInspector = users.find(
      (u) => u.users.trim().toLowerCase() === activeTechName
    );
    const inspectorTeam = normalizeTeamCode(matchedInspector?.Team) || access.team;
    return inspectorTeam ? `ทีม ${inspectorTeam}` : '';
  };

  useEffect(() => {
    if (editingLog) {
      const m = machines.find((x) => x.MachineID === editingLog.MachineID);
      setNextAssignedTech(resolveDefaultNextTeam(m, editingLog.Technician));
      setHasManuallySetNextTeam(false);
      return;
    }
    if (preselectedMachineId) {
      const m = machines.find((x) => x.MachineID === preselectedMachineId);
      if (m) {
        setSelectedCusID(m.CusID);
        setSelectedMachineID(m.MachineID);
        setNextPMDate('');
        setNextAssignedTech(resolveDefaultNextTeam(m));
        setHasManuallySetNextTeam(false);
      }
    }
  }, [editingLog, preselectedMachineId, machines]);

  const customerMap = useMemo(
    () => new Map(customers.map((c) => [c.CusID, c])),
    [customers]
  );

  const selectableCustomers = useMemo(() => {
    if (access.isAdmin) {
      return customers;
    }
    const eligibleMachines = showAllMachinesForTech
      ? machines
      : machines.filter((m) => doesMachineBelongToUser(m, access, users));

    const allowedCusIds = new Set(eligibleMachines.map((m) => m.CusID));
    if (editingLog?.CusID) {
      allowedCusIds.add(editingLog.CusID);
    }
    if (preselectedMachineId) {
      const pre = machines.find((m) => m.MachineID === preselectedMachineId);
      if (pre?.CusID) allowedCusIds.add(pre.CusID);
    }
    return customers.filter((c) => allowedCusIds.has(c.CusID));
  }, [
    access,
    customers,
    machines,
    users,
    showAllMachinesForTech,
    editingLog,
    preselectedMachineId,
  ]);

  const filteredMachines = useMemo(() => {
    const q = machineQuery.trim().toLowerCase();
    return machines.filter((m) => {
      if (
        !access.isAdmin &&
        !showAllMachinesForTech &&
        !preselectedMachineId &&
        !editingLog &&
        !doesMachineBelongToUser(m, access, users)
      ) {
        return false;
      }
      if (selectedCusID && m.CusID !== selectedCusID) return false;
      if (!q) return true;
      const cus = customerMap.get(m.CusID);
      return (
        m.MachineID.toLowerCase().includes(q) ||
        m.MachineName.toLowerCase().includes(q) ||
        m.SerialNo.toLowerCase().includes(q) ||
        m.Model.toLowerCase().includes(q) ||
        (cus?.CusName.toLowerCase().includes(q) ?? false)
      );
    });
  }, [
    machines,
    users,
    access,
    showAllMachinesForTech,
    preselectedMachineId,
    editingLog,
    selectedCusID,
    machineQuery,
    customerMap,
  ]);

  const selectedMachine = machines.find((m) => m.MachineID === selectedMachineID);
  const selectedCustomer = selectedMachine
    ? customerMap.get(selectedMachine.CusID)
    : selectedCusID
    ? customerMap.get(selectedCusID)
    : undefined;

  const previousRoundSummary = useMemo(() => {
    if (!selectedMachine) return null;
    const normSerial = (selectedMachine.SerialNo ?? '').trim().toLowerCase();
    const relatedMachineIds = new Set<string>([selectedMachine.MachineID]);
    if (normSerial) {
      machines.forEach((m) => {
        if ((m.SerialNo ?? '').trim().toLowerCase() === normSerial) {
          relatedMachineIds.add(m.MachineID);
        }
      });
    }

    const candidates = allLogs
      .filter((l) => {
        if (!relatedMachineIds.has(l.MachineID)) return false;
        if (editingLog) {
          if (l.LogID === editingLog.LogID) return false;
          if (editingLog.PMDate && l.PMDate > editingLog.PMDate) return false;
          if (
            editingLog.PMDate &&
            l.PMDate === editingLog.PMDate &&
            editingLog.rowNumber &&
            l.rowNumber >= editingLog.rowNumber
          ) {
            return false;
          }
        }
        return true;
      })
      .sort(
        (a, b) =>
          (b.PMDate || '').localeCompare(a.PMDate || '') ||
          b.rowNumber - a.rowNumber
      );

    const prevLog = candidates[0];
    if (!prevLog) return null;

    const meter = prevLog.MeterReading || '';
    const fallbackTotal = meter.match(/Total:\s*([^\s·]+)\s*Hrs/i)?.[1] ?? '';
    const fallbackLoad = meter.match(/Load:\s*([^\s·]+)\s*Hrs/i)?.[1] ?? '';

    const prevTotalHrs = (prevLog.TotalHrs ?? '').trim() || fallbackTotal;
    const prevLoadHrs = (prevLog.LoadHrs ?? '').trim() || fallbackLoad;
    const prevTerm = (prevLog.Term ?? '').trim();

    return {
      pmDate: prevLog.PMDate,
      totalHrs: prevTotalHrs,
      loadHrs: prevLoadHrs,
      term: prevTerm,
    };
  }, [selectedMachine, machines, allLogs, editingLog]);

  useEffect(() => {
    if (editingLog || hasManuallySetNextTeam) return;
    if (selectedMachine && !selectedMachine.AssignedTech) {
      setNextAssignedTech(resolveDefaultNextTeam(selectedMachine, technician));
    }
  }, [technician, selectedMachine, editingLog, hasManuallySetNextTeam, users, access.team]);

  const handleSelectMachine = (machine: Machine) => {
    setSelectedMachineID(machine.MachineID);
    setSelectedCusID(machine.CusID);
    setNextAssignedTech(resolveDefaultNextTeam(machine));
    setHasManuallySetNextTeam(false);
    setFormError(null);
  };

  const handleDateChange = (newDate: string) => {
    setPmDate(newDate);
  };

  const isValidNumericInput = (raw: string): boolean => {
    const trimmed = raw.trim();
    if (!trimmed) return true;
    const normalized = trimmed.replace(/,/g, '');
    if (!/^-?\d+(?:\.\d+)?$/.test(normalized)) return false;
    return Number.isFinite(Number(normalized));
  };

  const updateCheckResult = (
    idx: number,
    result: Exclude<CheckItemResult, ''>,
    choiceLabel: string
  ) => {
    setFormError(null);
    const specFields = resolvedRows[idx]?.spec?.fields ?? [];
    setCheckEntries((prev) => {
      const currentOilType =
        prev.find((e) => e.order === 17)?.measurements?.oilType?.trim() ?? '';
      const updated = prev.map((entry, i) => {
        if (i !== idx) return entry;
        const isUnchecking = entry.result === result;
        const nextResult: CheckItemResult = isUnchecking ? '' : result;
        const nextChoice = isUnchecking ? '' : choiceLabel;
        const nextMeasurements = { ...(entry.measurements ?? {}) };
        specFields.forEach((f) => {
          if (f.showWhenResult && f.showWhenResult !== nextResult) {
            delete nextMeasurements[f.key];
          }
        });

        // When technician selects "Changed" on a tracked filter/part, reset remaining hours (from empty/0/old value) to standard interval
        if (
          !isUnchecking &&
          nextResult === 'FIX' &&
          /changed|เปลี่ยน/i.test(nextChoice) &&
          typeof entry.order === 'number'
        ) {
          const itemOilType =
            entry.order === 17
              ? (nextMeasurements.oilType?.trim() || currentOilType)
              : currentOilType;
          const stdReset = getStandardResetHoursForOrder(entry.order, itemOilType);
          if (stdReset) {
            const rawExisting = (nextMeasurements[stdReset.fieldKey] ?? '').trim();
            const parsedExisting = Number(rawExisting.replace(/,/g, ''));
            if (
              !rawExisting ||
              !Number.isFinite(parsedExisting) ||
              parsedExisting <= 0 ||
              entry.result !== 'FIX'
            ) {
              nextMeasurements[stdReset.fieldKey] = String(stdReset.hours);
            }
          }
        }

        return {
          ...entry,
          result: nextResult,
          selectedChoice: nextChoice,
          measurements: nextMeasurements,
        };
      });
      if (result === 'FIX' && overallResult === 'PASS') {
        setOverallResult('FIX_REQUIRED');
      }
      return updated;
    });
  };

  const updateMeasurement = (
    idx: number,
    fieldKey: string,
    value: string
  ) => {
    setFormError(null);
    setCheckEntries((prev) => {
      const targetOrder = prev[idx]?.order;
      const isChangingOilType = targetOrder === 17 && fieldKey === 'oilType';

      return prev.map((entry, i) => {
        if (i === idx) {
          const nextMeasurements = {
            ...(entry.measurements ?? {}),
            [fieldKey]: value,
          };
          if (fieldKey === 'oilType' && value !== 'อื่นๆ') {
            nextMeasurements.oilTypeOther = '';
          }
          if (
            isChangingOilType &&
            entry.result === 'FIX' &&
            /changed|เปลี่ยน/i.test(entry.selectedChoice ?? '')
          ) {
            const stdReset = getStandardResetHoursForOrder(17, value);
            if (stdReset) {
              const curr = (nextMeasurements[stdReset.fieldKey] ?? '').trim();
              if (!curr || curr === '0' || ['1000', '3000', '5000'].includes(curr)) {
                nextMeasurements[stdReset.fieldKey] = String(stdReset.hours);
              }
            }
          }
          return {
            ...entry,
            measurements: nextMeasurements,
          };
        }

        // Keep Oil filter (14) and Oil separator (15) standard reset hours in sync with Oil Type when Changed is active
        if (
          isChangingOilType &&
          (entry.order === 14 || entry.order === 15) &&
          entry.result === 'FIX' &&
          /changed|เปลี่ยน/i.test(entry.selectedChoice ?? '')
        ) {
          const stdReset = getStandardResetHoursForOrder(entry.order, value);
          if (stdReset) {
            const nextMeasurements = { ...(entry.measurements ?? {}) };
            const curr = (nextMeasurements[stdReset.fieldKey] ?? '').trim();
            if (!curr || curr === '0' || ['3000', '5000', '6000'].includes(curr)) {
              nextMeasurements[stdReset.fieldKey] = String(stdReset.hours);
              return { ...entry, measurements: nextMeasurements };
            }
          }
        }

        return entry;
      });
    });
  };

  const updateCheckItemNote = (idx: number, note: string) => {
    setCheckEntries((prev) =>
      prev.map((entry, i) => (i === idx ? { ...entry, note } : entry))
    );
  };

  const clearAllChecks = () => {
    setCheckEntries((prev) =>
      prev.map((e) => ({
        ...e,
        result: '',
        selectedChoice: '',
      }))
    );
  };

  const groupedChecklist = useMemo(() => {
    const groups: Array<{
      category: string;
      items: Array<{ entry: PMCheckItemEntry; row: ResolvedChecklistRow; index: number }>;
    }> = [];
    checkEntries.forEach((entry, index) => {
      const row = resolvedRows[index];
      if (!row) return;
      let group = groups.find((g) => g.category === entry.category);
      if (!group) {
        group = { category: entry.category, items: [] };
        groups.push(group);
      }
      group.items.push({ entry, row, index });
    });
    return groups;
  }, [checkEntries, resolvedRows]);

  const rowHasChoices = (idx: number) => resolvedRows[idx]?.spec?.hasChoiceButtons !== false;

  const passCount = checkEntries.filter((e) => e.result === 'PASS').length;
  const fixCount = checkEntries.filter((e) => e.result === 'FIX').length;
  const naCount = checkEntries.filter((e) => e.result === 'NA').length;
  const totalCheckableCount = checkEntries.filter((_, idx) => rowHasChoices(idx)).length;
  const uncheckedCount = checkEntries.filter((e, idx) => rowHasChoices(idx) && !e.result).length;
  const checkedCount = totalCheckableCount - uncheckedCount;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSavedBanner(null);
    setShowValidation(true);

    if (!selectedMachine) {
      setFormError('กรุณาเลือกเครื่องจักรที่ต้องการตรวจเช็ก PM');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (!technician.trim()) {
      setFormError('กรุณาระบุชื่อช่างผู้ตรวจเช็ก');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const missingOrders = checkEntries
      .map((entry, idx) =>
        rowHasChoices(idx) && !entry.result ? entry.order ?? idx + 1 : null
      )
      .filter((n): n is number => n !== null);
    if (missingOrders.length > 0) {
      const preview = missingOrders.slice(0, 8).join(', ');
      setFormError(
        `กรุณากดเลือกผลตรวจเช็กให้ครบทุกข้อก่อนบันทึก (ยังไม่ได้เลือก ${missingOrders.length} ข้อ: ข้อ ${preview}${
          missingOrders.length > 8 ? ' ...' : ''
        })`
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const invalidNumericLabels: string[] = [];
    if (!isValidNumericInput(totalHrs)) {
      invalidNumericLabels.push('TOTAL Hrs.');
    }
    if (!isValidNumericInput(loadHrs)) {
      invalidNumericLabels.push('LOAD Hrs.');
    }
    checkEntries.forEach((entry, idx) => {
      const row = resolvedRows[idx];
      const fields = row?.spec?.fields ?? [];
      fields.forEach((field) => {
        if (field.type !== 'number') return;
        if (
          field.showWhen &&
          (entry.measurements?.[field.showWhen.key] ?? '') !== field.showWhen.equals
        ) {
          return;
        }
        if (field.showWhenResult && field.showWhenResult !== entry.result) {
          return;
        }
        const val = entry.measurements?.[field.key] ?? '';
        if (!isValidNumericInput(val)) {
          invalidNumericLabels.push(`ข้อ ${row.order} (${field.label})`);
        }
      });
    });

    if (invalidNumericLabels.length > 0) {
      const preview = invalidNumericLabels.slice(0, 5).join(', ');
      setFormError(
        `ระบุผิดประเภท: ช่องข้อมูลตัวเลขต่อไปนี้ต้องกรอกเป็นตัวเลขเท่านั้น (${preview}${
          invalidNumericLabels.length > 5 ? ` และอีก ${invalidNumericLabels.length - 5} ช่อง` : ''
        })`
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (!overallResult) {
      setFormError('กรุณาเลือก "สรุปผลสภาพเครื่องจักร" ในหัวข้อที่ 4 ก่อนบันทึก');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (!nextPMDate) {
      setFormError('กรุณากำหนดวัน PM ครั้งถัดไปในหัวข้อที่ 4');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const finalizedOverallResult: OverallPMResult = overallResult;
    const isEdit = Boolean(editingLog);
    const logId = editingLog
      ? editingLog.LogID
      : `PM-${pmDate.replace(/-/g, '')}-${String(Math.floor(100 + Math.random() * 900))}`;
    const meterSummary = [
      totalHrs.trim() ? `Total: ${totalHrs.trim()} Hrs` : '',
      loadHrs.trim() ? `Load: ${loadHrs.trim()} Hrs` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    const resultLabel =
      finalizedOverallResult === 'PASS'
        ? 'ผ่านเกณฑ์ปกติ'
        : finalizedOverallResult === 'FIX_REQUIRED'
        ? 'ต้องแก้ไขเพิ่มเติม'
        : 'ไม่ผ่าน — ระงับใช้งาน';

    const hasNewerLogForMachine =
      isEdit &&
      allLogs.some(
        (l) =>
          l.LogID !== editingLog!.LogID &&
          l.MachineID === selectedMachine.MachineID &&
          l.PMDate > pmDate
      );

    onRequestConfirmation({
      title: isEdit ? 'ยืนยันการแก้ไขใบงานตรวจเช็ก PM' : 'ยืนยันการบันทึกใบงานตรวจเช็ก PM',
      description: isEdit
        ? `ระบบจะอัปเดตข้อมูลใบงาน ${logId} ในแท็บ ${meta.tabs.logs} (แถวที่ ${editingLog?.rowNumber})${
            hasNewerLogForMachine ? '' : ' พร้อมซิงก์สถานะเครื่องจักรล่าสุด'
          }`
        : 'ระบบจะบันทึกข้อมูลทั้งสรุปผลตรวจและแบบแยก 32 คอลัมน์ลงในแท็บ PM_Logs พร้อมอัปเดตวันครบกำหนด PM ถัดไปของเครื่องจักร',
      sheetTabSummary: `แท็บ: ${meta.tabs.logs}${
        hasNewerLogForMachine ? '' : ` และ ${meta.tabs.machines}`
      }`,
      details: [
        { label: 'เลขที่ใบงาน', value: logId },
        {
          label: 'เครื่องจักร',
          value: `${selectedMachine.MachineID} · ${selectedMachine.Model || selectedMachine.MachineName}`,
        },
        {
          label: 'ลูกค้า',
          value: selectedCustomer ? selectedCustomer.CusName : selectedMachine.CusID,
        },
        { label: 'ชั่วโมงเครื่อง', value: meterSummary || '—' },
        {
          label: 'สรุปผลตรวจ',
          value: `${resultLabel} (O.K. ${passCount} · แก้ไข/เปลี่ยน ${fixCount})`,
        },
        { label: 'กำหนด PM ถัดไป', value: formatThaiDate(nextPMDate) },
        {
          label: 'ทีมรับผิดชอบคิว PM ถัดไป',
          value: nextAssignedTech.trim() || 'ยังไม่ระบุทีม',
        },
        {
          label: 'ลายเซ็นช่างผู้ตรวจเช็ก',
          value: formatSignatureSummaryText(technicianSignature),
        },
        {
          label: 'ลายเซ็นลูกค้า',
          value: formatSignatureSummaryText(signatureName),
        },
      ],
      confirmLabel: isEdit ? 'บันทึกการแก้ไขลง Google Sheets' : 'ยืนยันบันทึกลง Google Sheets',
      onConfirm: async () => {
        const machineWithUpdatedTeam: Machine = {
          ...selectedMachine,
          AssignedTech: nextAssignedTech.trim(),
        };
        const logPayload = {
          LogID: logId,
          Timestamp: editingLog?.Timestamp || new Date().toLocaleString('th-TH'),
          PMDate: pmDate,
          MachineID: selectedMachine.MachineID,
          CusID: selectedMachine.CusID,
          Technician: technician.trim(),
          PMType: pmType,
          OverallResult: finalizedOverallResult,
          CheckItemsJSON: formatCheckItemsForSheet(checkEntries),
          MeterReading: meterSummary,
          Findings: findings.trim(),
          ActionTaken: actionTaken.trim(),
          NextPMDate: nextPMDate,
          SignatureName: signatureName.trim(),
          TechnicianSignature: technicianSignature.trim(),
          ATTN: attn.trim(),
          Term: term.trim(),
          TotalHrs: totalHrs.trim(),
          LoadHrs: loadHrs.trim(),
        };

        const updatedMeta = isEdit
          ? await updatePMLogAndSyncMachine(
              meta,
              editingLog!.rowNumber,
              logPayload,
              machineWithUpdatedTeam,
              selectedCustomer,
              checkEntries,
              !hasNewerLogForMachine
            )
          : await submitPMLogAndSyncMachine(
              meta,
              logPayload,
              machineWithUpdatedTeam,
              selectedCustomer,
              checkEntries
            );

        const syncedStatus: MachineStatus =
          finalizedOverallResult === 'STOP_USE'
            ? 'Breakdown'
            : finalizedOverallResult === 'FIX_REQUIRED'
            ? 'Attention'
            : 'Normal';

        const syncedMachine: Machine = hasNewerLogForMachine
          ? machineWithUpdatedTeam
          : {
              ...machineWithUpdatedTeam,
              LastPMDate: pmDate,
              NextPMDate: nextPMDate,
              Status: syncedStatus,
            };

        const savedLog: PMLog = {
          rowNumber: editingLog?.rowNumber ?? 0,
          ...logPayload,
        };

        const savedSnapshot = {
          log: savedLog,
          machine: syncedMachine,
          customer: selectedCustomer,
          items: checkEntries.map((item) => ({ ...item })),
        };

        const alertSummary = evaluateSingleMachineAlert(
          syncedMachine,
          savedLog,
          selectedCustomer
        );

        await onSavedSuccess(updatedMeta, { log: savedLog, machine: syncedMachine });
        setLastSavedSnapshot(savedSnapshot);
        setLastSavedAlertSummary(alertSummary);
        setPostSaveNotice(null);
        setSavedBanner(
          isEdit
            ? `แก้ไขใบงาน ${logId} สำหรับเครื่อง ${selectedMachine.MachineID} ใน Google Sheets เรียบร้อยแล้ว`
            : `บันทึกใบงาน ${logId} สำหรับเครื่อง ${selectedMachine.MachineID} ลง Google Sheets เรียบร้อยแล้ว`
        );
        if (!isEdit) {
          setFindings('');
          setActionTaken('');
          setTotalHrs('');
          setLoadHrs('');
          setOverallResult('');
          setNextPMDate('');
          setSignatureName('');
          setTechnicianSignature('');
          setShowValidation(false);
          setExpandedNotes({});
          setCheckEntries(
            resolvedRows.map((row) => ({
              templateId: row.templateId,
              order: row.order,
              category: row.category,
              itemName: row.itemName,
              result: '',
              selectedChoice: '',
              measurements: {},
              note: '',
            }))
          );
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
    });
  };

  const resetAfterCancelEdit = () => {
    setPmDate(getTodayISO());
    setPmType('PM ตามรอบปกติ');
    setAttn('');
    setTerm('');
    setTotalHrs('');
    setLoadHrs('');
    setOverallResult('');
    setShowValidation(false);
    setFindings('');
    setActionTaken('');
    setNextPMDate('');
    setSignatureName('');
    setTechnicianSignature('');
    setFormError(null);
    onCancelEdit?.();
  };

  const buildDraftSnapshotFromForm = () => {
    if (!selectedMachine) {
      setFormError(
        access.isAdmin
          ? 'กรุณาเลือกเครื่องจักรก่อนดาวน์โหลด PDF หรือสั่งพิมพ์'
          : 'กรุณาเลือกเครื่องจักรก่อนสั่งพิมพ์'
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return null;
    }

    const meterSummary = [
      totalHrs.trim() ? `Total: ${totalHrs.trim()} Hrs` : '',
      loadHrs.trim() ? `Load: ${loadHrs.trim()} Hrs` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    const draftLog: PMLog = {
      rowNumber: editingLog?.rowNumber ?? 0,
      LogID:
        editingLog?.LogID ||
        `PM-${(pmDate || getTodayISO()).replace(/-/g, '')}-DRAFT`,
      Timestamp: editingLog?.Timestamp || new Date().toLocaleString('th-TH'),
      PMDate: pmDate || getTodayISO(),
      MachineID: selectedMachine.MachineID,
      CusID: selectedMachine.CusID,
      Technician: technician.trim(),
      PMType: pmType,
      OverallResult: overallResult || 'PASS',
      CheckItemsJSON: formatCheckItemsForSheet(checkEntries),
      MeterReading: meterSummary,
      Findings: findings.trim(),
      ActionTaken: actionTaken.trim(),
      NextPMDate: nextPMDate,
      SignatureName: signatureName.trim(),
      TechnicianSignature: technicianSignature.trim(),
      ATTN: attn.trim(),
      Term: term.trim(),
      TotalHrs: totalHrs.trim(),
      LoadHrs: loadHrs.trim(),
    };

    return {
      log: draftLog,
      machine: {
        ...selectedMachine,
        AssignedTech: nextAssignedTech.trim() || selectedMachine.AssignedTech,
      },
      customer: selectedCustomer,
      items: checkEntries.map((item) => ({ ...item })),
    };
  };

  const handleDownloadPdfForSnapshot = async (
    snapshot: {
      log: PMLog;
      machine?: Machine;
      customer?: Customer;
      items: PMCheckItemEntry[];
    } | null,
    isFromSavedBanner: boolean
  ) => {
    if (!access.isAdmin || !snapshot || pdfBusyAction) return;
    setFormError(null);
    setPdfBusyAction('pdf');
    if (isFromSavedBanner) setPostSaveNotice(null);
    try {
      const filename = await downloadMCEPdf(
        snapshot.log,
        snapshot.machine,
        snapshot.customer,
        snapshot.items
      );
      if (isFromSavedBanner) {
        setPostSaveNotice(`ดาวน์โหลดไฟล์ PDF ขนาด A4 (${filename}) เรียบร้อยแล้ว`);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'ไม่สามารถสร้างไฟล์ PDF ได้ กรุณาลองใหม่อีกครั้ง';
      if (isFromSavedBanner) setPostSaveNotice(msg);
      else setFormError(msg);
    } finally {
      setPdfBusyAction(null);
    }
  };

  const handlePrintForSnapshot = async (
    snapshot: {
      log: PMLog;
      machine?: Machine;
      customer?: Customer;
      items: PMCheckItemEntry[];
    } | null,
    isFromSavedBanner: boolean
  ) => {
    if (!snapshot || pdfBusyAction) return;
    setFormError(null);
    setPdfBusyAction('print');
    if (isFromSavedBanner) setPostSaveNotice(null);
    try {
      const res = await printMCEViaIframe(
        snapshot.log,
        snapshot.machine,
        snapshot.customer,
        snapshot.items,
        { allowDownloadFallback: access.isAdmin }
      );
      if (!res.printed) {
        const msg = res.fallbackPdfFilename
          ? `หน้าต่างนี้บล็อกการสั่งพิมพ์โดยตรง ระบบจึงดาวน์โหลดไฟล์ PDF ขนาด A4 (${res.fallbackPdfFilename}) ให้แทน`
          : 'หน้าต่างนี้บล็อกการสั่งพิมพ์โดยตรง กรุณาเปิดผ่านเบราว์เซอร์ปกติหรือติดต่อแอดมินเพื่อขอไฟล์ PDF';
        if (isFromSavedBanner) setPostSaveNotice(msg);
        else if (!access.isAdmin) setFormError(msg);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : access.isAdmin
          ? 'ไม่สามารถสั่งพิมพ์เอกสารได้ กรุณาลองดาวน์โหลด PDF แทน'
          : 'ไม่สามารถสั่งพิมพ์เอกสารได้ กรุณาลองเปิดผ่านเบราว์เซอร์ปกติ';
      if (isFromSavedBanner) setPostSaveNotice(msg);
      else setFormError(msg);
    } finally {
      setPdfBusyAction(null);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 pb-24 lg:pb-8 max-w-5xl mx-auto">
      {editingLog && (
        <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-sm text-blue-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="font-semibold">
              กำลังแก้ไขใบงาน PM: <span className="font-mono">{editingLog.LogID}</span>
            </div>
            <div className="text-xs text-blue-700 mt-0.5">
              แก้ไขข้อมูลและค่าที่วัดได้จากฟอร์มด้านล่าง แล้วกดบันทึกเพื่ออัปเดตทั้ง Google Sheet
            </div>
          </div>
          {onCancelEdit && (
            <button
              type="button"
              onClick={resetAfterCancelEdit}
              className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-blue-800 bg-white border border-blue-300 hover:bg-blue-100 rounded-lg shrink-0 self-start sm:self-center"
            >
              ยกเลิกการแก้ไข
            </button>
          )}
        </div>
      )}

      {savedBanner && (
        <div className="p-4 sm:p-5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <Check className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="font-semibold text-emerald-900">{savedBanner}</div>
                {lastSavedSnapshot && (
                  <div className="text-xs text-emerald-700 mt-0.5">
                    {lastSavedSnapshot.customer?.CusName || lastSavedSnapshot.log.CusID} ·{' '}
                    {lastSavedSnapshot.machine?.Model ||
                      lastSavedSnapshot.machine?.MachineName ||
                      lastSavedSnapshot.log.MachineID}{' '}
                    {access.isAdmin
                      ? '· สามารถดาวน์โหลด PDF หรือสั่งพิมพ์ขนาด A4 ได้ทันที'
                      : '· สามารถสั่งพิมพ์ขนาด A4 ได้ทันที'}
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSavedBanner(null);
                setLastSavedSnapshot(null);
                setLastSavedAlertSummary(null);
                setPostSaveNotice(null);
              }}
              aria-label="ปิดข้อความ"
              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-emerald-700 hover:bg-emerald-100 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {lastSavedAlertSummary && (
            <div className="p-3.5 rounded-lg bg-white border border-emerald-200 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">
                  ผลวิเคราะห์สถานะอะไหล่ & การแจ้งเตือนหลังบันทึก:
                </span>
                <div className="flex flex-wrap items-center gap-2 tabular-nums">
                  {lastSavedAlertSummary.counts.overdue > 0 && (
                    <span className="font-semibold text-red-700">
                      Overdue {lastSavedAlertSummary.counts.overdue}
                    </span>
                  )}
                  {lastSavedAlertSummary.counts.envAlert > 0 && (
                    <span className="font-semibold text-orange-700">
                      สภาพแวดล้อม {lastSavedAlertSummary.counts.envAlert}
                    </span>
                  )}
                  {lastSavedAlertSummary.counts.warning > 0 && (
                    <span className="font-semibold text-amber-700">
                      Warning {lastSavedAlertSummary.counts.warning}
                    </span>
                  )}
                  {lastSavedAlertSummary.highestSeverity === 'NORMAL' && (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>ทุกรายการอยู่ในเกณฑ์ปกติ (NORMAL)</span>
                    </span>
                  )}
                </div>
              </div>

              {lastSavedAlertSummary.items.some((i) => i.severity !== 'NORMAL') && (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                  {lastSavedAlertSummary.items
                    .filter((i) => i.severity !== 'NORMAL')
                    .map((item) => (
                      <div
                        key={item.id}
                        className={`px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 ${
                          item.severity === 'OVERDUE'
                            ? 'bg-red-50/70'
                            : item.severity === 'ENV_ALERT'
                            ? 'bg-orange-50/70'
                            : 'bg-amber-50/70'
                        }`}
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          {item.severity === 'OVERDUE' ? (
                            <AlertOctagon className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                          ) : item.severity === 'ENV_ALERT' ? (
                            <ThermometerSun className="w-3.5 h-3.5 text-orange-600 shrink-0 mt-0.5" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-900">{item.partName}:</span>{' '}
                            <span className="text-slate-700">{item.alertReason}</span>
                          </div>
                        </div>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 border rounded shrink-0 self-start sm:self-center ${
                            item.severity === 'OVERDUE'
                              ? 'bg-red-100 text-red-800 border-red-200'
                              : item.severity === 'ENV_ALERT'
                              ? 'bg-orange-100 text-orange-800 border-orange-200'
                              : 'bg-amber-100 text-amber-800 border-amber-200'
                          }`}
                        >
                          {item.severity}
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}

          {lastSavedSnapshot && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {access.isAdmin && (
                <button
                  type="button"
                  onClick={() => handleDownloadPdfForSnapshot(lastSavedSnapshot, true)}
                  disabled={pdfBusyAction !== null}
                  className="min-h-[42px] px-4 py-2 text-xs font-semibold text-emerald-900 bg-white border border-emerald-300 hover:bg-emerald-100/70 disabled:opacity-60 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {pdfBusyAction === 'pdf' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>ดาวน์โหลด PDF (A4)</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => handlePrintForSnapshot(lastSavedSnapshot, true)}
                disabled={pdfBusyAction !== null}
                className="min-h-[42px] px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {pdfBusyAction === 'print' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Printer className="w-4 h-4" />
                )}
                <span>พิมพ์ A4</span>
              </button>
            </div>
          )}

          {postSaveNotice && (
            <div className="p-3 rounded-lg bg-white border border-emerald-200 text-xs text-slate-800">
              {postSaveNotice}
            </div>
          )}
        </div>
      )}

      {formError && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {formError}
        </div>
      )}

      {/* Section 1: Customer & Machine */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              1. เลือกลูกค้าและเครื่องจักร (CUSTOMER / MACHINE)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              กรองตามบริษัทลูกค้า หรือค้นหารหัสเครื่อง Model / Serial No.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {!access.isAdmin && (
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showAllMachinesForTech}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setShowAllMachinesForTech(checked);
                    if (!checked) {
                      const teamCusIds = new Set(
                        machines
                          .filter((m) => doesMachineBelongToUser(m, access, users))
                          .map((m) => m.CusID)
                      );
                      if (selectedCusID && !teamCusIds.has(selectedCusID)) {
                        setSelectedCusID('');
                        setSelectedMachineID('');
                      }
                    }
                  }}
                  className="w-4 h-4 rounded border-slate-300 text-blue-700"
                />
                <span>แสดงเครื่องจักรทุกทีม</span>
              </label>
            )}
            {selectedMachine && (
              <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums">
                เลือกแล้ว: {selectedMachine.MachineID}
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">ลูกค้า</label>
            <select
              value={selectedCusID}
              onChange={(e) => {
                setSelectedCusID(e.target.value);
                setSelectedMachineID('');
              }}
              className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">ลูกค้าทั้งหมด ({selectableCustomers.length})</option>
              {selectableCustomers.map((c) => (
                <option key={c.CusID + c.rowNumber} value={c.CusID}>
                  {c.CusID} — {c.CusName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">ค้นหาเครื่องจักร</label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={machineQuery}
                onChange={(e) => setMachineQuery(e.target.value)}
                className="w-full h-11 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-0.5">
          {filteredMachines.length === 0 ? (
            <div className="col-span-full py-6 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
              ไม่พบเครื่องจักรที่ตรงกับเงื่อนไข
            </div>
          ) : (
            filteredMachines.map((m) => {
              const cus = customerMap.get(m.CusID);
              const isSelected = m.MachineID === selectedMachineID;
              return (
                <button
                  key={m.MachineID + m.rowNumber}
                  type="button"
                  onClick={() => handleSelectMachine(m)}
                  className={`text-left p-3.5 rounded-lg border transition-colors min-h-[64px] ${
                    isSelected
                      ? 'bg-blue-50/70 border-blue-600 ring-1 ring-blue-600'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                      {m.MachineID} {m.Brand ? `· ${m.Brand}` : ''}
                    </span>
                    <span className="text-xs text-slate-500 tabular-nums">
                      รอบ {m.PMCycleDays} วัน
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 mt-0.5 truncate">
                    {m.MachineName}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 truncate">
                    {cus ? cus.CusName : m.CusID}
                    {m.SerialNo ? ` · S/N: ${m.SerialNo}` : ''}
                    {m.AssignedTech ? ` · ${formatAssignedTargetLabel(m.AssignedTech, users)}` : ''}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Selected Machine & Customer Nameplate Info */}
        {(selectedCustomer || selectedMachine) && (
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 space-y-2">
            {selectedCustomer && (
              <div className="space-y-1">
                <div className="font-semibold text-slate-900">
                  CUSTOMER: {selectedCustomer.CusID} · {selectedCustomer.CusName}
                </div>
                {selectedCustomer.Address && (
                  <div className="flex items-start gap-1.5 text-slate-600">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <span>{selectedCustomer.Address}</span>
                  </div>
                )}
                {selectedCustomer.Tel && (
                  <div className="flex items-center gap-1.5 font-mono tabular-nums">
                    <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <a href={`tel:${selectedCustomer.Tel}`} className="text-blue-700 underline">
                      {selectedCustomer.Tel}
                    </a>
                    {selectedCustomer.Tel2 && <span>/ {selectedCustomer.Tel2}</span>}
                  </div>
                )}
              </div>
            )}

            {selectedMachine && (
              <div className="pt-2 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 font-mono tabular-nums">
                <div>
                  <span className="text-slate-400 block text-[10px]">BRAND</span>
                  <span className="font-semibold text-slate-900">{selectedMachine.Brand || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">MODEL</span>
                  <span className="font-semibold text-slate-900">{selectedMachine.Model || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">SERIAL No.</span>
                  <span className="font-semibold text-slate-900">{selectedMachine.SerialNo || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">PART No.</span>
                  <span className="font-semibold text-slate-900">{selectedMachine.PartNo || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">POWER / VOLT</span>
                  <span className="font-semibold text-slate-900">
                    {selectedMachine.PowerKW ? `${selectedMachine.PowerKW} kW` : '—'}
                    {selectedMachine.VoltageV ? ` · ${selectedMachine.VoltageV}V` : ''}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">PRESSURE</span>
                  <span className="font-semibold text-slate-900">
                    {selectedMachine.PressureBar ? `${selectedMachine.PressureBar} BAR` : '—'}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Section 2: MCE Header Info & Running Hours */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
        <div className="pb-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            2. ข้อมูลหน้างานและชั่วโมงการทำงาน (TOTAL / LOAD Hrs.)
          </h2>
          {previousRoundSummary && (
            <span className="text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded-md tabular-nums">
              ตรวจครั้งล่าสุด: {formatThaiDate(previousRoundSummary.pmDate)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">วันที่ตรวจ (DATE)</label>
            <input
              type="date"
              value={pmDate}
              onChange={(e) => handleDateChange(e.target.value)}
              required
              className="w-full h-11 px-3 text-sm tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">ATTN (ผู้ติดต่อ)</label>
            <input
              type="text"
              value={attn}
              onChange={(e) => setAttn(e.target.value)}
              className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              TERM (งวดที่)
              {previousRoundSummary && (
                <span className="ml-1.5 font-mono font-semibold text-blue-700">
                  (ครั้งล่าสุด: {previousRoundSummary.term || '—'})
                </span>
              )}
            </label>
            <input
              type="text"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              className="w-full h-11 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">ประเภทงาน</label>
            <select
              value={pmType}
              onChange={(e) => setPmType(e.target.value)}
              className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="PM ตามรอบปกติ">PM ตามรอบปกติ</option>
              <option value="PM ประจำเดือน">PM ประจำเดือน</option>
              <option value="PM ประจำปี / Overhaul">PM ประจำปี / Overhaul</option>
              <option value="ตรวจเช็กหลังซ่อม">ตรวจเช็กหลังซ่อม</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              TOTAL Hrs.
              {previousRoundSummary && (
                <span className="ml-1.5 font-mono font-semibold text-blue-700 tabular-nums">
                  (ครั้งล่าสุด: {previousRoundSummary.totalHrs || '—'})
                </span>
              )}
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={totalHrs}
              onChange={(e) => {
                setTotalHrs(e.target.value);
                setFormError(null);
              }}
              className={`w-full h-11 px-3 text-sm font-mono tabular-nums rounded-lg focus:outline-none focus:ring-2 ${
                !isValidNumericInput(totalHrs)
                  ? 'bg-red-50/60 border border-red-500 text-red-900 focus:ring-red-600'
                  : 'bg-white border border-slate-300 focus:ring-blue-600'
              }`}
            />
            {!isValidNumericInput(totalHrs) && (
              <p className="mt-1 text-[11px] font-semibold text-red-600">
                ระบุผิดประเภท (กรุณากรอกเฉพาะตัวเลข)
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              LOAD Hrs.
              {previousRoundSummary && (
                <span className="ml-1.5 font-mono font-semibold text-blue-700 tabular-nums">
                  (ครั้งล่าสุด: {previousRoundSummary.loadHrs || '—'})
                </span>
              )}
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={loadHrs}
              onChange={(e) => {
                setLoadHrs(e.target.value);
                setFormError(null);
              }}
              className={`w-full h-11 px-3 text-sm font-mono tabular-nums rounded-lg focus:outline-none focus:ring-2 ${
                !isValidNumericInput(loadHrs)
                  ? 'bg-red-50/60 border border-red-500 text-red-900 focus:ring-red-600'
                  : 'bg-white border border-slate-300 focus:ring-blue-600'
              }`}
            />
            {!isValidNumericInput(loadHrs) && (
              <p className="mt-1 text-[11px] font-semibold text-red-600">
                ระบุผิดประเภท (กรุณากรอกเฉพาะตัวเลข)
              </p>
            )}
          </div>

          <div className="col-span-2 sm:col-span-1 lg:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              ช่างผู้ตรวจเช็ก (จากคอลัมน์ users) *
            </label>
            {users.length > 0 && !isCustomTechnician ? (
              <select
                value={users.some((u) => u.users === technician) ? technician : '__custom__'}
                onChange={(e) => {
                  if (e.target.value === '__custom__') {
                    setIsCustomTechnician(true);
                    setTechnician('');
                  } else {
                    setTechnician(e.target.value);
                  }
                }}
                required
                className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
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
                <option value="__custom__">+ ระบุชื่อช่างอื่นเอง...</option>
              </select>
            ) : (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={technician}
                  onChange={(e) => setTechnician(e.target.value)}
                  required
                  className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                {users.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsCustomTechnician(false);
                      setTechnician(users[0].users);
                    }}
                    className="h-11 px-3 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
                  >
                    เลือกจากรายการ
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Section 3: MCE 32-Item Touch Checklist with Inline Measurements */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              3. รายการตรวจเช็กมาตรฐาน MCE ({checkEntries.length} หัวข้อ)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              ตรวจแล้ว {checkedCount}/{totalCheckableCount} ข้อ ·{' '}
              <span className={uncheckedCount > 0 ? 'font-semibold text-amber-700' : ''}>
                ยังไม่เลือก {uncheckedCount}
              </span>{' '}
              · ปกติ/ผ่าน {passCount} · แก้ไข/เปลี่ยน {fixCount} · N/A {naCount}
            </p>
          </div>

          {checkedCount > 0 && (
            <button
              type="button"
              onClick={clearAllChecks}
              className="min-h-[40px] px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <span>ล้างที่เลือกทั้งหมด</span>
            </button>
          )}
        </div>

        <div className="divide-y divide-slate-200">
          {groupedChecklist.map((group) => (
            <div key={group.category}>
              <div className="px-4 sm:px-6 py-2.5 bg-slate-100/80 border-b border-slate-200 text-xs font-semibold text-slate-700">
                {group.category}
              </div>

              <div className="divide-y divide-slate-200">
                {group.items.map(({ entry, row, index }) => {
                  const passLabel = row.spec?.passLabel ?? 'O.K.';
                  const altLabel = row.spec?.altLabel ?? 'แก้ไข';
                  const hasChoiceButtons = row.spec?.hasChoiceButtons !== false;
                  const fields = row.spec?.fields ?? [];
                  const visibleFields = fields.filter((field) => {
                    if (
                      field.showWhen &&
                      (entry.measurements?.[field.showWhen.key] ?? '') !== field.showWhen.equals
                    ) {
                      return false;
                    }
                    if (field.showWhenResult && field.showWhenResult !== entry.result) {
                      return false;
                    }
                    return true;
                  });
                  const isMissingChoice = hasChoiceButtons && showValidation && !entry.result;
                  const showNote =
                    Boolean(expandedNotes[index]) ||
                    entry.result === 'FIX' ||
                    Boolean(entry.note);

                  return (
                    <div
                      key={entry.templateId + index}
                      className={`p-4 sm:px-6 space-y-3 ${
                        isMissingChoice ? 'bg-amber-50/60' : ''
                      }`}
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums pt-0.5 w-6 shrink-0">
                            {row.order}.
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 leading-snug">
                              {entry.itemName}
                            </div>
                            {isMissingChoice && (
                              <div className="text-[11px] font-semibold text-amber-700 mt-0.5">
                                กรุณากดเลือกผลตรวจข้อนี้
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {hasChoiceButtons && (
                            <div
                              className="grid grid-cols-3 gap-1.5 flex-1 sm:flex-none"
                              role="group"
                              aria-label={entry.itemName}
                            >
                              <button
                                type="button"
                                onClick={() => updateCheckResult(index, 'PASS', passLabel)}
                                className={`min-h-[44px] lg:min-h-[38px] px-3 sm:px-4 rounded-lg text-xs font-semibold border transition-colors inline-flex items-center justify-center gap-1 whitespace-nowrap ${
                                  entry.result === 'PASS'
                                    ? 'bg-emerald-700 border-emerald-700 text-white'
                                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                <Check className="w-3.5 h-3.5 shrink-0" />
                                <span>{passLabel}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => updateCheckResult(index, 'FIX', altLabel)}
                                className={`min-h-[44px] lg:min-h-[38px] px-3 sm:px-4 rounded-lg text-xs font-semibold border transition-colors inline-flex items-center justify-center gap-1 whitespace-nowrap ${
                                  entry.result === 'FIX'
                                    ? 'bg-amber-600 border-amber-600 text-white'
                                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                <Wrench className="w-3.5 h-3.5 shrink-0" />
                                <span>{altLabel}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => updateCheckResult(index, 'NA', 'N/A')}
                                className={`min-h-[44px] lg:min-h-[38px] px-3 rounded-lg text-xs font-semibold border transition-colors inline-flex items-center justify-center whitespace-nowrap ${
                                  entry.result === 'NA'
                                    ? 'bg-slate-700 border-slate-700 text-white'
                                    : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                                }`}
                              >
                                <span>N/A</span>
                              </button>
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedNotes((prev) => ({ ...prev, [index]: !prev[index] }))
                            }
                            title="เพิ่มหมายเหตุ"
                            className={`min-h-[44px] lg:min-h-[38px] min-w-[40px] flex items-center justify-center rounded-lg border transition-colors ${
                              showNote
                                ? 'border-blue-300 bg-blue-50 text-blue-700'
                                : 'border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <MessageSquarePlus className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Structured Measurements for this item */}
                      {visibleFields.length > 0 && (
                        <div className="sm:pl-8 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                          {visibleFields.map((field) => {
                            const val = entry.measurements?.[field.key] ?? '';
                            const isInvalidNum =
                              field.type === 'number' && !isValidNumericInput(val);
                            return (
                              <div key={field.key} className="space-y-1">
                                <label className="block text-[11px] font-medium text-slate-500 truncate">
                                  {field.label} {field.unit ? `(${field.unit})` : ''}
                                </label>
                                {field.type === 'select' ? (
                                  <select
                                    value={val}
                                    onChange={(e) =>
                                      updateMeasurement(index, field.key, e.target.value)
                                    }
                                    className="w-full h-10 px-2.5 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
                                  >
                                    {(field.options ?? []).map((opt) => (
                                      <option key={opt} value={opt}>
                                        {opt || '-- เลือก --'}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <div>
                                    <input
                                      type="text"
                                      inputMode={field.type === 'number' ? 'decimal' : undefined}
                                      value={val}
                                      onChange={(e) =>
                                        updateMeasurement(index, field.key, e.target.value)
                                      }
                                      className={`w-full h-10 px-2.5 text-xs ${
                                        field.type === 'text'
                                          ? 'font-sans'
                                          : 'font-mono tabular-nums'
                                      } rounded-lg focus:outline-none focus:ring-2 ${
                                        isInvalidNum
                                          ? 'bg-red-50/70 border border-red-500 text-red-900 focus:ring-red-600'
                                          : 'bg-slate-50 border border-slate-300 focus:ring-blue-600 focus:bg-white'
                                      }`}
                                    />
                                    {isInvalidNum && (
                                      <p className="mt-1 text-[11px] font-semibold text-red-600">
                                        ระบุผิดประเภท (กรุณากรอกเฉพาะตัวเลข)
                                      </p>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Note input */}
                      {showNote && (
                        <div className="sm:pl-8">
                          <input
                            type="text"
                            value={entry.note}
                            onChange={(e) => updateCheckItemNote(index, e.target.value)}
                            className="w-full h-10 px-3 text-xs bg-amber-50/40 border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 4: RECOMMEND, Summary & Signatures */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
        <div className="pb-3 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            4. คำแนะนำ (RECOMMEND) และสรุปผลการตรวจ
          </h2>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-2">
            สรุปผลสภาพเครื่องจักร *
            {showValidation && !overallResult && (
              <span className="ml-2 text-amber-700 font-semibold">(กรุณาเลือกสรุปผล)</span>
            )}
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => setOverallResult('PASS')}
              className={`min-h-[48px] px-4 py-2.5 rounded-lg border text-sm font-semibold transition-colors text-center ${
                overallResult === 'PASS'
                  ? 'bg-emerald-700 border-emerald-700 text-white'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              ผ่านเกณฑ์ปกติ (พร้อมใช้งาน)
            </button>
            <button
              type="button"
              onClick={() => setOverallResult('FIX_REQUIRED')}
              className={`min-h-[48px] px-4 py-2.5 rounded-lg border text-sm font-semibold transition-colors text-center ${
                overallResult === 'FIX_REQUIRED'
                  ? 'bg-amber-600 border-amber-600 text-white'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              ต้องติดตาม / แนะนำแก้ไขเพิ่มเติม
            </button>
            <button
              type="button"
              onClick={() => setOverallResult('STOP_USE')}
              className={`min-h-[48px] px-4 py-2.5 rounded-lg border text-sm font-semibold transition-colors text-center ${
                overallResult === 'STOP_USE'
                  ? 'bg-red-700 border-red-700 text-white'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              ไม่ผ่าน — ระงับการใช้งาน
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              RECOMMEND (คำแนะนำ / ข้อเสนอแนะหน้างาน)
            </label>
            <textarea
              rows={3}
              value={findings}
              onChange={(e) => setFindings(e.target.value)}
              className="w-full p-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              การดำเนินการแก้ไข / อะไหล่ที่ใช้ในการ PM ครั้งนี้
            </label>
            <textarea
              rows={3}
              value={actionTaken}
              onChange={(e) => setActionTaken(e.target.value)}
              className="w-full p-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              กำหนดวัน PM ครั้งถัดไป (ช่างเป็นผู้กำหนดเอง) *
              {showValidation && !nextPMDate && (
                <span className="ml-2 text-amber-700 font-semibold">(กรุณาเลือกวันที่)</span>
              )}
            </label>
            <input
              type="date"
              value={nextPMDate}
              onChange={(e) => {
                setNextPMDate(e.target.value);
                setFormError(null);
              }}
              required
              className={`w-full h-11 px-3 text-sm tabular-nums rounded-lg focus:outline-none focus:ring-2 ${
                showValidation && !nextPMDate
                  ? 'bg-amber-50/50 border border-amber-500 focus:ring-amber-500'
                  : 'bg-white border border-slate-300 focus:ring-blue-600'
              }`}
            />
            <p className="mt-1 text-[11px] text-slate-500">
              ระบบไม่ล็อกวันล่วงหน้าอัตโนมัติ ให้ช่างกำหนดวันเข้าตรวจครั้งถัดไปตามหน้างานจริง
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              ทีมรับผิดชอบคิว PM ถัดไป (ไม่ระบุรายคน)
            </label>
            <select
              value={nextAssignedTech}
              onChange={(e) => {
                setNextAssignedTech(e.target.value);
                setHasManuallySetNextTeam(true);
              }}
              className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">-- ยังไม่ระบุทีม --</option>
              {PM_FIELD_TEAMS.map((teamCode) => (
                <option key={teamCode} value={`ทีม ${teamCode}`}>
                  ทีม {teamCode}
                </option>
              ))}
              {nextAssignedTech &&
                !PM_FIELD_TEAMS.some((t) => `ทีม ${t}` === nextAssignedTech) && (
                  <option value={nextAssignedTech}>{nextAssignedTech}</option>
                )}
            </select>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-2">
            <SignaturePad
              value={technicianSignature}
              onChange={setTechnicianSignature}
              label="Technician Signature (ลายเซ็นช่างผู้ตรวจเช็ก)"
              modalTitle="ลงลายเซ็นช่างผู้ตรวจเช็ก (Technician Signature)"
              showSignerNameInput={false}
              emptyHint="เซ็นชื่อช่างผู้ตรวจเช็กในกรอบนี้"
            />
            {technician && (
              <div className="text-[11px] text-slate-500">
                ช่างผู้ตรวจเช็ก: <span className="font-semibold text-slate-800">{technician}</span>
              </div>
            )}
          </div>

          <SignaturePad value={signatureName} onChange={setSignatureName} />
        </div>

        <div className="pt-2 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2.5">
          <div className="flex flex-wrap gap-2">
            {access.isAdmin && (
              <button
                type="button"
                onClick={() => handleDownloadPdfForSnapshot(buildDraftSnapshotFromForm(), false)}
                disabled={pdfBusyAction !== null}
                className="flex-1 sm:flex-none min-h-[48px] px-4 py-3 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                {pdfBusyAction === 'pdf' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>ดาวน์โหลด PDF (A4)</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => handlePrintForSnapshot(buildDraftSnapshotFromForm(), false)}
              disabled={pdfBusyAction !== null}
              className="flex-1 sm:flex-none min-h-[48px] px-4 py-3 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              {pdfBusyAction === 'print' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Printer className="w-4 h-4" />
              )}
              <span>พิมพ์ A4</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            {editingLog && onCancelEdit && (
              <button
                type="button"
                onClick={resetAfterCancelEdit}
                className="w-full sm:w-auto min-h-[48px] px-5 py-3 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl inline-flex items-center justify-center transition-colors"
              >
                ยกเลิกการแก้ไข
              </button>
            )}
            <button
              type="submit"
              className="w-full sm:w-auto min-h-[48px] px-6 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl inline-flex items-center justify-center gap-2 transition-colors"
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>
                {editingLog ? 'บันทึกการแก้ไขใบงาน PM ลง Google Sheets' : 'บันทึกใบงาน PM ลง Google Sheets'}
              </span>
            </button>
          </div>
        </div>
      </section>
    </form>
  );
};
