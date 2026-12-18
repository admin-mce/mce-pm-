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
  buildWideItemCells,
  formatCheckItemsForSheet,
} from './checkItemsFormat';
import { addDaysISO, getTodayISO } from './date';
import { serializeSignature } from './signature';

export const DEMO_ID_REGEX = /^(CUS|MC|PM|EMR|JOB)-DEMO-/i;

export const DEMO_SEED_SUMMARY = {
  customers: 50,
  machines: 90,
  logs: 115,
  jobReports: 45,
  total: 300,
} as const;

export interface SeedDemoResult {
  updatedMeta: SpreadsheetMeta;
  addedCustomers: number;
  addedMachines: number;
  addedLogs: number;
  addedJobReports: number;
  skippedExisting: number;
}

export interface ClearDemoResult {
  deletedCustomers: number;
  deletedMachines: number;
  deletedLogs: number;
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
  {
    name: 'บริษัท อมตะซิตี้ ระยอง ฟู้ดแปรรูป จำกัด',
    address: '7/188 นิคมอุตสาหกรรมอมตะซิตี้ ปลวกแดง ระยอง 21140',
    tel: '038-956-410',
    tel2: '081-522-4190',
    fax: '038-956-415',
    attn: 'คุณธวัชชัย ฝ่ายวิศวกรรม',
    location: 'Compressor Room Building 2',
  },
  {
    name: 'บริษัท บางกะดี เซมิคอนดักเตอร์ จำกัด',
    address: '139 สวนอุตสาหกรรมบางกะดี เมืองปทุมธานี 12000',
    tel: '02-501-2400',
    tel2: '089-612-8834',
    fax: '02-501-2409',
    attn: 'คุณนฤมล Facility Manager',
    location: 'CDA Utility Station 1',
  },
  {
    name: 'บริษัท เกตเวย์ เมทัล คาสติ้ง จำกัด',
    address: '288 หมู่ 7 นิคมอุตสาหกรรมเกตเวย์ซิตี้ แปลงยาว ฉะเชิงเทรา 24190',
    tel: '038-575-310',
    tel2: '081-834-7712',
    fax: '038-575-319',
    attn: 'คุณสมชาย หัวหน้าซ่อมบำรุง',
    location: 'Foundry Air Supply Zone',
  },
  {
    name: 'บริษัท สหพัฒน์ คอนซูเมอร์ แพ็ค จำกัด',
    address: '600/21 สวนอุตสาหกรรมเครือสหพัฒน์ ศรีราชา ชลบุรี 20230',
    tel: '038-480-920',
    tel2: '086-410-5590',
    fax: '038-480-928',
    attn: 'คุณกิตติพงษ์ Maintenance Lead',
    location: 'Packaging Line Air Room',
  },
  {
    name: 'บริษัท เหมราช ลาสติก โมลดิ้ง จำกัด',
    address: '500/44 นิคมอุตสาหกรรมอีสเทิร์นซีบอร์ด ระยอง 21140',
    tel: '038-950-180',
    tel2: '081-944-6210',
    fax: '038-950-188',
    attn: 'คุณไพโรจน์ ฝ่ายเครื่องกล',
    location: 'Injection Hall B',
  },
  {
    name: 'บริษัท ไฮเทค ออโต้ พาร์ทส อยุธยา จำกัด',
    address: '118 หมู่ 1 นิคมอุตสาหกรรมบ้านหว้า (ไฮเทค) บางปะอิน พระนครศรีอยุธยา 13160',
    tel: '035-350-720',
    tel2: '089-712-3044',
    fax: '035-350-729',
    attn: 'คุณวีระยุทธ Utility Dept.',
    location: 'Stamping Press Air Station',
  },
  {
    name: 'บริษัท บางปะอิน เปเปอร์ แอนด์ บอร์ด จำกัด',
    address: '95 นิคมอุตสาหกรรมบางปะอิน บางปะอิน พระนครศรีอยุธยา 13160',
    tel: '035-221-860',
    tel2: '081-603-9921',
    fax: '035-221-869',
    attn: 'คุณสุรชัย วิศวกรอาวุโส',
    location: 'Corrugator Line 1 Utility',
  },
  {
    name: 'บริษัท นิคมพัฒนา สตีล ฟอร์จจิ้ง จำกัด',
    address: '188 ซ.สาย 13 นิคมพัฒนา ระยอง 21180',
    tel: '038-636-410',
    tel2: '084-750-1122',
    fax: '038-636-415',
    attn: 'คุณอดิศักดิ์ ฝ่ายซ่อมบำรุง',
    location: 'Heat Treatment Utility',
  },
  {
    name: 'บริษัท ท่าพระ เมดิคอล ซัพพลาย จำกัด',
    address: '312 ถ.เพชรเกษม ภาษีเจริญ กรุงเทพฯ 10160',
    tel: '02-467-5100',
    tel2: '081-790-3345',
    fax: '02-467-5108',
    attn: 'คุณศิริวรรณ QA/Engineering',
    location: 'Sterile Room Oil-Free Bay',
  },
  {
    name: 'บริษัท รังสิต เคมิคอล ฟอร์มูเลชั่น จำกัด',
    address: '82/15 ถ.พหลโยธิน คลองหนึ่ง คลองหลวง ปทุมธานี 12120',
    tel: '02-516-4300',
    tel2: '089-204-8811',
    fax: '02-516-4305',
    attn: 'คุณชลิต Plant Engineer',
    location: 'Mixing Tank Instrument Air',
  },
  {
    name: 'บริษัท อ้อมน้อย การทอ แอนด์ ย้อมสี จำกัด',
    address: '174 ถ.เพชรเกษม อ้อมน้อย กระทุ่มแบน สมุทรสาคร 74130',
    tel: '02-810-3700',
    tel2: '081-563-7740',
    fax: '02-810-3709',
    attn: 'คุณมงคล หัวหน้าช่างโรงงาน',
    location: 'Dyeing House Air Station',
  },
  {
    name: 'บริษัท แก่งคอย ปูนขาว แอนด์ มินเนอรัล จำกัด',
    address: '240 หมู่ 5 ทับกวาง แก่งคอย สระบุรี 18260',
    tel: '036-244-590',
    tel2: '085-441-9020',
    fax: '036-244-598',
    attn: 'คุณประสิทธิ์ ฝ่ายเหมืองและโรงโม่',
    location: 'Bag Filter Pulse Jet Room',
  },
  {
    name: 'บริษัท บ้านบึง ฟาร์ม แอนด์ ฟู้ด อินดัสทรี จำกัด',
    address: '99/8 หมู่ 3 หนองซ้ำซาก บ้านบึง ชลบุรี 20170',
    tel: '038-443-280',
    tel2: '081-811-6642',
    fax: '038-443-285',
    attn: 'คุณจารุวัฒน์ Maintenance',
    location: 'Cold Chain & Packing Hall',
  },
  {
    name: 'บริษัท พานทอง ไฮดรอลิก ซิสเต็มส์ จำกัด',
    address: '700/612 นิคมอุตสาหกรรมอมตะนคร พานทอง ชลบุรี 20160',
    tel: '038-468-710',
    tel2: '089-675-2109',
    fax: '038-468-719',
    attn: 'คุณวรวุฒิ หัวหน้าแผนกซ่อมบำรุง',
    location: 'CNC Machining Wing 3',
  },
  {
    name: 'บริษัท ปลวกแดง โซลาร์ กลาส จำกัด',
    address: '300/12 นิคมอุตสาหกรรมสยามอีสเทิร์น ปลวกแดง ระยอง 21140',
    tel: '038-650-940',
    tel2: '081-927-4450',
    fax: '038-650-949',
    attn: 'คุณปฐมพงศ์ Facility Lead',
    location: 'Tempering Furnace Air Bay',
  },
  {
    name: 'บริษัท สมุทรปราการ แคนนิ่ง แอนด์ ซีฟู้ด จำกัด',
    address: '518 ถ.สุขุมวิท ท้ายบ้าน เมืองสมุทรปราการ 10280',
    tel: '02-387-1600',
    tel2: '086-901-3377',
    fax: '02-387-1608',
    attn: 'คุณบัญชา ฝ่ายผลิตและวิศวกรรม',
    location: 'Retort Sterilizer Station',
  },
  {
    name: 'บริษัท บางพลี ไซแอนติฟิก แวร์ จำกัด',
    address: '104/20 นิคมอุตสาหกรรมบางพลี บางเสาธง สมุทรปราการ 10570',
    tel: '02-315-4800',
    tel2: '081-449-8210',
    fax: '02-315-4809',
    attn: 'คุณศุภกิจ ฝ่ายอาคารสถานที่',
    location: 'Cleanroom Airlock Supply',
  },
  {
    name: 'บริษัท โคราช แอโกร โพรเซสซิ่ง จำกัด',
    address: '355 หมู่ 6 เขตอุตสาหกรรมสุรนารี เมืองนครราชสีมา 30000',
    tel: '044-212-650',
    tel2: '089-845-1200',
    fax: '044-212-655',
    attn: 'คุณธีรยุทธ Maintenance Sup.',
    location: 'Silo Pneumatic Conveying Room',
  },
  {
    name: 'บริษัท เชียงใหม่ เบฟเวอเรจ แพ็ค จำกัด',
    address: '168 นิคมอุตสาหกรรมภาคเหนือ บ้านกลาง เมืองลำพูน 51000',
    tel: '053-581-420',
    tel2: '081-882-5310',
    fax: '053-581-429',
    attn: 'คุณณัฐพล Utility Engineer',
    location: 'PET Blow Molding Station',
  },
  {
    name: 'บริษัท หาดใหญ่ รับเบอร์ ลาเท็กซ์ จำกัด',
    address: '215 ถ.กาญจนวนิช พะตง หาดใหญ่ สงขลา 90230',
    tel: '074-291-730',
    tel2: '081-959-4402',
    fax: '074-291-738',
    attn: 'คุณสุริยา หัวหน้าช่างซ่อมบำรุง',
    location: 'Centrifuge Air Compressor Room',
  },
  {
    name: 'บริษัท ศรีมหาโพธิ พัลพ์ แอนด์ เพเพอร์ จำกัด',
    address: '89 หมู่ 2 ท่าตูม ศรีมหาโพธิ ปราจีนบุรี 25140',
    tel: '037-208-510',
    tel2: '084-621-7789',
    fax: '037-208-519',
    attn: 'คุณไกรสร Power & Air Plant',
    location: 'Paper Machine #4 Air Room',
  },
  {
    name: 'บริษัท แปดริ้ว แบตเตอรี่ แมนูแฟคเจอริ่ง จำกัด',
    address: '410 หมู่ 9 นิคมอุตสาหกรรมทีเอฟดี บางปะกง ฉะเชิงเทรา 24130',
    tel: '038-514-820',
    tel2: '081-762-9034',
    fax: '038-514-828',
    attn: 'คุณสุพจน์ ฝ่ายซ่อมบำรุง',
    location: 'Assembly Line Air Header',
  },
  {
    name: 'บริษัท บ้านโป่ง ชูการ์ แอนด์ ไบโอเอ็นเนอร์ยี จำกัด',
    address: '150 หมู่ 4 หนองอ้อ บ้านโป่ง ราชบุรี 70110',
    tel: '032-221-940',
    tel2: '089-915-6700',
    fax: '032-221-949',
    attn: 'คุณคมสันต์ วิศวกรซ่อมบำรุง',
    location: 'Boiler Instrument Air Room',
  },
  {
    name: 'บริษัท อู่ตะเภา แอโรสเปซ คอมโพสิต จำกัด',
    address: '9/12 หมู่ 3 พลา บ้านฉาง ระยอง 21130',
    tel: '038-603-450',
    tel2: '081-809-1125',
    fax: '038-603-458',
    attn: 'คุณพชร Facility Supervisor',
    location: 'Autoclave Air Supply Bay',
  },
  {
    name: 'บริษัท พัฒนานิคม แดรี่ ฟาร์ม โปรดักส์ จำกัด',
    address: '277 หมู่ 8 ดีลัง พัฒนานิคม ลพบุรี 15140',
    tel: '036-491-330',
    tel2: '086-345-8901',
    fax: '036-491-339',
    attn: 'คุณวันชัย ฝ่ายวิศวกรรมอาหาร',
    location: 'UHT Filling Machine Air Bay',
  },
  {
    name: 'บริษัท มีนบุรี เอ็นจิเนียริ่ง แอนด์ ทูลส์ จำกัด',
    address: '68 ถ.สุวินทวงศ์ แสนแสบ มีนบุรี กรุงเทพฯ 10510',
    tel: '02-543-8200',
    tel2: '081-634-5521',
    fax: '02-543-8209',
    attn: 'คุณอำนาจ ช่างอาวุโส',
    location: 'Laser & Powder Coating Line',
  },
  {
    name: 'บริษัท สามโคก เซรามิก เวอร์คส์ จำกัด',
    address: '133 หมู่ 3 เชียงรากน้อย สามโคก ปทุมธานี 12160',
    tel: '02-593-4100',
    tel2: '089-412-7760',
    fax: '02-593-4108',
    attn: 'คุณสมคิด ฝ่ายซ่อมบำรุง',
    location: 'Kiln & Spray Booth Utility',
  },
  {
    name: 'บริษัท มาบข่า โพลีเอทิลีน ไพพ์ จำกัด',
    address: '45/18 ถ.สาย 3191 มาบข่า นิคมพัฒนา ระยอง 21180',
    tel: '038-892-610',
    tel2: '081-940-8832',
    fax: '038-892-619',
    attn: 'คุณยุทธนา Production Eng.',
    location: 'Extrusion Cooling Air Room',
  },
  {
    name: 'บริษัท บางปะกง มารีน ชิปยาร์ด จำกัด',
    address: '888 หมู่ 1 ท่าข้าม บางปะกง ฉะเชิงเทรา 24130',
    tel: '038-531-900',
    tel2: '084-880-2241',
    fax: '038-531-909',
    attn: 'คุณบัญชา ฝ่ายเครื่องจักรกลหนัก',
    location: 'Sandblasting & Paint Air Yard',
  },
  {
    name: 'บริษัท อีสเทิร์น ซีบอร์ด เคมิเทค จำกัด',
    address: '300/88 นิคมอุตสาหกรรมอีสเทิร์นซีบอร์ด ปลวกแดง ระยอง 21140',
    tel: '038-958-700',
    tel2: '081-744-9201',
    fax: '038-958-709',
    attn: 'คุณชาญชัย ฝ่ายซ่อมบำรุง',
    location: 'Process Air Compressor Bay 1',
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
        measurements.hrsRemaining = isFix
          ? '8000'
          : seedIdx % 11 === 0
          ? '0'
          : String(1100 + (seedIdx % 4) * 350);
        if (isFix) note = 'เปลี่ยนสายพาน V-Belt ใหม่ครบชุดตามรอบ (รีเซ็ตชั่วโมงมาตรฐาน 8,000 ชม.)';
        break;
      case 9:
        measurements.torque = '45';
        break;
      case 11:
        measurements.openingPressure = (baseBar + 1.5).toFixed(1);
        break;
      case 12:
        measurements.hrs = isFix ? '8000' : String(500 + (seedIdx % 4) * 250);
        if (isFix) note = 'แผ่นกรองฝุ่นอุดตัน เปลี่ยนใหม่หน้างานแล้ว (เริ่มนับใหม่ 8,000 ชม.)';
        break;
      case 13:
        measurements.hrs = isFix
          ? '3000'
          : seedIdx % 9 === 0
          ? '0'
          : String(900 + (seedIdx % 3) * 400);
        if (isFix) note = 'เปลี่ยนไส้กรองอากาศ (Air Filter) ใหม่แล้ว (เริ่มนับใหม่ 3,000 ชม.)';
        break;
      case 14:
        measurements.hrs = isFix
          ? /S-?570/i.test(oilType)
            ? '5000'
            : '3000'
          : String(1200 + (seedIdx % 3) * 350);
        break;
      case 15:
        measurements.hrs = isFix
          ? /S-?570/i.test(oilType)
            ? '5000'
            : '6000'
          : seedIdx % 13 === 0
          ? '0'
          : String(1400 + (seedIdx % 4) * 500);
        if (isFix) {
          note = `เปลี่ยน Oil Separator ใหม่แล้ว (เริ่มนับใหม่ ${
            /S-?570/i.test(oilType) ? '5,000' : '6,000'
          } ชม.)`;
        }
        break;
      case 16:
        measurements.refilledLitres = seedIdx % 4 === 0 ? '1.5' : '0';
        break;
      case 17:
        measurements.hrs = isFix
          ? /S-?570/i.test(oilType)
            ? '5000'
            : '3000'
          : String(1300 + (seedIdx % 5) * 400);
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
 * Generates and appends 300 realistic sample records into Google Sheet:
 *   - 50 Customers  (CUS-DEMO-01 .. CUS-DEMO-50)
 *   - 90 Machines   (MC-DEMO-001 .. MC-DEMO-090)
 *   - 115 PM_Logs   (PM-DEMO-001 .. PM-DEMO-115) with 32 wide columns
 *   - 45 Job_Reports (EMR-DEMO-.. / JOB-DEMO-..)
 * Total = 300 sample records. NEVER adds or modifies any row in the Users tab.
 * Idempotent: skips any existing DEMO IDs so adding on top of an earlier 100-record seed appends the 200 new records cleanly.
 */
export async function seedSampleTestData(
  meta: SpreadsheetMeta,
  existingUsers: TechUser[]
): Promise<SeedDemoResult> {
  let activeMeta = await ensureDualPMStorageStructure(meta);
  activeMeta = await ensureJobReportsStructure(activeMeta);

  const today = getTodayISO();

  const [existingCusCol, existingMcCol, existingLogCol, existingJobCol] =
    await Promise.all([
      readTabColumnA(activeMeta.spreadsheetId, activeMeta.tabs.customers),
      readTabColumnA(activeMeta.spreadsheetId, activeMeta.tabs.machines),
      readTabColumnA(activeMeta.spreadsheetId, activeMeta.tabs.logs),
      readTabColumnA(activeMeta.spreadsheetId, activeMeta.tabs.jobReports),
    ]);

  const cusIdSet = new Set(existingCusCol.slice(1).filter(Boolean));
  const mcIdSet = new Set(existingMcCol.slice(1).filter(Boolean));
  const logIdSet = new Set(existingLogCol.slice(1).filter(Boolean));
  const jobIdSet = new Set(existingJobCol.slice(1).filter(Boolean));

  let skippedExisting = 0;

  // 1) 50 Sample Customers (20 initial + 30 additional)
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

  // 2) 90 Sample Machines (30 initial + 60 additional) spread across all 50 customers & 5 field teams
  const demoMachines: Machine[] = [];
  const machineCompanyIdx: number[] = [];
  const machineRowsToAppend: string[][] = [];

  for (let i = 0; i < 90; i += 1) {
    // Preserve exact customer mapping for first 30 machines, then cover CUS-DEMO-21..50 and multi-machine plants
    const compIdx =
      i < 30
        ? i % Math.min(20, demoCustomers.length)
        : i < 60
        ? (20 + (i - 30)) % demoCustomers.length
        : (i - 60) % demoCustomers.length;
    machineCompanyIdx.push(compIdx);

    const cus = demoCustomers[compIdx];
    const compInfo = DEMO_COMPANIES[compIdx];
    const spec = KAESER_SPECS[(i + Math.floor(i / 10)) % KAESER_SPECS.length];
    const team = PM_FIELD_TEAMS[i % PM_FIELD_TEAMS.length];
    const cycleDays = i % 5 === 0 ? 60 : i % 3 === 0 ? 180 : 90;

    let nextOffsetDays: number;
    if (i < 30) {
      if (i <= 5) nextOffsetDays = -24 + i * 4;
      else if (i <= 11) nextOffsetDays = 1 + (i - 6) * 2;
      else if (i <= 16) nextOffsetDays = 15 + (i - 12) * 3;
      else nextOffsetDays = 32 + (i - 17) * 4;
    } else {
      const mod = (i - 30) % 10;
      if (mod <= 1) nextOffsetDays = -26 + ((i * 3) % 24);
      else if (mod <= 4) nextOffsetDays = 1 + ((i * 2) % 13);
      else if (mod <= 6) nextOffsetDays = 15 + ((i * 3) % 15);
      else nextOffsetDays = 32 + ((i * 5) % 58);
    }

    const nextPMDate = addDaysISO(today, nextOffsetDays);
    const lastPMDate = addDaysISO(nextPMDate, -cycleDays);

    let status: MachineStatus = 'Normal';
    if (i < 30) {
      if (i === 1 || i === 4 || i === 18) status = 'Breakdown';
      else if (i === 0 || i === 2 || i === 7 || i === 13 || i === 22) status = 'Attention';
    } else {
      if (i % 14 === 4) status = 'Breakdown';
      else if (i % 6 === 1) status = 'Attention';
    }

    const unitSuffix =
      i >= 60 ? ` #${Math.floor(i / 30) + 1}` : i >= 20 && i < 30 ? ' #2' : '';

    const machine: Machine = {
      rowNumber: 0,
      MachineID: `MC-DEMO-${String(i + 1).padStart(3, '0')}`,
      CusID: cus.CusID,
      MachineName: `Screw Air Compressor (${spec.model})${unitSuffix}`,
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

  // 80 additional PM logs (PM-DEMO-036..115):
  // - 20 historical multi-point logs on MC-DEMO-031..040 (2 older rounds each)
  // - 60 latest PM logs across MC-DEMO-031..090 (spanning last 6 months & current month)
  for (let mOffset = 0; mOffset < 10; mOffset += 1) {
    const mIdx = 30 + mOffset;
    const histOffsets = [-174 - mOffset * 2, -88 - mOffset * 2];
    histOffsets.forEach((offset, step) => {
      const overall: OverallPMResult =
        step === 1 && mOffset % 4 === 1 ? 'FIX_REQUIRED' : 'PASS';
      logPlans.push({
        machineIdx: mIdx,
        dayOffset: offset,
        overall,
        pmType: step === 0 ? 'PM ใหญ่ (เปลี่ยนถ่ายน้ำมัน/ไส้กรอง)' : 'PM ตามรอบปกติ',
        totalHrs: 10200 + mOffset * 1150 + step * 980,
        loadHrs: 7200 + mOffset * 810 + step * 720,
        loadTemp: 80 + (mOffset % 5) + step * 2,
        idleTemp: 65 + (mOffset % 4) + step,
        dutyPercent: 60 + ((mOffset * 6 + step * 5) % 26),
      });
    });
  }

  for (let k = 0; k < 60; k += 1) {
    const mIdx = 30 + k;
    const machine = demoMachines[mIdx];
    const overall: OverallPMResult =
      machine.Status === 'Breakdown'
        ? 'STOP_USE'
        : machine.Status === 'Attention' || k % 7 === 3
        ? 'FIX_REQUIRED'
        : 'PASS';

    // Spread across current month (-1..-22) and previous 5 months (-28..-165)
    const dayOffset =
      k < 24
        ? -(1 + (k % 22))
        : -(26 + ((k - 24) * 4));

    logPlans.push({
      machineIdx: mIdx,
      dayOffset,
      overall,
      pmType: k % 4 === 0 ? 'PM ใหญ่ (เปลี่ยนถ่ายน้ำมัน/ไส้กรอง)' : 'PM ตามรอบปกติ',
      totalHrs: 8600 + k * 740,
      loadHrs: 6100 + k * 530,
      loadTemp: overall === 'STOP_USE' ? 98 + (k % 4) : 78 + (k % 10),
      idleTemp: 63 + (k % 8),
      dutyPercent: 56 + ((k * 5) % 32),
    });
  }

  const cusMap = new Map(demoCustomers.map((c) => [c.CusID, c]));
  const logRowsToAppend: string[][] = [];

  logPlans.forEach((plan, idx) => {
    const logId = `PM-DEMO-${String(idx + 1).padStart(3, '0')}`;
    const machine = demoMachines[plan.machineIdx];
    const compIdx = machineCompanyIdx[plan.machineIdx] ?? (plan.machineIdx % DEMO_COMPANIES.length);
    const compInfo = DEMO_COMPANIES[compIdx];
    const spec =
      KAESER_SPECS.find((s) => s.model === machine.Model) ??
      KAESER_SPECS[plan.machineIdx % KAESER_SPECS.length];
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

  // 30 additional realistic Job Reports (016..045) covering MC-DEMO-031..090
  const extraJobTemplates: Array<{
    type: JobReportType;
    contract: JobContractStatus;
    problem: string;
    rootCause: string;
    action: string;
    statusAfter: MachineStatus;
  }> = [
    {
      type: 'EMERGENCY',
      contract: 'IN_CONTRACT',
      problem: 'เครื่องตัด High Temp 106°C ช่วงบ่ายโหลดต่อเนื่อง',
      rootCause: 'ครีบ Oil/After Cooler สะสมฝุ่นแป้งและพัดลมระบายความร้อนหมุนช้า',
      action: 'เป่าล้างทำความสะอาดแผง Cooler และปรับตั้งรอบพัดลม ทดสอบโหลดปกติที่ 83°C',
      statusAfter: 'Normal',
    },
    {
      type: 'JOB',
      contract: 'IN_CONTRACT',
      problem: 'ตรวจเช็กและเปลี่ยนชุดกรอง Air Filter + Oil Filter ครบชั่วโมงงาน',
      rootCause: 'ครบวาระบำรุงรักษา 3,000 ชั่วโมงตามแผน PM',
      action: 'เปลี่ยน Air Filter, Oil Filter และเติมน้ำมัน Sigma Fluid MOH เรียบร้อย',
      statusAfter: 'Normal',
    },
    {
      type: 'EMERGENCY',
      contract: 'OUT_CONTRACT',
      problem: 'หน้าจอ Sigma Control แจ้งเตือน Motor Overload Trip',
      rootCause: 'หน้าสัมผัส Main Contactor สึกหรอและกระแส L3 สูงกว่าปกติเล็กน้อย',
      action: 'ถอดทำความสะอาดหน้าสัมผัสชั่วคราว และออกใบเสนอราคาเปลี่ยนชุด Contactor',
      statusAfter: 'Attention',
    },
    {
      type: 'JOB',
      contract: 'OUT_CONTRACT',
      problem: 'พบน้ำมันปนออกทางชุด Air Dryer และปลายท่อลมใช้งาน',
      rootCause: 'Oil Separator Element เสื่อมสภาพและ Scavenge Line อุดตันบางส่วน',
      action: 'เปลี่ยน Oil Separator Element ใหม่พร้อมล้างหัวฉีด Scavenge Line',
      statusAfter: 'Normal',
    },
    {
      type: 'EMERGENCY',
      contract: 'IN_CONTRACT',
      problem: 'เครื่องไม่โหลดลม (No Load) แม้ความดันระบบลดต่ำกว่า 5.5 bar',
      rootCause: 'Solenoid Valve ควบคุม Inlet Valve ค้างจากความชื้นในสายลมควบคุม',
      action: 'ถอดล้างชุด Solenoid Valve และเปลี่ยนชุด Seal Kit Inlet Valve ปิดงานปกติ',
      statusAfter: 'Normal',
    },
    {
      type: 'JOB',
      contract: 'IN_CONTRACT',
      problem: 'เปลี่ยนสายพาน V-Belt และตั้งความตึงใหม่ตามรอบ 8,000 ชม.',
      rootCause: 'สายพานเริ่มแตกลายงาและมีเสียงดังขณะออกตัว',
      action: 'เปลี่ยน V-Belt ครบชุด พร้อมตรวจสอบ Alignment ของ Pulley มอเตอร์และหัวอัด',
      statusAfter: 'Normal',
    },
    {
      type: 'EMERGENCY',
      contract: 'OUT_CONTRACT',
      problem: 'มีเสียงดังผิดปกติจากชุด Coupling และมอเตอร์สั่น',
      rootCause: 'ยางยอย Coupling สึกหรอจากชั่วโมงเดินเครื่องสะสมเกิน 14,000 ชม.',
      action: 'แจ้งหยุดใช้งานชั่วคราวเพื่อเตรียมยกมอเตอร์เปลี่ยน Coupling Element',
      statusAfter: 'Breakdown',
    },
    {
      type: 'JOB',
      contract: 'IN_CONTRACT',
      problem: 'ตรวจสอบ Pressure Sensor และปรับเทียบเกจวัดหน้าตู้',
      rootCause: 'ค่าความดันบนหน้าจอคลาดเคลื่อนจากเกจ Analog 0.6 bar',
      action: 'ทำความสะอาดขั้วสัญญาณ Transducer และ Calibrate ค่าชดเชยตรงตามมาตรฐาน',
      statusAfter: 'Normal',
    },
    {
      type: 'EMERGENCY',
      contract: 'IN_CONTRACT',
      problem: 'ระบบ Inverter (SFC) ขึ้น Fault DC Link Undervoltage',
      rootCause: 'ไฟตกชั่วขณะจากสายเมนโรงงานและพัดลมตู้คอนโทรลระบายความร้อนไม่พอ',
      action: 'ล้างไส้กรองพัดลมตู้ไฟ ตรวจแรงดัน L1-L2-L3 และ Reset Fault ทดสอบเดินเครื่องปกติ',
      statusAfter: 'Normal',
    },
    {
      type: 'JOB',
      contract: 'OUT_CONTRACT',
      problem: 'พบรอยรั่วซึมบริเวณท่ออ่อนไฮดรอลิกชุด Cooler',
      rootCause: 'ซีลหัวสายไฮดรอลิกแข็งตัวตามอายุงานและแรงสั่นสะเทือน',
      action: 'เปลี่ยนท่ออ่อนน้ำมันและ O-ring ใหม่ ทดสอบเดินโหลดไม่พบการรั่วซึม',
      statusAfter: 'Attention',
    },
  ];

  for (let j = 0; j < 30; j += 1) {
    const seqNum = 16 + j;
    const tpl = extraJobTemplates[j % extraJobTemplates.length];
    const idPrefix = tpl.type === 'EMERGENCY' ? 'EMR' : 'JOB';
    const machineIdx = 30 + ((j * 2) % 60);
    const serviceOffset = j < 10 ? -(1 + j * 2) : -(22 + (j - 10) * 6);
    const notifyOffset = serviceOffset - (j % 3 === 0 ? 1 : 0);

    jobPlans.push({
      id: `${idPrefix}-DEMO-${String(seqNum).padStart(3, '0')}`,
      type: tpl.type,
      contract: tpl.contract,
      machineIdx,
      notifyOffset,
      serviceOffset,
      problem: tpl.problem,
      rootCause: tpl.rootCause,
      action: tpl.action,
      statusAfter: tpl.statusAfter,
    });
  }

  const jobRowsToAppend: string[][] = [];
  jobPlans.forEach((jp, idx) => {
    if (jobIdSet.has(jp.id)) {
      skippedExisting += 1;
      return;
    }
    jobIdSet.add(jp.id);

    const machine = demoMachines[jp.machineIdx];
    const customer = cusMap.get(machine.CusID);
    const compIdx = machineCompanyIdx[jp.machineIdx] ?? (jp.machineIdx % DEMO_COMPANIES.length);
    const compInfo = DEMO_COMPANIES[compIdx];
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
  if (jobRowsToAppend.length > 0) {
    await appendRows(activeMeta.spreadsheetId, activeMeta.tabs.jobReports, jobRowsToAppend);
  }

  return {
    updatedMeta: activeMeta,
    addedCustomers: customerRowsToAppend.length,
    addedMachines: machineRowsToAppend.length,
    addedLogs: logRowsToAppend.length,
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

  const [cusRows, mcRows, logRows, jobRows] = await Promise.all([
    findDemoRows(meta.tabs.customers),
    findDemoRows(meta.tabs.machines),
    findDemoRows(meta.tabs.logs),
    findDemoRows(meta.tabs.jobReports),
  ]);

  const deleteForTab = async (tabName: string, rows: number[]) => {
    const sheetId = sheetByTitle.get(tabName);
    if (sheetId === undefined || rows.length === 0) return;
    await deleteSheetRows(meta.spreadsheetId, sheetId, rows);
  };

  await deleteForTab(meta.tabs.jobReports, jobRows);
  await deleteForTab(meta.tabs.logs, logRows);
  await deleteForTab(meta.tabs.machines, mcRows);
  await deleteForTab(meta.tabs.customers, cusRows);

  return {
    deletedCustomers: cusRows.length,
    deletedMachines: mcRows.length,
    deletedLogs: logRows.length,
    deletedJobReports: jobRows.length,
  };
}
