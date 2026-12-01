import React, { useMemo, useRef, useState } from 'react';
import {
  Building2,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  ListChecks,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  ChecklistTemplateItem,
  ConfirmationRequest,
  Customer,
  SpreadsheetMeta,
  TechUser,
} from '../types/pm';
import {
  appendRows,
  deleteSheetRow,
  ensureUsersTab,
  replaceChecklistWithMCETemplate,
  saveCustomer,
  saveTechUser,
} from '../services/sheetsApi';
import { parseCustomersFromCSV } from '../utils/csv';

interface CustomersAndSettingsViewProps {
  meta: SpreadsheetMeta;
  customers: Customer[];
  checklists: ChecklistTemplateItem[];
  users: TechUser[];
  isRefreshing: boolean;
  onRefresh: () => Promise<void>;
  onSwitchSpreadsheet: () => void;
  onRequestConfirmation: (req: ConfirmationRequest) => void;
  onDataUpdated: () => Promise<void>;
  onMetaUpdated: (newMeta: SpreadsheetMeta) => Promise<void>;
}

export const CustomersAndSettingsView: React.FC<CustomersAndSettingsViewProps> = ({
  meta,
  customers,
  checklists,
  users,
  isRefreshing,
  onRefresh,
  onSwitchSpreadsheet,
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

  // Add TechUser state
  const [uName, setUName] = useState('');
  const [uRole, setURole] = useState('Technician');
  const [uTel, setUTel] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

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
      title: 'สร้างแท็บ Users (คอลัมน์ users) ใน Google Sheet',
      description:
        'ระบบจะเพิ่มแท็บ Users พร้อมคอลัมน์ UserID, users, Role, Tel และรายชื่อช่างตั้งต้นลงในสเปรดชีตของคุณ',
      sheetTabSummary: `ไฟล์: ${meta.title} · แท็บใหม่: ${meta.tabs.users}`,
      details: [
        { label: 'คอลัมน์', value: 'UserID, users, Role, Tel' },
        { label: 'ข้อมูลตั้งต้น', value: 'รายชื่อช่างตัวอย่าง 3 คน' },
      ],
      confirmLabel: 'สร้างแท็บ Users',
      onConfirm: async () => {
        const updated = await ensureUsersTab(meta);
        await onMetaUpdated(updated);
      },
    });
  };

  const handleAddTechUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!uName.trim()) return;
    const nextId = `TECH-${String(users.length + 1).padStart(2, '0')}`;

    onRequestConfirmation({
      title: 'เพิ่มรายชื่อช่างผู้ตรวจเช็ก',
      description: `เพิ่ม "${uName.trim()}" ลงในคอลัมน์ users ของแท็บ ${meta.tabs.users}`,
      sheetTabSummary: `แท็บ: ${meta.tabs.users}`,
      details: [
        { label: 'รหัสช่าง', value: nextId },
        { label: 'ชื่อ (users)', value: uName.trim() },
        { label: 'ตำแหน่ง', value: uRole.trim() },
        { label: 'เบอร์โทร', value: uTel.trim() },
      ],
      confirmLabel: 'เพิ่มรายชื่อช่าง',
      onConfirm: async () => {
        let activeMeta = meta;
        if (!hasUsersTabInSheet) {
          activeMeta = await ensureUsersTab(meta);
        }
        await saveTechUser(activeMeta, {
          UserID: nextId,
          users: uName.trim(),
          Role: uRole.trim(),
          Tel: uTel.trim(),
        });
        setUName('');
        setUTel('');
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
      ],
      confirmLabel: 'ลบรายชื่อ',
      variant: 'danger',
      onConfirm: async () => {
        await deleteSheetRow(meta.spreadsheetId, sheetObj.sheetId, u.rowNumber);
        await onDataUpdated();
      },
    });
  };

  return (
    <div className="space-y-5 pb-20 lg:pb-6">
      {/* Sub-navigation */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl w-full sm:w-fit overflow-x-auto">
        <button
          type="button"
          onClick={() => setSubTab('customers')}
          className={`min-h-[40px] px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
            subTab === 'customers' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          <Building2 className="w-4 h-4" />
          <span>ฐานข้อมูลลูกค้า ({customers.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('users')}
          className={`min-h-[40px] px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
            subTab === 'users' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>ช่างผู้ตรวจเช็ก ({users.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('checklists')}
          className={`min-h-[40px] px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
            subTab === 'checklists' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          <ListChecks className="w-4 h-4" />
          <span>หัวข้อ Checklist ({checklists.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('database')}
          className={`min-h-[40px] px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
            subTab === 'database' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>ตั้งค่า Google Sheet</span>
        </button>
      </div>

      {/* Sub-tab 1: Customers */}
      {subTab === 'customers' && (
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
                  <button
                    type="button"
                    onClick={() => openEditCustomer(c)}
                    className="min-h-[40px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 self-start sm:self-center shrink-0"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>แก้ไข</span>
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Sub-tab: Users / Technicians */}
      {subTab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                รายชื่อช่างจากแท็บ {meta.tabs.users} · คอลัมน์ users ({users.length} คน)
              </span>
              {!hasUsersTabInSheet && (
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
                {!hasUsersTabInSheet && (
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
              users.map((u, idx) => (
                <div
                  key={u.UserID + idx}
                  className="p-4 sm:px-5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-slate-500 tabular-nums">
                        {u.UserID}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-sm font-semibold text-slate-900">{u.users}</span>
                    </div>
                    {(u.Role || u.Tel) && (
                      <div className="text-xs text-slate-500">
                        {u.Role}
                        {u.Role && u.Tel ? ' · ' : ''}
                        {u.Tel}
                      </div>
                    )}
                  </div>
                  {hasUsersTabInSheet && (
                    <button
                      type="button"
                      onClick={() => handleDeleteTechUser(u)}
                      title="ลบรายชื่อ"
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={handleAddTechUser}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <h3 className="text-base font-semibold text-slate-900">
              เพิ่มช่างผู้ตรวจเช็ก (คอลัมน์ users)
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                ชื่อช่างผู้ตรวจเช็ก (users) *
              </label>
              <input
                type="text"
                value={uName}
                onChange={(e) => setUName(e.target.value)}
                required
                placeholder="เช่น ช่างสมชาย (MCE Service)"
                className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                ตำแหน่ง / แผนก
              </label>
              <input
                type="text"
                value={uRole}
                onChange={(e) => setURole(e.target.value)}
                placeholder="เช่น Senior Technician"
                className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg"
              />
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
              เพิ่มลง Google Sheet
            </button>
          </form>
        </div>
      )}

      {/* Sub-tab 2: Checklist Templates */}
      {subTab === 'checklists' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                หัวข้อตรวจเช็กมาตรฐาน ({checklists.length} รายการ)
              </span>
              <button
                type="button"
                onClick={handleApplyMCE32Checklist}
                className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap"
              >
                โหลดหัวข้อ MCE มาตรฐาน 32 ข้อลง Sheet
              </button>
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
        </div>
      )}

      {/* Sub-tab 3: Google Sheet Settings */}
      {subTab === 'database' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 max-w-2xl space-y-5">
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

          <div className="space-y-2 text-xs">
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
                <div className="text-slate-500">แท็บบันทึก PM</div>
                <div className="font-mono font-semibold text-slate-900 mt-0.5">{meta.tabs.logs}</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-slate-500">แท็บหัวข้อตรวจเช็ก</div>
                <div className="font-mono font-semibold text-slate-900 mt-0.5">
                  {meta.tabs.checklists}
                </div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg sm:col-span-2">
                <div className="text-slate-500">แท็บรายชื่อช่าง (คอลัมน์ users)</div>
                <div className="font-mono font-semibold text-slate-900 mt-0.5">
                  {meta.tabs.users}
                </div>
              </div>
            </div>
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
