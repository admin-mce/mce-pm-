import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Database,
  FilePlus2,
  Link2,
  Loader2,
  LogOut,
} from 'lucide-react';
import { ConfirmationRequest, SpreadsheetMeta } from '../types/pm';
import {
  createPMDatabaseSpreadsheet,
  fetchSpreadsheetMeta,
  initializeMissingPMTabs,
  SheetsAuthError,
} from '../services/sheetsApi';

import { getSheetsBackendStatus, SheetsBackendStatus } from '../services/auth';

interface SheetSetupScreenProps {
  userEmail: string;
  userName: string;
  initialSpreadsheetInput?: string;
  initialError?: string | null;
  backendStatus?: SheetsBackendStatus | null;
  onSpreadsheetReady: (meta: SpreadsheetMeta) => void;
  onRequestConfirmation: (req: ConfirmationRequest) => void;
  onLogout: () => void;
}

export const SheetSetupScreen: React.FC<SheetSetupScreenProps> = ({
  userEmail,
  userName,
  initialSpreadsheetInput = '',
  initialError = null,
  backendStatus: initialBackendStatus = null,
  onSpreadsheetReady,
  onRequestConfirmation,
  onLogout,
}) => {
  const [newSheetTitle, setNewSheetTitle] = useState(
    `PM Machine Database (${new Date().getFullYear()})`
  );
  const [includeSampleMachines, setIncludeSampleMachines] = useState(true);
  const [existingUrl, setExistingUrl] = useState(initialSpreadsheetInput);
  const [busyMode, setBusyMode] = useState<'create' | 'connect' | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [connectError, setConnectError] = useState<string | null>(initialError);
  const [needsReauth, setNeedsReauth] = useState(false);
  const [copiedSaEmail, setCopiedSaEmail] = useState(false);
  const [backendStatus, setBackendStatus] = useState<SheetsBackendStatus | null>(
    initialBackendStatus
  );

  useEffect(() => {
    setBackendStatus(initialBackendStatus);
    if (!initialBackendStatus || (initialBackendStatus.mode === 'service_account' && !initialBackendStatus.serviceAccountEmail)) {
      void getSheetsBackendStatus(true).then((s) => setBackendStatus(s));
    }
  }, [initialBackendStatus]);

  const handleCreateNew = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setConnectError(null);
    setNeedsReauth(false);
    setBusyMode('create');
    try {
      const meta = await createPMDatabaseSpreadsheet(newSheetTitle, includeSampleMachines);
      onSpreadsheetReady(meta);
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        setNeedsReauth(true);
      }
      setCreateError(err instanceof Error ? err.message : 'ไม่สามารถสร้าง Google Sheet ได้');
    } finally {
      setBusyMode(null);
    }
  };

  const handleConnectExisting = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setConnectError(null);
    setNeedsReauth(false);

    if (!existingUrl.trim()) {
      setConnectError('กรุณาวางลิงก์ URL หรือ Spreadsheet ID ของ Google Sheet ก่อนกดปุ่ม');
      return;
    }

    setBusyMode('connect');
    try {
      const meta = await fetchSpreadsheetMeta(existingUrl);
      const existingTitles = new Set(meta.sheets.map((s) => s.title));
      const missing: string[] = [];
      if (!existingTitles.has(meta.tabs.customers)) missing.push(meta.tabs.customers);
      if (!existingTitles.has(meta.tabs.machines)) missing.push(meta.tabs.machines);
      if (!existingTitles.has(meta.tabs.logs)) missing.push(meta.tabs.logs);
      if (!existingTitles.has(meta.tabs.checklists)) missing.push(meta.tabs.checklists);
      if (!existingTitles.has(meta.tabs.users)) missing.push(meta.tabs.users);

      if (missing.length > 0) {
        onRequestConfirmation({
          title: 'สร้างแท็บฐานข้อมูล PM ที่ยังขาดอยู่',
          description: `ไฟล์ "${meta.title}" ยังไม่มีแท็บสำหรับระบบ PM ครบถ้วน ต้องการให้แอปเพิ่มแท็บและหัวตารางให้อัตโนมัติหรือไม่?`,
          sheetTabSummary: `ไฟล์: ${meta.title}`,
          details: [
            { label: 'แท็บที่มีอยู่แล้ว', value: meta.sheets.map((s) => s.title).join(', ') || '—' },
            { label: 'แท็บที่จะเพิ่มใหม่', value: missing.join(', ') },
          ],
          confirmLabel: 'เพิ่มแท็บและเชื่อมต่อไฟล์',
          onConfirm: async () => {
            const updatedMeta = await initializeMissingPMTabs(meta);
            onSpreadsheetReady(updatedMeta);
          },
        });
      } else {
        onSpreadsheetReady(meta);
      }
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        setNeedsReauth(true);
      }
      setConnectError(
        err instanceof Error
          ? err.message
          : 'ไม่พบไฟล์ Google Sheet หรือบัญชีนี้ไม่มีสิทธิ์เข้าถึงไฟล์ดังกล่าว'
      );
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="font-display font-bold text-lg text-slate-900 whitespace-nowrap">
            PM Machine Flow
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <div className="text-xs font-medium text-slate-900">{userName || 'ผู้ใช้งาน'}</div>
              <div className="text-xs text-slate-500">{userEmail}</div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="min-h-[40px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>ออกจากระบบ</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
            เชื่อมต่อฐานข้อมูล Google Sheets
          </h1>
          <p className="text-sm text-slate-600">
            กำลังใช้งานด้วยบัญชี <strong className="text-slate-900">{userEmail}</strong> —
            เลือกสร้างไฟล์ฐานข้อมูลใหม่ หรือวางลิงก์ Google Sheet หลักที่แชร์ไว้แล้ว
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          {/* Option B first on mobile if URL was prefilled, or keep clean 2-col layout */}
          {/* Option A: Create New */}
          <form
            onSubmit={handleCreateNew}
            className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-6"
          >
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                  <FilePlus2 className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    สร้าง Google Sheet ฐานข้อมูลใหม่
                  </h2>
                  <p className="text-xs text-slate-500">
                    เหมาะสำหรับผู้ดูแลระบบที่ต้องการเริ่มสร้างฐานข้อมูลใหม่
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  ชื่อไฟล์ Google Sheet
                </label>
                <input
                  type="text"
                  value={newSheetTitle}
                  onChange={(e) => setNewSheetTitle(e.target.value)}
                  required
                  className="w-full h-11 px-3.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2 text-xs text-slate-600">
                <div className="font-semibold text-slate-800">แท็บที่จะสร้างให้อัตโนมัติ:</div>
                <ul className="space-y-1.5">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>
                      <strong>Customers</strong> — นำเข้าข้อมูลลูกค้าตั้งต้น (ท0069 Thai Rungruang, ท0107 T.T. FIRST)
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>
                      <strong>Machines</strong> — ทะเบียนเครื่องจักรและวันครบกำหนด PM
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>
                      <strong>PM_Logs</strong> — ประวัติและผลตรวจเช็ก PM ทั้งหมด
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>
                      <strong>Checklist_Templates</strong> — หัวข้อตรวจเช็ก MCE / KAESER 32 รายการ
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>
                      <strong>Users</strong> — รายชื่อช่างผู้ตรวจเช็ก (คอลัมน์ users)
                    </span>
                  </li>
                </ul>
              </div>

              <label className="flex items-center gap-2.5 cursor-pointer select-none min-h-[44px]">
                <input
                  type="checkbox"
                  checked={includeSampleMachines}
                  onChange={(e) => setIncludeSampleMachines(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
                <span className="text-sm text-slate-700">
                  ใส่ข้อมูลเครื่องจักรตัวอย่าง 3 เครื่องเพื่อทดลองใช้งานทันที
                </span>
              </label>
            </div>

            <div className="space-y-3">
              {createError && (
                <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{createError}</span>
                  </div>
                  {needsReauth && (
                    <button
                      type="button"
                      onClick={onLogout}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-md"
                    >
                      ออกจากระบบเพื่อ Login และอนุญาตสิทธิ์ใหม่
                    </button>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={busyMode !== null}
                className="w-full min-h-[46px] px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg flex items-center justify-center gap-2 transition-colors"
              >
                {busyMode === 'create' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Database className="w-4 h-4" />
                )}
                <span>
                  {busyMode === 'create'
                    ? 'กำลังสร้างไฟล์ใน Google Drive...'
                    : 'สร้างไฟล์ Google Sheet และเริ่มใช้งาน'}
                </span>
              </button>
            </div>
          </form>

          {/* Option B: Connect Existing */}
          <form
            onSubmit={handleConnectExisting}
            className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-6"
          >
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                  <Link2 className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    เชื่อมต่อ Google Sheet ที่มีอยู่แล้ว
                  </h2>
                  <p className="text-xs text-slate-500">
                    สำหรับทีมช่างที่ต้องการเชื่อมไฟล์กลางของบริษัท (ต้องได้รับ Share เป็น Editor)
                  </p>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    ลิงก์ Google Sheet (URL) หรือ Spreadsheet ID
                  </label>
                  {existingUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setExistingUrl('');
                        if (connectError) setConnectError(null);
                      }}
                      className="text-[11px] font-medium text-slate-500 hover:text-slate-800"
                    >
                      ล้างช่อง
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={existingUrl}
                  onChange={(e) => {
                    setExistingUrl(e.target.value);
                    if (connectError) setConnectError(null);
                  }}
                  placeholder="https://docs.google.com/spreadsheets/d/1bbXV2pr2woOwKzlUFLRDzClOGZBBNQ5UHoroq-uMiFE"
                  className="w-full h-11 px-3.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs text-slate-600 space-y-1.5 leading-relaxed">
                <div className="font-semibold text-slate-800">หมายเหตุการเชื่อมต่อไฟล์เดิม:</div>
                {backendStatus?.mode === 'service_account' ? (
                  <div className="space-y-1.5">
                    <p>
                      • โหมด <strong>Service Account (ล็อกอินครั้งเดียวถาวร)</strong>: ต้องให้เจ้าของไฟล์กด{' '}
                      <strong>Share (แชร์)</strong> สิทธิ์ <strong>Editor</strong> ให้กับอีเมล Service Account{' '}
                      {backendStatus.serviceAccountEmail ? (
                        <code className="font-mono text-blue-700 break-all">
                          {backendStatus.serviceAccountEmail}
                        </code>
                      ) : (
                        <strong>ของระบบ</strong>
                      )}{' '}
                      ก่อน (ไม่ใช่แชร์แค่เมลส่วนตัว)
                    </p>
                    {backendStatus.serviceAccountEmail && (
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(backendStatus.serviceAccountEmail!);
                          setCopiedSaEmail(true);
                          setTimeout(() => setCopiedSaEmail(false), 2000);
                        }}
                        className="px-2.5 py-1 text-[11px] font-semibold text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 rounded-md inline-flex items-center gap-1"
                      >
                        {copiedSaEmail ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedSaEmail ? 'คัดลอกอีเมลแล้ว!' : 'คัดลอกอีเมล Service Account เพื่อนำไปกด Share'}</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <p>
                    • ต้องให้เจ้าของไฟล์กด <strong>Share (แชร์)</strong> สิทธิ์ <strong>Editor</strong>{' '}
                    ให้กับอีเมล <code className="font-mono">{userEmail}</code> ก่อน
                  </p>
                )}
                <p>
                  • ระบบจะตรวจสอบแท็บจริงภายในไฟล์ (<code className="font-mono">Customers</code>,{' '}
                  <code className="font-mono">Machines</code>, <code className="font-mono">PM_Logs</code>,{' '}
                  <code className="font-mono">Users</code>) และขออนุญาตเพิ่มแท็บที่ยังไม่มีให้อัตโนมัติ
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {connectError && (
                <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{connectError}</span>
                  </div>
                  {needsReauth && (
                    <button
                      type="button"
                      onClick={onLogout}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-md"
                    >
                      ออกจากระบบเพื่อ Login และอนุญาตสิทธิ์ใหม่
                    </button>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={busyMode !== null}
                className="w-full min-h-[46px] px-4 py-2.5 text-sm font-semibold text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg flex items-center justify-center gap-2 transition-colors"
              >
                {busyMode === 'connect' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Link2 className="w-4 h-4" />
                )}
                <span>
                  {busyMode === 'connect' ? 'กำลังตรวจสอบไฟล์...' : 'ตรวจสอบและเชื่อมต่อไฟล์นี้'}
                </span>
              </button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
};
