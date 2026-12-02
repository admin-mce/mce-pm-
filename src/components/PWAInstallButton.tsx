import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="min-h-[36px] lg:min-h-[40px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">เพิ่มลงหน้าจอโฮม</span>
        <span className="sm:hidden">ติดตั้งแอป</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="min-h-[36px] lg:min-h-[40px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <Smartphone className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">เพิ่มลงหน้าจอโฮม</span>
          <span className="sm:hidden">หน้าจอโฮม</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full sm:max-w-sm bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 shadow-xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img
                    src="/apple-touch-icon.png"
                    alt="MCE PM Flow"
                    className="w-11 h-11 rounded-xl border border-slate-200 object-cover shrink-0"
                  />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      เพิ่มลงหน้าจอโฮม (iPhone / iPad)
                    </h3>
                    <p className="text-xs text-slate-500">MCE PM Flow</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                  aria-label="ปิด"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <ol className="space-y-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-blue-700">1.</span>
                  <span>
                    แตะปุ่ม <strong className="inline-flex items-center gap-1">แชร์ <Share className="w-3.5 h-3.5 inline" /></strong> ที่แถบเครื่องมือ Safari
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-blue-700">2.</span>
                  <span>
                    เลื่อนลงแล้วเลือก <strong>เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)</strong>
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-blue-700">3.</span>
                  <span>
                    กด <strong>เพิ่ม (Add)</strong> เพื่อใช้ไอคอน MCE บนหน้าจอโฮม
                  </span>
                </li>
              </ol>

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[42px] text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                เข้าใจแล้ว
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
