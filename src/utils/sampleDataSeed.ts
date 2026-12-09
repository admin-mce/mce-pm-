import { MCE_CHECKLIST_SPECS } from '../data/mceChecklistSchema';
import {
  appendRows,
  deleteSheetRows,
  ensureDualPMStorageStructure,
  ensureJobReportsStructure,
  readTabColumnA,
} from '../services/sheetsApi';
import {
  Customer,
  JobContractStatus,
  JobReport,
  JobReportType,
  Machine,
  MachineStatus,
  OverallPMResult,
  PMCheckItemEntry,
  PMLog,
  SpreadsheetMeta,
  TechUser,
} from '../types/pm';
import { normalizeTeamCode, PM_FIELD_TEAMS } from './access';
import {
  buildLogItemRows,
  buildWideItemCells,
  formatCheckItemsForSheet,
} from './checkItemsFormat';
import { addDaysISO, getTodayISO } from './date';
import { serializeSignature } from './signature';

export const DEMO_ID_REGEX = /^(CUS|MC|PM|EMR|JOB)-DEMO-/i;

export interface SeedDemoResult {
  updatedMeta: SpreadsheetMeta;
  addedCustomers: number;
  addedMachines: number;
  addedLogs: number;
  addedLogItems: number;
  addedJobReports: number;
  skippedExisting: number;
}

export interface ClearDemoResult {
  deletedCustomers: number;
  deletedMachines: number;
  deletedLogs: number;
  deletedLogItems: number;
  deletedJobReports: number;
}

const SAMPLE_TECH_SIG_PATH =
  'M 55 96 Q 112 42 168 88 Q 222 118 286 54 L 348 76';
const SAMPLE_CUST_SIG_PATH =
  'M 64 88 Q 124 52 184 94 Q 248 112 310 62 Q 338 52 362 84';

const DEMO_COMPANIES: Array<{
  name: string;
  address: string;
  tel: string;
  tel2: string;
  fax: string;
  attn: string;
  location: string;
}> = [
  {
    name: 'บริษัท สยามพรีซิชั่น พาร์ทส จำกัด',
    address: '88/12 นิคมอุตสาหกรรมอมตะซิตี้ ชลบุรี 20000',
    tel: '038-451-210',
    tel2: '081-912-3340',
    fax: '038-451-219',
    attn: 'คุณสมพงษ์ ฝ่ายซ่อมบำรุง',
    location: 'อาคาร Utility 1 (Compressor Room A)',
  },
  {
    name: 'บริษัท ไทยฟู้ดส์ แพ็คเกจจิ้ง จำกัด (มหาชน)',
    address: '109 ถ.บางนา-ตราด กม.23 บางเสาธง สมุทรปราการ 10570',
    tel: '02-705-8800',
    tel2: '089-441-5520',
    fax: '02-705-8809',
    attn: 'คุณวิรัช วิศวกรโรงงาน',
    location: 'โรงบรรจุภัณฑ์ B ชั้น 1',
  },
  {
    name: 'บริษัท เอเชีย ออโต้ โมทีฟ จำกัด',
    address: '700/312 นิคมอุตสาหกรรมอีสเทิร์นซีบอร์ด ระยอง 21140',
    tel: '038-954-100',
    tel2: '081-775-2041',
    fax: '038-954-108',
    attn: 'คุณธนกร หัวหน้าแผนกวิศวกรรม',
    location: 'ไลน์ประกอบตัวถัง 2',
  },
  {
    name: 'บริษัท กรุงเทพโพลีเมอร์ แอนด์ รับเบอร์ จำกัด',
    address: '45 ซ.สุขสวัสดิ์ 76 พระประแดง สมุทรปราการ 10130',
    tel: '02-817-4200',
    tel2: '086-331-8910',
    fax: '02-817-4205',
    attn: 'คุณประเสริฐ ช่างอาวุโส',
    location: 'ห้องเครื่องลมฉีดพลาสติก 1',
  },
  {
    name: 'บริษัท บูรพา เมทัล เวิร์คส์ จำกัด',
    address: '214 นิคมอุตสาหกรรมเวลโกรว์ บางปะกง ฉะเชิงเทรา 24180',
    tel: '038-570-611',
    tel2: '084-652-1178',
    fax: '038-570-615',
    attn: 'คุณนพดล ผู้จัดการโรงงาน',
    location: 'โซน CNC & Laser Cut',
  },
  {
    name: 'บริษัท โรจนะ อิเล็กทรอนิกส์ อินดัสทรี จำกัด',
    address: '1/74 สวนอุตสาหกรรมโรจนะ อุทัย พระนครศรีอยุธยา 13210',
    tel: '035-226-440',
    tel2: '089-801-7733',
    fax: '035-226-445',
    attn: 'คุณกิตติชัย Facility Dept.',
    location: 'Cleanroom Utility Chiller Wing',
  },
  {
    name: 'บริษัท มหาชัย ซีฟู้ด โคลด์สตอเรจ จำกัด',
    address: '92/5 ถ.เอกชัย เมืองสมุทรสาคร 74000',
    tel: '034-422-910',
    tel2: '081-889-4120',
    fax: '034-422-915',
    attn: 'คุณสุชาติ ฝ่ายห้องเย็น',
    location: 'ห้องเครื่องอัดอากาศ อาคารแปรรูป',
  },
  {
    name: 'บริษัท นวนคร เบเวอเรจ แคน จำกัด',
    address: '60/19 เขตอุตสาหกรรมนวนคร คลองหลวง ปทุมธานี 12120',
    tel: '02-529-3311',
    tel2: '085-119-6044',
    fax: '02-529-3319',
    attn: 'คุณอภิสิทธิ์ Maintenance Lead',
    location: 'ไลน์ผลิตกระป๋อง Line 3',
  },
  {
    name: 'บริษัท แหลมฉบัง โลจิสติกส์ แอนด์ คอนเทนเนอร์ จำกัด',
    address: '333/8 ถ.สุขุมวิท ศรีราชา ชลบุรี 20230',
    tel: '038-491-720',
    tel2: '081-640-9211',
    fax: '038-491-729',
    attn: 'คุณชัยวัฒน์ ฝ่ายซ่อมบำรุง',
    location: 'โรงซ่อมบำรุงอุปกรณ์ยก',
  },
  {
    name: 'บริษัท อุตสาหกรรมกระดาษไทยตะวันตก จำกัด',
    address: '128 หมู่ 4 ท่าม่วง กาญจนบุรี 71110',
    tel: '034-611-530',
    tel2: '087-166-4800',
    fax: '034-611-539',
    attn: 'คุณอนุชา หัวหน้ากะเครื่องกล',
    location: 'ห้องเครื่องบดเยื่อและอบแห้ง',
  },
  {
    name: 'บริษัท ลาดกระบัง ฟาร์มาซูติคอล แล็บ จำกัด',
    address: '55 นิคมอุตสาหกรรมลาดกระบัง เขตลาดกระบัง กทม. 10520',
    tel: '02-326-1900',
    tel2: '081-405-7721',
    fax: '02-326-1909',
    attn: 'คุณวราภรณ์ QA/Facility',
    location: 'ห้อง Oil-Free Air Supply ชั้น 1',
  },
  {
    name: 'บริษัท สระบุรี เซรามิค แอนด์ ไทล์ จำกัด',
    address: '199 ถ.พหลโยธิน หนองแค สระบุรี 18140',
    tel: '036-371-455',
    tel2: '089-230-1199',
    fax: '036-371-459',
    attn: 'คุณมานพ ฝ่ายซ่อมบำรุงเตาเผา',
    location: 'อาคารปั้นและเคลือบสี',
  },
  {
    name: 'บริษัท บางปู เท็กซ์ไทล์ มิลล์ จำกัด',
    address: '620 นิคมอุตสาหกรรมบางปู เมืองสมุทรปราการ 10280',
    tel: '02-709-3400',
    tel2: '086-788-3302',
    fax: '02-709-3408',
    attn: 'คุณเกรียงไกร ช่างไฟฟ้าเครื่องกล',
    location: 'โรงทอ Air-Jet Loom 2',
  },
  {
    name: 'บริษัท ปิ่นทอง พลาสติก อินเจคชั่น จำกัด',
    address: '789/45 นิคมอุตสาหกรรมปิ่นทอง ศรีราชา ชลบุรี 20230',
    tel: '038-348-112',
    tel2: '081-945-6601',
    fax: '038-348-118',
    attn: 'คุณทวีศักดิ์ ฝ่ายผลิต',
    location: 'โซนเป่าขวด PET',
  },
  {
    name: 'บริษัท มาบตาพุด เคมิคอล โพรเซส จำกัด',
    address: '14 ถ.ไอ-เจ็ด นิคมอุตสาหกรรมมาบตาพุด ระยอง 21150',
    tel: '038-685-220',
    tel2: '081-862-9904',
    fax: '038-685-229',
    attn: 'คุณศิริชัย Plant Reliability',
    location: 'Instrument Air Station 2',
  },
  {
    name: 'บริษัท นครปฐม อะกริ-ฟู้ด จำกัด',
    address: '89 ถ.เพชรเกษม สามพราน นครปฐม 73110',
    tel: '034-312-780',
    tel2: '089-771-2250',
    fax: '034-312-785',
    attn: 'คุณปรีชา หัวหน้าช่าง',
    location: 'โรงบรรจุขวดอัตโนมัติ',
  },
  {
    name: 'บริษัท กบินทร์บุรี กลาส แมนูแฟคเจอริ่ง จำกัด',
    address: '412 เขตอุตสาหกรรมกบินทร์บุรี ปราจีนบุรี 25110',
    tel: '037-204-810',
    tel2: '084-312-9001',
    fax: '037-204-819',
    attn: 'คุณเอกชัย Maintenance Sup.',
    location: 'Compressor House North',
  },
  {
    name: 'บริษัท สินสาคร พริ้นติ้ง แอนด์ บ็อกซ์ จำกัด',
    address: '30/66 นิคมอุตสาหกรรมสินสาคร เมืองสมุทรสาคร 74000',
    tel: '034-452-300',
    tel2: '081-620-5518',
    fax: '034-452-305',
    attn: 'คุณปิยะพงษ์ ฝ่ายอาคาร',
    location: 'ห้องอัดลมเครื่องพิมพ์ Offset',
  },
  {
    name: 'บริษัท พระราม 2 อลูมิเนียม เอ็กซ์ทรูชั่น จำกัด',
    address: '255 ถ.พระราม 2 แสมดำ บางขุนเทียน กทม. 10150',
    tel: '02-415-6700',
    tel2: '085-902-4411',
    fax: '02-415-6709',
    attn: 'คุณสมหมาย หัวหน้าซ่อมบำรุง',
    location: 'โรงรีดอลูมิเนียม B',
  },
  {
    name: 'บริษัท วังน้อย คอฟฟี่ แอนด์ แดรี่ โปรดักส์ จำกัด',
    address: '77 หมู่ 2 วังน้อย พระนครศรีอยุธยา 13170',
    tel: '035-271-940',
    tel2: '081-734-1290',
    fax: '035-271-945',
    attn: 'คุณภัทรพล Engineering',
    location: 'Clean Utility Room',
  },
];

const KAESER_SPECS = [
  { model: 'SK 24', part: 'SK', kw: '15', volt: '400', bar: '8.0', amp: 28 },
  { model: 'ASD 47', part: 'ASD', kw: '25', volt: '400', bar: '8.0', amp: 45 },
  { model: 'ASD 60', part: 'ASD', kw: '30', volt: '400', bar: '8.5', amp: 54 },
  { model: 'BSD 72', part: 'BSD', kw: '37', volt: '400', bar: '8.0', amp: 66 },
  { model: 'BSD 83', part: 'BSD', kw: '45', volt: '400', bar: '7.5', amp: 79 },
  { model: 'CSD 105', part: 'CSD', kw: '55', volt: '400', bar: '8.0', amp: 96 },
  { model: 'CSD 125', part: 'CSD', kw: '75', volt: '400', bar: '8.5', amp: 128 },
  { model: 'DSD 202', part: 'DSD', kw: '110', volt: '400', bar: '8.0', amp: 185 },
  { model: 'SFC 37', part: 'SFC', kw: '37', volt: '400', bar: '8.0', amp: 64 },
  { model: 'SM 15', part: 'SM', kw: '9.0', volt: '400', bar: '7.5', amp: 18 },
];

const OIL_TYPES = ['MOH', 'S-570', 'S-460', 'FG', 'อื่นๆ'];

function pickTechnicianNameForTeam(teamCode: string, users: TechUser[]): string {
  const matched = users.find((u) => {
    const t = normalizeTeamCode(u.Team);
    return t === teamCode && t !== 'MCE' && u.users.trim().length > 0;
  });
  if (matched) return matched.users.trim();
  return `ทีม ${teamCode}`;
}

function buildDemoCheckItems(opts: {
  seedIdx: number;
  baseAmp: number;
  baseBar: number;
  overall: OverallPMResult;
  loadTemp: number;
  idleTemp: number;
  dutyPercent: number;
}): PMCheckItemEntry[] {
  const { seedIdx, baseAmp, baseBar, overall, loadTemp, idleTemp, dutyPercent } = opts;
  const oilType = OIL_TYPES[seedIdx % OIL_TYPES.length];

  // Pick 1–2 realistic defect orders when FIX_REQUIRED or STOP_USE
  const fixOrders = new Set<number>();
  if (overall === 'FIX_REQUIRED') {
    const candidates = [2, 8, 12, 13, 15, 19, 20, 32];
    fixOrders.add(candidates[seedIdx % candidates.length]);
    if (seedIdx % 2 === 0) {
      fixOrders.add(candidates[(seedIdx + 3) % candidates.length]);
    }
  } else if (overall === 'STOP_USE') {
    fixOrders.add(1);
    fixOrders.add(18);
  }

  return MCE_CHECKLIST_SPECS.map((spec) => {
    const isFix = fixOrders.has(spec.order);
    const measurements: Record<string, string> = {};
    let result: PMCheckItemEntry['result'] = spec.hasChoiceButtons ? 'PASS' : '';
    let selectedChoice = spec.hasChoiceButtons ? spec.passLabel ?? 'O.K.' : '';
    let note = '';

    if (isFix) {
      result = 'FIX';
      selectedChoice = spec.altLabel ?? 'แก้ไข';
    }

    switch (spec.order) {
      case 1:
        measurements.loadTemp = String(isFix ? 104 : loadTemp);
        measurements.idleTemp = String(isFix ? 81 : idleTemp);
        measurements.elementOpen = '71';
        if (isFix) note = 'อุณหภูมิสูงกว่าเกณฑ์ ควรล้าง Cooler และตรวจ Thermostatic Valve';
        break;
      case 2:
        if (isFix) {
          measurements.leakValue = '2';
          note = 'พบคราบน้ำมันซึมเล็กน้อยบริเวณข้อต่อ Cooler';
        } else {
          measurements.cleanDetail = 'เป่าทำความสะอาดครีบระบายความร้อนเรียบร้อย';
        }
        break;
      case 8:
        measurements.hrsRemaining = isFix ? '200' : String(1800 + (seedIdx % 4) * 300);
        if (isFix) note = 'สายพานเริ่มแตกลายงา เสนอเปลี่ยนรอบถัดไป';
        break;
      case 9:
        measurements.torque = '45';
        break;
      case 11:
        measurements.openingPressure = (baseBar + 1.5).toFixed(1);
        break;
      case 12:
        measurements.hrs = isFix ? '0' : String(500 + (seedIdx % 4) * 250);
        if (isFix) note = 'แผ่นกรองฝุ่นอุดตัน เปลี่ยนใหม่หน้างานแล้ว';
        break;
      case 13:
        measurements.hrs = isFix ? '150' : String(1200 + (seedIdx % 3) * 400);
        if (isFix) note = 'Diff Pressure กรองอากาศเริ่มสูง ควรเตรียมเปลี่ยนรอบหน้า';
        break;
      case 14:
        measurements.hrs = String(1400 + (seedIdx % 3) * 350);
        break;
      case 15:
        measurements.hrs = isFix ? '300' : String(2400 + (seedIdx % 4) * 500);
        if (isFix) note = 'Oil Separator ใกล้ครบชั่วโมงใช้งาน เสนอราคาเปลี่ยน';
        break;
      case 16:
        measurements.refilledLitres = seedIdx % 4 === 0 ? '1.5' : '0';
        break;
      case 17:
        measurements.hrs = String(1800 + (seedIdx % 5) * 400);
        measurements.oilType = oilType;
        if (oilType === 'อื่นๆ') {
          measurements.oilTypeOther = 'Sigma Fluid S-460 Food Grade';
        }
        break;
      case 18:
        measurements.greaseG = '25';
        if (isFix) note = 'มีเสียงลูกปืนมอเตอร์ด้าน NDE ดังผิดปกติ แนะนำหยุดเครื่องตรวจเช็ก';
        break;
      case 19:
      case 20:
        if (isFix) note = 'พบรอยรั่วซึมเล็กน้อยที่ซีล/ท่อลม เสนอเปลี่ยนชุดซีล';
        break;
      case 22:
        measurements.primaryV = '400';
        measurements.secondaryV = '230';
        measurements.vac = '24';
        measurements.vdc = '24';
        break;
      case 23: {
        const vBase = 398 + (seedIdx % 5);
        measurements.vL1L2 = String(vBase);
        measurements.vL2L3 = String(vBase + 1);
        measurements.vL1L3 = String(vBase - 1);
        break;
      }
      case 24: {
        const l1 = (baseAmp * (0.94 + (seedIdx % 5) * 0.02)).toFixed(1);
        const l2 = (baseAmp * (0.95 + (seedIdx % 4) * 0.02)).toFixed(1);
        const l3 = (baseAmp * (0.93 + (seedIdx % 5) * 0.02)).toFixed(1);
        measurements.rateCurrent = String(baseAmp);
        measurements.aL1Load = l1;
        measurements.aL1Idle = (baseAmp * 0.34).toFixed(1);
        measurements.aL2Load = l2;
        measurements.aL2Idle = (baseAmp * 0.35).toFixed(1);
        measurements.aL3Load = l3;
        measurements.aL3Idle = (baseAmp * 0.33).toFixed(1);
        break;
      }
      case 25:
        measurements.onLoadBar = baseBar.toFixed(1);
        measurements.idleBar = (baseBar + 0.5).toFixed(1);
        break;
      case 26:
        measurements.motorL1 = String(Math.round(baseAmp * 0.96));
        measurements.motorL2 = String(Math.round(baseAmp * 0.97));
        measurements.motorL3 = String(Math.round(baseAmp * 0.95));
        measurements.overloadA = String(Math.round(baseAmp * 1.15));
        break;
      case 27:
        measurements.starDeltaSec = '6';
        measurements.idlingMin = '5';
        break;
      case 29:
        measurements.controllerType =
          seedIdx % 3 === 0 ? 'sigma control - SFC' : 'sigma control';
        measurements.controllerNote = 'Firmware ปกติ';
        break;
      case 31:
        measurements.dutyPercent = String(dutyPercent);
        measurements.motorStart = String(1450 + seedIdx * 28);
        measurements.motorStartPerDay = String(12 + (seedIdx % 9));
        break;
      case 32:
        measurements.messageText = isFix ? 'Warning: Service / Filter DP' : 'No Active Fault';
        if (isFix) note = 'หน้าจอแจ้งเตือน Maintenance / DP สูง';
        break;
      default:
        break;
    }

    return {
      templateId: spec.templateId,
      order: spec.order,
      category: spec.category,
      itemName: spec.itemName,
      result,
      selectedChoice,
      measurements,
      note,
    };
  });
}

/**
 * Generates and appends 100 realistic sample records into Google Sheet:
 *   - 20 Customers (CUS-DEMO-01 .. CUS-DEMO-20)
 *   - 30 Machines  (MC-DEMO-001 .. MC-DEMO-030)
 *   - 35 PM_Logs   (PM-DEMO-001 .. PM-DEMO-035) + 1,120 PM_Log_Items rows
 *   - 15 Job_Reports (EMR-DEMO-.. / JOB-DEMO-..)
 * Total = 100 sample records. NEVER adds or modifies any row in the Users tab.
 */
export async function seedSampleTestData(
  meta: SpreadsheetMeta,
  existingUsers: TechUser[]
): Promise<SeedDemoResult> {
  let activeMeta = await ensureDualPMStorageStructure(meta);
  activeMeta = await ensureJobReportsStructure(activeMeta);

  const today = getTodayISO();

  const [existingCusCol, existingMcCol, existingLogCol, existingItemLogCol, existingJobCol] =
    await Promise.all([
      readTabColumnA(activeMeta.spreadsheetId, activeMeta.tabs.customers),
      readTabColumnA(activeMeta.spreadsheetId, activeMeta.tabs.machines),
      readTabColumnA(activeMeta.spreadsheetId, activeMeta.tabs.logs),
      readTabColumnA(activeMeta.spreadsheetId, activeMeta.tabs.logItems),
      readTabColumnA(activeMeta.spreadsheetId, activeMeta.tabs.jobReports),
    ]);

  const cusIdSet = new Set(existingCusCol.slice(1).filter(Boolean));
  const mcIdSet = new Set(existingMcCol.slice(1).filter(Boolean));
  const logIdSet = new Set(existingLogCol.slice(1).filter(Boolean));
  const itemLogIdSet = new Set(existingItemLogCol.slice(1).filter(Boolean));
  const jobIdSet = new Set(existingJobCol.slice(1).filter(Boolean));

  let skippedExisting = 0;

  // 1) 20 Sample Customers
  const demoCustomers: Customer[] = DEMO_COMPANIES.map((c, idx) => ({
    rowNumber: 0,
    CusID: `CUS-DEMO-${String(idx + 1).padStart(2, '0')}`,
    CusName: c.name,
    Address: c.address,
    Tel: c.tel,
    Tel2: c.tel2,
    FAX: c.fax,
  }));

  const customerRowsToAppend: string[][] = [];
  demoCustomers.forEach((c) => {
    if (cusIdSet.has(c.CusID)) {
      skippedExisting += 1;
    } else {
      cusIdSet.add(c.CusID);
      customerRowsToAppend.push([c.CusID, c.CusName, c.Address, c.Tel, c.Tel2, c.FAX]);
    }
  });

  // 2) 30 Sample Machines spread across 20 customers & 5 field teams
  const demoMachines: Machine[] = [];
  const machineRowsToAppend: string[][] = [];

  for (let i = 0; i < 30; i += 1) {
    const cus = demoCustomers[i % demoCustomers.length];
    const compInfo = DEMO_COMPANIES[i % DEMO_COMPANIES.length];
    const spec = KAESER_SPECS[i % KAESER_SPECS.length];
    const team = PM_FIELD_TEAMS[i % PM_FIELD_TEAMS.length];
    const cycleDays = i % 5 === 0 ? 60 : i % 3 === 0 ? 180 : 90;

    // Distribute NextPMDate realistically:
    // 0..5   -> Overdue (-24 to -4 days)
    // 6..11  -> Due soon (1 to 13 days)
    // 12..16 -> Due 15..28 days
    // 17..29 -> Upcoming 32..85 days
    let nextOffsetDays: number;
    if (i <= 5) nextOffsetDays = -24 + i * 4;
    else if (i <= 11) nextOffsetDays = 1 + (i - 6) * 2;
    else if (i <= 16) nextOffsetDays = 15 + (i - 12) * 3;
    else nextOffsetDays = 32 + (i - 17) * 4;

    const nextPMDate = addDaysISO(today, nextOffsetDays);
    const lastPMDate = addDaysISO(nextPMDate, -cycleDays);

    let status: MachineStatus = 'Normal';
    if (i === 1 || i === 4 || i === 18) status = 'Breakdown';
    else if (i === 0 || i === 2 || i === 7 || i === 13 || i === 22) status = 'Attention';

    const machine: Machine = {
      rowNumber: 0,
      MachineID: `MC-DEMO-${String(i + 1).padStart(3, '0')}`,
      CusID: cus.CusID,
      MachineName: `Screw Air Compressor (${spec.model})${i >= 20 ? ' #2' : ''}`,
      Model: spec.model,
      SerialNo: `${1800 + i * 37}`,
      Location: compInfo.location,
      PMCycleDays: cycleDays,
      LastPMDate: lastPMDate,
      NextPMDate: nextPMDate,
      Status: status,
      Brand: 'KAESER',
      PartNo: spec.part,
      PowerKW: spec.kw,
      VoltageV: spec.volt,
      PressureBar: spec.bar,
      AssignedTech: `ทีม ${team}`,
    };
    demoMachines.push(machine);

    if (mcIdSet.has(machine.MachineID)) {
      skippedExisting += 1;
    } else {
      mcIdSet.add(machine.MachineID);
      machineRowsToAppend.push([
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
        machine.Brand ?? 'KAESER',
        machine.PartNo ?? '',
        machine.PowerKW ?? '',
        machine.VoltageV ?? '',
        machine.PressureBar ?? '',
        machine.AssignedTech ?? '',
      ]);
    }
  }

  // 3) 35 Sample PM Logs (multi-month history + current month + multi-point telemetry)
  // Build a deterministic schedule:
  // - First 6 machines get 3 historical logs each = 18 logs (great for Telemetry charts!)
  // - Remaining 17 logs cover machines 6..22 across last 6 months & current month
  interface LogSeedPlan {
    machineIdx: number;
    dayOffset: number;
    overall: OverallPMResult;
    pmType: string;
    totalHrs: number;
    loadHrs: number;
    loadTemp: number;
    idleTemp: number;
    dutyPercent: number;
  }

  const logPlans: LogSeedPlan[] = [];
  // 18 historical multi-point logs on MC-DEMO-001..006
  const multiPointOffsets = [-165, -85, -12];
  for (let mIdx = 0; mIdx < 6; mIdx += 1) {
    multiPointOffsets.forEach((offset, step) => {
      const isLastPoint = step === multiPointOffsets.length - 1;
      let overall: OverallPMResult = 'PASS';
      if (isLastPoint && (mIdx === 1 || mIdx === 4)) overall = 'STOP_USE';
      else if (isLastPoint && (mIdx === 0 || mIdx === 2)) overall = 'FIX_REQUIRED';
      else if (!isLastPoint && mIdx === 3 && step === 1) overall = 'FIX_REQUIRED';

      logPlans.push({
        machineIdx: mIdx,
        dayOffset: offset - mIdx * 2,
        overall,
        pmType: step === 1 ? 'PM ใหญ่ (เปลี่ยนถ่ายน้ำมัน/ไส้กรอง)' : 'PM ตามรอบปกติ',
        totalHrs: 12400 + mIdx * 1850 + step * 1120,
        loadHrs: 8900 + mIdx * 1300 + step * 840,
        loadTemp: 81 + (mIdx % 4) + step * 2,
        idleTemp: 66 + (mIdx % 3) + step,
        dutyPercent: 64 + ((mIdx * 5 + step * 4) % 22),
      });
    });
  }

  // 17 additional logs across machines 6..22 (including 6 logs in current month!)
  const extraOffsets = [
    -2, -4, -6, -8, -11, -14, // recent / current month window
    -35, -48, -62, -78, -94, -108, -122, -138, -150, -172, -185,
  ];
  for (let k = 0; k < 17; k += 1) {
    const mIdx = 6 + k;
    const overall: OverallPMResult =
      mIdx === 18
        ? 'STOP_USE'
        : mIdx === 7 || mIdx === 13 || mIdx === 22 || k === 9
        ? 'FIX_REQUIRED'
        : 'PASS';

    logPlans.push({
      machineIdx: mIdx,
      dayOffset: extraOffsets[k],
      overall,
      pmType: k % 4 === 0 ? 'PM ใหญ่ (เปลี่ยนถ่ายน้ำมัน/ไส้กรอง)' : 'PM ตามรอบปกติ',
      totalHrs: 9800 + k * 920,
      loadHrs: 6900 + k * 650,
      loadTemp: 79 + (k % 9),
      idleTemp: 64 + (k % 7),
      dutyPercent: 58 + ((k * 7) % 28),
    });
  }

  const cusMap = new Map(demoCustomers.map((c) => [c.CusID, c]));
  const logRowsToAppend: string[][] = [];
  const logItemRowsToAppend: string[][] = [];

  logPlans.forEach((plan, idx) => {
    const logId = `PM-DEMO-${String(idx + 1).padStart(3, '0')}`;
    const machine = demoMachines[plan.machineIdx];
    const customer = cusMap.get(machine.CusID);
    const compInfo = DEMO_COMPANIES[plan.machineIdx % DEMO_COMPANIES.length];
    const spec = KAESER_SPECS[plan.machineIdx % KAESER_SPECS.length];
    const teamCode = normalizeTeamCode(machine.AssignedTech) || 'A';
    const techName = pickTechnicianNameForTeam(teamCode, existingUsers);
    const pmDate = addDaysISO(today, plan.dayOffset);
    const nextPMDate = addDaysISO(pmDate, machine.PMCycleDays);

    const entries = buildDemoCheckItems({
      seedIdx: idx,
      baseAmp: spec.amp,
      baseBar: Number.parseFloat(spec.bar) || 8.0,
      overall: plan.overall,
      loadTemp: plan.loadTemp,
      idleTemp: plan.idleTemp,
      dutyPercent: plan.dutyPercent,
    });

    const checkItemsStr = formatCheckItemsForSheet(entries);
    const wideCells = buildWideItemCells(entries);

    const findings =
      plan.overall === 'STOP_USE'
        ? 'พบความผิดปกติสำคัญ (อุณหภูมิ/เสียงลูกปืนสูงเกินเกณฑ์) แนะนำหยุดเครื่องเพื่อ Overhaul'
        : plan.overall === 'FIX_REQUIRED'
        ? 'พบรายการต้องติดตามแก้ไขตามหมายเหตุด้านบน และเสนอราคาเปลี่ยนอะไหล่รอบถัดไป'
        : 'สภาพเครื่องจักรทำงานปกติ ค่าความดัน กระแสไฟ และอุณหภูมิอยู่ในเกณฑ์มาตรฐาน MCE';

    const actionTaken =
      plan.overall === 'STOP_USE'
        ? 'แจ้งลูกค้าหยุดเดินเครื่องชั่วคราว และออกใบงานเสนอซ่อมด่วน'
        : plan.overall === 'FIX_REQUIRED'
        ? 'ทำความสะอาด Cooler และบันทึกแจ้งฝ่ายขายเสนอราคาอะไหล่'
        : 'ตรวจเช็ก 32 รายการตามมาตรฐาน MCE เป่าทำความสะอาด Cooler และตรวจการรั่วซึมเรียบร้อย';

    const techSig = serializeSignature(techName, [SAMPLE_TECH_SIG_PATH]);
    const custSig = serializeSignature(compInfo.attn, [SAMPLE_CUST_SIG_PATH]);

    const logObj: Omit<PMLog, 'rowNumber'> = {
      LogID: logId,
      Timestamp: `${pmDate}T10:30:00.000Z`,
      PMDate: pmDate,
      MachineID: machine.MachineID,
      CusID: machine.CusID,
      Technician: techName,
      PMType: plan.pmType,
      OverallResult: plan.overall,
      CheckItemsJSON: checkItemsStr,
      MeterReading: String(plan.totalHrs),
      Findings: findings,
      ActionTaken: actionTaken,
      NextPMDate: nextPMDate,
      SignatureName: custSig,
      ATTN: compInfo.attn,
      Term: `${machine.PMCycleDays} วัน`,
      TotalHrs: String(plan.totalHrs),
      LoadHrs: String(plan.loadHrs),
      TechnicianSignature: techSig,
    };

    if (logIdSet.has(logId)) {
      skippedExisting += 1;
    } else {
      logIdSet.add(logId);
      logRowsToAppend.push([
        logObj.LogID,
        logObj.Timestamp,
        logObj.PMDate,
        logObj.MachineID,
        logObj.CusID,
        logObj.Technician,
        logObj.PMType,
        logObj.OverallResult,
        logObj.CheckItemsJSON,
        logObj.MeterReading,
        logObj.Findings,
        logObj.ActionTaken,
        logObj.NextPMDate,
        logObj.SignatureName,
        logObj.ATTN ?? '',
        logObj.Term ?? '',
        logObj.TotalHrs ?? '',
        logObj.LoadHrs ?? '',
        ...wideCells,
        logObj.TechnicianSignature ?? '',
      ]);
    }

    if (!itemLogIdSet.has(logId)) {
      itemLogIdSet.add(logId);
      logItemRowsToAppend.push(...buildLogItemRows(logObj, machine, customer, entries));
    }
  });

  // 4) 15 Sample Job Reports (including 6 this month + 3 follow-up updates!)
  interface JobPlan {
    id: string;
    type: JobReportType;
    contract: JobContractStatus;
    machineIdx: number;
    notifyOffset: number;
    serviceOffset: number;
    problem: string;
    rootCause: string;
    action: string;
    statusAfter: MachineStatus;
  }

  const jobPlans: JobPlan[] = [
    {
      id: 'EMR-DEMO-001',
      type: 'EMERGENCY',
      contract: 'IN_CONTRACT',
      machineIdx: 1,
      notifyOffset: -12,
      serviceOffset: -11,
      problem: 'เครื่อง Trip High Temperature 108°C ระหว่างเดินโหลด',
      rootCause: 'Oil Cooler อุดตันจากฝุ่นในไลน์ผลิต และ Thermostatic Valve ค้าง',
      action: 'เข้าตรวจสอบเบื้องต้น ล้าง Cooler ชั่วคราวและรออะไหล่ Thermostatic Valve Kit',
      statusAfter: 'Attention',
    },
    {
      id: 'EMR-DEMO-002',
      type: 'EMERGENCY',
      contract: 'IN_CONTRACT',
      machineIdx: 4,
      notifyOffset: -9,
      serviceOffset: -9,
      problem: 'มอเตอร์หลัก Overload Trip ขณะสลับ Star-Delta',
      rootCause: 'Magnetic Contactor หน้าสัมผัสไหม้ 1 เฟส และสายไฟขั้ว L2 หลวม',
      action: 'ถอดตรวจเช็กชุด Magnetic Contactor และเสนอเปลี่ยนชุดใหม่ทั้งชุด',
      statusAfter: 'Breakdown',
    },
    {
      id: 'JOB-DEMO-003',
      type: 'JOB',
      contract: 'IN_CONTRACT',
      machineIdx: 0,
      notifyOffset: -7,
      serviceOffset: -6,
      problem: 'ลมรั่วบริเวณท่อข้อต่อ Oil Separator Tank และ Pressure Drop',
      rootCause: 'O-ring หน้าแปลน Minimum Pressure Valve เสื่อมสภาพตามอายุงาน',
      action: 'เปลี่ยนชุด Seal Kit MPV และทดสอบเดินเครื่องเช็กรั่วซึม 30 นาที ปกติ',
      statusAfter: 'Normal',
    },
    {
      id: 'EMR-DEMO-004',
      type: 'EMERGENCY',
      contract: 'OUT_CONTRACT',
      machineIdx: 18,
      notifyOffset: -5,
      serviceOffset: -5,
      problem: 'ลูกปืน Airend มีเสียงดังผิดปกติและเครื่องสั่นแรง',
      rootCause: 'Bearing Airend หมดอายุการใช้งานที่ 28,000 ชั่วโมง',
      action: 'แจ้งหยุดเดินเครื่องทันทีและออกใบเสนอราคายก Airend Overhaul',
      statusAfter: 'Breakdown',
    },
    {
      id: 'EMR-DEMO-005',
      type: 'EMERGENCY',
      contract: 'IN_CONTRACT',
      machineIdx: 1,
      notifyOffset: -3,
      serviceOffset: -3,
      problem: '[ติดตามผลจาก EMR-DEMO-001] เข้าเปลี่ยน Thermostatic Valve Kit ตามนัดหมาย',
      rootCause: 'ติดตามผลหลังเสนอเปลี่ยน Thermostatic Valve',
      action: 'เปลี่ยน Thermostatic Valve Kit + น้ำมัน Sigma Fluid ใหม่ เดินโหลดอุณหภูมิลดเหลือ 82°C ปกติ',
      statusAfter: 'Normal',
    },
    {
      id: 'JOB-DEMO-006',
      type: 'JOB',
      contract: 'OUT_CONTRACT',
      machineIdx: 7,
      notifyOffset: -1,
      serviceOffset: -1,
      problem: 'หน้าจอ Sigma Control แจ้งเตือน Maintenance Drain Valve',
      rootCause: 'Electronic Condensate Drain อุดตันจากตะกอนสนิมในถังพักลม',
      action: 'ล้างทำความสะอาด Eco-Drain ทดสอบระบายน้ำและ Reset Alarm เรียบร้อย',
      statusAfter: 'Normal',
    },
    {
      id: 'EMR-DEMO-007',
      type: 'EMERGENCY',
      contract: 'IN_CONTRACT',
      machineIdx: 4,
      notifyOffset: -1,
      serviceOffset: 0,
      problem: '[ติดตามผลจาก EMR-DEMO-002] เข้าเปลี่ยนชุด Magnetic Contactor และขันย้ำเทอร์มินัล',
      rootCause: 'ติดตามงานซ่อมเปลี่ยน Contactor Star-Delta ตามแผน',
      action: 'เปลี่ยนชุด Contactor ใหม่ ตรวจกระแส 3 เฟสสมดุล ปิดงานเครื่องพร้อมใช้งาน',
      statusAfter: 'Normal',
    },
    {
      id: 'EMR-DEMO-008',
      type: 'EMERGENCY',
      contract: 'IN_CONTRACT',
      machineIdx: 2,
      notifyOffset: -38,
      serviceOffset: -37,
      problem: 'ความดันลมไม่ขึ้น Load/Unload ผิดปกติ',
      rootCause: 'Solenoid Valve คุม Inlet Valve ค้างจากไอน้ำปนเปื้อนใน Control Line',
      action: 'ล้างทำความสะอาด Solenoid Valve และปรับตั้ง Pressure Setting ใหม่',
      statusAfter: 'Normal',
    },
    {
      id: 'JOB-DEMO-009',
      type: 'JOB',
      contract: 'OUT_CONTRACT',
      machineIdx: 13,
      notifyOffset: -52,
      serviceOffset: -50,
      problem: 'มีน้ำมันปนไปกับลมขาออกมากผิดปกติ (Oil Carryover)',
      rootCause: 'Oil Separator Element ทะลุและ Scavenge Line ตัน',
      action: 'เปลี่ยน Oil Separator Element ใหม่ และล้าง Orifice Scavenge Line',
      statusAfter: 'Attention',
    },
    {
      id: 'EMR-DEMO-010',
      type: 'EMERGENCY',
      contract: 'IN_CONTRACT',
      machineIdx: 9,
      notifyOffset: -68,
      serviceOffset: -68,
      problem: 'สายพาน V-Belt ขาดระหว่างเดินเครื่องกะกลางคืน',
      rootCause: 'ความตึงสายพานหย่อนและอายุการใช้งานเกิน 6,000 ชม.',
      action: 'เปลี่ยนชุด V-Belt ใหม่ 4 เส้น ปรับตั้ง Alignment Pulley และ Tension ตามสเปก',
      statusAfter: 'Normal',
    },
    {
      id: 'JOB-DEMO-011',
      type: 'JOB',
      contract: 'IN_CONTRACT',
      machineIdx: 11,
      notifyOffset: -84,
      serviceOffset: -83,
      problem: 'พัดลมระบายความร้อนห้องเครื่องไม่หมุน',
      rootCause: 'Thermal Switch พัดลมตัดและ Capacitor มอเตอร์พัดลมเสื่อม',
      action: 'เปลี่ยน Capacitor มอเตอร์พัดลม และตรวจวัดกระแสทำงานปกติ',
      statusAfter: 'Normal',
    },
    {
      id: 'EMR-DEMO-012',
      type: 'EMERGENCY',
      contract: 'OUT_CONTRACT',
      machineIdx: 18,
      notifyOffset: -2,
      serviceOffset: -2,
      problem: '[ติดตามผลจาก EMR-DEMO-004] เข้าถอด Airend ส่งซ่อม Overhaul ที่ศูนย์บริการ',
      rootCause: 'Bearing Airend สึกหรอตามแผนงาน Overhaul',
      action: 'ถอดยกชุด Airend ออกจากเครื่องเรียบร้อย รอประกอบกลับหลังซ่อมเสร็จ',
      statusAfter: 'Breakdown',
    },
    {
      id: 'JOB-DEMO-013',
      type: 'JOB',
      contract: 'IN_CONTRACT',
      machineIdx: 15,
      notifyOffset: -102,
      serviceOffset: -101,
      problem: 'ตรวจสอบ Pressure Transducer แสดงค่าคลาดเคลื่อน 0.8 bar',
      rootCause: 'ขั้วปลั๊กเซ็นเซอร์มีความชื้นสะสม',
      action: 'ทำความสะอาดหน้าสัมผัส Contact Cleaner และ Calibrate ตรงตามเกจมาตรฐาน',
      statusAfter: 'Normal',
    },
    {
      id: 'EMR-DEMO-014',
      type: 'EMERGENCY',
      contract: 'OUT_CONTRACT',
      machineIdx: 22,
      notifyOffset: -118,
      serviceOffset: -117,
      problem: 'เครื่องหยุดทำงานกะทันหัน หน้าจอขึ้น Fault Power Supply',
      rootCause: 'หม้อแปลงควบคุม Control Transformer ฟิวส์ขาดจากไฟโรงงานตก',
      action: 'เปลี่ยนฟิวส์ควบคุม ตรวจแรงดัน Primary/Secondary 24V ปกติ',
      statusAfter: 'Attention',
    },
    {
      id: 'JOB-DEMO-015',
      type: 'JOB',
      contract: 'IN_CONTRACT',
      machineIdx: 5,
      notifyOffset: -135,
      serviceOffset: -134,
      problem: 'เปลี่ยนถ่ายน้ำมันและชุดกรองครบวาระ 4,000 ชั่วโมง (Preventive Job)',
      rootCause: 'ครบกำหนดเปลี่ยนถ่ายตามชั่วโมงเดินเครื่อง',
      action: 'เปลี่ยน Air Filter, Oil Filter, Separator และน้ำมัน Sigma Fluid S-460 ครบชุด',
      statusAfter: 'Normal',
    },
  ];

  const jobRowsToAppend: string[][] = [];
  jobPlans.forEach((jp, idx) => {
    if (jobIdSet.has(jp.id)) {
      skippedExisting += 1;
      return;
    }
    jobIdSet.add(jp.id);

    const machine = demoMachines[jp.machineIdx];
    const customer = cusMap.get(machine.CusID);
    const compInfo = DEMO_COMPANIES[jp.machineIdx % DEMO_COMPANIES.length];
    const teamCode = normalizeTeamCode(machine.AssignedTech) || 'A';
    const techName = pickTechnicianNameForTeam(teamCode, existingUsers);
    const notifyDate = addDaysISO(today, jp.notifyOffset);
    const serviceDate = addDaysISO(today, jp.serviceOffset);

    const reportObj: Omit<JobReport, 'rowNumber'> = {
      ReportID: jp.id,
      Timestamp: `${serviceDate}T15:00:00.000Z`,
      ReportType: jp.type,
      ContractStatus: jp.contract,
      NotifyDate: notifyDate,
      ReceiverName: 'ฝ่ายบริการลูกค้า MCE',
      CusID: machine.CusID,
      CustomerName: customer?.CusName || compInfo.name,
      ATTN: compInfo.attn,
      Tel: compInfo.tel,
      MachineID: machine.MachineID,
      Brand: machine.Brand || 'KAESER',
      Model: machine.Model,
      SerialNo: machine.SerialNo,
      PartNo: machine.PartNo || '',
      VoltageV: machine.VoltageV || '400',
      PowerKW: machine.PowerKW || '',
      PressureBar: machine.PressureBar || '8.0',
      TotalHrs: String(14200 + idx * 420),
      LoadHrs: String(9950 + idx * 310),
      ReportedProblem: jp.problem,
      RootCause: jp.rootCause,
      ActionTaken: jp.action,
      Technician: techName,
      TechnicianSignature: serializeSignature(techName, [SAMPLE_TECH_SIG_PATH]),
      SignatureName: serializeSignature(compInfo.attn, [SAMPLE_CUST_SIG_PATH]),
      ServiceDate: serviceDate,
      MachineStatusAfter: jp.statusAfter,
    };

    jobRowsToAppend.push([
      reportObj.ReportID,
      reportObj.Timestamp,
      reportObj.ReportType,
      reportObj.ContractStatus,
      reportObj.NotifyDate,
      reportObj.ReceiverName,
      reportObj.CusID,
      reportObj.CustomerName,
      reportObj.ATTN,
      reportObj.Tel,
      reportObj.MachineID,
      reportObj.Brand,
      reportObj.Model,
      reportObj.SerialNo,
      reportObj.PartNo,
      reportObj.VoltageV,
      reportObj.PowerKW,
      reportObj.PressureBar,
      reportObj.TotalHrs,
      reportObj.LoadHrs,
      reportObj.ReportedProblem,
      reportObj.RootCause,
      reportObj.ActionTaken,
      reportObj.Technician,
      reportObj.TechnicianSignature,
      reportObj.SignatureName,
      reportObj.ServiceDate,
      reportObj.MachineStatusAfter ?? '',
    ]);
  });

  // Append all tabs EXCEPT Users (Users tab is strictly untouched!)
  if (customerRowsToAppend.length > 0) {
    await appendRows(activeMeta.spreadsheetId, activeMeta.tabs.customers, customerRowsToAppend);
  }
  if (machineRowsToAppend.length > 0) {
    await appendRows(activeMeta.spreadsheetId, activeMeta.tabs.machines, machineRowsToAppend);
  }
  if (logRowsToAppend.length > 0) {
    await appendRows(activeMeta.spreadsheetId, activeMeta.tabs.logs, logRowsToAppend);
  }
  if (logItemRowsToAppend.length > 0) {
    await appendRows(activeMeta.spreadsheetId, activeMeta.tabs.logItems, logItemRowsToAppend);
  }
  if (jobRowsToAppend.length > 0) {
    await appendRows(activeMeta.spreadsheetId, activeMeta.tabs.jobReports, jobRowsToAppend);
  }

  return {
    updatedMeta: activeMeta,
    addedCustomers: customerRowsToAppend.length,
    addedMachines: machineRowsToAppend.length,
    addedLogs: logRowsToAppend.length,
    addedLogItems: logItemRowsToAppend.length,
    addedJobReports: jobRowsToAppend.length,
    skippedExisting,
  };
}

/**
 * Deletes ONLY rows whose Column A ID starts with CUS-DEMO- / MC-DEMO- / PM-DEMO- / EMR-DEMO- / JOB-DEMO-.
 * Never deletes real user data and NEVER touches the Users tab.
 */
export async function deleteDemoSampleData(meta: SpreadsheetMeta): Promise<ClearDemoResult> {
  const sheetByTitle = new Map(meta.sheets.map((s) => [s.title, s.sheetId]));

  const findDemoRows = async (tabName: string): Promise<number[]> => {
    if (!sheetByTitle.has(tabName)) return [];
    const colA = await readTabColumnA(meta.spreadsheetId, tabName);
    const rowNums: number[] = [];
    colA.forEach((val, idx) => {
      if (idx >= 1 && DEMO_ID_REGEX.test(val)) {
        rowNums.push(idx + 1);
      }
    });
    return rowNums;
  };

  const [cusRows, mcRows, logRows, itemRows, jobRows] = await Promise.all([
    findDemoRows(meta.tabs.customers),
    findDemoRows(meta.tabs.machines),
    findDemoRows(meta.tabs.logs),
    findDemoRows(meta.tabs.logItems),
    findDemoRows(meta.tabs.jobReports),
  ]);

  const deleteForTab = async (tabName: string, rows: number[]) => {
    const sheetId = sheetByTitle.get(tabName);
    if (sheetId === undefined || rows.length === 0) return;
    await deleteSheetRows(meta.spreadsheetId, sheetId, rows);
  };

  await deleteForTab(meta.tabs.jobReports, jobRows);
  await deleteForTab(meta.tabs.logItems, itemRows);
  await deleteForTab(meta.tabs.logs, logRows);
  await deleteForTab(meta.tabs.machines, mcRows);
  await deleteForTab(meta.tabs.customers, cusRows);

  return {
    deletedCustomers: cusRows.length,
    deletedMachines: mcRows.length,
    deletedLogs: logRows.length,
    deletedLogItems: itemRows.length,
    deletedJobReports: jobRows.length,
  };
}
