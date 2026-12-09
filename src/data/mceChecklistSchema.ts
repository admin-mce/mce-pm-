import { CheckItemResult } from '../types/pm';

export interface MCEFieldSpec {
  key: string;
  label: string;
  unit?: string;
  placeholder?: string;
  type?: 'text' | 'number' | 'select';
  options?: string[];
  showWhen?: { key: string; equals: string };
  showWhenResult?: CheckItemResult;
}

export interface MCEChecklistSpec {
  order: number;
  templateId: string;
  category: string;
  itemName: string;
  passLabel?: string;
  altLabel?: string;
  hasChoiceButtons: boolean;
  fields: MCEFieldSpec[];
  notePlaceholder?: string;
}

export const MCE_CHECKLIST_SPECS: MCEChecklistSpec[] = [
  {
    order: 1,
    templateId: 'MCE-01',
    category: 'ระบบอัดอากาศและระบายความร้อน (Airend & Cooler)',
    itemName: 'Check airend temperature',
    passLabel: 'O.K.',
    altLabel: 'High Temp',
    hasChoiceButtons: true,
    fields: [
      { key: 'loadTemp', label: 'Load', unit: '°C', type: 'number' },
      { key: 'idleTemp', label: 'Idle', unit: '°C', type: 'number' },
      { key: 'elementOpen', label: 'Working element open', unit: '°C', type: 'number' },
    ],
  },
  {
    order: 2,
    templateId: 'MCE-02',
    category: 'ระบบอัดอากาศและระบายความร้อน (Airend & Cooler)',
    itemName: 'Check air/oil cooler for leak',
    passLabel: 'Clean',
    altLabel: 'Leak',
    hasChoiceButtons: true,
    fields: [
      {
        key: 'cleanDetail',
        label: 'รายละเอียด (Clean)',
        type: 'text',
        showWhenResult: 'PASS',
      },
      {
        key: 'leakValue',
        label: 'ค่าตัวเลข (Leak)',
        type: 'number',
        showWhenResult: 'FIX',
      },
    ],
  },
  {
    order: 3,
    templateId: 'MCE-03',
    category: 'วาล์วและเซ็นเซอร์ (Valves & Sensors)',
    itemName: 'Check control vent valve and solenoid valve',
    passLabel: 'O.K.',
    altLabel: 'Changed',
    hasChoiceButtons: true,
    fields: [],
  },
  {
    order: 4,
    templateId: 'MCE-04',
    category: 'วาล์วและเซ็นเซอร์ (Valves & Sensors)',
    itemName: 'Check sensor air main or pressure transducer',
    passLabel: 'O.K.',
    altLabel: 'Changed',
    hasChoiceButtons: true,
    fields: [],
  },
  {
    order: 5,
    templateId: 'MCE-05',
    category: 'วาล์วและเซ็นเซอร์ (Valves & Sensors)',
    itemName: 'Check inlet valve and seal master',
    passLabel: 'O.K.',
    altLabel: 'Changed',
    hasChoiceButtons: true,
    fields: [],
  },
  {
    order: 6,
    templateId: 'MCE-06',
    category: 'วาล์วและเซ็นเซอร์ (Valves & Sensors)',
    itemName: 'Check minimum pressure check valve',
    passLabel: 'O.K.',
    altLabel: 'Changed',
    hasChoiceButtons: true,
    fields: [],
  },
  {
    order: 7,
    templateId: 'MCE-07',
    category: 'วาล์วและเซ็นเซอร์ (Valves & Sensors)',
    itemName: 'Check diff.pressure and safety pressure switch',
    passLabel: 'O.K.',
    altLabel: 'Abnormal',
    hasChoiceButtons: true,
    fields: [],
  },
  {
    order: 8,
    templateId: 'MCE-08',
    category: 'ระบบส่งกำลังและกลไก (Drive & Mechanical)',
    itemName: 'Check v-belt tension for wear',
    passLabel: 'Tension',
    altLabel: 'Changed',
    hasChoiceButtons: true,
    fields: [{ key: 'hrsRemaining', label: 'ชั่วโมงคงเหลือ', unit: 'hrs.', type: 'number' }],
  },
  {
    order: 9,
    templateId: 'MCE-09',
    category: 'ระบบส่งกำลังและกลไก (Drive & Mechanical)',
    itemName: 'Check coupling for wear',
    passLabel: 'O.K.',
    altLabel: 'Changed',
    hasChoiceButtons: true,
    fields: [{ key: 'torque', label: 'Torque', unit: 'n/m', type: 'number' }],
  },
  {
    order: 10,
    templateId: 'MCE-10',
    category: 'ระบบส่งกำลังและกลไก (Drive & Mechanical)',
    itemName: 'Check airend and motor pulley',
    passLabel: 'Operation',
    altLabel: 'Abnormal',
    hasChoiceButtons: true,
    fields: [],
  },
  {
    order: 11,
    templateId: 'MCE-11',
    category: 'ระบบส่งกำลังและกลไก (Drive & Mechanical)',
    itemName: 'Check safety-valve for opening pressure',
    passLabel: 'O.K.',
    altLabel: 'Abnormal',
    hasChoiceButtons: true,
    fields: [{ key: 'openingPressure', label: 'Opening pressure', unit: 'bar./psi', type: 'number' }],
  },
  {
    order: 12,
    templateId: 'MCE-12',
    category: 'ไส้กรองและน้ำมันหล่อลื่น (Filters & Oil)',
    itemName: 'Check filter mat',
    passLabel: 'Clean',
    altLabel: 'Changed',
    hasChoiceButtons: true,
    fields: [{ key: 'hrs', label: 'ชั่วโมงคงเหลือ', unit: 'hrs.', type: 'number' }],
  },
  {
    order: 13,
    templateId: 'MCE-13',
    category: 'ไส้กรองและน้ำมันหล่อลื่น (Filters & Oil)',
    itemName: 'Check air filter cartridge',
    passLabel: 'O.K.',
    altLabel: 'Changed',
    hasChoiceButtons: true,
    fields: [{ key: 'hrs', label: 'ชั่วโมงคงเหลือ', unit: 'hrs.', type: 'number' }],
  },
  {
    order: 14,
    templateId: 'MCE-14',
    category: 'ไส้กรองและน้ำมันหล่อลื่น (Filters & Oil)',
    itemName: 'Check oil filter cartridge',
    passLabel: 'O.K.',
    altLabel: 'Changed',
    hasChoiceButtons: true,
    fields: [{ key: 'hrs', label: 'ชั่วโมงคงเหลือ', unit: 'hrs.', type: 'number' }],
  },
  {
    order: 15,
    templateId: 'MCE-15',
    category: 'ไส้กรองและน้ำมันหล่อลื่น (Filters & Oil)',
    itemName: 'Check oil separator cartridge',
    passLabel: 'O.K.',
    altLabel: 'Changed',
    hasChoiceButtons: true,
    fields: [{ key: 'hrs', label: 'ชั่วโมงคงเหลือ', unit: 'hrs.', type: 'number' }],
  },
  {
    order: 16,
    templateId: 'MCE-16',
    category: 'ไส้กรองและน้ำมันหล่อลื่น (Filters & Oil)',
    itemName: 'Check level and condition of oil',
    passLabel: 'O.K.',
    altLabel: 'Refilled',
    hasChoiceButtons: true,
    fields: [{ key: 'refilledLitres', label: 'Refilled', unit: 'litres', type: 'number' }],
  },
  {
    order: 17,
    templateId: 'MCE-17',
    category: 'ไส้กรองและน้ำมันหล่อลื่น (Filters & Oil)',
    itemName: 'Carry out oil change',
    passLabel: 'ยังไม่ถึงรอบ',
    altLabel: 'Changed',
    hasChoiceButtons: true,
    fields: [
      { key: 'hrs', label: 'ชั่วโมงคงเหลือ', unit: 'hrs.', type: 'number' },
      {
        key: 'oilType',
        label: 'Type',
        type: 'select',
        options: ['', 'MOH', 'S-570', 'S-460', 'FG', 'อื่นๆ'],
      },
      {
        key: 'oilTypeOther',
        label: 'ระบุ Type อื่นๆ',
        type: 'text',
        showWhen: { key: 'oilType', equals: 'อื่นๆ' },
      },
    ],
  },
  {
    order: 18,
    templateId: 'MCE-18',
    category: 'ไส้กรองและน้ำมันหล่อลื่น (Filters & Oil)',
    itemName: 'Check bearing noise airend and motor',
    passLabel: 'O.K.',
    altLabel: 'Abnormal',
    hasChoiceButtons: true,
    fields: [{ key: 'greaseG', label: 'Grease drive motor', unit: 'g.', type: 'number', placeholder: '' }],
  },
  {
    order: 19,
    templateId: 'MCE-19',
    category: 'การรั่วซึมและจุดเชื่อมต่อ (Seals & Piping)',
    itemName: 'Check mechanical seal for leak',
    passLabel: 'O.K.',
    altLabel: 'Leak',
    hasChoiceButtons: true,
    fields: [],
  },
  {
    order: 20,
    templateId: 'MCE-20',
    category: 'การรั่วซึมและจุดเชื่อมต่อ (Seals & Piping)',
    itemName: 'Check pipe and hose connection for leak',
    passLabel: 'O.K.',
    altLabel: 'Leak',
    hasChoiceButtons: true,
    fields: [],
  },
  {
    order: 21,
    templateId: 'MCE-21',
    category: 'ระบบไฟฟ้าและการตั้งค่า (Electrical & Settings)',
    itemName: 'Check terminal strip and magnetic contactor',
    passLabel: 'O.K.',
    altLabel: 'Changed',
    hasChoiceButtons: true,
    fields: [],
  },
  {
    order: 22,
    templateId: 'MCE-22',
    category: 'ระบบไฟฟ้าและการตั้งค่า (Electrical & Settings)',
    itemName: 'Check control transformer and power supply',
    passLabel: 'O.K.',
    altLabel: 'Abnormal',
    hasChoiceButtons: false,
    fields: [
      { key: 'primaryV', label: 'Primary', unit: 'V.', type: 'number' },
      { key: 'secondaryV', label: 'Secondary', unit: 'V.', type: 'number' },
      { key: 'vac', label: 'VAC', type: 'number' },
      { key: 'vdc', label: 'VDC', type: 'number' },
    ],
  },
  {
    order: 23,
    templateId: 'MCE-23',
    category: 'ระบบไฟฟ้าและการตั้งค่า (Electrical & Settings)',
    itemName: 'Check current and voltage of air compressor',
    passLabel: 'O.K.',
    altLabel: 'Abnormal',
    hasChoiceButtons: false,
    fields: [
      { key: 'vL1L2', label: 'L1-L2', unit: 'V.', type: 'number' },
      { key: 'vL2L3', label: 'L2-L3', unit: 'V.', type: 'number' },
      { key: 'vL1L3', label: 'L1-L3', unit: 'V.', type: 'number' },
    ],
  },
  {
    order: 24,
    templateId: 'MCE-24',
    category: 'ระบบไฟฟ้าและการตั้งค่า (Electrical & Settings)',
    itemName: 'Rate current (On-load and idle)',
    passLabel: 'O.K.',
    altLabel: 'Abnormal',
    hasChoiceButtons: false,
    fields: [
      { key: 'rateCurrent', label: 'Rate current', unit: 'A.', type: 'number' },
      { key: 'aL1Load', label: 'L1 On-load', unit: 'A.', type: 'number' },
      { key: 'aL1Idle', label: 'L1 Idle', unit: 'A.', type: 'number' },
      { key: 'aL2Load', label: 'L2 On-load', unit: 'A.', type: 'number' },
      { key: 'aL2Idle', label: 'L2 Idle', unit: 'A.', type: 'number' },
      { key: 'aL3Load', label: 'L3 On-load', unit: 'A.', type: 'number' },
      { key: 'aL3Idle', label: 'L3 Idle', unit: 'A.', type: 'number' },
    ],
  },
  {
    order: 25,
    templateId: 'MCE-25',
    category: 'ระบบไฟฟ้าและการตั้งค่า (Electrical & Settings)',
    itemName: 'Check pressure setting',
    passLabel: 'O.K.',
    altLabel: 'Adjusted',
    hasChoiceButtons: false,
    fields: [
      { key: 'onLoadBar', label: 'On-load', unit: 'bar./psi', type: 'number' },
      { key: 'idleBar', label: 'Idle', unit: 'bar./psi', type: 'number' },
    ],
  },
  {
    order: 26,
    templateId: 'MCE-26',
    category: 'ระบบไฟฟ้าและการตั้งค่า (Electrical & Settings)',
    itemName: 'Check setting overload protection trigger',
    passLabel: 'O.K.',
    altLabel: 'Adjusted',
    hasChoiceButtons: false,
    fields: [
      { key: 'motorL1', label: 'Motor L1', unit: 'A.', type: 'number' },
      { key: 'motorL2', label: 'Motor L2', unit: 'A.', type: 'number' },
      { key: 'motorL3', label: 'Motor L3', unit: 'A.', type: 'number' },
      { key: 'overloadA', label: 'Overload', unit: 'A.', type: 'number' },
    ],
  },
  {
    order: 27,
    templateId: 'MCE-27',
    category: 'ระบบไฟฟ้าและการตั้งค่า (Electrical & Settings)',
    itemName: 'Check setting star-delta time relay/idling time relay',
    passLabel: 'O.K.',
    altLabel: 'Adjusted',
    hasChoiceButtons: false,
    fields: [
      { key: 'starDeltaSec', label: 'Setting', unit: 'sec.', type: 'number' },
      { key: 'idlingMin', label: 'Idling', unit: 'min.', type: 'number' },
    ],
  },
  {
    order: 28,
    templateId: 'MCE-28',
    category: 'ระบบไฟฟ้าและการตั้งค่า (Electrical & Settings)',
    itemName: 'Check function of star-delta time relay',
    passLabel: 'O.K.',
    altLabel: 'Fault',
    hasChoiceButtons: true,
    fields: [],
  },
  {
    order: 29,
    templateId: 'MCE-29',
    category: 'การทดสอบระบบควบคุมและความปลอดภัย (Control & Duty Cycle)',
    itemName: 'Simulate control',
    passLabel: 'Function O.K.',
    altLabel: 'Fault',
    hasChoiceButtons: true,
    fields: [
      {
        key: 'controllerType',
        label: 'Control Type',
        type: 'select',
        options: ['sigma control', 'kaeser control', 'sigma control - SFC'],
      },
      { key: 'controllerNote', label: 'รุ่น / เวอร์ชัน' },
    ],
  },
  {
    order: 30,
    templateId: 'MCE-30',
    category: 'การทดสอบระบบควบคุมและความปลอดภัย (Control & Duty Cycle)',
    itemName: 'Simulate emergency stop function',
    passLabel: 'Function O.K.',
    altLabel: 'Fault',
    hasChoiceButtons: true,
    fields: [],
  },
  {
    order: 31,
    templateId: 'MCE-31',
    category: 'การทดสอบระบบควบคุมและความปลอดภัย (Control & Duty Cycle)',
    itemName: 'Check Duty cycle',
    passLabel: 'O.K.',
    altLabel: 'Check',
    hasChoiceButtons: true,
    fields: [
      { key: 'dutyPercent', label: 'Duty cycle', unit: '%', type: 'number' },
      { key: 'motorStart', label: 'Motor start', unit: 'Times', type: 'number' },
      { key: 'motorStartPerDay', label: 'Motor start / Day', unit: 'Times', type: 'number' },
    ],
  },
  {
    order: 32,
    templateId: 'MCE-32',
    category: 'การทดสอบระบบควบคุมและความปลอดภัย (Control & Duty Cycle)',
    itemName: 'Message show',
    passLabel: 'No Error',
    altLabel: 'Has Message',
    hasChoiceButtons: true,
    fields: [{ key: 'messageText', label: 'ข้อความที่แสดงบนหน้าจอ' }],
  },
];

export const MCE_SPEC_BY_ORDER = new Map<number, MCEChecklistSpec>(
  MCE_CHECKLIST_SPECS.map((s) => [s.order, s])
);

export const MCE_SPEC_BY_ID = new Map<string, MCEChecklistSpec>(
  MCE_CHECKLIST_SPECS.map((s) => [s.templateId, s])
);

export function buildMCEChecklistSeedRows(): string[][] {
  return MCE_CHECKLIST_SPECS.map((s) => [
    s.templateId,
    'Kaeser Air Compressor',
    String(s.order),
    s.category,
    s.itemName,
    s.fields.map((f) => f.label).join(', ') || 'Visual / Functional Check',
    [s.passLabel, s.altLabel].filter(Boolean).join(' / '),
  ]);
}
