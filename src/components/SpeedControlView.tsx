import { useState } from 'react';
import { AlertTriangle, ExternalLink, Gauge, Smartphone, Sliders } from 'lucide-react';
import { ConnectedDevice } from '../types/router';
import { SpeedPlanMap } from '../lib/storage';

interface SpeedControlViewProps {
  devices: ConnectedDevice[];
  speedPlans: SpeedPlanMap;
  onSaveSpeedPlan: (mac: string, down: number, up: number) => void;
  onOpenRouterShortcut: (path: string) => void;
}

export function SpeedControlView({
  devices,
  speedPlans,
  onSaveSpeedPlan,
  onOpenRouterShortcut,
}: SpeedControlViewProps) {
  const [selectedMac, setSelectedMac] = useState(devices[0]?.mac || '');
  const activeDevice = devices.find((d) => d.mac === selectedMac) || devices[0];

  const currentPlan = activeDevice
    ? speedPlans[activeDevice.mac] || {
        downloadMbps: activeDevice.plannedDownloadMbps || 10,
        uploadMbps: activeDevice.plannedUploadMbps || 2,
      }
    : { downloadMbps: 10, uploadMbps: 2 };

  const [downValue, setDownValue] = useState(currentPlan.downloadMbps);
  const [upValue, setUpValue] = useState(currentPlan.uploadMbps);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const handleSelectDevice = (mac: string) => {
    setSelectedMac(mac);
    const dev = devices.find((d) => d.mac === mac);
    const plan = speedPlans[mac] || {
      downloadMbps: dev?.plannedDownloadMbps || 10,
      uploadMbps: dev?.plannedUploadMbps || 2,
    };
    setDownValue(plan.downloadMbps);
    setUpValue(plan.uploadMbps);
    setSavedNotice(null);
  };

  const handleSaveNote = () => {
    if (!activeDevice) return;
    onSaveSpeedPlan(activeDevice.mac, downValue, upValue);
    setSavedNotice(
      `تم حفظ الخطة المرجعية لـ "${activeDevice.alias || activeDevice.hostname}" محلياً فقط (لم يُطبَّق على الراوتر لأن الفيرموير لا يدعم ذلك).`
    );
  };

  return (
    <div className="space-y-5">
      {/* Honest Unsupported Notice */}
      <section className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex items-start gap-3.5">
        <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div className="space-y-1.5 text-sm leading-relaxed text-amber-950">
          <h2 className="font-bold text-base">
            تحديد السرعة لكل جهاز غير مدعوم مباشرة في راوتر WE DN8245V-56
          </h2>
          <p className="text-amber-900">
            سوفت وير الشركة الرسمي لهذا الموديل لا يحتوي على زر أو API مباشر لتحديد سرعة
            تحميل ورفع (Mbps) منفصلة لكل IP أو MAC. لذلك لن يدّعي التطبيق تنفيذ أمر غير
            مدعوم على الراوتر.
          </p>
        </div>
      </section>

      {/* Practical Alternatives */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="w-10 h-10 rounded-xl bg-[#F3EEF9] text-[#5B2D90] flex items-center justify-center mb-3">
              <Sliders className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-bold text-slate-900 mb-1.5">
              1. قواعد أولويات QoS داخل الراوتر
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              تقدر تفتح إعدادات QoS من داخل صفحة الراوتر لتعطي أولوية للألعاب أو مكالمات
              العمل فوق التحميلات الكبيرة، لكن بدون رقم سرعة ثابت لكل جهاز.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenRouterShortcut('/html/bbsp/qosspdt/qosspdt.asp')}
            className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#5B2D90] inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <span>فتح صفحة QoS</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center mb-3">
            <Smartphone className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-slate-900 mb-1.5">
            2. تطبيق HUAWEI AI Life (لبعض الإصدارات)
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            بعض إصدارات فيرموير DN8245V تسمح بإدارة حد السرعة من تطبيق HUAWEI AI Life
            الرسمي طالما الموبايل على نفس الواي فاي. جرّبه أولاً للتأكد إن إصدارك بيدعمه.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center mb-3">
            <Gauge className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-slate-900 mb-1.5">
            3. تقليل السرعة الكلية للخط (لتوفير الباقة)
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            إذا كان هدفك توفير باقة WE، الحل الأشهر في هذا الموديل هو تحويل مود الخط
            من VDSL إلى ADSL2+ من إعدادات الخط (يقلل سرعة الراوتر كله وليس جهازاً واحداً).
          </p>
        </div>
      </section>

      {/* Honest Local Reference Planner */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              دفتر تنظيم السرعة المرجعي (حفظ محلي فقط)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              لتدوين السرعة المستهدفة لكل جهاز إذا كنت ستضبطها عبر راوتر إضافي أو QoS — لا
              يرسل أي أمر للراوتر.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          <div className="md:col-span-5 space-y-2">
            <label
              htmlFor="speed-device-select"
              className="block text-xs font-semibold text-slate-700"
            >
              اختر الجهاز
            </label>
            <select
              id="speed-device-select"
              value={activeDevice?.mac || ''}
              onChange={(e) => handleSelectDevice(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#5B2D90]/20 focus:border-[#5B2D90]"
            >
              {devices.map((d) => (
                <option key={d.mac} value={d.mac}>
                  {d.alias || d.hostname} — {d.ip}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-7 space-y-4">
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="down-range" className="font-semibold text-slate-700">
                  سرعة التحميل المستهدفة
                </label>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dir-ltr">
                  {downValue} Mbps
                </span>
              </div>
              <input
                id="down-range"
                type="range"
                min={1}
                max={100}
                step={1}
                value={downValue}
                onChange={(e) => {
                  setDownValue(Number(e.target.value));
                  setSavedNotice(null);
                }}
                className="w-full accent-[#5B2D90]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="up-range" className="font-semibold text-slate-700">
                  سرعة الرفع المستهدفة
                </label>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dir-ltr">
                  {upValue} Mbps
                </span>
              </div>
              <input
                id="up-range"
                type="range"
                min={1}
                max={30}
                step={1}
                value={upValue}
                onChange={(e) => {
                  setUpValue(Number(e.target.value));
                  setSavedNotice(null);
                }}
                className="w-full accent-[#5B2D90]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleSaveNote}
                className="min-h-[44px] px-5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition-colors"
              >
                حفظ الخطة محلياً
              </button>
              {savedNotice && (
                <p className="text-xs text-slate-600 leading-relaxed">{savedNotice}</p>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
