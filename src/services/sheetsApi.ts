import { buildMCEChecklistSeedRows } from '../data/mceChecklistSchema';
import {
  ChecklistTemplateItem,
  Customer,
  Machine,
  MachineStatus,
  OverallPMResult,
  PMLog,
  SheetTabNames,
  SpreadsheetMeta,
  TechUser,
} from '../types/pm';
import { addDaysISO, getTodayISO } from '../utils/date';
import { formatCheckItemsForSheet, parseCheckItemsField } from '../utils/checkItemsFormat';
import { clearAccessToken, getAccessToken } from './auth';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export const DEFAULT_TAB_NAMES: SheetTabNames = {
  customers: 'Customers',
  machines: 'Machines',
  logs: 'PM_Logs',
  checklists: 'Checklist_Templates',
  users: 'Users',
};

export const CUSTOMER_HEADERS = ['CusID', 'CusName', 'Address', 'Tel', 'Tel2', 'FAX'];
export const MACHINE_HEADERS = [
  'MachineID',
  'CusID',
  'MachineName',
  'Model',
  'SerialNo',
  'Location',
  'PMCycleDays',
  'LastPMDate',
  'NextPMDate',
  'Status',
  'Brand',
  'PartNo',
  'PowerKW',
  'VoltageV',
  'PressureBar',
  'AssignedTech',
];
export const PM_LOG_HEADERS = [
  'LogID',
  'Timestamp',
  'PMDate',
  'MachineID',
  'CusID',
  'Technician',
  'PMType',
  'OverallResult',
  'CheckItems',
  'MeterReading',
  'Findings',
  'ActionTaken',
  'NextPMDate',
  'SignatureName',
  'ATTN',
  'Term',
  'TotalHrs',
  'LoadHrs',
];
export const CHECKLIST_HEADERS = [
  'TemplateID',
  'MachineType',
  'ItemOrder',
  'Category',
  'ItemName',
  'Method',
  'Criteria',
];
export const USERS_HEADERS = ['UserID', 'users', 'Role', 'Tel', 'Email'];

// Customer rows from user's attached CSV
export const INITIAL_CUSTOMERS_SEED: string[][] = [
  [
    'ท0069',
    'Thai Rungruang Innovation co., Ltd',
    '58 Soi Phet Kasem 48, Khwaeng Bang Duan, Khet Phasi Charoen, Krung Thep Maha Nakhon 10160, Thailand',
    '02-457-9080',
    '02-467-1700',
    '02-457-1353',
  ],
  ['ท0107', 'T.T. FIRST', '', '', '', ''],
];

export const INITIAL_USERS_SEED: string[][] = [
  ['TECH-01', 'Admin MCE', 'Admin', '', 'adminit@mastercom.co.th'],
  ['TECH-02', 'ช่างสมชาย (MCE Service)', 'Technician', '', ''],
  ['TECH-03', 'ช่างวิชัย (MCE Service)', 'Technician', '', ''],
];

export const INITIAL_CHECKLIST_SEED: string[][] = buildMCEChecklistSeedRows();

export function buildInitialMachinesSeed(): string[][] {
  const today = getTodayISO();
  return [
    [
      'MC-001',
      'ท0069',
      'Screw Air Compressor (SK.24)',
      'SK.24',
      '1640',
      'ห้องเครื่องปั๊มลม อาคาร A',
      '90',
      addDaysISO(today, -95),
      addDaysISO(today, -5),
      'Attention',
      'KAESER',
      'SK',
      '15',
      '400',
      '8.0',
      'ช่างสมชาย (MCE Service)',
    ],
    [
      'MC-002',
      'ท0069',
      'Screw Air Compressor (ASD 40)',
      'ASD 40',
      '2185',
      'ไลน์ผลิต 1',
      '90',
      addDaysISO(today, -80),
      addDaysISO(today, 10),
      'Normal',
      'KAESER',
      'ASD',
      '22',
      '400',
      '8.0',
      'ช่างสมชาย (MCE Service)',
    ],
    [
      'MC-003',
      'ท0107',
      'Screw Air Compressor (SM 15)',
      'SM 15',
      '3042',
      'ห้อง Utility ด้านหลัง',
      '90',
      addDaysISO(today, -15),
      addDaysISO(today, 75),
      'Normal',
      'KAESER',
      'SM',
      '9.0',
      '400',
      '7.5',
      'ช่างวิชัย (MCE Service)',
    ],
  ];
}

export class SheetsAuthError extends Error {
  constructor(message = 'Session หมดอายุ กรุณาเข้าสู่ระบบ Google ใหม่อีกครั้ง') {
    super(message);
    this.name = 'SheetsAuthError';
  }
}

async function authorizedFetch(url: string, options: RequestInit = {}) {
  const token = await getAccessToken();
  if (!token) {
    throw new SheetsAuthError('ยังไม่ได้เข้าสู่ระบบ Google กรุณาลงชื่อเข้าใช้ก่อน');
  }

  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
  });

  if (res.status === 401) {
    clearAccessToken();
    throw new SheetsAuthError('สิทธิ์การเข้าถึง Google หมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
  }

  if (!res.ok) {
    let rawMessage = `Google Sheets API Error (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message) {
        rawMessage = errBody.error.message;
      }
    } catch {
      // ignore json parse failure
    }

    const lower = rawMessage.toLowerCase();
    if (
      res.status === 403 &&
      (lower.includes('insufficient') || lower.includes('scope'))
    ) {
      throw new SheetsAuthError(
        'บัญชีนี้ยังไม่ได้อนุญาตสิทธิ์เข้าถึง Google Sheets ตอน Login กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่ พร้อมติ๊กเลือกสิทธิ์ Google Sheets ครับ'
      );
    }
    if (res.status === 403) {
      throw new Error(
        `ไม่มีสิทธิ์เปิดไฟล์ Google Sheet นี้ (${rawMessage}) — กรุณาให้เจ้าของไฟล์กด Share (แชร์) ให้อีเมลที่ใช้งานอยู่เป็น Editor ก่อนครับ`
      );
    }
    if (res.status === 404) {
      throw new Error(
        'ไม่พบไฟล์ Google Sheet นี้ กรุณาตรวจสอบว่าลิงก์หรือ Spreadsheet ID ถูกต้อง'
      );
    }

    throw new Error(rawMessage);
  }

  return res.json();
}

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) {
    return match[1];
  }
  return trimmed;
}

function escapeSheetName(name: string): string {
  const escaped = name.replace(/'/g, "''");
  return `'${escaped}'`;
}

function detectTabsFromTitles(sheetTitles: string[]): SheetTabNames {
  const findMatch = (candidates: string[], fallback: string) => {
    const found = sheetTitles.find((t) =>
      candidates.some((c) => t.trim().toLowerCase() === c.toLowerCase())
    );
    return found ?? fallback;
  };

  return {
    customers: findMatch(['Customers', 'Customer', 'ลูกค้า'], DEFAULT_TAB_NAMES.customers),
    machines: findMatch(['Machines', 'Machine', 'เครื่องจักร'], DEFAULT_TAB_NAMES.machines),
    logs: findMatch(['PM_Logs', 'PM Logs', 'Logs', 'ประวัติPM'], DEFAULT_TAB_NAMES.logs),
    checklists: findMatch(
      ['Checklist_Templates', 'Checklist', 'Checklists', 'หัวข้อตรวจเช็ก'],
      DEFAULT_TAB_NAMES.checklists
    ),
    users: findMatch(
      ['Users', 'User', 'Technicians', 'Technician', 'ช่าง', 'รายชื่อช่าง'],
      DEFAULT_TAB_NAMES.users
    ),
  };
}

export async function fetchSpreadsheetMeta(spreadsheetId: string): Promise<SpreadsheetMeta> {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  const data = await authorizedFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(cleanId)}?fields=spreadsheetId,properties.title,spreadsheetUrl,sheets.properties(sheetId,title)`
  );

  const sheets: Array<{ sheetId: number; title: string }> = (data.sheets ?? []).map(
    (s: { properties: { sheetId: number; title: string } }) => ({
      sheetId: s.properties.sheetId,
      title: s.properties.title,
    })
  );

  const sheetTitles = sheets.map((s) => s.title);
  const tabs = detectTabsFromTitles(sheetTitles);

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title ?? 'PM Database',
    spreadsheetUrl:
      data.spreadsheetUrl ?? `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheets,
    tabs,
  };
}

export async function createPMDatabaseSpreadsheet(
  title: string,
  includeSampleMachines: boolean
): Promise<SpreadsheetMeta> {
  const createBody = {
    properties: {
      title: title.trim() || `PM Machine Database`,
      locale: 'th_TH',
    },
    sheets: [
      { properties: { title: DEFAULT_TAB_NAMES.customers, gridProperties: { frozenRowCount: 1 } } },
      { properties: { title: DEFAULT_TAB_NAMES.machines, gridProperties: { frozenRowCount: 1 } } },
      { properties: { title: DEFAULT_TAB_NAMES.logs, gridProperties: { frozenRowCount: 1 } } },
      { properties: { title: DEFAULT_TAB_NAMES.checklists, gridProperties: { frozenRowCount: 1 } } },
      { properties: { title: DEFAULT_TAB_NAMES.users, gridProperties: { frozenRowCount: 1 } } },
    ],
  };

  const created = await authorizedFetch(SHEETS_API_BASE, {
    method: 'POST',
    body: JSON.stringify(createBody),
  });

  const spreadsheetId: string = created.spreadsheetId;
  const sheets: Array<{ sheetId: number; title: string }> = (created.sheets ?? []).map(
    (s: { properties: { sheetId: number; title: string } }) => ({
      sheetId: s.properties.sheetId,
      title: s.properties.title,
    })
  );

  const machineRows = includeSampleMachines
    ? [MACHINE_HEADERS, ...buildInitialMachinesSeed()]
    : [MACHINE_HEADERS];

  await authorizedFetch(`${SHEETS_API_BASE}/${spreadsheetId}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data: [
        {
          range: `${escapeSheetName(DEFAULT_TAB_NAMES.customers)}!A1`,
          values: [CUSTOMER_HEADERS, ...INITIAL_CUSTOMERS_SEED],
        },
        {
          range: `${escapeSheetName(DEFAULT_TAB_NAMES.machines)}!A1`,
          values: machineRows,
        },
        {
          range: `${escapeSheetName(DEFAULT_TAB_NAMES.logs)}!A1`,
          values: [PM_LOG_HEADERS],
        },
        {
          range: `${escapeSheetName(DEFAULT_TAB_NAMES.checklists)}!A1`,
          values: [CHECKLIST_HEADERS, ...INITIAL_CHECKLIST_SEED],
        },
        {
          range: `${escapeSheetName(DEFAULT_TAB_NAMES.users)}!A1`,
          values: [USERS_HEADERS, ...INITIAL_USERS_SEED],
        },
      ],
    }),
  });

  const formatRequests = sheets.map((s) => ({
    repeatCell: {
      range: {
        sheetId: s.sheetId,
        startRowIndex: 0,
        endRowIndex: 1,
      },
      cell: {
        userEnteredFormat: {
          backgroundColor: { red: 0.06, green: 0.09, blue: 0.16 },
          textFormat: {
            foregroundColor: { red: 1, green: 1, blue: 1 },
            bold: true,
          },
        },
      },
      fields: 'userEnteredFormat(backgroundColor,textFormat)',
    },
  }));

  await authorizedFetch(`${SHEETS_API_BASE}/${spreadsheetId}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({ requests: formatRequests }),
  });

  return {
    spreadsheetId,
    title: created.properties?.title ?? title,
    spreadsheetUrl:
      created.spreadsheetUrl ?? `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    sheets,
    tabs: { ...DEFAULT_TAB_NAMES },
  };
}

export async function initializeMissingPMTabs(meta: SpreadsheetMeta): Promise<SpreadsheetMeta> {
  const existingTitles = new Set(meta.sheets.map((s) => s.title));
  const missingTabs: Array<{ title: string; rows: string[][] }> = [];

  if (!existingTitles.has(meta.tabs.customers)) {
    missingTabs.push({
      title: meta.tabs.customers,
      rows: [CUSTOMER_HEADERS, ...INITIAL_CUSTOMERS_SEED],
    });
  }
  if (!existingTitles.has(meta.tabs.machines)) {
    missingTabs.push({
      title: meta.tabs.machines,
      rows: [MACHINE_HEADERS],
    });
  }
  if (!existingTitles.has(meta.tabs.logs)) {
    missingTabs.push({
      title: meta.tabs.logs,
      rows: [PM_LOG_HEADERS],
    });
  }
  if (!existingTitles.has(meta.tabs.checklists)) {
    missingTabs.push({
      title: meta.tabs.checklists,
      rows: [CHECKLIST_HEADERS, ...INITIAL_CHECKLIST_SEED],
    });
  }
  if (!existingTitles.has(meta.tabs.users)) {
    missingTabs.push({
      title: meta.tabs.users,
      rows: [USERS_HEADERS, ...INITIAL_USERS_SEED],
    });
  }

  if (missingTabs.length === 0) {
    return meta;
  }

  await authorizedFetch(`${SHEETS_API_BASE}/${meta.spreadsheetId}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      requests: missingTabs.map((t) => ({
        addSheet: {
          properties: {
            title: t.title,
            gridProperties: { frozenRowCount: 1 },
          },
        },
      })),
    }),
  });

  await authorizedFetch(`${SHEETS_API_BASE}/${meta.spreadsheetId}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data: missingTabs.map((t) => ({
        range: `${escapeSheetName(t.title)}!A1`,
        values: t.rows,
      })),
    }),
  });

  return fetchSpreadsheetMeta(meta.spreadsheetId);
}

export async function ensureUsersTab(meta: SpreadsheetMeta): Promise<SpreadsheetMeta> {
  const existingTitles = new Set(meta.sheets.map((s) => s.title));
  if (existingTitles.has(meta.tabs.users)) {
    return meta;
  }

  await authorizedFetch(`${SHEETS_API_BASE}/${meta.spreadsheetId}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        {
          addSheet: {
            properties: {
              title: meta.tabs.users,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        },
      ],
    }),
  });

  await authorizedFetch(`${SHEETS_API_BASE}/${meta.spreadsheetId}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data: [
        {
          range: `${escapeSheetName(meta.tabs.users)}!A1`,
          values: [USERS_HEADERS, ...INITIAL_USERS_SEED],
        },
      ],
    }),
  });

  return fetchSpreadsheetMeta(meta.spreadsheetId);
}

export async function replaceChecklistWithMCETemplate(meta: SpreadsheetMeta): Promise<void> {
  const tabRange = encodeURIComponent(`${escapeSheetName(meta.tabs.checklists)}!A1:Z2000`);
  await authorizedFetch(
    `${SHEETS_API_BASE}/${meta.spreadsheetId}/values/${tabRange}:clear`,
    { method: 'POST', body: JSON.stringify({}) }
  );

  await authorizedFetch(`${SHEETS_API_BASE}/${meta.spreadsheetId}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data: [
        {
          range: `${escapeSheetName(meta.tabs.checklists)}!A1`,
          values: [CHECKLIST_HEADERS, ...buildMCEChecklistSeedRows()],
        },
      ],
    }),
  });
}

export interface LoadedPMDatabase {
  customers: Customer[];
  machines: Machine[];
  logs: PMLog[];
  checklists: ChecklistTemplateItem[];
  users: TechUser[];
}

function parseUsersFromSheetRows(rows: string[][]): TechUser[] {
  if (rows.length === 0) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());

  const idxUsers = header.findIndex((h) =>
    ['users', 'user', 'username', 'name', 'technician', 'ช่าง', 'ช่างผู้ตรวจเช็ค'].includes(h)
  );
  const idxUserId = header.findIndex((h) => ['userid', 'id', 'code', 'รหัส'].includes(h));
  const idxRole = header.findIndex((h) => ['role', 'position', 'ตำแหน่ง'].includes(h));
  const idxTel = header.findIndex((h) => ['tel', 'phone', 'mobile', 'เบอร์โทร'].includes(h));
  const idxEmail = header.findIndex((h) => ['email', 'e-mail', 'mail', 'อีเมล'].includes(h));

  // If header has explicit 'users' (or alias) use that column; otherwise if col 0 is ID-like and col 1 exists, use col 1, else col 0
  const nameCol = idxUsers >= 0 ? idxUsers : header.length > 1 ? 1 : 0;
  const idCol = idxUserId >= 0 ? idxUserId : nameCol === 1 ? 0 : -1;
  const emailCol = idxEmail >= 0 ? idxEmail : 4;

  return rows
    .slice(1)
    .map((row, idx) => ({
      rowNumber: idx + 2,
      UserID: idCol >= 0 ? (row[idCol] ?? '').trim() : `U-${idx + 1}`,
      users: (row[nameCol] ?? '').trim(),
      Role: idxRole >= 0 ? (row[idxRole] ?? '').trim() : '',
      Tel: idxTel >= 0 ? (row[idxTel] ?? '').trim() : '',
      Email: (row[emailCol] ?? '').trim(),
    }))
    .filter((u) => u.users.length > 0);
}

export async function loadAllPMData(meta: SpreadsheetMeta): Promise<LoadedPMDatabase> {
  const existingSet = new Set(meta.sheets.map((s) => s.title));
  const rangesToFetch: Array<{ key: keyof SheetTabNames; range: string }> = [];

  (Object.keys(meta.tabs) as Array<keyof SheetTabNames>).forEach((key) => {
    const tabTitle = meta.tabs[key];
    if (existingSet.has(tabTitle)) {
      rangesToFetch.push({ key, range: `${escapeSheetName(tabTitle)}!A1:Z2000` });
    }
  });

  if (rangesToFetch.length === 0) {
    return { customers: [], machines: [], logs: [], checklists: [], users: [] };
  }

  const params = new URLSearchParams();
  rangesToFetch.forEach((r) => params.append('ranges', r.range));

  const res = await authorizedFetch(
    `${SHEETS_API_BASE}/${meta.spreadsheetId}/values:batchGet?${params.toString()}`
  );

  const valueRanges: Array<{ values?: string[][] }> = res.valueRanges ?? [];
  const resultByKey: Partial<Record<keyof SheetTabNames, string[][]>> = {};

  rangesToFetch.forEach((item, idx) => {
    resultByKey[item.key] = valueRanges[idx]?.values ?? [];
  });

  const customers: Customer[] = (resultByKey.customers ?? [])
    .slice(1)
    .map((row, idx) => ({
      rowNumber: idx + 2,
      CusID: (row[0] ?? '').trim(),
      CusName: (row[1] ?? '').trim(),
      Address: (row[2] ?? '').trim(),
      Tel: (row[3] ?? '').trim(),
      Tel2: (row[4] ?? '').trim(),
      FAX: (row[5] ?? '').trim(),
    }))
    .filter((c) => c.CusID || c.CusName);

  const machines: Machine[] = (resultByKey.machines ?? [])
    .slice(1)
    .map((row, idx) => {
      const statusRaw = (row[9] ?? '').trim();
      const status: MachineStatus =
        statusRaw === 'Attention' || statusRaw === 'Breakdown' ? statusRaw : 'Normal';
      return {
        rowNumber: idx + 2,
        MachineID: (row[0] ?? '').trim(),
        CusID: (row[1] ?? '').trim(),
        MachineName: (row[2] ?? '').trim(),
        Model: (row[3] ?? '').trim(),
        SerialNo: (row[4] ?? '').trim(),
        Location: (row[5] ?? '').trim(),
        PMCycleDays: Math.max(1, Number.parseInt(row[6] ?? '30', 10) || 30),
        LastPMDate: (row[7] ?? '').trim(),
        NextPMDate: (row[8] ?? '').trim(),
        Status: status,
        Brand: (row[10] ?? '').trim(),
        PartNo: (row[11] ?? '').trim(),
        PowerKW: (row[12] ?? '').trim(),
        VoltageV: (row[13] ?? '').trim(),
        PressureBar: (row[14] ?? '').trim(),
        AssignedTech: (row[15] ?? '').trim(),
      };
    })
    .filter((m) => m.MachineID || m.MachineName);

  const logs: PMLog[] = (resultByKey.logs ?? [])
    .slice(1)
    .map((row, idx) => {
      const resRaw = (row[7] ?? '').trim();
      const overallResult: OverallPMResult =
        resRaw === 'FIX_REQUIRED' || resRaw === 'STOP_USE' ? resRaw : 'PASS';
      return {
        rowNumber: idx + 2,
        LogID: (row[0] ?? '').trim(),
        Timestamp: (row[1] ?? '').trim(),
        PMDate: (row[2] ?? '').trim(),
        MachineID: (row[3] ?? '').trim(),
        CusID: (row[4] ?? '').trim(),
        Technician: (row[5] ?? '').trim(),
        PMType: (row[6] ?? '').trim(),
        OverallResult: overallResult,
        CheckItemsJSON: (row[8] ?? '[]').trim(),
        MeterReading: (row[9] ?? '').trim(),
        Findings: (row[10] ?? '').trim(),
        ActionTaken: (row[11] ?? '').trim(),
        NextPMDate: (row[12] ?? '').trim(),
        SignatureName: (row[13] ?? '').trim(),
        ATTN: (row[14] ?? '').trim(),
        Term: (row[15] ?? '').trim(),
        TotalHrs: (row[16] ?? '').trim(),
        LoadHrs: (row[17] ?? '').trim(),
      };
    })
    .filter((l) => l.LogID || l.MachineID)
    .reverse();

  const checklists: ChecklistTemplateItem[] = (resultByKey.checklists ?? [])
    .slice(1)
    .map((row, idx) => ({
      rowNumber: idx + 2,
      TemplateID: (row[0] ?? '').trim(),
      MachineType: (row[1] ?? 'Kaeser Air Compressor').trim(),
      ItemOrder: Number.parseInt(row[2] ?? String(idx + 1), 10) || idx + 1,
      Category: (row[3] ?? 'ทั่วไป').trim(),
      ItemName: (row[4] ?? '').trim(),
      Method: (row[5] ?? '').trim(),
      Criteria: (row[6] ?? '').trim(),
    }))
    .filter((c) => c.ItemName)
    .sort((a, b) => a.ItemOrder - b.ItemOrder);

  // 1) Try dedicated Users tab
  let users = parseUsersFromSheetRows(resultByKey.users ?? []);

  // 2) Fallback: if no Users tab exists yet, check if any other fetched tab has a column named "users"
  if (users.length === 0) {
    const seen = new Set<string>();
    const otherTabs = [
      resultByKey.customers ?? [],
      resultByKey.machines ?? [],
      resultByKey.checklists ?? [],
    ];
    for (const tabRows of otherTabs) {
      if (tabRows.length < 2) continue;
      const colIdx = tabRows[0].findIndex((h) => h.trim().toLowerCase() === 'users');
      if (colIdx >= 0) {
        tabRows.slice(1).forEach((row, idx) => {
          const val = (row[colIdx] ?? '').trim();
          if (val && !seen.has(val)) {
            seen.add(val);
            users.push({
              rowNumber: idx + 2,
              UserID: `U-${users.length + 1}`,
              users: val,
              Role: '',
              Tel: '',
              Email: '',
            });
          }
        });
      }
    }
  }

  return { customers, machines, logs, checklists, users };
}

export async function appendRows(
  spreadsheetId: string,
  tabName: string,
  rows: string[][]
): Promise<void> {
  const range = encodeURIComponent(`${escapeSheetName(tabName)}!A1`);
  await authorizedFetch(
    `${SHEETS_API_BASE}/${spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      body: JSON.stringify({ values: rows }),
    }
  );
}

export async function updateRow(
  spreadsheetId: string,
  tabName: string,
  rowNumber: number,
  endColLetter: string,
  rowValues: string[]
): Promise<void> {
  const range = encodeURIComponent(
    `${escapeSheetName(tabName)}!A${rowNumber}:${endColLetter}${rowNumber}`
  );
  await authorizedFetch(
    `${SHEETS_API_BASE}/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [rowValues] }),
    }
  );
}

export async function deleteSheetRow(
  spreadsheetId: string,
  sheetId: number,
  rowNumber: number
): Promise<void> {
  await authorizedFetch(`${SHEETS_API_BASE}/${spreadsheetId}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId,
              dimension: 'ROWS',
              startIndex: rowNumber - 1,
              endIndex: rowNumber,
            },
          },
        },
      ],
    }),
  });
}

export async function saveTechUser(
  meta: SpreadsheetMeta,
  user: Omit<TechUser, 'rowNumber'>,
  existingRowNumber?: number
): Promise<void> {
  const row = [user.UserID, user.users, user.Role, user.Tel, user.Email];
  if (existingRowNumber) {
    await updateRow(meta.spreadsheetId, meta.tabs.users, existingRowNumber, 'E', row);
  } else {
    await appendRows(meta.spreadsheetId, meta.tabs.users, [row]);
  }
}

export async function saveCustomer(
  meta: SpreadsheetMeta,
  customer: Omit<Customer, 'rowNumber'>,
  existingRowNumber?: number
): Promise<void> {
  const row = [
    customer.CusID,
    customer.CusName,
    customer.Address,
    customer.Tel,
    customer.Tel2,
    customer.FAX,
  ];
  if (existingRowNumber) {
    await updateRow(meta.spreadsheetId, meta.tabs.customers, existingRowNumber, 'F', row);
  } else {
    await appendRows(meta.spreadsheetId, meta.tabs.customers, [row]);
  }
}

export async function saveMachine(
  meta: SpreadsheetMeta,
  machine: Omit<Machine, 'rowNumber'>,
  existingRowNumber?: number
): Promise<void> {
  const row = [
    machine.MachineID,
    machine.CusID,
    machine.MachineName,
    machine.Model,
    machine.SerialNo,
    machine.Location,
    String(machine.PMCycleDays),
    machine.LastPMDate,
    machine.NextPMDate,
    machine.Status,
    machine.Brand ?? '',
    machine.PartNo ?? '',
    machine.PowerKW ?? '',
    machine.VoltageV ?? '',
    machine.PressureBar ?? '',
    machine.AssignedTech ?? '',
  ];
  if (existingRowNumber) {
    await updateRow(meta.spreadsheetId, meta.tabs.machines, existingRowNumber, 'P', row);
  } else {
    await appendRows(meta.spreadsheetId, meta.tabs.machines, [row]);
  }
}

export async function submitPMLogAndSyncMachine(
  meta: SpreadsheetMeta,
  log: Omit<PMLog, 'rowNumber'>,
  machine: Machine
): Promise<void> {
  const logRow = [
    log.LogID,
    log.Timestamp,
    log.PMDate,
    log.MachineID,
    log.CusID,
    log.Technician,
    log.PMType,
    log.OverallResult,
    log.CheckItemsJSON,
    log.MeterReading,
    log.Findings,
    log.ActionTaken,
    log.NextPMDate,
    log.SignatureName,
    log.ATTN ?? '',
    log.Term ?? '',
    log.TotalHrs ?? '',
    log.LoadHrs ?? '',
  ];

  await appendRows(meta.spreadsheetId, meta.tabs.logs, [logRow]);

  const nextStatus: MachineStatus =
    log.OverallResult === 'STOP_USE'
      ? 'Breakdown'
      : log.OverallResult === 'FIX_REQUIRED'
      ? 'Attention'
      : 'Normal';

  await saveMachine(
    meta,
    {
      MachineID: machine.MachineID,
      CusID: machine.CusID,
      MachineName: machine.MachineName,
      Model: machine.Model,
      SerialNo: machine.SerialNo,
      Location: machine.Location,
      PMCycleDays: machine.PMCycleDays,
      LastPMDate: log.PMDate,
      NextPMDate: log.NextPMDate,
      Status: nextStatus,
      Brand: machine.Brand,
      PartNo: machine.PartNo,
      PowerKW: machine.PowerKW,
      VoltageV: machine.VoltageV,
      PressureBar: machine.PressureBar,
      AssignedTech: machine.AssignedTech,
    },
    machine.rowNumber
  );
}

export async function convertLegacyPMLogsToReadable(
  meta: SpreadsheetMeta,
  logs: PMLog[]
): Promise<number> {
  const legacyLogs = logs.filter((l) => l.CheckItemsJSON.trim().startsWith('['));
  const data: Array<{ range: string; values: string[][] }> = [
    {
      range: `${escapeSheetName(meta.tabs.logs)}!I1`,
      values: [['CheckItems']],
    },
  ];

  legacyLogs.forEach((log) => {
    const parsed = parseCheckItemsField(log.CheckItemsJSON);
    if (parsed.length > 0 && log.rowNumber >= 2) {
      data.push({
        range: `${escapeSheetName(meta.tabs.logs)}!I${log.rowNumber}`,
        values: [[formatCheckItemsForSheet(parsed)]],
      });
    }
  });

  await authorizedFetch(`${SHEETS_API_BASE}/${meta.spreadsheetId}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'RAW',
      data,
    }),
  });

  return legacyLogs.length;
}
