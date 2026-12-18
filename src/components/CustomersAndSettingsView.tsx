import React, { useMemo, useRef, useState } from 'react';
import {
  Building2,
  Check,
  Copy,
  Database,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  ListChecks,
  LogOut,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  ChecklistTemplateItem,
  ConfirmationRequest,
  Customer,
  JobReport,
  Machine,
  PMLog,
  SpreadsheetMeta,
  TechUser,
  UserAccessContext,
} from '../types/pm';
import {
  appendRows,
  deleteLegacyLogItemsTabs,
  deleteSheetRow,
  ensureUsersTab,
  findLegacyLogItemsSheets,
  replaceChecklistWithMCETemplate,
  saveCustomer,
  saveTechUser,
} from '../services/sheetsApi';
import { SheetsBackendStatus } from '../services/auth';
import { isAdminRole, normalizeTeamCode, PM_TEAMS } from '../utils/access';
import { parseCustomersFromCSV } from '../utils/csv';
import {
  deleteDemoSampleData,
  DEMO_ID_REGEX,
  DEMO_SEED_SUMMARY,
  seedSampleTestData,
} from '../utils/sampleDataSeed';

interface CustomersAndSettingsViewProps {
  meta: SpreadsheetMeta;
  customers: Customer[];
  machines?: Machine[];
  logs?: PMLog[];
  jobReports?: JobReport[];
  checklists: ChecklistTemplateItem[];
  users: TechUser[];
  access: UserAccessContext;
  backendStatus?: SheetsBackendStatus | null;
  isRefreshing: boolean;
  onRefresh: () => Promise<void>;
  onSwitchSpreadsheet: () => void;
  onLogout?: () => void;
  onRequestConfirmation: (req: ConfirmationRequest) => void;
  onDataUpdated: () => Promise<void>;
  onMetaUpdated: (newMeta: SpreadsheetMeta) => Promise<void>;
}

export const CustomersAndSettingsView: React.FC<CustomersAndSettingsViewProps> = ({
  meta,
  customers,
  machines = [],
  logs = [],
  jobReports = [],
  checklists,
  users,
  access,
  backendStatus = null,
  isRefreshing,
  onRefresh,
  onSwitchSpreadsheet,
  onLogout,
  onRequestConfirmation,
  onDataUpdated,
  onMetaUpdated,
}) => {
  const [subTab, setSubTab] = useState<'customers' | 'users' | 'checklists' | 'database'>(
    'customers'
  );
  const [query, setQuery] = useState('');
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  // Add/Edit Customer Modal
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [fCusID, setFCusID] = useState('');
  const [fCusName, setFCusName] = useState('');
  const [fAddress, setFAddress] = useState('');
  const [fTel, setFTel] = useState('');
  const [fTel2, setFTel2] = useState('');
  const [fFAX, setFFAX] = useState('');

  // Add Checklist Item state
  const [cCategory, setCCategory] = useState('ระบบไฟฟ้าและความปลอดภัย');
  const [cItemName, setCItemName] = useState('');
  const [cMethod, setCMethod] = useState('');
  const [cCriteria, setCCriteria] = useState('');

  // Add / Edit TechUser state
  const [editingUser, setEditingUser] = useState<TechUser | null>(null);
  const [uName, setUName] = useState('');
  const [uRole, setURole] = useState('Technician');
  const [uTeam, setUTeam] = useState('');
  const [uTel, setUTel] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [seedNotice, setSeedNotice] = useState<string | null>(null);

  const demoStats = useMemo(() => {
    const cus = customers.filter((c) => DEMO_ID_REGEX.test(c.CusID)).length;
    const mc = machines.filter((m) => DEMO_ID_REGEX.test(m.MachineID)).length;
    const pm = logs.filter((l) => DEMO_ID_REGEX.test(l.LogID)).length;
    const job = jobReports.filter((j) => DEMO_ID_REGEX.test(j.ReportID)).length;
    return { cus, mc, pm, job, total: cus + mc + pm + job };
  }, [customers, machines, logs, jobReports]);

  const legacyLogItemsSheets = useMemo(() => findLegacyLogItemsSheets(meta), [meta]);

  const handleDeleteLegacyLogItemsTab = () => {
    if (legacyLogItemsSheets.length === 0) return;
    const tabNames = legacyLogItemsSheets.map((s) => s.title).join(', ');
    setSeedNotice(null);
    onRequestConfirmation({
      title: `ลบแท็บ ${tabNames} ออกจาก Google Sheet`,
      description:
        'แอปได้เปลี่ยนไปอ่านและบันทึกข้อมูลทั้งหมดผ่านแท็บ PM_Logs (ครบทั้งสรุปและ 32 คอลัมน์ S–AX) แล้ว การลบแท็บนี้จะช่วยประหยัดพื้นที่ไฟล์ Google Sheet โดยไม่กระทบข้อมูลใบงาน PM ใดๆ',
      sheetTabSummary: `ไฟล์: ${meta.title}`,
      details: [
        { label: 'แท็บที่จะลบถาวร', value: tabNames },
        { label: 'แท็บหลักที่ยังอยู่ครบ', value: `${meta.tabs.logs}, ${meta.tabs.machines}, ${meta.tabs.customers}` },
      ],
      confirmLabel: 'ลบแท็บ PM_Log_Items ทันที',
      variant: 'danger',
      onConfirm: async () => {
        const res = await deleteLegacyLogItemsTabs(meta);
        if (res.deletedTitles.length > 0) {
          setSeedNotice(`ลบแท็บ ${res.deletedTitles.join(', ')} ออกจากไฟล์ Google Sheet เรียบร้อยแล้ว`);
        }
        await onMetaUpdated(res.updatedMeta);
      },
    });
  };

  const handleSeedDemoData = () => {
    setSeedNotice(null);
    const remainingToAdd = Math.max(0, DEMO_SEED_SUMMARY.total - demoStats.total);
    const isIncremental = demoStats.total > 0 && remainingToAdd > 0;
    onRequestConfirmation({
      title: isIncremental
        ? `เพิ่มข้อมูลตัวอย่างทดสอบอีก ${remainingToAdd.toLocaleString()} รายการ (รวม ${DEMO_SEED_SUMMARY.total.toLocaleString()} รายการ — ไม่เพิ่ม User)`
        : `สร้างข้อมูลตัวอย่างทดสอบระบบ (${DEMO_SEED_SUMMARY.total.toLocaleString()} รายการ — ไม่เพิ่ม User)`,
      description: isIncremental
        ? 'ระบบจะข้ามรหัส -DEMO- ที่มีอยู่แล้ว และเพิ่มเฉพาะข้อมูลตัวอย่างชุดใหม่ลงใน Google Sheet โดยไม่แก้ไขข้อมูลจริงและแท็บ Users'
        : 'ระบบจะเพิ่มข้อมูลจำลองครบทุกหน้าจอลงใน Google Sheet เพื่อทดสอบก่อนใช้งานจริง โดยไม่เพิ่มหรือแก้ไขข้อมูลในแท็บ Users',
      sheetTabSummary: `ไฟล์: ${meta.title}`,
      details: [
        { label: 'ลูกค้า (Customers)', value: `${DEMO_SEED_SUMMARY.customers} รายการ (CUS-DEMO-01..50)` },
        { label: 'เครื่องจักร (Machines)', value: `${DEMO_SEED_SUMMARY.machines} เครื่อง (MC-DEMO-001..090)` },
        { label: 'บันทึกตรวจ PM (PM_Logs)', value: `${DEMO_SEED_SUMMARY.logs} ใบงาน + รายการตรวจ 32 ข้อ/ใบ` },
        { label: 'ใบแจ้งซ่อม/Job (Job_Reports)', value: `${DEMO_SEED_SUMMARY.jobReports} ใบงาน (รวมเคสติดตามผล & เดือนนี้)` },
        { label: 'แท็บ Users', value: 'ไม่เพิ่ม / ไม่เปลี่ยนแปลงข้อมูลผู้ใช้' },
      ],
      confirmLabel: isIncremental
        ? `เพิ่มข้อมูลตัวอย่างอีก ${remainingToAdd.toLocaleString()} รายการ`
        : `สร้างข้อมูลตัวอย่าง ${DEMO_SEED_SUMMARY.total.toLocaleString()} รายการ`,
      onConfirm: async () => {
        const res = await seedSampleTestData(meta, users);
        const totalAdded =
          res.addedCustomers + res.addedMachines + res.addedLogs + res.addedJobReports;
        setSeedNotice(
          `เพิ่มข้อมูลตัวอย่างเรียบร้อยแล้ว ${totalAdded} รายการ (ลูกค้า +${res.addedCustomers}, เครื่องจักร +${res.addedMachines}, ประวัติ PM +${res.addedLogs}, ใบแจ้งซ่อม/Job +${res.addedJobReports} · ไม่ได้เพิ่มข้อมูล User)`
        );
        await onMetaUpdated(res.updatedMeta);
      },
    });
  };

  const handleClearDemoData = () => {
    setSeedNotice(null);
    onRequestConfirmation({
      title: 'ล้างเฉพาะข้อมูลตัวอย่าง (-DEMO-) ออกจาก Google Sheet',
      description:
        'ระบบจะลบเฉพาะแถวที่มีรหัสขึ้นต้นด้วย CUS-DEMO-, MC-DEMO-, PM-DEMO-, EMR-DEMO-, JOB-DEMO- เท่านั้น ข้อมูลจริงและแท็บ Users จะไม่ถูกลบ',
      sheetTabSummary: `พบข้อมูลตัวอย่าง ${demoStats.total} รายการ`,
      details: [
        { label: 'ลูกค้าตัวอย่าง', value: `${demoStats.cus} รายการ` },
        { label: 'เครื่องจักรตัวอย่าง', value: `${demoStats.mc} เครื่อง` },
        { label: 'ประวัติ PM ตัวอย่าง', value: `${demoStats.pm} ใบงาน` },
        { label: 'Job Report ตัวอย่าง', value: `${demoStats.job} ใบงาน` },
      ],
      confirmLabel: 'ลบเฉพาะข้อมูลตัวอย่าง (-DEMO-)',
      variant: 'danger',
      onConfirm: async () => {
        const res = await deleteDemoSampleData(meta);
        const totalDeleted =
          res.deletedCustomers +
          res.deletedMachines +
          res.deletedLogs +
          res.deletedJobReports;
        setSeedNotice(
          `ลบข้อมูลตัวอย่างเรียบร้อยแล้ว ${totalDeleted} รายการ ข้อมูลจริงและ Users ยังอยู่ครบ`
        );
        await onDataUpdated();
      },
    });
  };

  const handleCopyShareLink = async () => {
    const shareUrl = `${window.location.origin}/?sheetId=${encodeURIComponent(meta.spreadsheetId)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  const filteredCustomers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.CusID.toLowerCase().includes(q) ||
        c.CusName.toLowerCase().includes(q) ||
        c.Address.toLowerCase().includes(q) ||
        c.Tel.toLowerCase().includes(q)
    );
  }, [customers, query]);

  const openAddCustomer = () => {
    setEditingCustomer(null);
    setFCusID('');
    setFCusName('');
    setFAddress('');
    setFTel('');
    setFTel2('');
    setFFAX('');
    setIsCustomerModalOpen(true);
  };

  const openEditCustomer = (c: Customer) => {
    setEditingCustomer(c);
    setFCusID(c.CusID);
    setFCusName(c.CusName);
    setFAddress(c.Address);
    setFTel(c.Tel);
    setFTel2(c.Tel2);
    setFFAX(c.FAX);
    setIsCustomerModalOpen(true);
  };

  const handleSaveCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    const isEdit = Boolean(editingCustomer);
    onRequestConfirmation({
      title: isEdit ? 'ยืนยันการแก้ไขข้อมูลลูกค้า' : 'ยืนยันการเพิ่มลูกค้าใหม่',
      description: isEdit
        ? `อัปเดตข้อมูลลูกค้า ${fCusID} ในแท็บ ${meta.tabs.customers}`
        : `เพิ่มลูกค้า ${fCusID} (${fCusName}) ลงใน Google Sheets`,
      sheetTabSummary: `แท็บ: ${meta.tabs.customers}`,
      details: [
        { label: 'รหัสลูกค้า (CusID)', value: fCusID.trim() },
        { label: 'ชื่อลูกค้า (CusName)', value: fCusName.trim() },
        { label: 'โทรศัพท์', value: [fTel, fTel2].filter(Boolean).join(', ') },
        { label: 'ที่อยู่', value: fAddress.trim() },
      ],
      confirmLabel: isEdit ? 'บันทึกการแก้ไข' : 'เพิ่มลูกค้าลง Sheet',
      onConfirm: async () => {
        await saveCustomer(
          meta,
          {
            CusID: fCusID.trim(),
            CusName: fCusName.trim(),
            Address: fAddress.trim(),
            Tel: fTel.trim(),
            Tel2: fTel2.trim(),
            FAX: fFAX.trim(),
          },
          editingCustomer?.rowNumber
        );
        setIsCustomerModalOpen(false);
        await onDataUpdated();
      },
    });
  };

  const handleCSVSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const text = await file.text();
    const parsed = parseCustomersFromCSV(text);
    const existingIDs = new Set(customers.map((c) => c.CusID.trim()));
    const newCustomers = parsed.filter((c) => c.CusID && !existingIDs.has(c.CusID));

    if (parsed.length === 0) {
      return;
    }

    onRequestConfirmation({
      title: 'นำเข้าข้อมูลลูกค้าจากไฟล์ CSV',
      description:
        newCustomers.length > 0
          ? `พบลูกค้าทั้งหมด ${parsed.length} รายการในไฟล์ "${file.name}" (เป็นลูกค้าใหม่ ${newCustomers.length} รายการ ที่ยังไม่ซ้ำใน Google Sheets)`
          : `พบ ${parsed.length} รายการในไฟล์ "${file.name}" แต่รหัสลูกค้าทั้งหมดมีอยู่ใน Google Sheets แล้ว`,
      sheetTabSummary: `แท็บ: ${meta.tabs.customers}`,
      details: [
        { label: 'ชื่อไฟล์', value: file.name },
        { label: 'รายการใหม่ที่จะเพิ่ม', value: `${newCustomers.length} รายการ` },
        {
          label: 'ตัวอย่างรายการแรก',
          value: newCustomers[0]
            ? `${newCustomers[0].CusID} · ${newCustomers[0].CusName}`
            : parsed[0]
            ? `${parsed[0].CusID} · ${parsed[0].CusName}`
            : '—',
        },
      ],
      confirmLabel: newCustomers.length > 0 ? `นำเข้า ${newCustomers.length} รายการ` : 'ปิด',
      onConfirm: async () => {
        if (newCustomers.length === 0) return;
        const rows = newCustomers.map((c) => [
          c.CusID,
          c.CusName,
          c.Address,
          c.Tel,
          c.Tel2,
          c.FAX,
        ]);
        await appendRows(meta.spreadsheetId, meta.tabs.customers, rows);
        await onDataUpdated();
      },
    });
  };

  const handleAddChecklistItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cItemName.trim()) return;
    const nextOrder = checklists.length + 1;
    const templateId = `CHK-${String(nextOrder).padStart(2, '0')}`;

    onRequestConfirmation({
      title: 'เพิ่มหัวข้อตรวจเช็ก PM ใหม่',
      description: 'หัวข้อนี้จะถูกเพิ่มลงในแท็บ Checklist_Templates และแสดงในฟอร์มตรวจเช็ก PM ทันที',
      sheetTabSummary: `แท็บ: ${meta.tabs.checklists}`,
      details: [
        { label: 'หมวดหมู่', value: cCategory },
        { label: 'หัวข้อตรวจเช็ก', value: cItemName.trim() },
        { label: 'วิธีตรวจ', value: cMethod.trim() },
        { label: 'เกณฑ์มาตรฐาน', value: cCriteria.trim() },
      ],
      confirmLabel: 'เพิ่มหัวข้อลง Sheet',
      onConfirm: async () => {
        await appendRows(meta.spreadsheetId, meta.tabs.checklists, [
          [
            templateId,
            'Kaeser Air Compressor',
            String(nextOrder),
            cCategory,
            cItemName.trim(),
            cMethod.trim(),
            cCriteria.trim(),
          ],
        ]);
        setCItemName('');
        setCMethod('');
        setCCriteria('');
        await onDataUpdated();
      },
    });
  };

  const handleApplyMCE32Checklist = () => {
    onRequestConfirmation({
      title: 'อัปเดตหัวข้อเป็นแบบฟอร์ม MCE (32 ข้อ)',
      description:
        'ระบบจะล้างรายการเดิมในแท็บ Checklist_Templates และใส่หัวข้อตรวจเช็กมาตรฐาน MCE / KAESER ทั้ง 32 ข้อลงใน Google Sheet แทน',
      sheetTabSummary: `แท็บ: ${meta.tabs.checklists}`,
      details: [
        { label: 'จำนวนหัวข้อใหม่', value: '32 รายการ (ข้อ 1–32)' },
        { label: 'รายการเดิมในแท็บ', value: `${checklists.length} รายการ (จะถูกแทนที่)` },
      ],
      confirmLabel: 'อัปเดตเป็น MCE 32 ข้อ',
      onConfirm: async () => {
        await replaceChecklistWithMCETemplate(meta);
        await onDataUpdated();
      },
    });
  };

  const hasUsersTabInSheet = meta.sheets.some((s) => s.title === meta.tabs.users);

  const handleCreateUsersTab = () => {
    onRequestConfirmation({
      title: 'สร้างแท็บ Users (คอลัมน์ users, Role, Email, Team) ใน Google Sheet',
      description:
        'ระบบจะเพิ่มแท็บ Users พร้อมคอลัมน์ UserID, users, Role, Tel, Email, Team และรายชื่อทีมงานตั้งต้นลงในสเปรดชีตของคุณ',
      sheetTabSummary: `ไฟล์: ${meta.title} · แท็บใหม่: ${meta.tabs.users}`,
      details: [
        { label: 'คอลัมน์', value: 'UserID, users, Role, Tel, Email, Team' },
        { label: 'ข้อมูลตั้งต้น', value: 'Admin และรายชื่อช่างตัวอย่างพร้อมทีม' },
      ],
      confirmLabel: 'สร้างแท็บ Users',
      onConfirm: async () => {
        const updated = await ensureUsersTab(meta);
        await onMetaUpdated(updated);
      },
    });
  };

  const startEditTechUser = (u: TechUser) => {
    setEditingUser(u);
    setUName(u.users);
    setURole(u.Role || 'Technician');
    setUTeam(normalizeTeamCode(u.Team));
    setUTel(u.Tel);
    setUEmail(u.Email);
  };

  const resetTechUserForm = () => {
    setEditingUser(null);
    setUName('');
    setURole('Technician');
    setUTeam('');
    setUTel('');
    setUEmail('');
  };

  const prefillSelfAsAdmin = () => {
    setEditingUser(null);
    setUName(access.displayName || 'Admin MCE');
    setURole('Admin');
    setUTeam('MCE');
    setUEmail(access.loginEmail);
    setUTel('');
  };

  const handleSaveTechUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!uName.trim()) return;
    const isEdit = Boolean(editingUser);
    const targetId = editingUser
      ? editingUser.UserID
      : `TECH-${String(users.length + 1).padStart(2, '0')}`;
    const cleanEmail = uEmail.trim().toLowerCase();
    const cleanRole = uRole.trim() || 'Technician';
    const cleanTeam = normalizeTeamCode(uTeam);

    onRequestConfirmation({
      title: isEdit ? 'แก้ไขข้อมูลผู้ใช้งาน / ช่างเทคนิค' : 'เพิ่มรายชื่อช่าง / ผู้ใช้งานใหม่',
      description: isEdit
        ? `อัปเดตข้อมูล "${uName.trim()}" (${cleanRole}${cleanTeam ? ` · ทีม ${cleanTeam}` : ''}) ในแท็บ ${meta.tabs.users}`
        : `เพิ่ม "${uName.trim()}" (${cleanRole}${cleanTeam ? ` · ทีม ${cleanTeam}` : ''}) ลงในแท็บ ${meta.tabs.users}`,
      sheetTabSummary: `แท็บ: ${meta.tabs.users}${isEdit ? ` · แถวที่ ${editingUser?.rowNumber}` : ''}`,
      details: [
        { label: 'รหัส (UserID)', value: targetId },
        { label: 'ชื่อแสดงในระบบ (users)', value: uName.trim() },
        { label: 'ตำแหน่ง / สิทธิ์ (Role)', value: cleanRole },
        { label: 'ทีม (Team)', value: cleanTeam ? `ทีม ${cleanTeam}` : '— (ไม่ระบุทีม)' },
        { label: 'อีเมล Google Login (Email)', value: cleanEmail || '— (ยังไม่ผูกอีเมล)' },
        { label: 'เบอร์โทร (Tel)', value: uTel.trim() || '—' },
      ],
      confirmLabel: isEdit ? 'บันทึกการแก้ไข' : 'เพิ่มลง Google Sheet',
      onConfirm: async () => {
        let activeMeta = meta;
        if (!hasUsersTabInSheet) {
          activeMeta = await ensureUsersTab(meta);
        }
        await saveTechUser(
          activeMeta,
          {
            UserID: targetId,
            users: uName.trim(),
            Role: cleanRole,
            Tel: uTel.trim(),
            Email: cleanEmail,
            Team: cleanTeam,
          },
          editingUser?.rowNumber
        );
        resetTechUserForm();
        if (activeMeta !== meta) {
          await onMetaUpdated(activeMeta);
        } else {
          await onDataUpdated();
        }
      },
    });
  };

  const handleDeleteTechUser = (u: TechUser) => {
    const sheetObj = meta.sheets.find((s) => s.title === meta.tabs.users);
    if (!sheetObj) return;
    onRequestConfirmation({
      title: 'ลบรายชื่อช่างผู้ตรวจเช็ก',
      description: `ต้องการลบ "${u.users}" ออกจากแท็บ ${meta.tabs.users} หรือไม่?`,
      sheetTabSummary: `แท็บ: ${meta.tabs.users} · แถวที่ ${u.rowNumber}`,
      details: [
        { label: 'รหัสช่าง', value: u.UserID },
        { label: 'ชื่อ (users)', value: u.users },
        { label: 'อีเมล', value: u.Email || '—' },
      ],
      confirmLabel: 'ลบรายชื่อ',
      variant: 'danger',
      onConfirm: async () => {
        await deleteSheetRow(meta.spreadsheetId, sheetObj.sheetId, u.rowNumber);
        if (editingUser?.rowNumber === u.rowNumber) {
          resetTechUserForm();
        }
        await onDataUpdated();
      },
    });
  };

  const effectiveSubTab =
    !access.isAdmin && (subTab === 'checklists' || subTab === 'database') ? 'customers' : subTab;

  return (
    <div className="space-y-5 pb-20 lg:pb-6">
      {/* Mobile / Tablet Active Account Card (since left sidebar is hidden below lg) */}
      {onLogout && (
        <div className="lg:hidden bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="text-sm font-semibold text-slate-900 truncate">
              {access.displayName}
            </div>
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600 truncate">
              {access.isAdmin ? (
                <ShieldCheck className="w-3.5 h-3.5 text-blue-700 shrink-0" />
              ) : (
                <UserCheck className="w-3.5 h-3.5 text-slate-600 shrink-0" />
              )}
              <span className="truncate">
                {access.roleLabel}
                {access.team ? ` · ทีม ${access.team}` : ''}
              </span>
            </div>
            {access.loginEmail && (
              <div className="text-xs font-mono text-slate-500 truncate">{access.loginEmail}</div>
            )}
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="min-h-[42px] px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>ออกจากระบบ</span>
          </button>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl w-full sm:w-fit overflow-x-auto">
        <button
          type="button"
          onClick={() => setSubTab('customers')}
          className={`min-h-[40px] px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
            effectiveSubTab === 'customers' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          <Building2 className="w-4 h-4" />
          <span>ฐานข้อมูลลูกค้า ({customers.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('users')}
          className={`min-h-[40px] px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
            effectiveSubTab === 'users' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>ช่างผู้ตรวจเช็ก ({users.length})</span>
        </button>
        {access.isAdmin && (
          <>
            <button
              type="button"
              onClick={() => setSubTab('checklists')}
              className={`min-h-[40px] px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                effectiveSubTab === 'checklists'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              <ListChecks className="w-4 h-4" />
              <span>หัวข้อ Checklist ({checklists.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('database')}
              className={`min-h-[40px] px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                effectiveSubTab === 'database'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>ตั้งค่า Google Sheet</span>
            </button>
          </>
        )}
      </div>

      {/* Sub-tab 1: Customers */}
      {effectiveSubTab === 'customers' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ค้นหารหัสลูกค้า, ชื่อบริษัท, เบอร์โทร..."
                className="w-full h-11 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {access.isAdmin ? (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={csvInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleCSVSelected}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => csvInputRef.current?.click()}
                  className="min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Upload className="w-4 h-4" />
                  <span>นำเข้าลูกค้า CSV</span>
                </button>
                <button
                  type="button"
                  onClick={openAddCustomer}
                  className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>เพิ่มลูกค้า</span>
                </button>
              </div>
            ) : (
              <span className="text-xs text-slate-500">ดูข้อมูลและกดโทรออกได้ (เฉพาะ Admin เพิ่ม/แก้ไขลูกค้า)</span>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
            {filteredCustomers.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">ไม่พบข้อมูลลูกค้า</div>
            ) : (
              filteredCustomers.map((c) => (
                <div
                  key={c.CusID + c.rowNumber}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums">
                        {c.CusID}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-sm font-semibold text-slate-900">{c.CusName}</span>
                    </div>
                    {c.Address && (
                      <p className="text-xs text-slate-600 leading-relaxed">{c.Address}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 font-mono tabular-nums">
                      {c.Tel && (
                        <a
                          href={`tel:${c.Tel}`}
                          className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                        >
                          <Phone className="w-3 h-3" />
                          <span>{c.Tel}</span>
                        </a>
                      )}
                      {c.Tel2 && <span>Tel2: {c.Tel2}</span>}
                      {c.FAX && <span>FAX: {c.FAX}</span>}
                    </div>
                  </div>
                  {access.isAdmin && (
                    <button
                      type="button"
                      onClick={() => openEditCustomer(c)}
                      className="min-h-[40px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 self-start sm:self-center shrink-0"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>แก้ไข</span>
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Sub-tab: Users / Technicians */}
      {effectiveSubTab === 'users' && (
        <div className="space-y-4">
          {/* Role Mapping Guide Banner */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 text-xs text-slate-600">
              <div className="font-semibold text-slate-900 text-sm">
                การแบ่งทีมช่าง (A, B, C, D, PC, MCE) และสิทธิ์การใช้งาน
              </div>
              <p>
                ตำแหน่ง <strong className="text-blue-700">Admin</strong> จะเห็นคิวงาน PM
                และประวัติทุกทีม · ส่วนตำแหน่ง{' '}
                <strong className="text-slate-900">Technician</strong>{' '}
                จะเห็นคิวเครื่องจักรและประวัติของ<strong>ทีมตัวเองและงานของตนเอง</strong>{' '}
                เพื่อให้คนในทีมเดียวกันตรวจเช็กแทนกันได้ครับ
              </p>
            </div>
            {access.isAdmin && !access.matchedUser && access.loginEmail && (
              <button
                type="button"
                onClick={prefillSelfAsAdmin}
                className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg whitespace-nowrap shrink-0"
              >
                ตั้ง {access.loginEmail} เป็น Admin
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div
              className={`${
                access.isAdmin ? 'lg:col-span-7' : 'lg:col-span-12'
              } bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden`}
            >
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  {access.isAdmin
                    ? `รายชื่อทีมงานจากแท็บ ${meta.tabs.users} (${users.length} คน)`
                    : `รายชื่อทีมงานและช่างผู้ตรวจเช็ก (${users.length} คน)`}
                </span>
                {access.isAdmin && !hasUsersTabInSheet && (
                  <button
                    type="button"
                    onClick={handleCreateUsersTab}
                    className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap"
                  >
                    สร้างแท็บ Users ใน Google Sheet
                  </button>
                )}
              </div>

              {users.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <p className="text-sm text-slate-600">
                    ยังไม่มีข้อมูลช่างในแท็บ <code className="font-mono">{meta.tabs.users}</code>{' '}
                    (คอลัมน์ <code className="font-mono">users</code>)
                  </p>
                  {access.isAdmin && !hasUsersTabInSheet && (
                    <button
                      type="button"
                      onClick={handleCreateUsersTab}
                      className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                    >
                      สร้างแท็บ Users และรายชื่อตั้งต้น
                    </button>
                  )}
                </div>
              ) : (
                users.map((u, idx) => {
                  const userIsAdmin = isAdminRole(u.Role);
                  const teamCode = normalizeTeamCode(u.Team);
                  const isMe =
                    access.loginEmail &&
                    u.Email &&
                    u.Email.trim().toLowerCase() === access.loginEmail.trim().toLowerCase();
                  return (
                    <div
                      key={u.UserID + idx}
                      className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs text-slate-500 tabular-nums">
                            {u.UserID}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span className="text-sm font-semibold text-slate-900">{u.users}</span>
                          {teamCode && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span className="text-xs font-semibold text-amber-800">
                                ทีม {teamCode}
                              </span>
                            </>
                          )}
                          <span className="text-slate-300">·</span>
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-semibold ${
                              userIsAdmin ? 'text-blue-700' : 'text-slate-700'
                            }`}
                          >
                            {userIsAdmin ? (
                              <ShieldCheck className="w-3.5 h-3.5" />
                            ) : (
                              <UserCheck className="w-3.5 h-3.5" />
                            )}
                            <span>{u.Role || 'Technician'}</span>
                          </span>
                          {isMe && (
                            <span className="text-xs font-semibold text-emerald-700">
                              · บัญชีคุณตอนนี้
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                          <span className="font-mono">
                            {u.Email ? u.Email : 'ยังไม่ผูกอีเมล Google Login'}
                          </span>
                          {u.Tel && (
                            <>
                              <span>·</span>
                              <span className="font-mono tabular-nums">{u.Tel}</span>
                            </>
                          )}
                        </div>
                      </div>
                      {access.isAdmin && hasUsersTabInSheet && (
                        <div className="flex items-center gap-1.5 self-start sm:self-center shrink-0">
                          <button
                            type="button"
                            onClick={() => startEditTechUser(u)}
                            className="min-h-[36px] px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>แก้ไข</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTechUser(u)}
                            title="ลบรายชื่อ"
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {access.isAdmin && (
              <form
                onSubmit={handleSaveTechUser}
                className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-slate-900">
                    {editingUser
                      ? `แก้ไขผู้ใช้ · ${editingUser.UserID}`
                      : 'เพิ่มช่าง / ผู้ใช้งานใหม่'}
                  </h3>
                  {editingUser && (
                    <button
                      type="button"
                      onClick={resetTechUserForm}
                      className="text-xs font-medium text-slate-500 hover:text-slate-800"
                    >
                      ยกเลิกแก้ไข
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    ชื่อช่าง / ผู้ใช้งาน (คอลัมน์ users) *
                  </label>
                  <input
                    type="text"
                    value={uName}
                    onChange={(e) => setUName(e.target.value)}
                    required
                    placeholder="เช่น ช่างฟัก (MCE Service)"
                    className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    อีเมลที่ใช้ Login Google (Email)
                  </label>
                  <input
                    type="email"
                    value={uEmail}
                    onChange={(e) => setUEmail(e.target.value)}
                    placeholder="เช่น fakjung@gmail.com"
                    className="w-full h-11 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    ระบบจะจับคู่อีเมลนี้โดยอัตโนมัติเมื่อผู้ใช้ Login เข้าแอป
                  </p>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-slate-700">
                      ตำแหน่ง / สิทธิ์ (Role) *
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setURole('Admin')}
                        className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${
                          isAdminRole(uRole)
                            ? 'bg-blue-50 border-blue-600 text-blue-700'
                            : 'bg-white border-slate-300 text-slate-600'
                        }`}
                      >
                        Admin (เห็นทุกทีม)
                      </button>
                      <button
                        type="button"
                        onClick={() => setURole('Technician')}
                        className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${
                          !isAdminRole(uRole)
                            ? 'bg-slate-900 border-slate-900 text-white'
                            : 'bg-white border-slate-300 text-slate-600'
                        }`}
                      >
                        Technician (เฉพาะทีมตัวเอง)
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={uRole}
                    onChange={(e) => setURole(e.target.value)}
                    required
                    placeholder="Admin หรือ Technician"
                    className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    ทีมผู้ตรวจเช็ก (Team)
                  </label>
                  <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                    {PM_TEAMS.map((teamCode) => {
                      const active = normalizeTeamCode(uTeam) === teamCode;
                      return (
                        <button
                          key={teamCode}
                          type="button"
                          onClick={() => setUTeam(teamCode)}
                          className={`min-h-[38px] px-2 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                            active
                              ? 'bg-blue-700 border-blue-700 text-white'
                              : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {teamCode}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setUTeam('')}
                      className={`min-h-[38px] px-2 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                        !normalizeTeamCode(uTeam)
                          ? 'bg-slate-800 border-slate-800 text-white'
                          : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      ไม่ระบุ
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    คนในทีมเดียวกันจะเห็นคิวงานและประวัติตรวจ PM ของทีมร่วมกันทั้งหมด
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    เบอร์โทรศัพท์
                  </label>
                  <input
                    type="text"
                    value={uTel}
                    onChange={(e) => setUTel(e.target.value)}
                    placeholder="เช่น 081-xxx-xxxx"
                    className="w-full h-11 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  {editingUser ? 'บันทึกการแก้ไขลง Sheet' : 'เพิ่มลง Google Sheet'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Sub-tab 2: Checklist Templates (Admin Only) */}
      {access.isAdmin && effectiveSubTab === 'checklists' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div
            className={`${
              access.isAdmin ? 'lg:col-span-7' : 'lg:col-span-12'
            } bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden`}
          >
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                หัวข้อตรวจเช็กมาตรฐาน ({checklists.length} รายการ)
              </span>
              {access.isAdmin && (
                <button
                  type="button"
                  onClick={handleApplyMCE32Checklist}
                  className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap"
                >
                  โหลดหัวข้อ MCE มาตรฐาน 32 ข้อลง Sheet
                </button>
              )}
            </div>
            {checklists.map((item, idx) => (
              <div key={item.TemplateID + idx} className="p-4 sm:px-5 space-y-1">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono font-semibold tabular-nums">{item.TemplateID}</span>
                  <span>·</span>
                  <span>{item.Category}</span>
                </div>
                <div className="text-sm font-medium text-slate-900">{item.ItemName}</div>
                {(item.Method || item.Criteria) && (
                  <div className="text-xs text-slate-500">
                    {item.Method ? `วิธีตรวจ: ${item.Method}` : ''}
                    {item.Method && item.Criteria ? ' · ' : ''}
                    {item.Criteria ? `เกณฑ์: ${item.Criteria}` : ''}
                  </div>
                )}
              </div>
            ))}
          </div>

          {access.isAdmin && (
            <form
              onSubmit={handleAddChecklistItem}
              className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
            >
              <h3 className="text-base font-semibold text-slate-900">เพิ่มหัวข้อตรวจเช็กใหม่</h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">หมวดหมู่</label>
              <select
                value={cCategory}
                onChange={(e) => setCCategory(e.target.value)}
                className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg"
              >
                <option value="ระบบไฟฟ้าและความปลอดภัย">ระบบไฟฟ้าและความปลอดภัย</option>
                <option value="ระบบกลไกและการหล่อลื่น">ระบบกลไกและการหล่อลื่น</option>
                <option value="ระบบลมและระบายความร้อน">ระบบลมและระบายความร้อน</option>
                <option value="การทดสอบและสอบเทียบ">การทดสอบและสอบเทียบ</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                ชื่อหัวข้อตรวจเช็ก *
              </label>
              <input
                type="text"
                value={cItemName}
                onChange={(e) => setCItemName(e.target.value)}
                required
                placeholder="เช่น ตรวจสภาพซีลกันรั่วและปะเก็น"
                className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">วิธีการตรวจ</label>
              <input
                type="text"
                value={cMethod}
                onChange={(e) => setCMethod(e.target.value)}
                placeholder="เช่น ตรวจด้วยสายตา"
                className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">เกณฑ์มาตรฐาน</label>
              <input
                type="text"
                value={cCriteria}
                onChange={(e) => setCCriteria(e.target.value)}
                placeholder="เช่น ไม่มีคราบน้ำมันรั่วซึม"
                className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
            >
              เพิ่มหัวข้อลง Google Sheet
            </button>
            </form>
          )}
        </div>
      )}

      {/* Sub-tab 3: Google Sheet Settings (Admin Only) */}
      {access.isAdmin && effectiveSubTab === 'database' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 max-w-2xl space-y-5">
          {/* 300-Record Sample Data Seeder (No Users Added) */}
          <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-blue-700 shrink-0" />
                <h4 className="text-sm font-semibold text-slate-900">
                  ข้อมูลตัวอย่างสำหรับทดสอบระบบก่อนใช้งานจริง ({DEMO_SEED_SUMMARY.total.toLocaleString()} รายการ)
                </h4>
              </div>
              {demoStats.total > 0 && (
                <span className="text-xs font-mono font-semibold text-blue-700">
                  มีข้อมูลตัวอย่างอยู่ {demoStats.total.toLocaleString()} / {DEMO_SEED_SUMMARY.total.toLocaleString()} รายการ
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              สร้างข้อมูลจำลองครบทุกโมดูล (ลูกค้า {DEMO_SEED_SUMMARY.customers} · เครื่องจักร{' '}
              {DEMO_SEED_SUMMARY.machines} · บันทึก PM {DEMO_SEED_SUMMARY.logs} พร้อม 32 รายการตรวจ · ใบแจ้งซ่อม/Job{' '}
              {DEMO_SEED_SUMMARY.jobReports} รวมงานเดือนนี้และงานติดตามผล) เพื่อทดสอบกราฟ รายงานผู้บริหาร และ PDF A4 —{' '}
              <strong className="text-slate-900">ไม่เพิ่มข้อมูลในแท็บ Users</strong>
            </p>

            {seedNotice && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
                {seedNotice}
              </div>
            )}

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleSeedDemoData}
                className="min-h-[42px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center gap-2"
              >
                <Database className="w-4 h-4" />
                <span>
                  {demoStats.total > 0 && demoStats.total < DEMO_SEED_SUMMARY.total
                    ? `เพิ่มข้อมูลตัวอย่างอีก ${(DEMO_SEED_SUMMARY.total - demoStats.total).toLocaleString()} รายการ (ไม่เพิ่ม User)`
                    : `สร้างข้อมูลตัวอย่าง ${DEMO_SEED_SUMMARY.total.toLocaleString()} รายการ (ไม่เพิ่ม User)`}
                </span>
              </button>
              {demoStats.total > 0 && (
                <button
                  type="button"
                  onClick={handleClearDemoData}
                  className="min-h-[42px] px-4 py-2 text-xs sm:text-sm font-semibold text-red-700 bg-white border border-red-300 hover:bg-red-50 rounded-lg inline-flex items-center gap-2"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>ล้างเฉพาะข้อมูลตัวอย่าง (-DEMO-)</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-semibold text-slate-900">{meta.title}</h3>
              <p className="text-xs font-mono text-slate-500 mt-1 break-all">
                ID: {meta.spreadsheetId}
              </p>
            </div>
            <a
              href={meta.spreadsheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <span>เปิดใน Google Sheets</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          {legacyLogItemsSheets.length > 0 && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-sm font-semibold text-amber-950">
                  พบแท็บเก่าที่ไม่ได้ใช้งานแล้ว:{' '}
                  <span className="font-mono">{legacyLogItemsSheets.map((s) => s.title).join(', ')}</span>
                </div>
                <p className="text-xs text-amber-800 leading-relaxed">
                  ระบบไม่ได้ใช้งานแท็บนี้แล้ว (ข้อมูล 32 ข้ออยู่ในแท็บ{' '}
                  <span className="font-mono font-semibold">{meta.tabs.logs}</span> ครบถ้วน) สามารถลบออกเพื่อประหยัดพื้นที่ Google Sheet ได้ทันที
                </p>
              </div>
              <button
                type="button"
                onClick={handleDeleteLegacyLogItemsTab}
                className="min-h-[42px] px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                <Trash2 className="w-4 h-4" />
                <span>ลบแท็บ {legacyLogItemsSheets[0].title}</span>
              </button>
            </div>
          )}

          <div className="space-y-3 text-xs">
            <div className="font-semibold text-slate-700">แท็บที่เชื่อมต่ออยู่</div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-slate-500">แท็บลูกค้า</div>
                <div className="font-mono font-semibold text-slate-900 mt-0.5">
                  {meta.tabs.customers}
                </div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-slate-500">แท็บเครื่องจักร</div>
                <div className="font-mono font-semibold text-slate-900 mt-0.5">
                  {meta.tabs.machines}
                </div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-slate-500">แท็บบันทึก PM (สรุป + 32 คอลัมน์)</div>
                <div className="font-mono font-semibold text-slate-900 mt-0.5">{meta.tabs.logs}</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-slate-500">แท็บใบแจ้งซ่อม / Job Report</div>
                <div className="font-mono font-semibold text-slate-900 mt-0.5">
                  {meta.tabs.jobReports}
                </div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-slate-500">แท็บหัวข้อตรวจเช็ก</div>
                <div className="font-mono font-semibold text-slate-900 mt-0.5">
                  {meta.tabs.checklists}
                </div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-slate-500">แท็บรายชื่อช่าง (คอลัมน์ users)</div>
                <div className="font-mono font-semibold text-slate-900 mt-0.5">
                  {meta.tabs.users}
                </div>
              </div>
            </div>

            {(() => {
              const GOOGLE_CELL_LIMIT = 10_000_000;
              const sheetGridRows = meta.sheets.map((s) => {
                const rows = s.rowCount ?? 0;
                const cols = s.columnCount ?? 0;
                return {
                  title: s.title,
                  rows,
                  cols,
                  cells: rows * cols,
                };
              });
              const totalGridCells = sheetGridRows.reduce((sum, s) => sum + s.cells, 0);
              const dataTabBreakdown = [
                { label: meta.tabs.customers, rows: customers.length + 1, cols: 6 },
                { label: meta.tabs.machines, rows: machines.length + 1, cols: 16 },
                { label: meta.tabs.logs, rows: logs.length + 1, cols: 51 },
                { label: meta.tabs.jobReports, rows: jobReports.length + 1, cols: 28 },
                { label: meta.tabs.checklists, rows: checklists.length + 1, cols: 7 },
                { label: meta.tabs.users, rows: users.length + 1, cols: 6 },
              ];
              const totalPopulatedCells = dataTabBreakdown.reduce(
                (sum, d) => sum + d.rows * d.cols,
                0
              );
              const pctUsed = (totalGridCells / GOOGLE_CELL_LIMIT) * 100;

              return (
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">
                      การใช้พื้นที่เซลล์ Google Sheet (เทียบโควตา 10 ล้านเซลล์)
                    </span>
                    <span className="font-mono font-semibold text-blue-700">
                      {totalGridCells.toLocaleString('th-TH')} / 10,000,000 เซลล์ ({pctUsed.toFixed(2)}%)
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        pctUsed >= 80
                          ? 'bg-red-600'
                          : pctUsed >= 50
                          ? 'bg-amber-500'
                          : 'bg-blue-600'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(1, pctUsed))}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                    <span>
                      เซลล์ที่มีข้อมูลจริง (จาก {customers.length + machines.length + logs.length + jobReports.length + checklists.length + users.length} แถวข้อมูล):{' '}
                      <strong className="font-mono text-slate-900">
                        {totalPopulatedCells.toLocaleString('th-TH')} เซลล์
                      </strong>
                    </span>
                    <span>
                      พื้นที่ตารางรวมทุกแท็บ: <strong className="font-mono text-slate-900">{totalGridCells.toLocaleString('th-TH')} เซลล์</strong>
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 text-[11px]">
                    {sheetGridRows.map((s) => (
                      <div
                        key={s.title}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded bg-white border border-slate-200"
                      >
                        <span className="font-mono text-slate-700 truncate pr-2">{s.title}</span>
                        <span className="font-mono text-slate-500 whitespace-nowrap">
                          {s.rows.toLocaleString('th-TH')}×{s.cols} ={' '}
                          <strong className="text-slate-900">
                            {s.cells.toLocaleString('th-TH')}
                          </strong>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-800">
                โหมดการเชื่อมต่อหลังบ้าน (Single Sign-On)
              </span>
              <span
                className={`font-semibold ${
                  backendStatus?.mode === 'service_account' ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {backendStatus?.mode === 'service_account'
                  ? 'Service Account (ล็อกอินครั้งเดียวถาวร)'
                  : 'Browser OAuth (ยังไม่ได้ใส่คีย์ Service Account)'}
              </span>
            </div>
            {backendStatus?.mode === 'service_account' ? (
              <div className="space-y-1 text-slate-600 leading-relaxed">
                <p>
                  ระบบหลังบ้านใช้ Google Service Account เชื่อม Google Sheets แทนเบราว์เซอร์แล้ว
                  ทีมช่างทุกคนจึงล็อกอินเพียงครั้งเดียวและใช้งานได้ต่อเนื่องโดยไม่เด้งหลุดทุกชั่วโมง
                </p>
                {backendStatus.serviceAccountEmail && (
                  <p className="font-mono text-[11px] text-slate-700 break-all">
                    Service Account: {backendStatus.serviceAccountEmail}
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-1 text-slate-600 leading-relaxed">
                <p>
                  ขณะนี้ยังทำงานในโหมด Browser OAuth — หากต้องการเปิดใช้{' '}
                  <strong>ล็อกอินครั้งเดียวถาวร</strong> ให้กด <strong>Share (Editor)</strong>{' '}
                  ไฟล์ Google Sheet นี้ให้อีเมล Service Account (<code className="font-mono">seets-backend-bot@...</code>)
                  แล้วนำเนื้อหาไฟล์ JSON ไปใส่ใน Secret ชื่อ{' '}
                  <code className="font-mono">GOOGLE_SERVICE_ACCOUNT_JSON</code> ในหน้าตั้งค่า AI Studio
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 pt-2">
            <button
              type="button"
              onClick={handleCopyShareLink}
              className="min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center justify-center gap-2"
            >
              {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>
                {copiedLink
                  ? 'คัดลอกลิงก์ส่งให้ทีมช่างแล้ว!'
                  : 'คัดลอกลิงก์แอปพร้อมฐานข้อมูล (ส่งให้ทีมช่าง)'}
              </span>
            </button>
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center justify-center gap-2"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>ซิงก์ข้อมูลล่าสุดจาก Sheet</span>
            </button>
            <button
              type="button"
              onClick={onSwitchSpreadsheet}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              เปลี่ยนไฟล์ Google Sheet อื่น
            </button>
          </div>
        </div>
      )}

      {/* Add / Edit Customer Modal */}
      {isCustomerModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveCustomer}
            className="w-full sm:max-w-lg bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">
                {editingCustomer ? `แก้ไขข้อมูลลูกค้า · ${editingCustomer.CusID}` : 'เพิ่มลูกค้าใหม่'}
              </h3>
              <button
                type="button"
                onClick={() => setIsCustomerModalOpen(false)}
                className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    CusID *
                  </label>
                  <input
                    type="text"
                    value={fCusID}
                    onChange={(e) => setFCusID(e.target.value)}
                    required
                    placeholder="เช่น ท0108"
                    className="w-full h-11 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    ชื่อบริษัท / ลูกค้า (CusName) *
                  </label>
                  <input
                    type="text"
                    value={fCusName}
                    onChange={(e) => setFCusName(e.target.value)}
                    required
                    className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  ที่อยู่ (Address)
                </label>
                <textarea
                  rows={2}
                  value={fAddress}
                  onChange={(e) => setFAddress(e.target.value)}
                  className="w-full p-3 text-sm bg-white border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Tel</label>
                  <input
                    type="text"
                    value={fTel}
                    onChange={(e) => setFTel(e.target.value)}
                    className="w-full h-11 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Tel2</label>
                  <input
                    type="text"
                    value={fTel2}
                    onChange={(e) => setFTel2(e.target.value)}
                    className="w-full h-11 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">FAX</label>
                  <input
                    type="text"
                    value={fFAX}
                    onChange={(e) => setFFAX(e.target.value)}
                    className="w-full h-11 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsCustomerModalOpen(false)}
                className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                {editingCustomer ? 'บันทึกการแก้ไข' : 'เพิ่มลูกค้า'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
