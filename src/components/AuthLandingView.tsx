import React from 'react';
import { ClipboardCheck, FileSpreadsheet, Smartphone, Wrench } from 'lucide-react';
import { GoogleSignInButton } from './GoogleSignInButton';

interface AuthLandingViewProps {
  onLogin: (forceSelectAccount?: boolean) => void;
  isLoggingIn: boolean;
  rememberedEmail?: string | null;
  errorMessage?: string | null;
  isServiceAccountMode?: boolean;
}

export const AuthLandingView: React.FC<AuthLandingViewProps> = ({
  onLogin,
  isLoggingIn,
  rememberedEmail,
  errorMessage,
  isServiceAccountMode = false,
}) => {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      {/* Top 3-zone header */}
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
          <div className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            PM Machine Flow
          </div>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <span className="whitespace-nowrap shrink-0">ตารางตรวจ PM</span>
            <span className="whitespace-nowrap shrink-0">ทะเบียนเครื่องจักร</span>
            <span className="whitespace-nowrap shrink-0">ฐานข้อมูลลูกค้า</span>
            <span className="whitespace-nowrap shrink-0">เชื่อมต่อ Google Sheets</span>
          </nav>
          <div className="shrink-0">
            <GoogleSignInButton
              onClick={() => onLogin(false)}
              disabled={isLoggingIn}
              label={isLoggingIn ? 'กำลังเข้าสู่ระบบ...' : 'Sign in with Google'}
            />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex items-center py-10 sm:py-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 w-full grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="text-sm font-medium text-blue-700">
              Preventive Maintenance · Google Sheets Database
            </div>
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-[1.15]">
              ระบบตรวจเช็ก PM เครื่องจักร
              <br />
              บันทึกหน้างานบนมือถือ เก็บข้อมูลลง Google Sheets
            </h1>
            <p className="text-base sm:text-lg text-slate-600 max-w-2xl leading-relaxed">
              ออกแบบสำหรับช่างเทคนิคและทีมวิศวกรรมโดยเฉพาะ กดบันทึกผลตรวจเช็กตามรอบ PM ได้รวดเร็วทั้งจากสมาร์ตโฟนหน้างานและคอมพิวเตอร์ในสำนักงาน พร้อมซิงก์ข้อมูลลูกค้า เครื่องจักร และประวัติตรวจเช็กกับ Google Sheets แบบเรียลไทม์
            </p>

            {errorMessage && (
              <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 max-w-xl">
                {errorMessage}
              </div>
            )}

            <div className="pt-2 space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <GoogleSignInButton
                  onClick={() => onLogin(false)}
                  disabled={isLoggingIn}
                  label={
                    isLoggingIn
                      ? 'กำลังเชื่อมต่อบัญชี Google...'
                      : rememberedEmail
                      ? `ดำเนินการต่อด้วย ${rememberedEmail}`
                      : 'Sign in with Google'
                  }
                />
                {rememberedEmail && (
                  <button
                    type="button"
                    onClick={() => onLogin(true)}
                    disabled={isLoggingIn}
                    className="min-h-[44px] px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-300 rounded-lg"
                  >
                    เปลี่ยนบัญชี Google อื่น
                  </button>
                )}
              </div>

              <div className="text-xs leading-relaxed space-y-1 max-w-xl">
                {isServiceAccountMode ? (
                  <p className="text-emerald-700 font-medium">
                    ระบบหลังบ้านเชื่อมต่อ Service Account สำเร็จแล้ว — กดเข้าสู่ระบบ 1 ครั้งเพื่อจำบัญชีบนเครื่องนี้ (ครั้งต่อไปเปิดแอปแล้วเข้าใช้งานได้ทันที)
                  </p>
                ) : (
                  <p className="text-slate-500">
                    เข้าสู่ระบบด้วยบัญชี Google เพื่อเชื่อมต่อหรือสร้างไฟล์ Google Sheets ของคุณ
                  </p>
                )}
                {typeof window !== 'undefined' && window.self !== window.top && (
                  <p className="text-amber-700">
                    หมายเหตุ: ขณะนี้กำลังเปิดผ่านกรอบพรีวิวภายในหน้าต่างอื่น เบราว์เซอร์บางตัวอาจไม่บันทึกการล็อกอินข้ามการรีเฟรช — แนะนำให้เปิดลิงก์แอปในแท็บใหม่โดยตรงหรือติดตั้งลงหน้าจอมือถือ
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="pb-4 border-b border-slate-200">
                <h2 className="text-base font-semibold text-slate-900">
                  โครงสร้างฐานข้อมูลที่รองรับทันที
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  จัดเก็บข้อมูล 4 แท็บใน Google Sheets ของคุณโดยตรง ไม่ต้องใช้ AppSheet
                </p>
              </div>

              <div className="space-y-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                    <Smartphone className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      ฟอร์มกรอกหน้างาน Mobile-First
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      ปุ่มเลือก ผ่าน / แก้ไข / N/A ขนาดใหญ่ กดง่ายด้วยมือเดียว พร้อมคำนวณวัน PM รอบถัดไปอัตโนมัติ
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                    <FileSpreadsheet className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      ฐานข้อมูล Google Sheets 100%
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      รองรับการนำเข้าไฟล์ลูกค้า CSV (CusID, CusName, Address, Tel, Tel2, FAX) และสร้างแท็บข้อมูลครบชุดอัตโนมัติ
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                    <ClipboardCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      ติดตามกำหนดการและพิมพ์ใบรายงาน
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      แจ้งเตือนเครื่องจักรใกล้ครบกำหนดหรือเกินกำหนด PM พร้อมออกใบรายงานผลให้ลูกค้าลงนามได้ทันที
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                    <Wrench className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      ทะเบียนเครื่องจักรแยกตามลูกค้า
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      ค้นหาเครื่องจักรจากรหัส รุ่น Serial Number หรือชื่อบริษัทลูกค้าได้ในเสี้ยววินาที
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white py-4">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>PM Machine Flow · ระบบจัดการงานบำรุงรักษาเครื่องจักรเชิงป้องกัน</span>
          <span>ข้อมูลทั้งหมดจัดเก็บใน Google Sheets ของผู้ใช้งาน</span>
        </div>
      </footer>
    </div>
  );
};
