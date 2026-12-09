import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  Copy,
  Download,
  Edit3,
  Eye,
  FileWarning,
  History,
  Loader2,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Square,
  X,
} from 'lucide-react';
import {
  ConfirmationRequest,
  Customer,
  JobContractStatus,
  JobReport,
  JobReportType,
  Machine,
  MachineStatus,
  PMLog,
  SpreadsheetMeta,
  TechUser,
  UserAccessContext,
} from '../types/pm';
import { submitJobReport } from '../services/sheetsApi';
import { doesJobReportBelongToUser, doesMachineBelongToUser } from '../utils/access';
import { formatThaiDate, getTodayISO } from '../utils/date';
import { downloadJobReportPdf, printJobReportViaIframe } from '../utils/printJobReport';
import { formatSignatureSummaryText } from '../utils/signature';
import { SignaturePad } from './SignaturePad';
import { MachineStatusText, OverallResultText } from './StatusIndicator';

interface JobReportViewProps {
  meta: SpreadsheetMeta;
  customers: Customer[];
  machines: Machine[];
  jobReports: JobReport[];
  logs?: PMLog[];
  users: TechUser[];
  access: UserAccessContext;
  defaultTechnician: string;
  preselectedMachineId?: string | null;
  editingReport?: JobReport | null;
  followUpReport?: JobReport | null;
  navIntent?: {
    subTab: 'form' | 'history';
    monthOnly: boolean;
    nonce: number;
  } | null;
  onCancelEdit?: () => void;
  onClearFollowUp?: () => void;
  onViewReport: (report: JobReport) => void;
  onRequestConfirmation: (req: ConfirmationRequest) => void;
  onSavedSuccess: (updatedMeta?: SpreadsheetMeta) => Promise<void>;
}

type JobSubTab = 'form' | 'history';

export const JobReportView: React.FC<JobReportViewProps> = ({
  meta,
  customers,
  machines,
  jobReports,
  logs = [],
  users,
  access,
  defaultTechnician,
  preselectedMachineId,
  editingReport = null,
  followUpReport = null,
  navIntent = null,
  onCancelEdit,
  onClearFollowUp,
  onViewReport,
  onRequestConfirmation,
  onSavedSuccess,
}) => {
  const [subTab, setSubTab] = useState<JobSubTab>(navIntent?.subTab ?? 'form');
  const [showAllMachinesForTech, setShowAllMachinesForTech] = useState(false);

  const [reportType, setReportType] = useState<JobReportType>('EMERGENCY');
  const [contractStatus, setContractStatus] = useState<JobContractStatus>('IN_CONTRACT');
  const [notifyDate, setNotifyDate] = useState<string>(getTodayISO());
  const [receiverName, setReceiverName] = useState<string>(defaultTechnician || '');
  const [selectedCusID, setSelectedCusID] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('');
  const [attn, setAttn] = useState<string>('');
  const [tel, setTel] = useState<string>('');
  const [selectedMachineID, setSelectedMachineID] = useState<string>('');
  const [brand, setBrand] = useState<string>('KAESER');
  const [model, setModel] = useState<string>('');
  const [serialNo, setSerialNo] = useState<string>('');
  const [partNo, setPartNo] = useState<string>('');
  const [voltageV, setVoltageV] = useState<string>('');
  const [powerKW, setPowerKW] = useState<string>('');
  const [pressureBar, setPressureBar] = useState<string>('');
  const [totalHrs, setTotalHrs] = useState<string>('');
  const [loadHrs, setLoadHrs] = useState<string>('');

  const [reportedProblem, setReportedProblem] = useState<string>('');
  const [rootCause, setRootCause] = useState<string>('');
  const [actionTaken, setActionTaken] = useState<string>('');
  const [machineStatusAfter, setMachineStatusAfter] = useState<MachineStatus | ''>('');

  const [technician, setTechnician] = useState<string>(
    defaultTechnician || users[0]?.users || ''
  );
  const [isCustomTechnician, setIsCustomTechnician] = useState<boolean>(false);
  const [technicianSignature, setTechnicianSignature] = useState<string>('');
  const [signatureName, setSignatureName] = useState<string>('');
  const [serviceDate, setServiceDate] = useState<string>(getTodayISO());

  const [activeEditReport, setActiveEditReport] = useState<JobReport | null>(editingReport);
  const [formError, setFormError] = useState<string | null>(null);
  const [savedReport, setSavedReport] = useState<JobReport | null>(null);
  const [pdfBusyAction, setPdfBusyAction] = useState<'pdf' | 'print' | null>(null);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);

  // History filters
  const [historyQuery, setHistoryQuery] = useState('');
  const [historyTypeFilter, setHistoryTypeFilter] = useState<'ALL' | JobReportType>('ALL');
  const [historyContractFilter, setHistoryContractFilter] = useState<'ALL' | JobContractStatus>(
    'ALL'
  );
  const [historyPeriodFilter, setHistoryPeriodFilter] = useState<'ALL' | 'THIS_MONTH'>(
    navIntent?.monthOnly ? 'THIS_MONTH' : 'ALL'
  );

  useEffect(() => {
    setActiveEditReport(editingReport);
  }, [editingReport]);

  useEffect(() => {
    if (!navIntent) return;
    setSubTab(navIntent.subTab);
    setHistoryPeriodFilter(navIntent.monthOnly ? 'THIS_MONTH' : 'ALL');
  }, [navIntent]);

  const customerMap = useMemo(
    () => new Map(customers.map((c) => [c.CusID, c])),
    [customers]
  );

  const assignedMachineIds = useMemo(
    () =>
      new Set(
        machines
          .filter((m) => doesMachineBelongToUser(m, access, users))
          .map((m) => m.MachineID)
      ),
    [machines, access, users]
  );

  const scopedMachines = useMemo(() => {
    if (access.isAdmin || showAllMachinesForTech) return machines;
    return machines.filter((m) => assignedMachineIds.has(m.MachineID));
  }, [machines, access.isAdmin, showAllMachinesForTech, assignedMachineIds]);

  const filteredMachinesForSelector = useMemo(() => {
    if (!selectedCusID) return scopedMachines;
    return scopedMachines.filter((m) => m.CusID === selectedCusID);
  }, [scopedMachines, selectedCusID]);

  const applyMachineFields = (m: Machine) => {
    setSelectedMachineID(m.MachineID);
    if (m.CusID) {
      setSelectedCusID(m.CusID);
      const cust = customerMap.get(m.CusID);
      if (cust) {
        setCustomerName(cust.CusName);
        if (cust.Tel) setTel(cust.Tel);
      }
    }
    setBrand(m.Brand || 'KAESER');
    setModel(m.Model || m.MachineName || '');
    setSerialNo(m.SerialNo || '');
    setPartNo(m.PartNo || '');
    setVoltageV(m.VoltageV || '');
    setPowerKW(m.PowerKW || '');
    setPressureBar(m.PressureBar || '');
  };

  // Hydrate form when editingReport or preselectedMachineId changes
  useEffect(() => {
    if (activeEditReport) {
      setSubTab('form');
      setReportType(activeEditReport.ReportType);
      setContractStatus(activeEditReport.ContractStatus);
      setNotifyDate(activeEditReport.NotifyDate || getTodayISO());
      setReceiverName(activeEditReport.ReceiverName || '');
      setSelectedCusID(activeEditReport.CusID || '');
      setCustomerName(activeEditReport.CustomerName || '');
      setAttn(activeEditReport.ATTN || '');
      setTel(activeEditReport.Tel || '');
      setSelectedMachineID(activeEditReport.MachineID || '');
      setBrand(activeEditReport.Brand || '');
      setModel(activeEditReport.Model || '');
      setSerialNo(activeEditReport.SerialNo || '');
      setPartNo(activeEditReport.PartNo || '');
      setVoltageV(activeEditReport.VoltageV || '');
      setPowerKW(activeEditReport.PowerKW || '');
      setPressureBar(activeEditReport.PressureBar || '');
      setTotalHrs(activeEditReport.TotalHrs || '');
      setLoadHrs(activeEditReport.LoadHrs || '');
      setReportedProblem(activeEditReport.ReportedProblem || '');
      setRootCause(activeEditReport.RootCause || '');
      setActionTaken(activeEditReport.ActionTaken || '');
      setMachineStatusAfter(activeEditReport.MachineStatusAfter || '');
      setTechnician(activeEditReport.Technician || defaultTechnician || '');
      const knownUser = users.some(
        (u) => u.users.trim().toLowerCase() === (activeEditReport.Technician || '').trim().toLowerCase()
      );
      setIsCustomTechnician(Boolean(activeEditReport.Technician && !knownUser && users.length > 0));
      setTechnicianSignature(activeEditReport.TechnicianSignature || '');
      setSignatureName(activeEditReport.SignatureName || '');
      setServiceDate(activeEditReport.ServiceDate || activeEditReport.NotifyDate || getTodayISO());
      setFormError(null);
      return;
    }

    if (followUpReport) {
      prefillFollowUpFromReport(followUpReport);
      onClearFollowUp?.();
      return;
    }

    if (preselectedMachineId) {
      const m = machines.find((x) => x.MachineID === preselectedMachineId);
      if (m) {
        setSubTab('form');
        applyMachineFields(m);
      }
    }
  }, [activeEditReport, followUpReport, preselectedMachineId, machines, users, defaultTechnician]);

  const selectedMachine = useMemo(
    () => (selectedMachineID ? machines.find((m) => m.MachineID === selectedMachineID) : undefined),
    [machines, selectedMachineID]
  );

  const machineJobHistory = useMemo(() => {
    const cleanMachineId = selectedMachineID.trim();
    const cleanSerial = (selectedMachine?.SerialNo || serialNo).trim().toLowerCase();
    if (!cleanMachineId && !cleanSerial) return [];

    return jobReports
      .filter((r) => {
        if (cleanMachineId && r.MachineID === cleanMachineId) return true;
        if (
          cleanSerial &&
          r.SerialNo.trim().toLowerCase() === cleanSerial &&
          (!selectedCusID || !r.CusID || r.CusID === selectedCusID)
        ) {
          return true;
        }
        return false;
      })
      .sort((a, b) => {
        const dA = a.ServiceDate || a.NotifyDate || '';
        const dB = b.ServiceDate || b.NotifyDate || '';
        const dCmp = dB.localeCompare(dA);
        if (dCmp !== 0) return dCmp;
        const tsCmp = (b.Timestamp || '').localeCompare(a.Timestamp || '');
        if (tsCmp !== 0) return tsCmp;
        return b.rowNumber - a.rowNumber;
      });
  }, [jobReports, selectedMachineID, selectedMachine, serialNo, selectedCusID]);

  const machineRecentPMs = useMemo(() => {
    const cleanMachineId = selectedMachineID.trim();
    if (!cleanMachineId || logs.length === 0) return [];
    return logs
      .filter((l) => l.MachineID === cleanMachineId)
      .sort((a, b) => (b.PMDate || '').localeCompare(a.PMDate || ''))
      .slice(0, 3);
  }, [logs, selectedMachineID]);

  function prefillFollowUpFromReport(source: JobReport) {
    setActiveEditReport(null);
    onCancelEdit?.();
    setSubTab('form');
    setReportType(source.ReportType);
    setContractStatus(source.ContractStatus);
    setNotifyDate(getTodayISO());
    setReceiverName(defaultTechnician || source.ReceiverName || '');
    setSelectedCusID(source.CusID || '');
    setCustomerName(source.CustomerName || '');
    setAttn(source.ATTN || '');
    setTel(source.Tel || '');
    setSelectedMachineID(source.MachineID || '');
    setBrand(source.Brand || 'KAESER');
    setModel(source.Model || '');
    setSerialNo(source.SerialNo || '');
    setPartNo(source.PartNo || '');
    setVoltageV(source.VoltageV || '');
    setPowerKW(source.PowerKW || '');
    setPressureBar(source.PressureBar || '');
    setTotalHrs(source.TotalHrs || '');
    setLoadHrs(source.LoadHrs || '');
    setReportedProblem(
      source.ReportedProblem
        ? `[ติดตามผลจาก ${source.ReportID}] ${source.ReportedProblem}`
        : `ติดตามงานจาก ${source.ReportID}`
    );
    setRootCause(source.RootCause || '');
    setActionTaken('');
    setMachineStatusAfter('');
    setTechnician(defaultTechnician || source.Technician || users[0]?.users || '');
    setIsCustomTechnician(false);
    setTechnicianSignature('');
    setSignatureName('');
    setServiceDate(getTodayISO());
    setFormError(null);
  }

  const copyDetailsFromHistory = (r: JobReport) => {
    setReportedProblem(
      r.ReportedProblem
        ? `[อ้างอิง ${r.ReportID}] ${r.ReportedProblem}`
        : `ติดตามงานจาก ${r.ReportID}`
    );
    if (r.RootCause) setRootCause(r.RootCause);
    if (r.TotalHrs && !totalHrs) setTotalHrs(r.TotalHrs);
    if (r.LoadHrs && !loadHrs) setLoadHrs(r.LoadHrs);
    if (r.ATTN && !attn) setAttn(r.ATTN);
    if (r.Tel && !tel) setTel(r.Tel);
  };

  const resetFormForNew = () => {
    setActiveEditReport(null);
    onCancelEdit?.();
    setReportType('EMERGENCY');
    setContractStatus('IN_CONTRACT');
    setNotifyDate(getTodayISO());
    setReceiverName(defaultTechnician || '');
    setSelectedCusID('');
    setCustomerName('');
    setAttn('');
    setTel('');
    setSelectedMachineID('');
    setBrand('KAESER');
    setModel('');
    setSerialNo('');
    setPartNo('');
    setVoltageV('');
    setPowerKW('');
    setPressureBar('');
    setTotalHrs('');
    setLoadHrs('');
    setReportedProblem('');
    setRootCause('');
    setActionTaken('');
    setMachineStatusAfter('');
    setTechnician(defaultTechnician || users[0]?.users || '');
    setIsCustomTechnician(false);
    setTechnicianSignature('');
    setSignatureName('');
    setServiceDate(getTodayISO());
    setFormError(null);
  };

  const handleCustomerSelect = (cusId: string) => {
    setSelectedCusID(cusId);
    if (!cusId) return;
    const cust = customerMap.get(cusId);
    if (cust) {
      setCustomerName(cust.CusName);
      if (cust.Tel) setTel(cust.Tel);
    }
    if (selectedMachineID) {
      const m = machines.find((x) => x.MachineID === selectedMachineID);
      if (m && m.CusID !== cusId) {
        setSelectedMachineID('');
      }
    }
  };

  const handleMachineSelect = (machineId: string) => {
    if (!machineId) {
      setSelectedMachineID('');
      return;
    }
    const m = machines.find((x) => x.MachineID === machineId);
    if (m) {
      applyMachineFields(m);
    }
  };

  const buildGeneratedReportId = (): string => {
    const prefix = reportType === 'EMERGENCY' ? 'EMR' : 'JOB';
    const datePart = (notifyDate || getTodayISO()).replace(/-/g, '');
    const existingIds = new Set(jobReports.map((r) => r.ReportID));
    let seq = jobReports.length + 1;
    let candidate = `${prefix}-${datePart}-${String(seq).padStart(3, '0')}`;
    while (existingIds.has(candidate)) {
      seq += 1;
      candidate = `${prefix}-${datePart}-${String(seq).padStart(3, '0')}`;
    }
    return candidate;
  };

  const triggerSubmitConfirmation = (asNewHistoryEntry: boolean) => {
    setFormError(null);
    setSavedReport(null);

    if (!customerName.trim()) {
      setFormError('กรุณาระบุชื่อลูกค้า (CUSTOMER)');
      return;
    }
    if (!reportedProblem.trim()) {
      setFormError('กรุณาระบุปัญหาเครื่องเสียที่รับแจ้ง');
      return;
    }
    if (!actionTaken.trim()) {
      setFormError('กรุณาระบุการดำเนินการ / แก้ไข');
      return;
    }

    const linkedMachine = selectedMachineID
      ? machines.find((m) => m.MachineID === selectedMachineID)
      : undefined;

    const isEditingExistingRow = Boolean(activeEditReport?.rowNumber) && !asNewHistoryEntry;
    const reportId = isEditingExistingRow
      ? activeEditReport!.ReportID
      : buildGeneratedReportId();

    let finalProblem = reportedProblem.trim();
    if (
      asNewHistoryEntry &&
      activeEditReport?.ReportID &&
      !/^(?:\[(?:ติดตามผลจาก|อ้างอิง)\s+|ติดตามงานจาก\s+)/i.test(finalProblem)
    ) {
      finalProblem = `[ติดตามผลจาก ${activeEditReport.ReportID}] ${finalProblem}`;
    }

    const payload: Omit<JobReport, 'rowNumber'> = {
      ReportID: reportId,
      Timestamp: new Date().toISOString(),
      ReportType: reportType,
      ContractStatus: contractStatus,
      NotifyDate: notifyDate || getTodayISO(),
      ReceiverName: receiverName.trim(),
      CusID: selectedCusID.trim(),
      CustomerName: customerName.trim(),
      ATTN: attn.trim(),
      Tel: tel.trim(),
      MachineID: selectedMachineID.trim(),
      Brand: brand.trim(),
      Model: model.trim(),
      SerialNo: serialNo.trim(),
      PartNo: partNo.trim(),
      VoltageV: voltageV.trim(),
      PowerKW: powerKW.trim(),
      PressureBar: pressureBar.trim(),
      TotalHrs: totalHrs.trim(),
      LoadHrs: loadHrs.trim(),
      ReportedProblem: finalProblem,
      RootCause: rootCause.trim(),
      ActionTaken: actionTaken.trim(),
      Technician: technician.trim(),
      TechnicianSignature: technicianSignature,
      SignatureName: signatureName,
      ServiceDate: serviceDate || notifyDate || getTodayISO(),
      MachineStatusAfter: linkedMachine ? machineStatusAfter : '',
    };

    onRequestConfirmation({
      title: isEditingExistingRow
        ? `ยืนยันแก้ไขใบงาน ${reportId}`
        : asNewHistoryEntry && activeEditReport
        ? `บันทึกประวัติใบงานใหม่ (${reportId}) — เก็บใบงานเดิม ${activeEditReport.ReportID} ไว้`
        : `ยืนยันบันทึก ${reportType === 'EMERGENCY' ? 'EMERGENCY JOB REPORT' : 'JOB REPORT'}`,
      description: isEditingExistingRow
        ? `ระบบจะอัปเดตข้อมูลใบงาน ${reportId} ในแท็บ "${meta.tabs.jobReports}" บน Google Sheet`
        : `ระบบจะบันทึกรายงานใหม่เข้าแท็บ "${meta.tabs.jobReports}" บน Google Sheet เพื่อเก็บเป็นประวัติต่อเนื่อง`,
      sheetTabSummary:
        linkedMachine && payload.MachineStatusAfter
          ? `แท็บ ${meta.tabs.jobReports} และอัปเดตสถานะเครื่อง ${linkedMachine.MachineID}`
          : `แท็บ ${meta.tabs.jobReports}`,
      details: [
        { label: 'เลขที่ใบงาน', value: reportId },
        {
          label: 'ประเภท / สัญญา',
          value: `${reportType === 'EMERGENCY' ? 'EMERGENCY JOB REPORT' : 'JOB REPORT'} · ${
            contractStatus === 'IN_CONTRACT' ? 'ใน CONTRACT' : 'นอก CONTRACT'
          }`,
        },
        { label: 'ลูกค้า (CUSTOMER)', value: payload.CustomerName },
        {
          label: 'เครื่องจักร',
          value: [payload.Brand, payload.Model, payload.SerialNo ? `S/N ${payload.SerialNo}` : '']
            .filter(Boolean)
            .join(' ') || '—',
        },
        ...(linkedMachine && payload.MachineStatusAfter
          ? [
              {
                label: `อัปเดตสถานะ ${linkedMachine.MachineID}`,
                value: payload.MachineStatusAfter,
              },
            ]
          : []),
        { label: 'ปัญหาที่รับแจ้ง', value: payload.ReportedProblem },
        { label: 'ช่างผู้ปฏิบัติงาน', value: payload.Technician || '—' },
        { label: 'ลายเซ็นลูกค้า', value: formatSignatureSummaryText(payload.SignatureName) },
      ],
      confirmLabel: isEditingExistingRow ? 'บันทึกการแก้ไข' : 'ยืนยันบันทึก Job Report',
      onConfirm: async () => {
        const updatedMeta = await submitJobReport(
          meta,
          payload,
          linkedMachine,
          isEditingExistingRow ? activeEditReport?.rowNumber : undefined
        );
        await onSavedSuccess(updatedMeta);
        const finalReport: JobReport = {
          ...payload,
          rowNumber: isEditingExistingRow ? activeEditReport?.rowNumber ?? 0 : 0,
        };
        setSavedReport(finalReport);
        setPdfNotice(null);
        if (!isEditingExistingRow) {
          resetFormForNew();
          setSavedReport(finalReport);
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
    });
  };

  const handleSubmitClick = (e: React.FormEvent) => {
    e.preventDefault();
    triggerSubmitConfirmation(false);
  };

  const buildDraftReportFromForm = (): JobReport | null => {
    if (!customerName.trim()) {
      setFormError(
        access.isAdmin
          ? 'กรุณาระบุชื่อลูกค้า (CUSTOMER) ก่อนดาวน์โหลด PDF หรือสั่งพิมพ์'
          : 'กรุณาระบุชื่อลูกค้า (CUSTOMER) ก่อนสั่งพิมพ์'
      );
      return null;
    }
    const datePart = (notifyDate || getTodayISO()).replace(/-/g, '');
    return {
      rowNumber: activeEditReport?.rowNumber ?? 0,
      ReportID: activeEditReport?.ReportID || `JOB-${datePart}-DRAFT`,
      Timestamp: activeEditReport?.Timestamp || new Date().toISOString(),
      ReportType: reportType,
      ContractStatus: contractStatus,
      NotifyDate: notifyDate || getTodayISO(),
      ReceiverName: receiverName.trim(),
      CusID: selectedCusID.trim(),
      CustomerName: customerName.trim(),
      ATTN: attn.trim(),
      Tel: tel.trim(),
      MachineID: selectedMachineID.trim(),
      Brand: brand.trim(),
      Model: model.trim(),
      SerialNo: serialNo.trim(),
      PartNo: partNo.trim(),
      VoltageV: voltageV.trim(),
      PowerKW: powerKW.trim(),
      PressureBar: pressureBar.trim(),
      TotalHrs: totalHrs.trim(),
      LoadHrs: loadHrs.trim(),
      ReportedProblem: reportedProblem.trim(),
      RootCause: rootCause.trim(),
      ActionTaken: actionTaken.trim(),
      Technician: technician.trim(),
      TechnicianSignature: technicianSignature,
      SignatureName: signatureName,
      ServiceDate: serviceDate || notifyDate || getTodayISO(),
      MachineStatusAfter: selectedMachineID ? machineStatusAfter : '',
    };
  };

  const handleDownloadPdfForReport = async (
    target: JobReport | null,
    fromSavedBanner: boolean
  ) => {
    if (!access.isAdmin || !target || pdfBusyAction) return;
    setFormError(null);
    setPdfBusyAction('pdf');
    if (fromSavedBanner) setPdfNotice(null);
    try {
      const filename = await downloadJobReportPdf(target);
      if (fromSavedBanner) {
        setPdfNotice(`ดาวน์โหลดไฟล์ PDF ขนาด A4 (${filename}) เรียบร้อยแล้ว`);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'ไม่สามารถสร้างไฟล์ PDF ได้ กรุณาลองใหม่อีกครั้ง';
      if (fromSavedBanner) setPdfNotice(msg);
      else setFormError(msg);
    } finally {
      setPdfBusyAction(null);
    }
  };

  const handlePrintForReport = async (
    target: JobReport | null,
    fromSavedBanner: boolean
  ) => {
    if (!target || pdfBusyAction) return;
    setFormError(null);
    setPdfBusyAction('print');
    if (fromSavedBanner) setPdfNotice(null);
    try {
      const res = await printJobReportViaIframe(target, {
        allowDownloadFallback: access.isAdmin,
      });
      if (!res.printed) {
        const msg = res.fallbackPdfFilename
          ? `หน้าต่างนี้บล็อกการสั่งพิมพ์โดยตรง ระบบจึงดาวน์โหลดไฟล์ PDF ขนาด A4 (${res.fallbackPdfFilename}) ให้แทน`
          : 'หน้าต่างนี้บล็อกการสั่งพิมพ์โดยตรง กรุณาเปิดผ่านเบราว์เซอร์ปกติหรือติดต่อแอดมินเพื่อขอไฟล์ PDF';
        if (fromSavedBanner) setPdfNotice(msg);
        else if (!access.isAdmin) setFormError(msg);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : access.isAdmin
          ? 'ไม่สามารถสั่งพิมพ์เอกสารได้ กรุณาลองดาวน์โหลด PDF แทน'
          : 'ไม่สามารถสั่งพิมพ์เอกสารได้ กรุณาลองเปิดผ่านเบราว์เซอร์ปกติ';
      if (fromSavedBanner) setPdfNotice(msg);
      else setFormError(msg);
    } finally {
      setPdfBusyAction(null);
    }
  };

  // Visible job reports filtered by RBAC & search
  const visibleReports = useMemo(() => {
    return jobReports.filter((r) =>
      doesJobReportBelongToUser(r, access, assignedMachineIds, users)
    );
  }, [jobReports, access, assignedMachineIds, users]);

  const currentMonthPrefix = getTodayISO().slice(0, 7);

  const filteredReports = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return visibleReports.filter((r) => {
      if (historyPeriodFilter === 'THIS_MONTH') {
        const refDate = r.ServiceDate || r.NotifyDate || '';
        if (!refDate.startsWith(currentMonthPrefix)) return false;
      }
      if (historyTypeFilter !== 'ALL' && r.ReportType !== historyTypeFilter) return false;
      if (historyContractFilter !== 'ALL' && r.ContractStatus !== historyContractFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        r.ReportID,
        r.CustomerName,
        r.CusID,
        r.MachineID,
        r.Brand,
        r.Model,
        r.SerialNo,
        r.ReportedProblem,
        r.RootCause,
        r.ActionTaken,
        r.Technician,
        r.ReceiverName,
        r.MachineStatusAfter ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [
    visibleReports,
    historyQuery,
    historyTypeFilter,
    historyContractFilter,
    historyPeriodFilter,
    currentMonthPrefix,
  ]);

  return (
    <div className="space-y-5 pb-20 lg:pb-8">
      {/* Top Sub-Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-white border border-slate-200 rounded-xl p-1 gap-1">
          <button
            type="button"
            onClick={() => setSubTab('form')}
            className={`min-h-[40px] px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
              subTab === 'form'
                ? 'bg-blue-700 text-white'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <FileWarning className="w-4 h-4" />
            <span>{activeEditReport ? `แก้ไขใบงาน · ${activeEditReport.ReportID}` : 'สร้างใบแจ้งซ่อม / Job Report'}</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`min-h-[40px] px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
              subTab === 'history'
                ? 'bg-blue-700 text-white'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <History className="w-4 h-4" />
            <span>ประวัติใบงาน ({visibleReports.length})</span>
          </button>
        </div>

        {activeEditReport && subTab === 'form' && (
          <button
            type="button"
            onClick={resetFormForNew}
            className="min-h-[40px] px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>สร้างใบงานใหม่</span>
          </button>
        )}
      </div>

      {savedReport && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-sm text-emerald-900">
              บันทึกใบงาน <strong className="font-mono">{savedReport.ReportID}</strong> ({savedReport.CustomerName}) ลง Google Sheet เรียบร้อยแล้ว
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {access.isAdmin && (
                <button
                  type="button"
                  onClick={() => handleDownloadPdfForReport(savedReport, true)}
                  disabled={pdfBusyAction !== null}
                  className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-emerald-900 bg-white border border-emerald-300 hover:bg-emerald-100/70 disabled:opacity-60 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {pdfBusyAction === 'pdf' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>ดาวน์โหลด PDF (A4)</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handlePrintForReport(savedReport, true)}
                disabled={pdfBusyAction !== null}
                className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {pdfBusyAction === 'print' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Printer className="w-3.5 h-3.5" />
                )}
                <span>พิมพ์ A4</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSavedReport(null);
                  setPdfNotice(null);
                }}
                aria-label="ปิดข้อความ"
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-emerald-700 hover:bg-emerald-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          {pdfNotice && (
            <div className="p-2.5 rounded-lg bg-white border border-emerald-200 text-xs text-slate-800">
              {pdfNotice}
            </div>
          )}
        </div>
      )}

      {subTab === 'form' && (
        <form onSubmit={handleSubmitClick} className="space-y-5">
          {/* Official MCE Header Sheet Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b-2 border-slate-900">
              <div className="flex items-start gap-3">
                <div className="px-2.5 py-1 border-2 border-slate-800 rounded text-xl font-black tracking-tighter text-slate-800 shrink-0">
                  MCE
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">
                    บริษัท มาสเตอร์ คอม เอ็นจิเนียริ่ง จำกัด · Master Com Engineering Co., Ltd.
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    888 ถนนกัลปพฤกษ์ แขวงบางหว้า เขตภาษีเจริญ 10160 · Tel. (66-2) 455-0121-6 · Service email : service@mastercom.co.th
                  </p>
                </div>
              </div>
              <div className="inline-block border-2 border-slate-900 px-3 py-1 text-center self-start shrink-0">
                <div className="text-xs font-black tracking-tight text-slate-900 leading-none">
                  KAESER
                </div>
                <div className="text-[8px] font-bold tracking-widest text-slate-700 mt-0.5">
                  KOMPRESSOREN
                </div>
              </div>
            </div>

            {/* Paper Checkboxes Row 1: EMERGENCY JOB REPORT / JOB REPORT */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-600">ประเภทใบงาน</div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setReportType('EMERGENCY')}
                    className={`min-h-[44px] px-3.5 py-2 rounded-lg border text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors ${
                      reportType === 'EMERGENCY'
                        ? 'bg-red-50 border-red-600 text-red-900'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {reportType === 'EMERGENCY' ? (
                      <CheckSquare className="w-4 h-4 text-red-700 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <span className="truncate">EMERGENCY JOB REPORT</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setReportType('JOB')}
                    className={`min-h-[44px] px-3.5 py-2 rounded-lg border text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors ${
                      reportType === 'JOB'
                        ? 'bg-blue-50 border-blue-700 text-blue-900'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {reportType === 'JOB' ? (
                      <CheckSquare className="w-4 h-4 text-blue-700 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <span className="truncate">JOB REPORT</span>
                  </button>
                </div>
              </div>

              {/* Paper Checkboxes Row 2: นอก CONTRACT / ใน CONTRACT */}
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-600">เงื่อนไขสัญญา</div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setContractStatus('OUT_CONTRACT')}
                    className={`min-h-[44px] px-3.5 py-2 rounded-lg border text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors ${
                      contractStatus === 'OUT_CONTRACT'
                        ? 'bg-amber-50 border-amber-600 text-amber-900'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {contractStatus === 'OUT_CONTRACT' ? (
                      <CheckSquare className="w-4 h-4 text-amber-700 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <span>นอก CONTRACT</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setContractStatus('IN_CONTRACT')}
                    className={`min-h-[44px] px-3.5 py-2 rounded-lg border text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors ${
                      contractStatus === 'IN_CONTRACT'
                        ? 'bg-emerald-50 border-emerald-600 text-emerald-900'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {contractStatus === 'IN_CONTRACT' ? (
                      <CheckSquare className="w-4 h-4 text-emerald-700 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <span>ใน CONTRACT</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Notify Date & Receiver */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  วันที่รับแจ้ง
                </label>
                <input
                  type="date"
                  value={notifyDate}
                  onChange={(e) => setNotifyDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ชื่อผู้รับแจ้ง
                </label>
                <input
                  type="text"
                  value={receiverName}
                  onChange={(e) => setReceiverName(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            {/* Smart Quick-Fill from Registered Customer & Machine */}
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-700">
                  ดึงข้อมูลจากทะเบียนลูกค้า / เครื่องจักรอัตโนมัติ (หรือพิมพ์กรอกเองด้านล่าง)
                </div>
                {!access.isAdmin && (
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showAllMachinesForTech}
                      onChange={(e) => setShowAllMachinesForTech(e.target.checked)}
                      className="rounded border-slate-300 text-blue-700"
                    />
                    <span>แสดงเครื่องทั้งหมดในระบบ</span>
                  </label>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    เลือกลูกค้าจากฐานข้อมูล
                  </label>
                  <select
                    value={selectedCusID}
                    onChange={(e) => handleCustomerSelect(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="">-- พิมพ์ชื่อลูกค้าเอง / ยังไม่เลือก --</option>
                    {customers.map((c) => (
                      <option key={c.CusID} value={c.CusID}>
                        {c.CusID} · {c.CusName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    เลือกเครื่องจักรจากทะเบียน (เติม Nameplate ให้อัตโนมัติ)
                  </label>
                  <select
                    value={selectedMachineID}
                    onChange={(e) => handleMachineSelect(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="">-- กรอกข้อมูลเครื่องเอง / ยังไม่เลือก --</option>
                    {filteredMachinesForSelector.map((m) => (
                      <option key={m.MachineID} value={m.MachineID}>
                        {m.MachineID} · {m.Model || m.MachineName} (S/N: {m.SerialNo || '-'})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedMachine && (
                <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-slate-500">สถานะปัจจุบันในทะเบียน:</span>
                    <MachineStatusText status={selectedMachine.Status} />
                  </div>
                  <span className="text-slate-600 tabular-nums">
                    มีประวัติใบแจ้งซ่อมเดิม{' '}
                    <strong className="text-slate-900">{machineJobHistory.length}</strong> รายการ
                    {machineRecentPMs.length > 0
                      ? ` · ตรวจ PM ล่าสุด ${formatThaiDate(machineRecentPMs[0].PMDate)}`
                      : ''}
                  </span>
                </div>
              )}
            </div>

            {/* CUSTOMER / ATTN / Tel */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  CUSTOMER <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="ชื่อลูกค้า"
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">ATTN</label>
                <input
                  type="text"
                  value={attn}
                  onChange={(e) => setAttn(e.target.value)}
                  placeholder="ผู้ติดต่อ"
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Tel.</label>
                <input
                  type="text"
                  value={tel}
                  onChange={(e) => setTel(e.target.value)}
                  placeholder="เบอร์โทร"
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            {/* BRAND / MODEL / SERIAL / PART */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">BRAND</label>
                <input
                  type="text"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">MODEL</label>
                <input
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">SERIAL</label>
                <input
                  type="text"
                  value={serialNo}
                  onChange={(e) => setSerialNo(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">PART</label>
                <input
                  type="text"
                  value={partNo}
                  onChange={(e) => setPartNo(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            {/* VOLTAGE / POWER / Pressure / Total Hrs / Load Hrs */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  VOLTAGE (V.)
                </label>
                <input
                  type="text"
                  value={voltageV}
                  onChange={(e) => setVoltageV(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  POWER (KW.)
                </label>
                <input
                  type="text"
                  value={powerKW}
                  onChange={(e) => setPowerKW(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pressure (bar.)
                </label>
                <input
                  type="text"
                  value={pressureBar}
                  onChange={(e) => setPressureBar(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Total Hrs.
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={totalHrs}
                  onChange={(e) => setTotalHrs(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Load Hrs.
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={loadHrs}
                  onChange={(e) => setLoadHrs(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
          </div>

          {/* 3 Main Report Text Sections matching paper sheet */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
            <div>
              <label className="block text-sm font-semibold text-slate-900 mb-1.5 underline">
                ปัญหาเครื่องเสียที่รับแจ้ง <span className="text-red-600 no-underline">*</span>
              </label>
              <textarea
                rows={3}
                required
                value={reportedProblem}
                onChange={(e) => setReportedProblem(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-900 mb-1.5 underline">
                สาเหตุ / การวิเคราะห์เบื้องต้น
              </label>
              <textarea
                rows={3}
                value={rootCause}
                onChange={(e) => setRootCause(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-900 mb-1.5 underline">
                การดำเนินการ / แก้ไข <span className="text-red-600 no-underline">*</span>
              </label>
              <textarea
                rows={5}
                required
                value={actionTaken}
                onChange={(e) => setActionTaken(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
              />
            </div>

            {(selectedMachineID || machineJobHistory.length > 0) && (
              <div className="pt-3 border-t border-slate-200 space-y-4">
                {selectedMachineID && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          อัปเดตสถานะเครื่องจักร ({selectedMachineID}) หลังปิดงาน
                        </label>
                        {selectedMachine && (
                          <div className="inline-flex items-center gap-1 text-[11px]">
                            <span className="text-slate-500">สถานะปัจจุบัน:</span>
                            <MachineStatusText status={selectedMachine.Status} />
                          </div>
                        )}
                      </div>
                      <select
                        value={machineStatusAfter}
                        onChange={(e) => setMachineStatusAfter(e.target.value as MachineStatus | '')}
                        className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        <option value="">ไม่เปลี่ยนสถานะเดิมในทะเบียน</option>
                        <option value="Normal">Normal (ซ่อมเสร็จ พร้อมใช้งาน)</option>
                        <option value="Attention">Attention (ต้องติดตาม / รอเปลี่ยนอะไหล่)</option>
                        <option value="Breakdown">Breakdown (ชำรุด / หยุดใช้งาน)</option>
                      </select>
                    </div>
                  </div>
                )}

                {/* Previous Job Report & Status History for this machine */}
                <div className="rounded-lg border border-slate-200 bg-slate-50 overflow-hidden">
                  <div className="px-3.5 py-2.5 bg-slate-100/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                      <History className="w-4 h-4 text-blue-700 shrink-0" />
                      <span>
                        ประวัติเดิมที่เคยกรอก & การอัปเดตสถานะเครื่อง{' '}
                        {selectedMachineID || serialNo} ({machineJobHistory.length})
                      </span>
                    </div>
                    {machineRecentPMs.length > 0 && (
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
                        <span>PM ล่าสุด {formatThaiDate(machineRecentPMs[0].PMDate)}:</span>
                        <OverallResultText result={machineRecentPMs[0].OverallResult} />
                      </div>
                    )}
                  </div>

                  {machineJobHistory.length === 0 ? (
                    <div className="p-3.5 text-xs text-slate-500">
                      ยังไม่มีประวัติใบแจ้งซ่อมเดิมสำหรับเครื่องนี้
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200 max-h-72 overflow-y-auto bg-white">
                      {machineJobHistory.map((r) => {
                        const isCurrentlyEditing = activeEditReport?.ReportID === r.ReportID;
                        return (
                          <div
                            key={`hist-${r.ReportID}-${r.rowNumber}`}
                            className={`p-3.5 space-y-1.5 ${
                              isCurrentlyEditing ? 'bg-blue-50/50' : ''
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="font-mono font-bold text-slate-900">
                                  {r.ReportID}
                                </span>
                                {isCurrentlyEditing && (
                                  <span className="text-[11px] font-semibold text-blue-700">
                                    (กำลังแก้ไขใบงานนี้)
                                  </span>
                                )}
                                <span
                                  className={`font-semibold ${
                                    r.ReportType === 'EMERGENCY'
                                      ? 'text-red-700'
                                      : 'text-blue-700'
                                  }`}
                                >
                                  {r.ReportType === 'EMERGENCY' ? 'EMERGENCY' : 'JOB'}
                                </span>
                                <span className="text-slate-400">·</span>
                                <span className="text-slate-600 tabular-nums">
                                  {formatThaiDate(r.ServiceDate || r.NotifyDate)}
                                </span>
                                {r.MachineStatusAfter && (
                                  <>
                                    <span className="text-slate-400">·</span>
                                    <span className="inline-flex items-center gap-1">
                                      <span className="text-slate-500">อัปเดตสถานะ:</span>
                                      <MachineStatusText status={r.MachineStatusAfter} />
                                    </span>
                                  </>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => onViewReport(r)}
                                  className="px-2.5 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md inline-flex items-center gap-1"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>ดูใบงาน</span>
                                </button>
                                {!isCurrentlyEditing && (
                                  <button
                                    type="button"
                                    onClick={() => copyDetailsFromHistory(r)}
                                    className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md inline-flex items-center gap-1"
                                  >
                                    <Copy className="w-3 h-3" />
                                    <span>ดึงข้อความเดิม</span>
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="text-xs text-slate-800 space-y-0.5">
                              <div>
                                <span className="font-semibold text-slate-600">ปัญหาที่แจ้ง: </span>
                                <span>{r.ReportedProblem || '—'}</span>
                              </div>
                              {r.RootCause && (
                                <div>
                                  <span className="font-semibold text-slate-600">สาเหตุ: </span>
                                  <span>{r.RootCause}</span>
                                </div>
                              )}
                              <div>
                                <span className="font-semibold text-slate-600">การแก้ไข: </span>
                                <span>{r.ActionTaken || '—'}</span>
                              </div>
                              {(r.Technician || r.TotalHrs || r.LoadHrs) && (
                                <div className="text-[11px] text-slate-500 tabular-nums pt-0.5">
                                  {r.Technician ? `ช่าง: ${r.Technician}` : ''}
                                  {r.TotalHrs ? ` · Total ${r.TotalHrs} Hrs.` : ''}
                                  {r.LoadHrs ? ` · Load ${r.LoadHrs} Hrs.` : ''}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Signatures & Date Footer */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ช่างผู้ปฏิบัติงาน (Technician)
                </label>
                {users.length > 0 && !isCustomTechnician ? (
                  <div className="space-y-1.5">
                    <select
                      value={technician}
                      onChange={(e) => {
                        if (e.target.value === '__custom__') {
                          setIsCustomTechnician(true);
                          setTechnician('');
                        } else {
                          setTechnician(e.target.value);
                        }
                      }}
                      className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="">-- เลือกช่าง --</option>
                      {users.map((u) => (
                        <option key={`${u.UserID}-${u.users}`} value={u.users}>
                          {u.users}
                          {u.Team ? ` (ทีม ${u.Team})` : ''}
                        </option>
                      ))}
                      <option value="__custom__">+ พิมพ์ชื่อช่างเอง...</option>
                    </select>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={technician}
                      onChange={(e) => setTechnician(e.target.value)}
                      className="flex-1 min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    {users.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setIsCustomTechnician(false)}
                        className="px-3 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                      >
                        เลือกจากรายชื่อ
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  วันที่ลงนามปิดงาน (Date)
                </label>
                <input
                  type="date"
                  value={serviceDate}
                  onChange={(e) => setServiceDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <SignaturePad
                label="ลายเซ็นช่าง (Technician Signature)"
                value={technicianSignature}
                onChange={setTechnicianSignature}
                showSignerNameInput={false}
                modalTitle="เซ็นชื่อช่างผู้ปฏิบัติงาน"
                emptyHint="แตะเพื่อเซ็นชื่อช่างผู้เข้าซ่อม"
              />
              <SignaturePad
                label="ลายเซ็นลูกค้า (Customer Signature)"
                signerNameLabel="ชื่อผู้เซ็นรับงานฝั่งลูกค้า"
                value={signatureName}
                onChange={setSignatureName}
                showSignerNameInput={true}
                modalTitle="เซ็นชื่อลูกค้ารับทราบงานซ่อม"
                emptyHint="แตะเพื่อเซ็นรับงานฝั่งลูกค้า"
              />
            </div>

            {formError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs sm:text-sm text-red-700">
                {formError}
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-slate-200">
              <div className="flex flex-wrap gap-2">
                {access.isAdmin && (
                  <button
                    type="button"
                    onClick={() => handleDownloadPdfForReport(buildDraftReportFromForm(), false)}
                    disabled={pdfBusyAction !== null}
                    className="flex-1 sm:flex-none min-h-[46px] px-4 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg inline-flex items-center justify-center gap-2 whitespace-nowrap"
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
                  onClick={() => handlePrintForReport(buildDraftReportFromForm(), false)}
                  disabled={pdfBusyAction !== null}
                  className="flex-1 sm:flex-none min-h-[46px] px-4 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg inline-flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  {pdfBusyAction === 'print' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Printer className="w-4 h-4" />
                  )}
                  <span>พิมพ์ A4</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5">
                {activeEditReport && (
                  <>
                    <button
                      type="button"
                      onClick={resetFormForNew}
                      className="min-h-[44px] px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                    >
                      ยกเลิกการแก้ไข
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerSubmitConfirmation(true)}
                      className="min-h-[46px] px-4 py-2.5 text-sm font-semibold text-amber-900 bg-amber-50 border border-amber-300 hover:bg-amber-100 rounded-lg inline-flex items-center gap-1.5 transition-colors"
                    >
                      <RefreshCw className="w-4 h-4" />
                      <span>บันทึกเป็นประวัติครั้งใหม่ (เก็บใบงานเดิมไว้)</span>
                    </button>
                  </>
                )}
                <button
                  type="submit"
                  className="min-h-[46px] px-6 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                >
                  {activeEditReport ? 'บันทึกการแก้ไขใบงานเดิม' : 'บันทึก Job Report ลง Google Sheet'}
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {subTab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historyQuery}
                onChange={(e) => setHistoryQuery(e.target.value)}
                placeholder="ค้นหาเลขที่ใบงาน, ลูกค้า, รุ่นเครื่อง, Serial, ปัญหา, ชื่อช่าง..."
                className="w-full min-h-[42px] pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <select
                value={historyPeriodFilter}
                onChange={(e) =>
                  setHistoryPeriodFilter(e.target.value as 'ALL' | 'THIS_MONTH')
                }
                className="min-h-[42px] px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg"
              >
                <option value="ALL">ทุกช่วงเวลา ({visibleReports.length})</option>
                <option value="THIS_MONTH">เฉพาะเดือนนี้</option>
              </select>
              <select
                value={historyTypeFilter}
                onChange={(e) => setHistoryTypeFilter(e.target.value as 'ALL' | JobReportType)}
                className="min-h-[42px] px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg"
              >
                <option value="ALL">ทุกประเภทใบงาน</option>
                <option value="EMERGENCY">EMERGENCY JOB REPORT</option>
                <option value="JOB">JOB REPORT</option>
              </select>
              <select
                value={historyContractFilter}
                onChange={(e) =>
                  setHistoryContractFilter(e.target.value as 'ALL' | JobContractStatus)
                }
                className="min-h-[42px] px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg"
              >
                <option value="ALL">ทุกเงื่อนไขสัญญา</option>
                <option value="IN_CONTRACT">ใน CONTRACT</option>
                <option value="OUT_CONTRACT">นอก CONTRACT</option>
              </select>
            </div>
          </div>

          {filteredReports.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              {visibleReports.length === 0
                ? 'ยังไม่มีประวัติ Emergency / Job Report ในระบบ — สามารถสร้างใบงานแรกได้ในแท็บสร้างใบแจ้งซ่อม'
                : 'ไม่พบใบงานที่ตรงกับเงื่อนไขการค้นหา'}
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {filteredReports.map((r) => (
                <div
                  key={`${r.ReportID}-${r.rowNumber}`}
                  className="p-4 hover:bg-slate-50 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-slate-900">{r.ReportID}</span>
                      <span
                        className={`font-semibold ${
                          r.ReportType === 'EMERGENCY' ? 'text-red-700' : 'text-blue-700'
                        }`}
                      >
                        {r.ReportType === 'EMERGENCY' ? 'EMERGENCY JOB REPORT' : 'JOB REPORT'}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-600 font-medium">
                        {r.ContractStatus === 'IN_CONTRACT' ? 'ใน CONTRACT' : 'นอก CONTRACT'}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-500 tabular-nums">
                        รับแจ้ง {formatThaiDate(r.NotifyDate)}
                      </span>
                    </div>

                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {r.CustomerName}
                      {r.MachineID && (
                        <span className="ml-2 font-mono text-xs font-semibold text-slate-500">
                          [{r.MachineID}]
                        </span>
                      )}
                      {(r.Brand || r.Model || r.SerialNo) && (
                        <span className="font-normal text-slate-600">
                          {' '}
                          — {[r.Brand, r.Model, r.SerialNo ? `S/N ${r.SerialNo}` : '']
                            .filter(Boolean)
                            .join(' ')}
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-slate-600 line-clamp-2">
                      <strong className="text-slate-700">ปัญหา:</strong> {r.ReportedProblem || '—'}{' '}
                      {r.ActionTaken ? `· แก้ไข: ${r.ActionTaken}` : ''}
                    </div>

                    {r.MachineStatusAfter && (
                      <div className="flex items-center gap-1.5 text-xs pt-0.5">
                        <span className="text-slate-500">อัปเดตสถานะเครื่อง:</span>
                        <MachineStatusText status={r.MachineStatusAfter} />
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onViewReport(r)}
                      className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>ดู / พิมพ์</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        prefillFollowUpFromReport(r);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-300 hover:bg-amber-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>อัปเดตสถานะ / งานต่อเนื่อง</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveEditReport(r);
                        setSubTab('form');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>แก้ไข</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
