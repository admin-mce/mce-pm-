import {
  buildMCEChecklistSeedRows,
  MCE_CHECKLIST_SPECS,
} from '../data/mceChecklistSchema';
import {
  ChecklistTemplateItem,
  Customer,
  JobContractStatus,
  JobReport,
  JobReportType,
  Machine,
  MachineStatus,
  OverallPMResult,
  PMCheckItemEntry,
  PMLog,
  SheetTabNames,
  SpreadsheetMeta,
  TechUser,
} from '../types/pm';
import { addDaysISO, getTodayISO, normalizeSheetDateToISO } from '../utils/date';
import { normalizeTeamCode } from '../utils/access';
import {
  buildLogItemRows,
  buildWideItemCells,
  formatCheckItemsForSheet,
  parseCheckItemsField,
} from '../utils/checkItemsFormat';
import { clearAccessToken, getAccessToken, getSheetsBackendStatus } from './auth';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export const DEFAULT_TAB_NAMES: SheetTabNames = {
  customers: 'Customers',
  machines: 'Machines',
  logs: 'PM_Logs',
  logItems: 'PM_Log_Items',
  checklists: 'Checklist_Templates',
  users: 'Users',
  jobReports: 'Job_Reports',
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
export const PM_LOG_BASE_HEADERS = [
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
export const PM_LOG_WIDE_ITEM_HEADERS = MCE_CHECKLIST_SPECS.map(
  (s) => `${s.order}. ${s.itemName}`
);
export const PM_LOG_WIDE_COL_COUNT =
  PM_LOG_BASE_HEADERS.length + PM_LOG_WIDE_ITEM_HEADERS.length;
export const PM_LOG_HEADERS = [
  ...PM_LOG_BASE_HEADERS,
  ...PM_LOG_WIDE_ITEM_HEADERS,
  'TechnicianSignature',
];

export const PM_LOG_ITEM_HEADERS = [
  'LogID',
  'PMDate',
  'CusID',
  'CusName',
  'MachineID',
  'Model',
  'Technician',
  'ItemOrder',
  'Category',
  'ItemName',
  'Result',
  'StatusGroup',
  'Measurements',
  'Note',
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
export const USERS_HEADERS = ['UserID', 'users', 'Role', 'Tel', 'Email', 'Team'];

export const JOB_REPORT_HEADERS = [
  'ReportID',
  'Timestamp',
  'ReportType',
  'ContractStatus',
  'NotifyDate',
  'ReceiverName',
  'CusID',
  'CustomerName',
  'ATTN',
  'Tel',
  'MachineID',
  'Brand',
  'Model',
  'SerialNo',
  'PartNo',
  'VoltageV',
  'PowerKW',
  'PressureBar',
  'TotalHrs',
  'LoadHrs',
  'ReportedProblem',
  'RootCause',
  'ActionTaken',
  'Technician',
  'TechnicianSignature',
  'SignatureName',
  'ServiceDate',
  'MachineStatusAfter',
];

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
  ['TECH-01', 'Admin MCE', 'Admin', '', 'adminit@mastercom.co.th', 'MCE'],
  ['TECH-02', 'ช่างสมชาย (MCE Service)', 'Technician', '', '', 'A'],
  ['TECH-03', 'ช่างวิชัย (MCE Service)', 'Technician', '', '', 'B'],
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
      'ทีม A',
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
      'ทีม A',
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

function parseSheetsUrlForProxy(url: string): {
  spreadsheetId?: string;
  endpoint: string;
  query: Array<[string, string]>;
} {
  const parsed = new URL(url);
  const prefix = '/v4/spreadsheets';
  const rest = parsed.pathname.startsWith(prefix)
    ? parsed.pathname.slice(prefix.length)
    : parsed.pathname;
  const query = Array.from(parsed.searchParams.entries());

  if (!rest || rest === '/') {
    return { endpoint: '', query };
  }

  const match = rest.match(/^\/([^/:]+)(.*)$/);
  if (!match) {
    return { endpoint: rest, query };
  }

  return {
    spreadsheetId: decodeURIComponent(match[1]),
    endpoint: match[2] || '',
    query,
  };
}

async function performBackendProxyFetch(
  url: string,
  options: RequestInit,
  forceRefreshToken = false
): Promise<Response> {
  const token = await getAccessToken(forceRefreshToken);
  if (!token) {
    throw new SheetsAuthError('ยังไม่ได้เข้าสู่ระบบ Google กรุณาลงชื่อเข้าใช้ก่อน');
  }

  const { spreadsheetId, endpoint, query } = parseSheetsUrlForProxy(url);
  let parsedBody: unknown = undefined;
  if (typeof options.body === 'string' && options.body.length > 0) {
    parsedBody = JSON.parse(options.body);
  }

  return fetch('/api/sheets/proxy', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      method: (options.method || 'GET').toUpperCase(),
      spreadsheetId,
      endpoint,
      query,
      body: parsedBody,
    }),
  });
}

async function authorizedFetch(url: string, options: RequestInit = {}) {
  const backendStatus = await getSheetsBackendStatus();

  if (backendStatus.mode === 'service_account') {
    let res = await performBackendProxyFetch(url, options, false);
    if (res.status === 401) {
      res = await performBackendProxyFetch(url, options, true);
    }

    if (res.status === 401) {
      throw new SheetsAuthError('Session หมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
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

      if (res.status === 403) {
        const isGooglePermissionErr =
          rawMessage.toLowerCase().includes('caller does not have permission') ||
          rawMessage.toLowerCase().includes('permission_denied') ||
          rawMessage.toLowerCase().includes('the caller does not have permission');
        if (isGooglePermissionErr) {
          const latestStatus = backendStatus.serviceAccountEmail
            ? backendStatus
            : await getSheetsBackendStatus(true);
          if (latestStatus.serviceAccountEmail) {
            throw new Error(
              `Service Account (${latestStatus.serviceAccountEmail}) ยังไม่มีสิทธิ์เปิดไฟล์ Google Sheet นี้ — กรุณาให้เจ้าของไฟล์กด Share (แชร์) ให้อีเมล ${latestStatus.serviceAccountEmail} เป็น Editor ก่อนครับ`
            );
          }
          throw new Error(
            'บัญชี Service Account ยังไม่มีสิทธิ์เปิดไฟล์ Google Sheet นี้ — กรุณาให้เจ้าของไฟล์กด Share (แชร์) สิทธิ์ Editor ให้กับอีเมล Service Account ของระบบก่อนครับ'
          );
        }
        throw new Error(rawMessage);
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

  // Fallback: direct client-side OAuth token mode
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
  const match = trimmed.match(/\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9-_]+)/);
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
    logItems: findMatch(
      ['PM_Log_Items', 'PM Log Items', 'Log_Items', 'รายละเอียดตรวจPM'],
      DEFAULT_TAB_NAMES.logItems
    ),
    checklists: findMatch(
      ['Checklist_Templates', 'Checklist', 'Checklists', 'หัวข้อตรวจเช็ก'],
      DEFAULT_TAB_NAMES.checklists
    ),
    users: findMatch(
      ['Users', 'User', 'Technicians', 'Technician', 'ช่าง', 'รายชื่อช่าง'],
      DEFAULT_TAB_NAMES.users
    ),
    jobReports: findMatch(
      ['Job_Reports', 'Job Reports', 'Emergency_Reports', 'JobReports', 'ใบแจ้งซ่อม'],
      DEFAULT_TAB_NAMES.jobReports
    ),
  };
}

export async function fetchSpreadsheetMeta(spreadsheetId: string): Promise<SpreadsheetMeta> {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  const data = await authorizedFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(cleanId)}?fields=spreadsheetId,properties.title,spreadsheetUrl,sheets.properties(sheetId,title,gridProperties.columnCount)`
  );

  const sheets: Array<{ sheetId: number; title: string; columnCount?: number }> = (
    data.sheets ?? []
  ).map(
    (s: {
      properties: { sheetId: number; title: string; gridProperties?: { columnCount?: number } };
    }) => ({
      sheetId: s.properties.sheetId,
      title: s.properties.title,
      columnCount: s.properties.gridProperties?.columnCount,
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
      {
        properties: {
          title: DEFAULT_TAB_NAMES.logs,
          gridProperties: { frozenRowCount: 1, columnCount: 55 },
        },
      },
      {
        properties: {
          title: DEFAULT_TAB_NAMES.logItems,
          gridProperties: { frozenRowCount: 1, columnCount: 16 },
        },
      },
      { properties: { title: DEFAULT_TAB_NAMES.checklists, gridProperties: { frozenRowCount: 1 } } },
      { properties: { title: DEFAULT_TAB_NAMES.users, gridProperties: { frozenRowCount: 1 } } },
      {
        properties: {
          title: DEFAULT_TAB_NAMES.jobReports,
          gridProperties: { frozenRowCount: 1, columnCount: 30 },
        },
      },
    ],
  };

  const created = await authorizedFetch(SHEETS_API_BASE, {
    method: 'POST',
    body: JSON.stringify(createBody),
  });

  const spreadsheetId: string = created.spreadsheetId;
  const sheets: Array<{ sheetId: number; title: string; columnCount?: number }> = (
    created.sheets ?? []
  ).map(
    (s: {
      properties: { sheetId: number; title: string; gridProperties?: { columnCount?: number } };
    }) => ({
      sheetId: s.properties.sheetId,
      title: s.properties.title,
      columnCount: s.properties.gridProperties?.columnCount,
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
          range: `${escapeSheetName(DEFAULT_TAB_NAMES.logItems)}!A1`,
          values: [PM_LOG_ITEM_HEADERS],
        },
        {
          range: `${escapeSheetName(DEFAULT_TAB_NAMES.checklists)}!A1`,
          values: [CHECKLIST_HEADERS, ...INITIAL_CHECKLIST_SEED],
        },
        {
          range: `${escapeSheetName(DEFAULT_TAB_NAMES.users)}!A1`,
          values: [USERS_HEADERS, ...INITIAL_USERS_SEED],
        },
        {
          range: `${escapeSheetName(DEFAULT_TAB_NAMES.jobReports)}!A1`,
          values: [JOB_REPORT_HEADERS],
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
  const missingTabs: Array<{ title: string; rows: string[][]; columnCount?: number }> = [];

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
      columnCount: 55,
    });
  }
  if (!existingTitles.has(meta.tabs.logItems)) {
    missingTabs.push({
      title: meta.tabs.logItems,
      rows: [PM_LOG_ITEM_HEADERS],
      columnCount: 16,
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
  if (!existingTitles.has(meta.tabs.jobReports)) {
    missingTabs.push({
      title: meta.tabs.jobReports,
      rows: [JOB_REPORT_HEADERS],
      columnCount: 30,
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
            gridProperties: {
              frozenRowCount: 1,
              ...(t.columnCount ? { columnCount: t.columnCount } : {}),
            },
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
  jobReports: JobReport[];
  checklists: ChecklistTemplateItem[];
  users: TechUser[];
  dualStorageStatus: {
    hasWideLogColumns: boolean;
    hasLogItemsTab: boolean;
    logsNeedingMigrationCount: number;
  };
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
  const idxTeam = header.findIndex((h) =>
    ['team', 'ทีม', 'group', 'สังกัด', 'หน่วย'].includes(h)
  );

  // If header has explicit 'users' (or alias) use that column; otherwise if col 0 is ID-like and col 1 exists, use col 1, else col 0
  const nameCol = idxUsers >= 0 ? idxUsers : header.length > 1 ? 1 : 0;
  const idCol = idxUserId >= 0 ? idxUserId : nameCol === 1 ? 0 : -1;
  const emailCol = idxEmail >= 0 ? idxEmail : 4;
  const teamCol = idxTeam >= 0 ? idxTeam : 5;

  return rows
    .slice(1)
    .map((row, idx) => ({
      rowNumber: idx + 2,
      UserID: idCol >= 0 ? (row[idCol] ?? '').trim() : `U-${idx + 1}`,
      users: (row[nameCol] ?? '').trim(),
      Role: idxRole >= 0 ? (row[idxRole] ?? '').trim() : '',
      Tel: idxTel >= 0 ? (row[idxTel] ?? '').trim() : '',
      Email: (row[emailCol] ?? '').trim(),
      Team: normalizeTeamCode(row[teamCol]) || (row[teamCol] ?? '').trim(),
    }))
    .filter((u) => u.users.length > 0);
}

export async function loadAllPMData(meta: SpreadsheetMeta): Promise<LoadedPMDatabase> {
  const existingSet = new Set(meta.sheets.map((s) => s.title));
  const rangesToFetch: Array<{ key: keyof SheetTabNames; range: string }> = [];

  (Object.keys(meta.tabs) as Array<keyof SheetTabNames>).forEach((key) => {
    const tabTitle = meta.tabs[key];
    if (existingSet.has(tabTitle)) {
      const endCol = key === 'logs' ? 'BZ' : key === 'jobReports' ? 'AD' : 'Z';
      rangesToFetch.push({ key, range: `${escapeSheetName(tabTitle)}!A1:${endCol}` });
    }
  });

  if (rangesToFetch.length === 0) {
    return {
      customers: [],
      machines: [],
      logs: [],
      jobReports: [],
      checklists: [],
      users: [],
      dualStorageStatus: {
        hasWideLogColumns: false,
        hasLogItemsTab: false,
        logsNeedingMigrationCount: 0,
      },
    };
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

  const machineHeaderRow = ((resultByKey.machines ?? [])[0] ?? []).map((h) => h.trim().toLowerCase());
  const idxAssignedTech = machineHeaderRow.findIndex((h) =>
    ['assignedtech', 'assigned', 'team', 'ผู้รับผิดชอบ', 'ทีมรับผิดชอบ', 'ทีม'].includes(h)
  );
  const assignedTechCol = idxAssignedTech >= 0 ? idxAssignedTech : 15;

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
        LastPMDate: normalizeSheetDateToISO(row[7]),
        NextPMDate: normalizeSheetDateToISO(row[8]),
        Status: status,
        Brand: (row[10] ?? '').trim(),
        PartNo: (row[11] ?? '').trim(),
        PowerKW: (row[12] ?? '').trim(),
        VoltageV: (row[13] ?? '').trim(),
        PressureBar: (row[14] ?? '').trim(),
        AssignedTech: (row[assignedTechCol] ?? '').trim(),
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
        PMDate: normalizeSheetDateToISO(row[2]),
        MachineID: (row[3] ?? '').trim(),
        CusID: (row[4] ?? '').trim(),
        Technician: (row[5] ?? '').trim(),
        PMType: (row[6] ?? '').trim(),
        OverallResult: overallResult,
        CheckItemsJSON: (row[8] ?? '[]').trim(),
        MeterReading: (row[9] ?? '').trim(),
        Findings: (row[10] ?? '').trim(),
        ActionTaken: (row[11] ?? '').trim(),
        NextPMDate: normalizeSheetDateToISO(row[12]),
        SignatureName: (row[13] ?? '').trim(),
        ATTN: (row[14] ?? '').trim(),
        Term: (row[15] ?? '').trim(),
        TotalHrs: (row[16] ?? '').trim(),
        LoadHrs: (row[17] ?? '').trim(),
        TechnicianSignature: (row[50] ?? '').trim(),
      };
    })
    .filter((l) => l.LogID || l.MachineID)
    .reverse();

  const jobReports: JobReport[] = (resultByKey.jobReports ?? [])
    .slice(1)
    .map((row, idx) => {
      const rawType = (row[2] ?? '').trim().toUpperCase();
      const reportType: JobReportType = rawType === 'JOB' ? 'JOB' : 'EMERGENCY';
      const rawContract = (row[3] ?? '').trim().toUpperCase();
      const contractStatus: JobContractStatus =
        rawContract === 'OUT_CONTRACT' ? 'OUT_CONTRACT' : 'IN_CONTRACT';
      const statusRaw = (row[27] ?? '').trim();
      const machineStatusAfter: MachineStatus | '' =
        statusRaw === 'Normal' || statusRaw === 'Attention' || statusRaw === 'Breakdown'
          ? statusRaw
          : '';
      return {
        rowNumber: idx + 2,
        ReportID: (row[0] ?? '').trim(),
        Timestamp: (row[1] ?? '').trim(),
        ReportType: reportType,
        ContractStatus: contractStatus,
        NotifyDate: normalizeSheetDateToISO(row[4]),
        ReceiverName: (row[5] ?? '').trim(),
        CusID: (row[6] ?? '').trim(),
        CustomerName: (row[7] ?? '').trim(),
        ATTN: (row[8] ?? '').trim(),
        Tel: (row[9] ?? '').trim(),
        MachineID: (row[10] ?? '').trim(),
        Brand: (row[11] ?? '').trim(),
        Model: (row[12] ?? '').trim(),
        SerialNo: (row[13] ?? '').trim(),
        PartNo: (row[14] ?? '').trim(),
        VoltageV: (row[15] ?? '').trim(),
        PowerKW: (row[16] ?? '').trim(),
        PressureBar: (row[17] ?? '').trim(),
        TotalHrs: (row[18] ?? '').trim(),
        LoadHrs: (row[19] ?? '').trim(),
        ReportedProblem: (row[20] ?? '').trim(),
        RootCause: (row[21] ?? '').trim(),
        ActionTaken: (row[22] ?? '').trim(),
        Technician: (row[23] ?? '').trim(),
        TechnicianSignature: (row[24] ?? '').trim(),
        SignatureName: (row[25] ?? '').trim(),
        ServiceDate: normalizeSheetDateToISO(row[26]),
        MachineStatusAfter: machineStatusAfter,
      };
    })
    .filter((r) => r.ReportID || r.CustomerName || r.ReportedProblem)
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
              Team: '',
            });
          }
        });
      }
    }
  }

  const logHeaderRow = (resultByKey.logs ?? [])[0] ?? [];
  const hasWideLogColumns = logHeaderRow.length >= PM_LOG_WIDE_COL_COUNT;
  const hasLogItemsTab = existingSet.has(meta.tabs.logItems);
  const existingItemLogIds = new Set(
    (resultByKey.logItems ?? []).slice(1).map((r) => (r[0] ?? '').trim()).filter(Boolean)
  );

  const logRawRows = (resultByKey.logs ?? []).slice(1);
  let logsNeedingMigrationCount = 0;
  logRawRows.forEach((row) => {
    const logId = (row[0] ?? '').trim();
    const machineId = (row[3] ?? '').trim();
    if (!logId && !machineId) return;
    const isJsonCell = (row[8] ?? '').trim().startsWith('[');
    const missingWide = row.length < PM_LOG_WIDE_COL_COUNT;
    const missingInItemsTab = Boolean(logId) && !existingItemLogIds.has(logId);
    if (isJsonCell || missingWide || missingInItemsTab) {
      logsNeedingMigrationCount += 1;
    }
  });

  return {
    customers,
    machines,
    logs,
    jobReports,
    checklists,
    users,
    dualStorageStatus: {
      hasWideLogColumns,
      hasLogItemsTab,
      logsNeedingMigrationCount,
    },
  };
}

export async function appendRows(
  spreadsheetId: string,
  tabName: string,
  rows: string[][]
): Promise<void> {
  if (rows.length === 0) return;
  const CHUNK_SIZE = 400;
  const range = encodeURIComponent(`${escapeSheetName(tabName)}!A1`);
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const chunk = rows.slice(i, i + CHUNK_SIZE);
    await authorizedFetch(
      `${SHEETS_API_BASE}/${spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      {
        method: 'POST',
        body: JSON.stringify({ values: chunk }),
      }
    );
  }
}

export async function readTabColumnA(
  spreadsheetId: string,
  tabName: string
): Promise<string[]> {
  const res = await authorizedFetch(
    `${SHEETS_API_BASE}/${spreadsheetId}/values/${encodeURIComponent(
      `${escapeSheetName(tabName)}!A1:A`
    )}`
  );
  return ((res.values as string[][] | undefined) ?? []).map((r) => (r[0] ?? '').trim());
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
  await deleteSheetRows(spreadsheetId, sheetId, [rowNumber]);
}

export async function deleteSheetRows(
  spreadsheetId: string,
  sheetId: number,
  rowNumbers: number[]
): Promise<void> {
  const sortedDesc = Array.from(new Set(rowNumbers))
    .filter((n) => n >= 2)
    .sort((a, b) => b - a);
  if (sortedDesc.length === 0) return;

  // Group contiguous descending row numbers into range deletions to minimize API requests
  const ranges: Array<{ startIndex: number; endIndex: number }> = [];
  for (const rowNum of sortedDesc) {
    const idx = rowNum - 1;
    const prev = ranges[ranges.length - 1];
    if (prev && prev.startIndex === idx + 1) {
      prev.startIndex = idx;
    } else {
      ranges.push({ startIndex: idx, endIndex: idx + 1 });
    }
  }

  const CHUNK_SIZE = 200;
  for (let i = 0; i < ranges.length; i += CHUNK_SIZE) {
    const chunk = ranges.slice(i, i + CHUNK_SIZE);
    await authorizedFetch(`${SHEETS_API_BASE}/${spreadsheetId}:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({
        requests: chunk.map((r) => ({
          deleteDimension: {
            range: {
              sheetId,
              dimension: 'ROWS',
              startIndex: r.startIndex,
              endIndex: r.endIndex,
            },
          },
        })),
      }),
    });
  }
}

export async function saveTechUser(
  meta: SpreadsheetMeta,
  user: Omit<TechUser, 'rowNumber'>,
  existingRowNumber?: number
): Promise<void> {
  // Ensure Team header exists in F1 on existing spreadsheets that only had A..E
  try {
    const headerRes = await authorizedFetch(
      `${SHEETS_API_BASE}/${meta.spreadsheetId}/values/${encodeURIComponent(
        `${escapeSheetName(meta.tabs.users)}!A1:F1`
      )}`
    );
    const headerRow: string[] = ((headerRes.values as string[][] | undefined) ?? [[]])[0] ?? [];
    const hasTeamHeader = headerRow.some((h) =>
      ['team', 'ทีม', 'group', 'สังกัด', 'หน่วย'].includes(h.trim().toLowerCase())
    );
    if (!hasTeamHeader && !(headerRow[5] ?? '').trim()) {
      await authorizedFetch(
        `${SHEETS_API_BASE}/${meta.spreadsheetId}/values/${encodeURIComponent(
          `${escapeSheetName(meta.tabs.users)}!F1`
        )}?valueInputOption=RAW`,
        {
          method: 'PUT',
          body: JSON.stringify({ values: [['Team']] }),
        }
      );
    }
  } catch {
    // Non-blocking if header check fails; row write below still proceeds
  }

  const row = [
    user.UserID,
    user.users,
    user.Role,
    user.Tel,
    user.Email,
    normalizeTeamCode(user.Team) || user.Team,
  ];
  if (existingRowNumber) {
    await updateRow(meta.spreadsheetId, meta.tabs.users, existingRowNumber, 'F', row);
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
  // Ensure K1:P1 headers (including AssignedTech at P1) exist on older Machines tabs
  try {
    const headerRes = await authorizedFetch(
      `${SHEETS_API_BASE}/${meta.spreadsheetId}/values/${encodeURIComponent(
        `${escapeSheetName(meta.tabs.machines)}!A1:P1`
      )}`
    );
    const headerRow: string[] = ((headerRes.values as string[][] | undefined) ?? [[]])[0] ?? [];
    if (!(headerRow[15] ?? '').trim()) {
      await authorizedFetch(
        `${SHEETS_API_BASE}/${meta.spreadsheetId}/values/${encodeURIComponent(
          `${escapeSheetName(meta.tabs.machines)}!P1`
        )}?valueInputOption=RAW`,
        {
          method: 'PUT',
          body: JSON.stringify({ values: [['AssignedTech']] }),
        }
      );
    }
  } catch {
    // Non-blocking
  }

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

export async function ensureDualPMStorageStructure(
  meta: SpreadsheetMeta
): Promise<SpreadsheetMeta> {
  const logsSheet = meta.sheets.find((s) => s.title === meta.tabs.logs);
  const logItemsSheet = meta.sheets.find((s) => s.title === meta.tabs.logItems);

  const batchRequests: Array<Record<string, unknown>> = [];

  if (logsSheet && (logsSheet.columnCount ?? 26) < PM_LOG_HEADERS.length + 2) {
    batchRequests.push({
      updateSheetProperties: {
        properties: {
          sheetId: logsSheet.sheetId,
          gridProperties: {
            columnCount: Math.max(logsSheet.columnCount ?? 26, PM_LOG_HEADERS.length + 5),
          },
        },
        fields: 'gridProperties.columnCount',
      },
    });
  }

  if (!logItemsSheet) {
    batchRequests.push({
      addSheet: {
        properties: {
          title: meta.tabs.logItems,
          gridProperties: {
            frozenRowCount: 1,
            columnCount: 16,
          },
        },
      },
    });
  }

  if (batchRequests.length > 0) {
    await authorizedFetch(`${SHEETS_API_BASE}/${meta.spreadsheetId}:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({ requests: batchRequests }),
    });
  }

  const headerUpdates: Array<{ range: string; values: string[][] }> = [
    {
      range: `${escapeSheetName(meta.tabs.logs)}!I1`,
      values: [['CheckItems']],
    },
    {
      range: `${escapeSheetName(meta.tabs.logs)}!S1:AX1`,
      values: [PM_LOG_WIDE_ITEM_HEADERS],
    },
    {
      range: `${escapeSheetName(meta.tabs.logs)}!AY1`,
      values: [['TechnicianSignature']],
    },
  ];

  if (!logItemsSheet) {
    headerUpdates.push({
      range: `${escapeSheetName(meta.tabs.logItems)}!A1:N1`,
      values: [PM_LOG_ITEM_HEADERS],
    });
  }

  await authorizedFetch(`${SHEETS_API_BASE}/${meta.spreadsheetId}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'RAW',
      data: headerUpdates,
    }),
  });

  if (batchRequests.length > 0) {
    return fetchSpreadsheetMeta(meta.spreadsheetId);
  }
  return meta;
}

export async function submitPMLogAndSyncMachine(
  meta: SpreadsheetMeta,
  log: Omit<PMLog, 'rowNumber'>,
  machine: Machine,
  customer?: Customer,
  entries?: PMCheckItemEntry[]
): Promise<SpreadsheetMeta> {
  const activeMeta = await ensureDualPMStorageStructure(meta);
  const resolvedEntries = entries ?? parseCheckItemsField(log.CheckItemsJSON);
  const wideItemCells = buildWideItemCells(resolvedEntries);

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
    ...wideItemCells,
    log.TechnicianSignature ?? '',
  ];

  await appendRows(activeMeta.spreadsheetId, activeMeta.tabs.logs, [logRow]);

  const itemRows = buildLogItemRows(log, machine, customer, resolvedEntries);
  if (itemRows.length > 0) {
    await appendRows(activeMeta.spreadsheetId, activeMeta.tabs.logItems, itemRows);
  }

  const nextStatus: MachineStatus =
    log.OverallResult === 'STOP_USE'
      ? 'Breakdown'
      : log.OverallResult === 'FIX_REQUIRED'
      ? 'Attention'
      : 'Normal';

  await saveMachine(
    activeMeta,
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

  return activeMeta;
}

export async function updatePMLogAndSyncMachine(
  meta: SpreadsheetMeta,
  existingRowNumber: number,
  log: Omit<PMLog, 'rowNumber'>,
  machine: Machine,
  customer?: Customer,
  entries?: PMCheckItemEntry[],
  shouldSyncMachine = true
): Promise<SpreadsheetMeta> {
  const activeMeta = await ensureDualPMStorageStructure(meta);
  const resolvedEntries = entries ?? parseCheckItemsField(log.CheckItemsJSON);
  const wideItemCells = buildWideItemCells(resolvedEntries);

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
    ...wideItemCells,
    log.TechnicianSignature ?? '',
  ];

  await updateRow(
    activeMeta.spreadsheetId,
    activeMeta.tabs.logs,
    existingRowNumber,
    'AY',
    logRow
  );

  // Sync PM_Log_Items rows matching this LogID
  const itemRows = buildLogItemRows(log, machine, customer, resolvedEntries);
  const itemIdsRes = await authorizedFetch(
    `${SHEETS_API_BASE}/${activeMeta.spreadsheetId}/values/${encodeURIComponent(
      `${escapeSheetName(activeMeta.tabs.logItems)}!A1:A`
    )}`
  );
  const idRows: string[][] = itemIdsRes.values ?? [];
  const matchingRowNumbers: number[] = [];
  idRows.forEach((r, idx) => {
    if (idx >= 1 && (r[0] ?? '').trim() === log.LogID) {
      matchingRowNumbers.push(idx + 1);
    }
  });

  if (matchingRowNumbers.length > 0 && matchingRowNumbers.length === itemRows.length) {
    await authorizedFetch(`${SHEETS_API_BASE}/${activeMeta.spreadsheetId}/values:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: matchingRowNumbers.map((rowNum, idx) => ({
          range: `${escapeSheetName(activeMeta.tabs.logItems)}!A${rowNum}:N${rowNum}`,
          values: [itemRows[idx]],
        })),
      }),
    });
  } else {
    const logItemsSheetObj = activeMeta.sheets.find((s) => s.title === activeMeta.tabs.logItems);
    if (logItemsSheetObj && matchingRowNumbers.length > 0) {
      const descending = [...matchingRowNumbers].sort((a, b) => b - a);
      await authorizedFetch(`${SHEETS_API_BASE}/${activeMeta.spreadsheetId}:batchUpdate`, {
        method: 'POST',
        body: JSON.stringify({
          requests: descending.map((rowNum) => ({
            deleteDimension: {
              range: {
                sheetId: logItemsSheetObj.sheetId,
                dimension: 'ROWS',
                startIndex: rowNum - 1,
                endIndex: rowNum,
              },
            },
          })),
        }),
      });
    }
    if (itemRows.length > 0) {
      await appendRows(activeMeta.spreadsheetId, activeMeta.tabs.logItems, itemRows);
    }
  }

  if (shouldSyncMachine) {
    const nextStatus: MachineStatus =
      log.OverallResult === 'STOP_USE'
        ? 'Breakdown'
        : log.OverallResult === 'FIX_REQUIRED'
        ? 'Attention'
        : 'Normal';

    await saveMachine(
      activeMeta,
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

  return activeMeta;
}

export async function upgradePMLogsToDualFormat(
  meta: SpreadsheetMeta,
  logs: PMLog[],
  machines: Machine[],
  customers: Customer[]
): Promise<{ updatedMeta: SpreadsheetMeta; migratedCount: number }> {
  const activeMeta = await ensureDualPMStorageStructure(meta);

  const itemIdsRes = await authorizedFetch(
    `${SHEETS_API_BASE}/${activeMeta.spreadsheetId}/values/${encodeURIComponent(
      `${escapeSheetName(activeMeta.tabs.logItems)}!A1:A`
    )}`
  );
  const existingItemLogIds = new Set(
    ((itemIdsRes.values as string[][] | undefined) ?? [])
      .slice(1)
      .map((r) => (r[0] ?? '').trim())
      .filter(Boolean)
  );

  const machineMap = new Map(machines.map((m) => [m.MachineID, m]));
  const customerMap = new Map(customers.map((c) => [c.CusID, c]));

  const sortedLogs = [...logs].sort((a, b) => a.rowNumber - b.rowNumber);
  const logCellUpdates: Array<{ range: string; values: string[][] }> = [];
  const itemRowsToAppend: string[][] = [];
  let migratedCount = 0;

  for (const log of sortedLogs) {
    const entries = parseCheckItemsField(log.CheckItemsJSON);
    if (entries.length === 0 || log.rowNumber < 2) continue;

    migratedCount += 1;

    if (log.CheckItemsJSON.trim().startsWith('[')) {
      logCellUpdates.push({
        range: `${escapeSheetName(activeMeta.tabs.logs)}!I${log.rowNumber}`,
        values: [[formatCheckItemsForSheet(entries)]],
      });
    }

    logCellUpdates.push({
      range: `${escapeSheetName(activeMeta.tabs.logs)}!S${log.rowNumber}:AX${log.rowNumber}`,
      values: [buildWideItemCells(entries)],
    });

    if (log.LogID && !existingItemLogIds.has(log.LogID)) {
      existingItemLogIds.add(log.LogID);
      const rows = buildLogItemRows(
        log,
        machineMap.get(log.MachineID),
        customerMap.get(log.CusID),
        entries
      );
      itemRowsToAppend.push(...rows);
    }
  }

  if (logCellUpdates.length > 0) {
    await authorizedFetch(`${SHEETS_API_BASE}/${activeMeta.spreadsheetId}/values:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: logCellUpdates,
      }),
    });
  }

  if (itemRowsToAppend.length > 0) {
    await appendRows(activeMeta.spreadsheetId, activeMeta.tabs.logItems, itemRowsToAppend);
  }

  return { updatedMeta: activeMeta, migratedCount };
}

export async function ensureJobReportsStructure(
  meta: SpreadsheetMeta
): Promise<SpreadsheetMeta> {
  const existing = meta.sheets.find((s) => s.title === meta.tabs.jobReports);
  if (!existing) {
    await authorizedFetch(`${SHEETS_API_BASE}/${meta.spreadsheetId}:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            addSheet: {
              properties: {
                title: meta.tabs.jobReports,
                gridProperties: {
                  frozenRowCount: 1,
                  columnCount: 30,
                },
              },
            },
          },
        ],
      }),
    });

    await authorizedFetch(`${SHEETS_API_BASE}/${meta.spreadsheetId}/values:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: [
          {
            range: `${escapeSheetName(meta.tabs.jobReports)}!A1:AB1`,
            values: [JOB_REPORT_HEADERS],
          },
        ],
      }),
    });

    return fetchSpreadsheetMeta(meta.spreadsheetId);
  }

  return meta;
}

function buildJobReportRow(report: Omit<JobReport, 'rowNumber'>): string[] {
  return [
    report.ReportID,
    report.Timestamp,
    report.ReportType,
    report.ContractStatus,
    report.NotifyDate,
    report.ReceiverName,
    report.CusID,
    report.CustomerName,
    report.ATTN,
    report.Tel,
    report.MachineID,
    report.Brand,
    report.Model,
    report.SerialNo,
    report.PartNo,
    report.VoltageV,
    report.PowerKW,
    report.PressureBar,
    report.TotalHrs,
    report.LoadHrs,
    report.ReportedProblem,
    report.RootCause,
    report.ActionTaken,
    report.Technician,
    report.TechnicianSignature,
    report.SignatureName,
    report.ServiceDate,
    report.MachineStatusAfter ?? '',
  ];
}

export async function submitJobReport(
  meta: SpreadsheetMeta,
  report: Omit<JobReport, 'rowNumber'>,
  linkedMachine?: Machine,
  existingRowNumber?: number
): Promise<SpreadsheetMeta> {
  const activeMeta = await ensureJobReportsStructure(meta);
  const rowValues = buildJobReportRow(report);

  if (existingRowNumber) {
    await updateRow(
      activeMeta.spreadsheetId,
      activeMeta.tabs.jobReports,
      existingRowNumber,
      'AB',
      rowValues
    );
  } else {
    await appendRows(activeMeta.spreadsheetId, activeMeta.tabs.jobReports, [rowValues]);
  }

  if (linkedMachine && report.MachineStatusAfter) {
    await saveMachine(
      activeMeta,
      {
        MachineID: linkedMachine.MachineID,
        CusID: linkedMachine.CusID,
        MachineName: linkedMachine.MachineName,
        Model: linkedMachine.Model,
        SerialNo: linkedMachine.SerialNo,
        Location: linkedMachine.Location,
        PMCycleDays: linkedMachine.PMCycleDays,
        LastPMDate: linkedMachine.LastPMDate,
        NextPMDate: linkedMachine.NextPMDate,
        Status: report.MachineStatusAfter,
        Brand: linkedMachine.Brand,
        PartNo: linkedMachine.PartNo,
        PowerKW: linkedMachine.PowerKW,
        VoltageV: linkedMachine.VoltageV,
        PressureBar: linkedMachine.PressureBar,
        AssignedTech: linkedMachine.AssignedTech,
      },
      linkedMachine.rowNumber
    );
  }

  return activeMeta;
}

