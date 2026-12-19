import { useState } from 'react';
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Clock,
  Copy,
  Cpu,
  ExternalLink,
  Gauge,
  Globe,
  HardDrive,
  Network,
  Power,
  RefreshCw,
  Shield,
  ShieldCheck,
  Usb,
  Users,
  Wifi,
} from 'lucide-react';
import { ConnectionMode, LineStats, WifiNetworkInfo } from '../types/router';
import { DN8245V_HARDWARE_FEATURES } from '../data/huaweiDn8245v';

interface RouterToolsViewProps {
  mode: ConnectionMode;
  lineStats: LineStats;
  wifiNetworks: WifiNetworkInfo[];
  refreshing: boolean;
  onRefreshLineAndWifi: () => void;
  onRebootRouter: () => Promise<void>;
  onOpenRouterShortcut: (path: string) => void;
}

const FEATURE_ICON_MAP = {
  'dual-band': Wifi,
  vdsl: Activity,
  gigabit: Network,
  usb: Usb,
  'multi-ssid': Users,
  security: ShieldCheck,
} as const;

const COLOR_STYLES = {
  violet: 'bg-violet-50 text-violet-700',
  blue: 'bg-sky-50 text-sky-700',
  emerald: 'bg-emerald-50 text-emerald-700',
  amber: 'bg-amber-50 text-amber-700',
  cyan: 'bg-cyan-50 text-cyan-700',
  rose: 'bg-rose-50 text-rose-700',
  indigo: 'bg-indigo-50 text-indigo-700',
  teal: 'bg-teal-50 text-teal-700',
  orange: 'bg-orange-50 text-orange-700',
} as const;

export function RouterToolsView({
  mode,
  lineStats,
  wifiNetworks,
  refreshing,
  onRefreshLineAndWifi,
  onRebootRouter,
  onOpenRouterShortcut,
}: RouterToolsViewProps) {
  const [confirmReboot, setConfirmReboot] = useState(false);
  const [rebooting, setRebooting] = useState(false);
  const [copiedSsid, setCopiedSsid] = useState<string | null>(null);

  const handleCopySsid = async (ssid: string) => {
    try {
      await navigator.clipboard.writeText(ssid);
      setCopiedSsid(ssid);
      window.setTimeout(() => setCopiedSsid(null), 1600);
    } catch {
      // Ignore clipboard failures in restricted views
    }
  };

  const handleConfirmReboot = async () => {
    setRebooting(true);
    await onRebootRouter();
    setRebooting(false);
    setConfirmReboot(false);
  };

  const quickActions = [
    {
      id: 'wifi',
      label: 'إدارة الواي فاي',
      sub: '2.4GHz و 5GHz',
      icon: Wifi,
      color: 'emerald' as const,
      onClick: () => onOpenRouterShortcut('/html/amp/wlanbasic/WlanBasic.asp'),
    },
    {
      id: 'qos',
      label: 'أولوية السرعة QoS',
      sub: 'توزيع ذكي للشبكة',
      icon: Gauge,
      color: 'amber' as const,
      onClick: () => onOpenRouterShortcut('/html/bbsp/qosspdt/qosspdt.asp'),
    },
    {
      id: 'dhcp',
      label: 'DHCP و DNS',
      sub: 'تعديل خوادم الأسماء',
      icon: Globe,
      color: 'sky' as const,
      onClick: () => onOpenRouterShortcut('/html/bbsp/dhcpservercfg/dhcp2.asp'),
    },
    {
      id: 'firewall',
      label: 'جدار الحماية',
      sub: 'الأمان ومنع الاختراق',
      icon: Shield,
      color: 'indigo' as const,
      onClick: () => onOpenRouterShortcut('/html/bbsp/firewalllevel/firewalllevel.asp'),
    },
    {
      id: 'time',
      label: 'توقيت الراوتر',
      sub: 'ضبط ساعة مصر',
      icon: Clock,
      color: 'violet' as const,
      onClick: () => onOpenRouterShortcut('/html/ssmp/sntpmngt/sntpmngt.asp'),
    },
    {
      id: 'backup',
      label: 'نسخ احتياطي',
      sub: 'حفظ الإعدادات',
      icon: HardDrive,
      color: 'teal' as const,
      onClick: () => onOpenRouterShortcut('/html/ssmp/cfgfile/cfgfile.asp'),
    },
  ];

  const getQuickColor = (c: (typeof quickActions)[number]['color']) => {
    switch (c) {
      case 'emerald':
        return 'bg-emerald-50 text-emerald-700';
      case 'amber':
        return 'bg-amber-50 text-amber-700';
      case 'sky':
        return 'bg-sky-50 text-sky-700';
      case 'indigo':
        return 'bg-indigo-50 text-indigo-700';
      case 'violet':
        return 'bg-violet-50 text-violet-700';
      case 'teal':
        return 'bg-teal-50 text-teal-700';
    }
  };

  return (
    <div className="space-y-5">
      {/* Line Stats Hero Card */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
              <Activity className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate">
                حالة خط الإنترنت والراوتر
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {lineStats.model} · {lineStats.statusLabel}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onRefreshLineAndWifi}
            disabled={refreshing}
            className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 transition-colors active:scale-[0.98] shrink-0 whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 text-sky-700 ${refreshing ? 'animate-spin' : ''}`} />
            <span>تحديث الحالة</span>
          </button>
        </div>

        {/* Speed, Max Rate, SNR & Attenuation Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl bg-slate-50 p-3.5 flex flex-col justify-between">
            <div className="flex items-center gap-1.5 text-xs text-slate-600">
              <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
              <span className="whitespace-nowrap">تحميل الخط</span>
            </div>
            <div className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums dir-ltr text-right">
              {lineStats.downSpeedMbps}
              <span className="text-xs font-medium text-slate-500 ml-1">Mbps</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500 tabular-nums dir-ltr text-right">
              Max: {lineStats.maxDownMbps} Mbps
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 p-3.5 flex flex-col justify-between">
            <div className="flex items-center gap-1.5 text-xs text-slate-600">
              <ArrowUpRight className="w-3.5 h-3.5 text-sky-700" aria-hidden="true" />
              <span className="whitespace-nowrap">رفع الخط</span>
            </div>
            <div className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums dir-ltr text-right">
              {lineStats.upSpeedMbps}
              <span className="text-xs font-medium text-slate-500 ml-1">Mbps</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500 tabular-nums dir-ltr text-right">
              Max: {lineStats.maxUpMbps} Mbps
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 p-3.5 flex flex-col justify-between">
            <div className="flex items-center gap-1.5 text-xs text-slate-600">
              <Activity className="w-3.5 h-3.5 text-violet-700" aria-hidden="true" />
              <span className="whitespace-nowrap">هامش SNR</span>
            </div>
            <div className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums dir-ltr text-right">
              {lineStats.snrDownDb}
              <span className="text-xs font-medium text-slate-500 ml-1">dB</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500 tabular-nums dir-ltr text-right">
              ↑ {lineStats.snrUpDb} dB
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 p-3.5 flex flex-col justify-between">
            <div className="flex items-center gap-1.5 text-xs text-slate-600">
              <Gauge className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
              <span className="whitespace-nowrap">توهين الخط (Attn)</span>
            </div>
            <div className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums dir-ltr text-right">
              {lineStats.attenuationDownDb}
              <span className="text-xs font-medium text-slate-500 ml-1">dB</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500 tabular-nums dir-ltr text-right">
              ↑ {lineStats.attenuationUpDb} dB
            </div>
          </div>
        </div>

        {/* Error Counters Row (CRC / FEC / HEC / ES) */}
        <div className="pt-2 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <span className="text-slate-400 block mb-0.5">أخطاء CRC</span>
            <span className="font-mono font-semibold text-slate-800 dir-ltr inline-block tabular-nums">
              {lineStats.crcErrors || '—'}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block mb-0.5">تصحيح FEC</span>
            <span className="font-mono font-semibold text-slate-800 dir-ltr inline-block tabular-nums">
              {lineStats.fecErrors || '—'}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block mb-0.5">أخطاء HEC</span>
            <span className="font-mono font-semibold text-slate-800 dir-ltr inline-block tabular-nums">
              {lineStats.hecErrors || '—'}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block mb-0.5">التعديل / ES</span>
            <span className="font-mono font-semibold text-slate-800 dir-ltr inline-block tabular-nums">
              {lineStats.modulation && lineStats.modulation !== '—'
                ? lineStats.modulation
                : lineStats.esErrors || '—'}
            </span>
          </div>
        </div>

        {/* Clean Unboxed Metadata Row */}
        <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div>
            <span className="text-slate-400 block mb-0.5">عنوان WAN IP</span>
            <span className="font-mono font-semibold text-slate-800 dir-ltr inline-block tabular-nums">
              {lineStats.wanIp}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block mb-0.5">خادم DNS</span>
            <span className="font-mono font-semibold text-slate-800 dir-ltr inline-block tabular-nums">
              {lineStats.dns}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block mb-0.5">مدة التشغيل</span>
            <span className="font-semibold text-slate-800 tabular-nums">
              {lineStats.uptime}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block mb-0.5">إصدار السوفت وير</span>
            <span className="font-mono text-slate-700 dir-ltr inline-block truncate max-w-full">
              {lineStats.firmware}
            </span>
          </div>
        </div>

        {mode === 'live' && (lineStats.downSpeedMbps === '—' || lineStats.wanIp === '—') && (
          <div className="pt-2 border-t border-slate-100 space-y-2 text-xs text-slate-500">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>بعض أرقام الخط مخفية في هذا الفيرموير — يمكنك رؤيتها كاملة من صفحة WAN.</span>
              <button
                type="button"
                onClick={() => onOpenRouterShortcut('/html/bbsp/waninfo/waninfo.asp')}
                className="font-semibold text-[#5B2D90] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>فتح إحصائيات WAN</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
            {lineStats.sourceDiag && (
              <details className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                <summary className="cursor-pointer font-semibold text-slate-700 select-none">
                  تفاصيل فحص مسارات الخط (تشخيص)
                </summary>
                <pre className="mt-2 text-[10px] font-mono text-slate-700 dir-ltr text-left overflow-x-auto whitespace-pre-wrap break-all">
                  {lineStats.sourceDiag}
                </pre>
              </details>
            )}
          </div>
        )}
      </section>

      {/* Wi-Fi 2.4G / 5G Cards + Reboot Action */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <Wifi className="w-4 h-4" aria-hidden="true" />
              </div>
              <h2 className="text-base font-bold text-slate-900">شبكات الواي فاي</h2>
            </div>

            <button
              type="button"
              onClick={() => onOpenRouterShortcut('/html/amp/wlanbasic/WlanBasic.asp')}
              className="min-h-[38px] px-3 rounded-lg text-xs font-semibold text-[#5B2D90] hover:bg-[#F3EEF9] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <span>تعديل الاسم والباسورد</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>

          {wifiNetworks.length === 0 ? (
            <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-3">
              <span>لم يرجع الراوتر أسماء الشبكات تلقائياً — اضغط «تعديل الاسم والباسورد» لإدارتها مباشرة.</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {wifiNetworks.map((net) => {
                const is5g = net.bandLabel.includes('5G');
                return (
                  <div
                    key={`${net.index}-${net.ssid}`}
                    className="rounded-xl bg-slate-50 p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                            is5g
                              ? 'bg-indigo-100 text-indigo-700'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          <Wifi className="w-4 h-4" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs text-slate-500">{net.bandLabel}</div>
                          <div className="text-sm font-bold text-slate-900 font-mono dir-ltr text-right truncate">
                            {net.ssid}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleCopySsid(net.ssid)}
                        aria-label={`نسخ اسم شبكة ${net.ssid}`}
                        className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-white text-slate-500 flex items-center justify-center shrink-0 transition-colors"
                      >
                        {copiedSsid === net.ssid ? (
                          <Check className="w-4 h-4 text-emerald-700" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span className={net.enabled ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                        {net.enabled ? 'مفعّلة' : 'مقفولة'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{net.hidden ? 'مخفية' : 'ظاهرة'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{net.security}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Reboot Card */}
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center">
              <Power className="w-5 h-5" aria-hidden="true" />
            </div>
            <h2 className="text-base font-bold text-slate-900">إعادة تشغيل الراوتر</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              مفيدة عند بطء الإنترنت أو تجمّد الاتصال. ينقطع الواي فاي لمدة دقيقة إلى دقيقتين ثم يعود تلقائياً.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setConfirmReboot(true)}
            className="w-full min-h-[46px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-[0.98] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Power className="w-4 h-4" />
            <span>إعادة تشغيل الآن</span>
          </button>
        </section>
      </div>

      {/* Quick Tools Grid */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-violet-50 text-[#5B2D90] flex items-center justify-center shrink-0">
            <Cpu className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">اختصارات سريعة للراوتر</h2>
            <p className="text-xs text-slate-500">افتح أي إعداد متقدم مباشرة بضغطة واحدة</p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {quickActions.map((act) => {
            const Icon = act.icon;
            return (
              <button
                key={act.id}
                type="button"
                onClick={act.onClick}
                className="min-h-[76px] p-3.5 rounded-xl bg-slate-50 hover:bg-slate-100 active:scale-[0.98] text-right flex items-start gap-3 transition-all"
              >
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${getQuickColor(
                    act.color
                  )}`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                    {act.label}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 truncate">{act.sub}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Hardware Capabilities of Huawei DN8245V-56 */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            أبرز مميزات راوترك (Huawei DN8245V-56)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            مواصفات حقيقية يدعمها الموديل لتستفيد من الراوتر بأقصى شكل
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {DN8245V_HARDWARE_FEATURES.map((feat) => {
            const Icon = FEATURE_ICON_MAP[feat.id as keyof typeof FEATURE_ICON_MAP] || Wifi;
            return (
              <div
                key={feat.id}
                className="p-3.5 rounded-xl bg-slate-50 flex items-start gap-3"
              >
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                    COLOR_STYLES[feat.color]
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900">{feat.title}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed mt-0.5">
                    {feat.detail}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* In-App Reboot Confirmation Dialog */}
      {confirmReboot && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reboot-dialog-title"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !rebooting && setConfirmReboot(false)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-2xl p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center">
              <Power className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h3 id="reboot-dialog-title" className="text-base font-bold text-slate-900">
                تأكيد إعادة تشغيل الراوتر؟
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                سينفصل الإنترنت عن جميع الأجهزة بالمنزل لمدة دقيقة إلى دقيقتين ثم يعود تلقائياً.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={rebooting}
                onClick={() => setConfirmReboot(false)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={rebooting}
                onClick={handleConfirmReboot}
                className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-sm font-semibold text-white disabled:opacity-60"
              >
                {rebooting ? 'جاري الإرسال...' : 'نعم، أعد التشغيل'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
