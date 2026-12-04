import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';
const DEFAULT_SPREADSHEET_ID = '1bbXV2pr2woOwKzlUFLRDzClOGZBBNQ5UHoroq-uMiFE';
const FALLBACK_FIREBASE_PROJECT_ID = 'gen-lang-client-0992428182';

export interface BackendRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

export interface BackendResponse {
  status: (code: number) => BackendResponse;
  setHeader: (name: string, value: string) => void;
  json: (body: unknown) => void;
  send: (body: string) => void;
}

interface ServiceAccountCredentials {
  client_email: string;
  private_key: string;
  private_key_id?: string;
  token_uri?: string;
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  name?: string;
  email_verified: boolean;
}

interface ParsedSheetUser {
  UserID: string;
  users: string;
  Role: string;
  Email: string;
  Team: string;
}

interface CachedAccessControl {
  expiresAt: number;
  tabsById: Map<number, string>;
  users: ParsedSheetUser[];
  hasEmailMapping: boolean;
  usersTabTitle: string;
  customersTabTitle: string;
  checklistsTabTitle: string;
  logItemsTabTitle: string;
  jobReportsTabTitle: string;
}

interface ProxyPayload {
  method?: string;
  spreadsheetId?: string;
  endpoint?: string;
  query?: Array<[string, string]>;
  body?: unknown;
}

function loadFirebaseProjectId(): string {
  const fromEnv = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    ''
  ).trim();
  if (fromEnv) return fromEnv;

  const candidatePaths = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    new URL('../firebase-applet-config.json', import.meta.url),
  ];

  for (const candidate of candidatePaths) {
    try {
      const raw = fs.readFileSync(candidate, 'utf8');
      const parsed = JSON.parse(raw) as { projectId?: string };
      if (parsed.projectId) {
        return parsed.projectId;
      }
    } catch {
      // try next path
    }
  }

  return FALLBACK_FIREBASE_PROJECT_ID;
}

const FIREBASE_PROJECT_ID = loadFirebaseProjectId();

function parseServiceAccountCredentials(): ServiceAccountCredentials | null {
  const rawEnv = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if (!rawEnv) return null;

  let jsonText = rawEnv;
  if (!jsonText.startsWith('{')) {
    try {
      const decoded = Buffer.from(jsonText, 'base64').toString('utf8').trim();
      if (decoded.startsWith('{')) {
        jsonText = decoded;
      }
    } catch {
      // ignore base64 decode failure
    }
  }

  try {
    const parsed = JSON.parse(jsonText) as Partial<ServiceAccountCredentials>;
    if (
      typeof parsed.client_email !== 'string' ||
      !parsed.client_email.includes('@') ||
      typeof parsed.private_key !== 'string' ||
      !parsed.private_key.includes('BEGIN')
    ) {
      console.error('[auth] GOOGLE_SERVICE_ACCOUNT_JSON is missing client_email or private_key.');
      return null;
    }

    return {
      client_email: parsed.client_email.trim(),
      private_key: parsed.private_key.replace(/\\n/g, '\n'),
      private_key_id:
        typeof parsed.private_key_id === 'string' ? parsed.private_key_id : undefined,
      token_uri:
        typeof parsed.token_uri === 'string' && parsed.token_uri
          ? parsed.token_uri
          : DEFAULT_TOKEN_URI,
    };
  } catch (err) {
    console.error(
      '[auth] Failed to parse GOOGLE_SERVICE_ACCOUNT_JSON:',
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

function getServiceAccount(): ServiceAccountCredentials | null {
  return parseServiceAccountCredentials();
}

const ALLOWED_SPREADSHEET_SET: Set<string> | null = (() => {
  const raw = process.env.ALLOWED_SPREADSHEET_IDS?.trim();
  if (!raw) return null;
  const ids = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (ids.length === 0) return null;
  return new Set(ids);
})();

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlDecode(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64');
}

// --- Service Account OAuth2 Token Cache ---
let cachedSaToken: { token: string; expiresAt: number } | null = null;
let pendingSaTokenPromise: Promise<string> | null = null;

async function getServiceAccountAccessToken(sa: ServiceAccountCredentials): Promise<string> {
  const nowMs = Date.now();
  if (cachedSaToken && nowMs < cachedSaToken.expiresAt - 5 * 60 * 1000) {
    return cachedSaToken.token;
  }

  if (pendingSaTokenPromise) {
    return pendingSaTokenPromise;
  }

  pendingSaTokenPromise = (async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const header: Record<string, string> = { alg: 'RS256', typ: 'JWT' };
    if (sa.private_key_id) {
      header.kid = sa.private_key_id;
    }

    const tokenUri = sa.token_uri || DEFAULT_TOKEN_URI;
    const payload = {
      iss: sa.client_email,
      scope: SHEETS_SCOPE,
      aud: tokenUri,
      iat: nowSec,
      exp: nowSec + 3600,
    };

    const signingInput = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(
      JSON.stringify(payload)
    )}`;
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(signingInput);
    signer.end();
    const signature = signer.sign(sa.private_key);
    const assertion = `${signingInput}.${base64UrlEncode(signature)}`;

    const formBody = new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    });

    const tokenRes = await fetch(tokenUri, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formBody.toString(),
    });

    if (!tokenRes.ok) {
      const errText = await tokenRes.text().catch(() => '');
      throw new Error(`Service Account token error (${tokenRes.status}): ${errText}`);
    }

    const tokenJson = (await tokenRes.json()) as { access_token?: string; expires_in?: number };
    if (!tokenJson.access_token) {
      throw new Error('Service Account token response missing access_token');
    }

    const expiresInSec = Number(tokenJson.expires_in) || 3600;
    cachedSaToken = {
      token: tokenJson.access_token,
      expiresAt: Date.now() + expiresInSec * 1000,
    };
    return cachedSaToken.token;
  })();

  try {
    return await pendingSaTokenPromise;
  } finally {
    pendingSaTokenPromise = null;
  }
}

// --- Firebase ID Token Verification Cache ---
let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null;
let pendingCertsPromise: Promise<Record<string, string>> | null = null;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && now < cachedCerts.expiresAt) {
    return cachedCerts.certs;
  }
  if (pendingCertsPromise) {
    return pendingCertsPromise;
  }

  pendingCertsPromise = (async () => {
    const res = await fetch(FIREBASE_CERTS_URL);
    if (!res.ok) {
      throw new Error(`Failed to fetch Firebase public certs (${res.status})`);
    }
    const cacheControl = res.headers.get('cache-control') || '';
    const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
    const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
    const certs = (await res.json()) as Record<string, string>;
    cachedCerts = {
      certs,
      expiresAt: Date.now() + Math.max(60, maxAgeSec) * 1000,
    };
    return certs;
  })();

  try {
    return await pendingCertsPromise;
  } finally {
    pendingCertsPromise = null;
  }
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid Firebase token format');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Invalid Firebase token algorithm');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== FIREBASE_PROJECT_ID) {
    throw new Error('Invalid Firebase token audience');
  }
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
    throw new Error('Invalid Firebase token issuer');
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Invalid Firebase token subject');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 30) {
    throw new Error('Firebase token expired');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Firebase token issued in the future');
  }

  const certs = await getFirebasePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Unknown Firebase signing certificate');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const isValid = verifier.verify(certPem, base64UrlDecode(signatureB64));
  if (!isValid) {
    throw new Error('Invalid Firebase token signature');
  }

  const email = (payload.email || '').trim().toLowerCase();
  if (!email) {
    throw new Error('Firebase account has no email address');
  }

  return {
    uid: payload.sub,
    email,
    name: payload.name,
    email_verified: Boolean(payload.email_verified),
  };
}

function extractBearerToken(headers: Record<string, string | string[] | undefined>): string | null {
  const raw = headers.authorization ?? headers.Authorization;
  const authHeader = Array.isArray(raw) ? raw[0] : raw;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  return token || null;
}

// --- Server-Side Google Sheet RBAC Helper ---
const accessControlCache = new Map<string, CachedAccessControl>();

function isAdminRoleServer(role: string | undefined | null): boolean {
  if (!role) return false;
  const r = role.trim().toLowerCase();
  return (
    r === 'admin' ||
    r.includes('admin') ||
    r.includes('manager') ||
    r.includes('supervisor') ||
    r.includes('ผู้ดูแล') ||
    r.includes('หัวหน้า')
  );
}

function detectTabTitle(titles: string[], candidates: string[], fallback: string): string {
  return (
    titles.find((t) => candidates.some((c) => t.trim().toLowerCase() === c.toLowerCase())) ?? fallback
  );
}

function parseUsersRowsServer(rows: string[][]): ParsedSheetUser[] {
  if (rows.length === 0) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const idxUsers = header.findIndex((h) =>
    ['users', 'user', 'username', 'name', 'technician', 'ช่าง', 'ช่างผู้ตรวจเช็ค'].includes(h)
  );
  const idxUserId = header.findIndex((h) => ['userid', 'id', 'code', 'รหัส'].includes(h));
  const idxRole = header.findIndex((h) => ['role', 'position', 'ตำแหน่ง'].includes(h));
  const idxEmail = header.findIndex((h) => ['email', 'e-mail', 'mail', 'อีเมล'].includes(h));
  const idxTeam = header.findIndex((h) => ['team', 'ทีม', 'group', 'สังกัด', 'หน่วย'].includes(h));

  const nameCol = idxUsers >= 0 ? idxUsers : header.length > 1 ? 1 : 0;
  const idCol = idxUserId >= 0 ? idxUserId : nameCol === 1 ? 0 : -1;
  const emailCol = idxEmail >= 0 ? idxEmail : 4;
  const teamCol = idxTeam >= 0 ? idxTeam : 5;

  return rows
    .slice(1)
    .map((row, idx) => ({
      UserID: idCol >= 0 ? (row[idCol] ?? '').trim() : `U-${idx + 1}`,
      users: (row[nameCol] ?? '').trim(),
      Role: idxRole >= 0 ? (row[idxRole] ?? '').trim() : '',
      Email: (row[emailCol] ?? '').trim().toLowerCase(),
      Team: (row[teamCol] ?? '').trim(),
    }))
    .filter((u) => u.users.length > 0);
}

async function getSpreadsheetAccessControl(
  spreadsheetId: string,
  saToken: string
): Promise<CachedAccessControl> {
  const cached = accessControlCache.get(spreadsheetId);
  if (cached && Date.now() < cached.expiresAt) {
    return cached;
  }

  const metaUrl = `${SHEETS_API_BASE}/${encodeURIComponent(
    spreadsheetId
  )}?fields=sheets.properties(sheetId,title)`;
  const metaRes = await fetch(metaUrl, {
    headers: { Authorization: `Bearer ${saToken}` },
  });

  if (!metaRes.ok) {
    return {
      expiresAt: 0,
      tabsById: new Map(),
      users: [],
      hasEmailMapping: false,
      usersTabTitle: 'Users',
      customersTabTitle: 'Customers',
      checklistsTabTitle: 'Checklist_Templates',
      logItemsTabTitle: 'PM_Log_Items',
      jobReportsTabTitle: 'Job_Reports',
    };
  }

  const metaJson = (await metaRes.json()) as {
    sheets?: Array<{ properties?: { sheetId: number; title: string } }>;
  };
  const sheets = (metaJson.sheets ?? [])
    .map((s) => s.properties)
    .filter((p): p is { sheetId: number; title: string } => Boolean(p));

  const titles = sheets.map((s) => s.title);
  const tabsById = new Map<number, string>(sheets.map((s) => [s.sheetId, s.title]));

  const usersTabTitle = detectTabTitle(
    titles,
    ['Users', 'User', 'Technicians', 'Technician', 'ช่าง', 'รายชื่อช่าง'],
    'Users'
  );
  const customersTabTitle = detectTabTitle(titles, ['Customers', 'Customer', 'ลูกค้า'], 'Customers');
  const checklistsTabTitle = detectTabTitle(
    titles,
    ['Checklist_Templates', 'Checklist', 'Checklists', 'หัวข้อตรวจเช็ก'],
    'Checklist_Templates'
  );
  const logItemsTabTitle = detectTabTitle(
    titles,
    ['PM_Log_Items', 'PM Log Items', 'Log_Items', 'รายละเอียดตรวจPM'],
    'PM_Log_Items'
  );
  const jobReportsTabTitle = detectTabTitle(
    titles,
    ['Job_Reports', 'Job Reports', 'Emergency_Reports', 'JobReports', 'ใบแจ้งซ่อม'],
    'Job_Reports'
  );

  let users: ParsedSheetUser[] = [];
  if (titles.includes(usersTabTitle)) {
    const escapedUsersTab = `'${usersTabTitle.replace(/'/g, "''")}'!A1:F500`;
    const usersRes = await fetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(
        escapedUsersTab
      )}`,
      { headers: { Authorization: `Bearer ${saToken}` } }
    );
    if (usersRes.ok) {
      const usersJson = (await usersRes.json()) as { values?: string[][] };
      users = parseUsersRowsServer(usersJson.values ?? []);
    }
  }

  const entry: CachedAccessControl = {
    expiresAt: Date.now() + 15_000,
    tabsById,
    users,
    hasEmailMapping: users.some((u) => u.Email.length > 0),
    usersTabTitle,
    customersTabTitle,
    checklistsTabTitle,
    logItemsTabTitle,
    jobReportsTabTitle,
  };
  accessControlCache.set(spreadsheetId, entry);
  return entry;
}

function extractTabNameFromRange(rangeStr: string): string {
  const decoded = decodeURIComponent(rangeStr);
  const bangIdx = decoded.indexOf('!');
  const rawTab = bangIdx >= 0 ? decoded.slice(0, bangIdx) : decoded;
  return rawTab.replace(/^'/, '').replace(/'$/, '').replace(/''/g, "'").trim();
}

function isValidSpreadsheetId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{10,128}$/.test(id);
}

const ALLOWED_PROXY_METHODS = new Set(['GET', 'POST', 'PUT']);
const ALLOWED_QUERY_KEYS = new Set(['fields', 'ranges', 'valueInputOption', 'insertDataOption']);

type ValidatedSheetsUrlResult =
  | {
      ok: true;
      method: 'GET' | 'POST' | 'PUT';
      spreadsheetId: string | null;
      endpoint: string;
      targetUrl: string;
    }
  | {
      ok: false;
      status: number;
      message: string;
    };

function buildValidatedSheetsUrl(payload: ProxyPayload): ValidatedSheetsUrlResult {
  const method = (payload.method || 'GET').toUpperCase();
  if (!ALLOWED_PROXY_METHODS.has(method)) {
    return { ok: false, status: 400, message: 'Method ไม่ถูกต้อง' };
  }

  const spreadsheetId = payload.spreadsheetId ? payload.spreadsheetId.trim() : null;
  const endpoint = typeof payload.endpoint === 'string' ? payload.endpoint : '';

  if (
    endpoint.includes('..') ||
    endpoint.includes('?') ||
    endpoint.includes('#') ||
    endpoint.includes('\\')
  ) {
    return { ok: false, status: 400, message: 'รูปแบบ Endpoint ไม่ถูกต้อง' };
  }

  if (!spreadsheetId) {
    if (method !== 'POST' || endpoint !== '') {
      return { ok: false, status: 400, message: 'ไม่พบ Spreadsheet ID ที่ต้องการเชื่อมต่อ' };
    }
    return {
      ok: true,
      method: 'POST',
      spreadsheetId: null,
      endpoint: '',
      targetUrl: SHEETS_API_BASE,
    };
  }

  if (!isValidSpreadsheetId(spreadsheetId)) {
    return {
      ok: false,
      status: 400,
      message:
        'รูปแบบลิงก์หรือ Spreadsheet ID ไม่ถูกต้อง กรุณาวาง URL ของ Google Sheet ให้ครบถ้วน',
    };
  }

  if (ALLOWED_SPREADSHEET_SET && !ALLOWED_SPREADSHEET_SET.has(spreadsheetId)) {
    return {
      ok: false,
      status: 403,
      message: `Spreadsheet ID (${spreadsheetId}) ยังไม่อยู่ในรายการ ALLOWED_SPREADSHEET_IDS ของระบบหลังบ้าน — กรุณาเพิ่ม ID นี้ใน Secrets หรือลบตัวแปร ALLOWED_SPREADSHEET_IDS ออกเพื่ออนุญาตไฟล์อื่นที่แชร์ให้ Service Account`,
    };
  }

  const validEndpoint =
    endpoint === '' ||
    endpoint === ':batchUpdate' ||
    endpoint === '/values:batchGet' ||
    endpoint === '/values:batchUpdate' ||
    /^\/values\/[^/]+(:append|:clear)?$/.test(endpoint);

  if (!validEndpoint) {
    return { ok: false, status: 400, message: 'Endpoint ของ Google Sheets ไม่รองรับ' };
  }

  const search = new URLSearchParams();
  if (Array.isArray(payload.query)) {
    for (const pair of payload.query) {
      if (!Array.isArray(pair) || pair.length !== 2) {
        return { ok: false, status: 400, message: 'พารามิเตอร์ query ไม่ถูกต้อง' };
      }
      const [key, val] = pair;
      if (typeof key !== 'string' || typeof val !== 'string') {
        return { ok: false, status: 400, message: 'พารามิเตอร์ query ไม่ถูกต้อง' };
      }
      if (!ALLOWED_QUERY_KEYS.has(key)) {
        return { ok: false, status: 400, message: `ไม่อนุญาตพารามิเตอร์ ${key}` };
      }
      search.append(key, val);
    }
  }

  const qs = search.toString();
  const base = `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}${endpoint}`;
  return {
    ok: true,
    method: method as 'GET' | 'POST' | 'PUT',
    spreadsheetId,
    endpoint,
    targetUrl: qs ? `${base}?${qs}` : base,
  };
}

async function authorizeUserForSheetsAction(
  user: VerifiedFirebaseUser,
  accessControl: CachedAccessControl,
  method: 'GET' | 'POST' | 'PUT',
  endpoint: string,
  body: unknown
): Promise<{ allowed: boolean; reason?: string }> {
  if (accessControl.hasEmailMapping) {
    const matched = accessControl.users.find((u) => u.Email === user.email);
    if (!matched) {
      return {
        allowed: false,
        reason: `อีเมล ${user.email} ยังไม่ได้รับอนุญาตในแท็บ Users ของฐานข้อมูลนี้ กรุณาติดต่อ Admin เพื่อเพิ่มรายชื่อ`,
      };
    }

    const isAdmin = isAdminRoleServer(matched.Role);
    if (isAdmin) {
      return { allowed: true };
    }

    if (method === 'GET') {
      return { allowed: true };
    }

    if (endpoint.endsWith(':clear')) {
      return {
        allowed: false,
        reason: 'เฉพาะ Admin เท่านั้นที่สามารถล้างหรือเปลี่ยนหัวข้อ Checklist มาตรฐานได้',
      };
    }

    const adminOnlyTabs = new Set(
      [
        accessControl.usersTabTitle.toLowerCase(),
        accessControl.customersTabTitle.toLowerCase(),
        accessControl.checklistsTabTitle.toLowerCase(),
      ].filter(Boolean)
    );

    if (endpoint === ':batchUpdate' && body && typeof body === 'object') {
      const reqList = (body as { requests?: Array<Record<string, unknown>> }).requests;
      if (Array.isArray(reqList)) {
        for (const r of reqList) {
          if (r && typeof r === 'object' && 'addSheet' in r) {
            const addTitle = (
              (r.addSheet as { properties?: { title?: string } })?.properties?.title ?? ''
            ).trim();
            const allowedAutoTabs = new Set([
              accessControl.logItemsTabTitle.toLowerCase(),
              accessControl.jobReportsTabTitle.toLowerCase(),
            ]);
            if (!allowedAutoTabs.has(addTitle.toLowerCase())) {
              return {
                allowed: false,
                reason: 'เฉพาะ Admin เท่านั้นที่สามารถสร้างแท็บใหม่ในฐานข้อมูลได้',
              };
            }
          }
          if (r && typeof r === 'object' && 'deleteDimension' in r) {
            const sheetId = (
              r.deleteDimension as { range?: { sheetId?: number } }
            )?.range?.sheetId;
            const tabTitle = typeof sheetId === 'number' ? accessControl.tabsById.get(sheetId) : '';
            if (!tabTitle || tabTitle.toLowerCase() !== accessControl.logItemsTabTitle.toLowerCase()) {
              return {
                allowed: false,
                reason: 'เฉพาะ Admin เท่านั้นที่สามารถลบแถวข้อมูลในแท็บนี้ได้',
              };
            }
          }
        }
      }
    }

    if (endpoint === '/values:batchUpdate' && body && typeof body === 'object') {
      const dataList = (body as { data?: Array<{ range?: string }> }).data;
      if (Array.isArray(dataList)) {
        for (const entry of dataList) {
          if (entry?.range) {
            const targetTab = extractTabNameFromRange(entry.range).toLowerCase();
            if (adminOnlyTabs.has(targetTab)) {
              return {
                allowed: false,
                reason: 'เฉพาะ Admin เท่านั้นที่สามารถแก้ไขข้อมูลลูกค้า ช่าง หรือ Checklist ได้',
              };
            }
          }
        }
      }
    }

    if (endpoint.startsWith('/values/') && endpoint !== '/values:batchUpdate') {
      const rawRangePart = endpoint.slice('/values/'.length).replace(/:(append|clear)$/, '');
      const targetTab = extractTabNameFromRange(rawRangePart).toLowerCase();
      if (adminOnlyTabs.has(targetTab)) {
        return {
          allowed: false,
          reason: 'เฉพาะ Admin เท่านั้นที่สามารถแก้ไขข้อมูลลูกค้า ช่าง หรือ Checklist ได้',
        };
      }
    }
  }

  return { allowed: true };
}

export function isServiceAccountConfigured(): boolean {
  return Boolean(getServiceAccount());
}

export async function handleSheetsStatusRequest(
  req: BackendRequest,
  res: BackendResponse
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  const sa = getServiceAccount();
  let isAuthed = false;
  const bearer = extractBearerToken(req.headers);
  if (bearer) {
    try {
      await verifyFirebaseIdToken(bearer);
      isAuthed = true;
    } catch {
      isAuthed = false;
    }
  }

  res.status(200).json({
    configured: Boolean(sa),
    mode: sa ? 'service_account' : 'client_oauth',
    serviceAccountEmail: isAuthed && sa ? sa.client_email : null,
    defaultSpreadsheetId: DEFAULT_SPREADSHEET_ID,
  });
}

export async function handleSheetsProxyRequest(
  req: BackendRequest,
  res: BackendResponse
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  if ((req.method || '').toUpperCase() !== 'POST') {
    res.status(405).json({ error: { message: 'Method not allowed' } });
    return;
  }

  const bearer = extractBearerToken(req.headers);
  if (!bearer) {
    res.status(401).json({ error: { message: 'กรุณาเข้าสู่ระบบก่อนใช้งาน' } });
    return;
  }

  let firebaseUser: VerifiedFirebaseUser;
  try {
    firebaseUser = await verifyFirebaseIdToken(bearer);
  } catch (err) {
    res.status(401).json({
      error: {
        message: err instanceof Error ? `ยืนยันตัวตนไม่สำเร็จ: ${err.message}` : 'Session หมดอายุ',
      },
    });
    return;
  }

  const sa = getServiceAccount();
  if (!sa) {
    res.status(503).json({
      error: {
        message:
          'หลังบ้านยังไม่ได้ตั้งค่า GOOGLE_SERVICE_ACCOUNT_JSON กรุณาเพิ่มตัวแปรนี้ใน Environment Variables ของเซิร์ฟเวอร์ก่อนใช้งาน',
      },
    });
    return;
  }

  let payload: ProxyPayload = {};
  if (typeof req.body === 'string') {
    try {
      payload = JSON.parse(req.body) as ProxyPayload;
    } catch {
      res.status(400).json({ error: { message: 'Invalid JSON request body' } });
      return;
    }
  } else if (req.body && typeof req.body === 'object') {
    payload = req.body as ProxyPayload;
  }

  const validated = buildValidatedSheetsUrl(payload);
  if (!validated.ok) {
    res.status(validated.status).json({
      error: { message: validated.message },
    });
    return;
  }

  try {
    const saToken = await getServiceAccountAccessToken(sa);

    if (validated.spreadsheetId) {
      const accessControl = await getSpreadsheetAccessControl(validated.spreadsheetId, saToken);
      const decision = await authorizeUserForSheetsAction(
        firebaseUser,
        accessControl,
        validated.method,
        validated.endpoint,
        payload.body
      );
      if (!decision.allowed) {
        res.status(403).json({ error: { message: decision.reason || 'ไม่มีสิทธิ์ดำเนินการนี้' } });
        return;
      }
    }

    const fetchInit: RequestInit = {
      method: validated.method,
      headers: {
        Authorization: `Bearer ${saToken}`,
        'Content-Type': 'application/json',
      },
    };

    if (validated.method !== 'GET' && payload.body !== undefined) {
      fetchInit.body = JSON.stringify(payload.body);
    }

    const googleRes = await fetch(validated.targetUrl, fetchInit);
    const responseText = await googleRes.text();

    if (
      validated.spreadsheetId &&
      validated.method !== 'GET' &&
      (validated.endpoint === ':batchUpdate' || validated.endpoint.includes('values'))
    ) {
      accessControlCache.delete(validated.spreadsheetId);
    }

    res.status(googleRes.status);
    const contentType = googleRes.headers.get('content-type') || 'application/json';
    res.setHeader('Content-Type', contentType);
    res.send(responseText);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการเชื่อมต่อ Google Sheets';
    res.status(502).json({ error: { message: msg } });
  }
}
