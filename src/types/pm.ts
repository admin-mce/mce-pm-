export type MachineStatus = 'Normal' | 'Attention' | 'Breakdown';
export type CheckItemResult = 'PASS' | 'FIX' | 'NA' | '';
export type OverallPMResult = 'PASS' | 'FIX_REQUIRED' | 'STOP_USE';
export type JobReportType = 'EMERGENCY' | 'JOB';
export type JobContractStatus = 'IN_CONTRACT' | 'OUT_CONTRACT';

export interface Customer {
  rowNumber: number;
  CusID: string;
  CusName: string;
  Address: string;
  Tel: string;
  Tel2: string;
  FAX: string;
}

export interface Machine {
  rowNumber: number;
  MachineID: string;
  CusID: string;
  MachineName: string;
  Model: string;
  SerialNo: string;
  Location: string;
  PMCycleDays: number;
  LastPMDate: string; // YYYY-MM-DD
  NextPMDate: string; // YYYY-MM-DD
  Status: MachineStatus;
  Brand?: string;
  PartNo?: string;
  PowerKW?: string;
  VoltageV?: string;
  PressureBar?: string;
  AssignedTech?: string;
}

export interface ChecklistTemplateItem {
  rowNumber: number;
  TemplateID: string;
  MachineType: string;
  ItemOrder: number;
  Category: string;
  ItemName: string;
  Method: string;
  Criteria: string;
}

export interface PMCheckItemEntry {
  templateId: string;
  order?: number;
  category: string;
  itemName: string;
  result: CheckItemResult;
  selectedChoice?: string;
  measurements?: Record<string, string>;
  measurementSummary?: string;
  note: string;
}

export interface PMLog {
  rowNumber: number;
  LogID: string;
  Timestamp: string;
  PMDate: string;
  MachineID: string;
  CusID: string;
  Technician: string;
  PMType: string;
  OverallResult: OverallPMResult;
  CheckItemsJSON: string;
  MeterReading: string;
  Findings: string;
  ActionTaken: string;
  NextPMDate: string;
  SignatureName: string;
  TechnicianSignature?: string;
  ATTN?: string;
  Term?: string;
  TotalHrs?: string;
  LoadHrs?: string;
}

export interface TechUser {
  rowNumber: number;
  UserID: string;
  users: string;
  Role: string;
  Tel: string;
  Email: string;
  Team: string;
}

export interface UserAccessContext {
  loginEmail: string;
  matchedUser: TechUser | null;
  isAdmin: boolean;
  displayName: string;
  roleLabel: string;
  team: string;
  hasEmailMapping: boolean;
}

export interface JobReport {
  rowNumber: number;
  ReportID: string;
  Timestamp: string;
  ReportType: JobReportType;
  ContractStatus: JobContractStatus;
  NotifyDate: string; // YYYY-MM-DD
  ReceiverName: string;
  CusID: string;
  CustomerName: string;
  ATTN: string;
  Tel: string;
  MachineID: string;
  Brand: string;
  Model: string;
  SerialNo: string;
  PartNo: string;
  VoltageV: string;
  PowerKW: string;
  PressureBar: string;
  TotalHrs: string;
  LoadHrs: string;
  ReportedProblem: string;
  RootCause: string;
  ActionTaken: string;
  Technician: string;
  TechnicianSignature: string;
  SignatureName: string;
  ServiceDate: string; // YYYY-MM-DD
  MachineStatusAfter?: MachineStatus | '';
}

export interface SheetTabNames {
  customers: string;
  machines: string;
  logs: string;
  logItems: string;
  checklists: string;
  users: string;
  jobReports: string;
}

export interface SpreadsheetMeta {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheets: Array<{ sheetId: number; title: string; columnCount?: number }>;
  tabs: SheetTabNames;
}

export interface ConfirmationRequest {
  title: string;
  description: string;
  sheetTabSummary: string;
  details: Array<{ label: string; value: string }>;
  confirmLabel: string;
  variant?: 'primary' | 'danger';
  onConfirm: () => Promise<void>;
}
