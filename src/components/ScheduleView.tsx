import { useState, FormEvent } from 'react';
import {
  Ban,
  CalendarClock,
  ExternalLink,
  Info,
  Lock,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { AccessSchedule, ConnectedDevice, ConnectionMode, DayCode } from '../types/router';
import { DAY_OPTIONS } from '../data/huaweiDn8245v';
import { isScheduleCurrentlyActive } from '../lib/huaweiClient';

interface ScheduleViewProps {
  devices: ConnectedDevice[];
  schedules: AccessSchedule[];
  mode: ConnectionMode;
  preselectedMac: string | null;
  selfDeviceMac: string | null;
  onAddSchedule: (schedule: AccessSchedule) => void;
  onToggleSchedule: (id: string) => void;
  onDeleteSchedule: (id: string) => void;
  onApplyScheduleToRouter: (schedule: AccessSchedule) => void;
  onBlockDeviceNow: (mac: string) => void;
  onOpenRouterShortcut: (path: string) => void;
}

export function ScheduleView({
  devices,
  schedules,
  mode,
  preselectedMac,
  selfDeviceMac,
  onAddSchedule,
  onToggleSchedule,
  onDeleteSchedule,
  onApplyScheduleToRouter,
  onBlockDeviceNow,
  onOpenRouterShortcut,
}: ScheduleViewProps) {
  const [title, setTitle] = useState('');
  const [deviceMac, setDeviceMac] = useState(
    preselectedMac || devices[0]?.mac || ''
  );
  const [modeType, setModeType] = useState<'block' | 'allow'>('block');
  const [startTime, setStartTime] = useState('22:00');
  const [endTime, setEndTime] = useState('07:00');
  const [days, setDays] = useState<DayCode[]>([
    'sat',
    'sun',
    'mon',
    'tue',
    'wed',
    'thu',
  ]);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmBlockMac, setConfirmBlockMac] = useState<string | null>(null);

  const toggleDay = (day: DayCode) => {
    setDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!deviceMac) {
      setFormError('اختر جهازاً أولاً.');
      return;
    }
    if (days.length === 0) {
      setFormError('اختر يوماً واحداً على الأقل.');
      return;
    }
    if (startTime === endTime) {
      setFormError('وقت البداية والنهاية لا يجب أن يتطابقا.');
      return;
    }
    setFormError(null);
    const dev = devices.find((d) => d.mac === deviceMac);
    onAddSchedule({
      id: `sch-${Date.now()}`,
      title:
        title.trim() ||
        `${modeType === 'block' ? 'قطع النت' : 'السماح بالنت'} — ${
          dev?.alias || dev?.hostname || deviceMac
        }`,
      deviceMac,
      mode: modeType,
      startTime,
      endTime,
      days,
      enabled: true,
    });
    setTitle('');
  };

  const getDeviceName = (mac: string) => {
    const dev = devices.find((d) => d.mac === mac);
    return dev?.alias || dev?.hostname || mac;
  };

  return (
    <div className="space-y-5">
      {/* Honest Firmware Support Note */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <Info className="w-4 h-4" aria-hidden="true" />
          </div>
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
            يدعم راوتر <span className="font-mono dir-ltr">DN8245V-56</span> الجدول
            الزمني عبر الرقابة الأبوية (<span className="font-mono dir-ltr">parentalctrltime.asp</span>).
            تُحفظ الجداول محلياً مع زر <strong>«إرسال للراوتر»</strong>، وتأكد من ضبط ساعة الراوتر على توقيت القاهرة.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            onOpenRouterShortcut('/html/bbsp/parentalctrl/parentalctrlstatus.asp')
          }
          className="min-h-[42px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#5B2D90] inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap"
        >
          <span>صفحة الرقابة الأبوية</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* New Schedule Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-violet-50 text-[#5B2D90] flex items-center justify-center shrink-0">
              <CalendarClock className="w-4 h-4" aria-hidden="true" />
            </div>
            <h2 className="text-base font-bold text-slate-900">إضافة جدول زمني</h2>
          </div>

          <div>
            <label
              htmlFor="sch-device"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              الجهاز المستهدف
            </label>
            <select
              id="sch-device"
              value={deviceMac}
              onChange={(e) => setDeviceMac(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#5B2D90]/20 focus:border-[#5B2D90]"
            >
              {devices.length === 0 && <option value="">لا توجد أجهزة محمّلة</option>}
              {devices.map((d) => (
                <option key={d.mac} value={d.mac}>
                  {d.alias || d.hostname} ({d.ip})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="sch-title"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              اسم القاعدة (اختياري)
            </label>
            <input
              id="sch-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثال: وقت النوم أو المذاكرة"
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#5B2D90]/20 focus:border-[#5B2D90]"
            />
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-1.5">
              نوع الجدول
            </span>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100">
              <button
                type="button"
                onClick={() => setModeType('block')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                  modeType === 'block'
                    ? 'bg-white text-rose-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                قفل النت في هذا الوقت
              </button>
              <button
                type="button"
                onClick={() => setModeType('allow')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                  modeType === 'allow'
                    ? 'bg-white text-emerald-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                السماح فقط في هذا الوقت
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="sch-start"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                من الساعة
              </label>
              <input
                id="sch-start"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#5B2D90]/20 focus:border-[#5B2D90]"
              />
            </div>
            <div>
              <label
                htmlFor="sch-end"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                إلى الساعة
              </label>
              <input
                id="sch-end"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#5B2D90]/20 focus:border-[#5B2D90]"
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-2">
              الأيام
            </span>
            <div className="flex flex-wrap gap-1.5">
              {DAY_OPTIONS.map((d) => {
                const selected = days.includes(d.code);
                return (
                  <button
                    key={d.code}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleDay(d.code)}
                    className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold border transition-colors ${
                      selected
                        ? 'bg-[#5B2D90] border-[#5B2D90] text-white'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
          </div>

          {formError && (
            <p className="text-xs font-semibold text-rose-700">{formError}</p>
          )}

          <button
            type="submit"
            className="w-full min-h-[46px] px-4 rounded-xl bg-[#5B2D90] hover:bg-[#4A2277] active:scale-[0.98] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>حفظ الجدول</span>
          </button>
        </form>

        {/* Saved Schedules List */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">
              الجداول المحفوظة ({schedules.length})
            </h2>
          </div>

          {schedules.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              لا توجد جداول زمنية بعد. أضف أول قاعدة من النموذج.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {schedules.map((sch) => {
                const activeNow = isScheduleCurrentlyActive(sch);
                const dayNames = DAY_OPTIONS.filter((d) =>
                  sch.days.includes(d.code)
                )
                  .map((d) => d.label)
                  .join('، ');

                return (
                  <li key={sch.id} className="p-5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                            sch.mode === 'block'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          <CalendarClock className="w-5 h-5" aria-hidden="true" />
                        </div>
                        <div className="space-y-1 min-w-0">
                          <h3 className="text-sm font-bold text-slate-900 truncate">
                            {sch.title}
                          </h3>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                            <span className="text-slate-700 font-semibold">
                              {getDeviceName(sch.deviceMac)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                sch.mode === 'block'
                                  ? 'text-rose-700 font-semibold'
                                  : 'text-emerald-700 font-semibold'
                              }
                            >
                              {sch.mode === 'block' ? 'قفل النت' : 'سماح فقط'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums dir-ltr">
                              {sch.startTime} → {sch.endTime}
                            </span>
                            {activeNow && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-[#5B2D90]">
                                  ضمن الوقت الآن
                                </span>
                              </>
                            )}
                          </div>
                          <p className="text-xs text-slate-400">{dayNames}</p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onApplyScheduleToRouter(sch)}
                          className="min-h-[40px] px-3 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{mode === 'live' ? 'إرسال للراوتر' : 'تجهيز الأمر'}</span>
                        </button>

                        {activeNow && sch.mode === 'block' && (
                          selfDeviceMac && sch.deviceMac.toUpperCase() === selfDeviceMac.toUpperCase() ? (
                            <span className="min-h-[40px] px-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap">
                              <Lock className="w-3.5 h-3.5" />
                              <span>جهازك محمي</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmBlockMac(sch.deviceMac)}
                              className="min-h-[40px] px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>حظر الآن</span>
                            </button>
                          )
                        )}

                        <button
                          type="button"
                          onClick={() => onToggleSchedule(sch.id)}
                          className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap ${
                            sch.enabled
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                              : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {sch.enabled ? 'مفعّل' : 'موقوف'}
                        </button>

                        <button
                          type="button"
                          onClick={() => onDeleteSchedule(sch.id)}
                          aria-label="حذف الجدول"
                          className="min-w-[40px] min-h-[40px] rounded-xl border border-slate-200 text-slate-500 hover:text-rose-700 hover:border-rose-200 hover:bg-rose-50 flex items-center justify-center transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {confirmBlockMac && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="sch-block-title"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setConfirmBlockMac(null)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-2xl p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center">
              <Ban className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h3 id="sch-block-title" className="text-base font-bold text-slate-900">
                تأكيد حظر الجهاز الآن
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                هل أنت متأكد من حظر <strong>{getDeviceName(confirmBlockMac)}</strong> فوراً من شبكة الواي فاي؟
              </p>
              <div className="text-xs font-mono text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 dir-ltr text-right">
                {confirmBlockMac}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setConfirmBlockMac(null)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = confirmBlockMac;
                  setConfirmBlockMac(null);
                  onBlockDeviceNow(target);
                }}
                className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-sm font-semibold text-white"
              >
                تأكيد الحظر
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
