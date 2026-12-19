import { useMemo, useState, FormEvent } from 'react';
import {
  Ban,
  Cable,
  CalendarClock,
  Check,
  CheckCircle2,
  Gamepad2,
  Info,
  Laptop,
  Lock,
  Pencil,
  Plus,
  PowerOff,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2,
  Tv,
  Wifi,
  X,
} from 'lucide-react';
import {
  ConnectedDevice,
  ConnectionMode,
  MacFilterMode,
  MacFilterState,
} from '../types/router';

interface DevicesViewProps {
  devices: ConnectedDevice[];
  knownMacs: string[];
  blockedMacList: string[];
  allowedMacList: string[];
  activeRouterFilterMode: MacFilterState;
  selfDeviceMac: string | null;
  selfDeviceAutoDetected: boolean;
  mode: ConnectionMode;
  refreshing: boolean;
  diagnosticText?: string | null;
  onRefresh: () => void;
  onToggleBlacklistMac: (mac: string) => void;
  onToggleWhitelistMac: (mac: string) => void;
  onAddManualMac: (list: MacFilterMode, mac: string) => void;
  onAllowAllKnown: () => void;
  onActivateFilterMode: (targetMode: MacFilterState) => void;
  onSetSelfDevice: (mac: string | null) => void;
  onRenameDevice: (mac: string, newAlias: string) => void;
  onTrustDevice: (mac: string) => void;
  onTrustAllDevices: () => void;
  onJumpToSchedule: (mac: string) => void;
}

type DeviceFilter = 'all' | 'online' | 'listed' | 'new';

function DeviceIcon({ category }: { category: ConnectedDevice['category'] }) {
  const cls = 'w-5 h-5';
  switch (category) {
    case 'phone':
      return <Smartphone className={cls} aria-hidden="true" />;
    case 'laptop':
      return <Laptop className={cls} aria-hidden="true" />;
    case 'tv':
      return <Tv className={cls} aria-hidden="true" />;
    case 'tablet':
      return <Tablet className={cls} aria-hidden="true" />;
    case 'console':
      return <Gamepad2 className={cls} aria-hidden="true" />;
    default:
      return <Wifi className={cls} aria-hidden="true" />;
  }
}

function getCategoryIconClasses(
  device: ConnectedDevice,
  activeTab: MacFilterMode,
  isAllowed: boolean
): string {
  if (activeTab === 'whitelist') {
    return isAllowed ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500';
  }
  if (device.blocked) return 'bg-rose-50 text-rose-700';
  if (!device.online) return 'bg-slate-100 text-slate-500';
  switch (device.category) {
    case 'phone':
      return 'bg-violet-50 text-violet-700';
    case 'laptop':
      return 'bg-sky-50 text-sky-700';
    case 'tv':
      return 'bg-cyan-50 text-cyan-700';
    case 'tablet':
      return 'bg-amber-50 text-amber-700';
    case 'console':
      return 'bg-emerald-50 text-emerald-700';
    default:
      return 'bg-indigo-50 text-indigo-700';
  }
}

function isValidMac(input: string): boolean {
  return /^([0-9A-Fa-f]{2}[:\-]){5}[0-9A-Fa-f]{2}$/.test(input.trim());
}

export function DevicesView({
  devices,
  knownMacs,
  blockedMacList,
  allowedMacList,
  activeRouterFilterMode,
  selfDeviceMac,
  selfDeviceAutoDetected,
  mode,
  refreshing,
  diagnosticText,
  onRefresh,
  onToggleBlacklistMac,
  onToggleWhitelistMac,
  onAddManualMac,
  onAllowAllKnown,
  onActivateFilterMode,
  onSetSelfDevice,
  onRenameDevice,
  onTrustDevice,
  onTrustAllDevices,
  onJumpToSchedule,
}: DevicesViewProps) {
  const [listTab, setListTab] = useState<MacFilterMode>('blacklist');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<DeviceFilter>('all');
  const [editingMac, setEditingMac] = useState<string | null>(null);
  const [draftAlias, setDraftAlias] = useState('');
  const [expandedMac, setExpandedMac] = useState<string | null>(null);
  const [manualMacInput, setManualMacInput] = useState('');
  const [manualMacError, setManualMacError] = useState<string | null>(null);
  const [confirmWhitelistModal, setConfirmWhitelistModal] = useState(false);
  const [pendingAction, setPendingAction] = useState<
    | {
        type: 'block' | 'block-manual' | 'remove-whitelist';
        mac: string;
        label: string;
        ip?: string;
      }
    | null
  >(null);

  const knownSet = useMemo(
    () => new Set(knownMacs.map((m) => m.toUpperCase())),
    [knownMacs]
  );
  const blockedSet = useMemo(
    () => new Set(blockedMacList.map((m) => m.toUpperCase())),
    [blockedMacList]
  );
  const allowedSet = useMemo(
    () => new Set(allowedMacList.map((m) => m.toUpperCase())),
    [allowedMacList]
  );

  const deviceMacSet = useMemo(
    () => new Set(devices.map((d) => d.mac.toUpperCase())),
    [devices]
  );

  const isStranger = (d: ConnectedDevice) =>
    knownSet.size > 0 && !knownSet.has(d.mac.toUpperCase()) && !blockedSet.has(d.mac.toUpperCase());

  const counts = useMemo(() => {
    const online = devices.filter((d) => d.online && !d.blocked).length;
    const blocked = blockedMacList.length;
    const allowed = allowedMacList.length;
    const strangers = devices.filter((d) => isStranger(d)).length;
    return { all: devices.length, online, blocked, allowed, strangers };
  }, [devices, blockedMacList, allowedMacList, knownSet, blockedSet]);

  const manualOnlyMacs = useMemo(() => {
    const target = listTab === 'whitelist' ? allowedMacList : blockedMacList;
    return target.filter((m) => !deviceMacSet.has(m.toUpperCase()));
  }, [listTab, allowedMacList, blockedMacList, deviceMacSet]);

  const filteredDevices = useMemo(() => {
    const q = query.trim().toLowerCase();
    return devices
      .filter((d) => {
        const upper = d.mac.toUpperCase();
        if (filter === 'online' && (!d.online || d.blocked)) return false;
        if (filter === 'listed') {
          if (listTab === 'blacklist' && !blockedSet.has(upper)) return false;
          if (listTab === 'whitelist' && !allowedSet.has(upper)) return false;
        }
        if (filter === 'new' && !isStranger(d)) return false;
        if (!q) return true;
        return (
          (d.alias || '').toLowerCase().includes(q) ||
          d.hostname.toLowerCase().includes(q) ||
          d.ip.toLowerCase().includes(q) ||
          d.mac.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const sa = isStranger(a) ? 1 : 0;
        const sb = isStranger(b) ? 1 : 0;
        if (sa !== sb) return sb - sa;
        if (listTab === 'whitelist') {
          const aa = allowedSet.has(a.mac.toUpperCase()) ? 1 : 0;
          const ab = allowedSet.has(b.mac.toUpperCase()) ? 1 : 0;
          if (aa !== ab) return ab - aa;
        } else {
          if (a.blocked !== b.blocked) return a.blocked ? 1 : -1;
        }
        if (a.online !== b.online) return a.online ? -1 : 1;
        return 0;
      });
  }, [devices, filter, query, listTab, knownSet, blockedSet, allowedSet]);

  const startEdit = (device: ConnectedDevice) => {
    setEditingMac(device.mac);
    setDraftAlias(device.alias || device.hostname);
  };

  const commitEdit = (mac: string) => {
    onRenameDevice(mac, draftAlias.trim());
    setEditingMac(null);
  };

  const selfDeviceObj = useMemo(
    () =>
      selfDeviceMac
        ? devices.find((d) => d.mac.toUpperCase() === selfDeviceMac.toUpperCase()) || null
        : null,
    [devices, selfDeviceMac]
  );

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = manualMacInput.trim().toUpperCase().replace(/-/g, ':');
    if (!isValidMac(cleaned)) {
      setManualMacError('صيغة MAC غير صحيحة (مثال: AA:BB:CC:DD:EE:FF).');
      return;
    }
    if (listTab === 'blacklist' && selfDeviceMac && cleaned === selfDeviceMac.toUpperCase()) {
      setManualMacError('ممنوع: هذا عنوان MAC الخاص بجهازك المحمي من الحظر.');
      return;
    }
    setManualMacError(null);
    if (listTab === 'blacklist') {
      const dev = devices.find((d) => d.mac.toUpperCase() === cleaned);
      setPendingAction({
        type: 'block-manual',
        mac: cleaned,
        label: dev?.alias || dev?.hostname || cleaned,
        ip: dev?.ip,
      });
      setManualMacInput('');
      return;
    }
    onAddManualMac(listTab, cleaned);
    setManualMacInput('');
  };

  return (
    <div className="space-y-5">
      {/* Compact Colorful Stats Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-2">
          <div>
            <div className="text-xs text-slate-500 whitespace-nowrap">الإجمالي</div>
            <div className="text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
              {counts.all}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-violet-50 text-violet-700 flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-2">
          <div>
            <div className="text-xs text-slate-500 whitespace-nowrap">متصل الآن</div>
            <div className="text-2xl font-bold text-emerald-700 tabular-nums mt-0.5">
              {counts.online}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <Wifi className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-2">
          <div>
            <div className="text-xs text-slate-500 whitespace-nowrap">
              {listTab === 'whitelist' ? 'مسموح (بيضاء)' : 'محظور (سوداء)'}
            </div>
            <div
              className={`text-2xl font-bold tabular-nums mt-0.5 ${
                listTab === 'whitelist' ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {listTab === 'whitelist' ? counts.allowed : counts.blocked}
            </div>
          </div>
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              listTab === 'whitelist'
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-rose-50 text-rose-700'
            }`}
          >
            {listTab === 'whitelist' ? (
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Ban className="w-5 h-5" aria-hidden="true" />
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-2">
          <div>
            <div className="text-xs text-slate-500 whitespace-nowrap">أجهزة جديدة</div>
            <div className="text-2xl font-bold text-amber-700 tabular-nums mt-0.5">
              {counts.strangers}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>
      </div>

      {/* 3-Way Mutually Exclusive Router Filter Control: OFF | Blacklist | Whitelist */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              وضع فلترة الواي فاي على الراوتر
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              وضع واحد فقط يعمل في نفس الوقت — يمكنك إيقاف الفلترة بالكامل أو التبديل بين السوداء والبيضاء.
            </p>
          </div>
          <span
            className={`text-xs font-bold whitespace-nowrap ${
              activeRouterFilterMode === 'whitelist'
                ? 'text-emerald-700'
                : activeRouterFilterMode === 'blacklist'
                ? 'text-rose-700'
                : 'text-slate-500'
            }`}
          >
            {activeRouterFilterMode === 'whitelist'
              ? 'الحالي: البيضاء'
              : activeRouterFilterMode === 'blacklist'
              ? 'الحالي: السوداء'
              : 'الحالي: موقوفة'}
          </span>
        </div>

        <div
          role="radiogroup"
          aria-label="وضع فلترة MAC"
          className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100"
        >
          <button
            type="button"
            role="radio"
            aria-checked={activeRouterFilterMode === 'off'}
            onClick={() => onActivateFilterMode('off')}
            className={`min-h-[44px] px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
              activeRouterFilterMode === 'off'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PowerOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>إيقاف</span>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={activeRouterFilterMode === 'blacklist'}
            onClick={() => {
              setListTab('blacklist');
              setFilter('all');
              onActivateFilterMode('blacklist');
            }}
            className={`min-h-[44px] px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
              activeRouterFilterMode === 'blacklist'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-rose-700'
            }`}
          >
            <Ban className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>السوداء</span>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={activeRouterFilterMode === 'whitelist'}
            onClick={() => {
              setListTab('whitelist');
              setFilter('all');
              if (activeRouterFilterMode !== 'whitelist') {
                setConfirmWhitelistModal(true);
              }
            }}
            className={`min-h-[44px] px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
              activeRouterFilterMode === 'whitelist'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'text-slate-600 hover:text-emerald-700'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>البيضاء</span>
          </button>
        </div>
      </section>

      {/* Self-Device Protection Status Bar */}
      <section
        className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${
          selfDeviceMac
            ? 'bg-sky-50/70 border-sky-200'
            : 'bg-slate-50 border-slate-200'
        }`}
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
              selfDeviceMac
                ? 'bg-sky-100 text-sky-700'
                : 'bg-slate-200/80 text-slate-600'
            }`}
          >
            <Shield className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            {selfDeviceMac ? (
              <>
                <div className="text-xs sm:text-sm font-bold text-sky-950">
                  جهازك محمي من الحظر تلقائياً
                  {selfDeviceAutoDetected ? ' · اكتشاف تلقائي' : ' · محدد يدوياً'}
                </div>
                <div className="text-[11px] text-sky-900/80 font-mono dir-ltr text-right truncate">
                  {selfDeviceObj ? `${selfDeviceObj.alias || selfDeviceObj.hostname} — ` : ''}
                  {selfDeviceMac}
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-700 leading-relaxed">
                اضغط <strong>«هذا جهازي»</strong> أمام تليفونك لحمايته من الحظر بالخطأ (داخل تطبيق الأندرويد يُكتشف تلقائياً).
              </p>
            )}
          </div>
        </div>
        {selfDeviceMac && !selfDeviceAutoDetected && (
          <button
            type="button"
            onClick={() => onSetSelfDevice(null)}
            className="min-h-[34px] px-3 rounded-lg bg-white border border-sky-200 hover:bg-sky-100 text-xs font-semibold text-sky-800 whitespace-nowrap shrink-0 transition-colors"
          >
            تغيير
          </button>
        )}
      </section>

      {/* Explicit Two Separate Tabs for Preparing/Viewing Either List */}
      <div
        role="tablist"
        aria-label="قوائم التحكم بالأجهزة"
        className="grid grid-cols-2 gap-2.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={listTab === 'blacklist'}
          onClick={() => {
            setListTab('blacklist');
            setFilter('all');
            setManualMacError(null);
          }}
          className={`min-h-[56px] px-3.5 py-2.5 rounded-2xl border text-right flex items-center gap-3 transition-all active:scale-[0.98] ${
            listTab === 'blacklist'
              ? 'bg-white border-rose-300 shadow-xs'
              : 'bg-white/70 border-slate-200 hover:bg-white'
          }`}
        >
          <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
            <Ban className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">
              القائمة السوداء
            </div>
            <div className="text-[11px] text-slate-500 truncate tabular-nums">
              حظر ({counts.blocked})
              {activeRouterFilterMode === 'blacklist' ? ' · شغّالة' : ''}
            </div>
          </div>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={listTab === 'whitelist'}
          onClick={() => {
            setListTab('whitelist');
            setFilter('all');
            setManualMacError(null);
          }}
          className={`min-h-[56px] px-3.5 py-2.5 rounded-2xl border text-right flex items-center gap-3 transition-all active:scale-[0.98] ${
            listTab === 'whitelist'
              ? 'bg-white border-emerald-300 shadow-xs'
              : 'bg-white/70 border-slate-200 hover:bg-white'
          }`}
        >
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">
              القائمة البيضاء
            </div>
            <div className="text-[11px] text-slate-500 truncate tabular-nums">
              سماح فقط ({counts.allowed})
              {activeRouterFilterMode === 'whitelist' ? ' · شغّالة' : ''}
            </div>
          </div>
        </button>
      </div>

      {/* Helpful Context Strip for the Active Tab */}
      {listTab === 'whitelist' && (
        <section className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-xs sm:text-sm text-emerald-950 leading-relaxed">
              تمنع أي جهاز غير مضاف هنا حتى لو استخدم <strong>MAC عشوائي</strong>. جهّز أجهزتك أولاً ثم اضغط <strong>«البيضاء»</strong> بالأعلى.
            </p>
          </div>
          <button
            type="button"
            onClick={onAllowAllKnown}
            className="min-h-[38px] px-3.5 rounded-xl bg-white border border-emerald-300 hover:bg-emerald-100 text-xs font-semibold text-emerald-900 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            <span>إضافة كل المعروفة</span>
          </button>
        </section>
      )}

      {/* New / Stranger Device Alert Bar */}
      {counts.strangers > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm text-amber-950 font-semibold">
            <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0" aria-hidden="true" />
            <span>
              تم رصد {counts.strangers} جهاز جديد غير مسجل ضمن أجهزتك المعروفة.
            </span>
          </div>
          <button
            type="button"
            onClick={onTrustAllDevices}
            className="min-h-[38px] px-3.5 rounded-xl bg-white border border-amber-300 hover:bg-amber-100 text-xs font-semibold text-amber-950 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors active:scale-[0.98]"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            <span>اعتماد الكل كمعروف</span>
          </button>
        </div>
      )}

      {/* Toolbar: Search + Manual MAC Entry + Filter Tabs + Refresh */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث بالاسم أو IP أو MAC..."
              className="w-full min-h-[44px] pr-10 pl-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#5B2D90]/20 focus:border-[#5B2D90]"
            />
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 active:scale-[0.98] text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 transition-all"
          >
            <RefreshCw className={`w-4 h-4 text-[#5B2D90] ${refreshing ? 'animate-spin' : ''}`} />
            <span>تحديث القائمة</span>
          </button>
        </div>

        {/* Manual MAC Add Row */}
        <form onSubmit={handleManualSubmit} className="pt-2 border-t border-slate-100 space-y-1.5">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={manualMacInput}
              onChange={(e) => setManualMacInput(e.target.value)}
              placeholder={
                listTab === 'whitelist'
                  ? 'أضف MAC للسماح به (مثال: AA:BB:CC:DD:EE:FF)'
                  : 'أضف MAC لحظره يدوياً (مثال: AA:BB:CC:DD:EE:FF)'
              }
              aria-label="إضافة عنوان MAC يدوياً"
              className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm font-mono dir-ltr text-left text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#5B2D90]/20 focus:border-[#5B2D90]"
            />
            <button
              type="submit"
              className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors ${
                listTab === 'whitelist'
                  ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                  : 'bg-rose-600 hover:bg-rose-700 text-white'
              }`}
            >
              <Plus className="w-4 h-4" />
              <span>{listTab === 'whitelist' ? 'سماح لـ MAC' : 'حظر MAC'}</span>
            </button>
          </div>
          {manualMacError && (
            <p className="text-xs font-semibold text-rose-700">{manualMacError}</p>
          )}
        </form>

        <div className="flex items-center justify-between flex-wrap gap-3">
          <div
            role="tablist"
            aria-label="تصفية الأجهزة"
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100"
          >
            {(
              [
                { id: 'all', label: `الكل (${counts.all})` },
                { id: 'online', label: `متصل (${counts.online})` },
                {
                  id: 'listed',
                  label:
                    listTab === 'whitelist'
                      ? `مسموح (${devices.filter((d) => allowedSet.has(d.mac.toUpperCase())).length})`
                      : `محظور (${devices.filter((d) => blockedSet.has(d.mac.toUpperCase())).length})`,
                },
                ...(counts.strangers > 0
                  ? [{ id: 'new' as const, label: `جديد (${counts.strangers})` }]
                  : []),
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={filter === item.id}
                onClick={() => setFilter(item.id)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
                  filter === item.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <span className="text-xs text-slate-500">
            {mode === 'preview' ? 'بيانات معاينة تجريبية' : 'مقروء مباشرة من الراوتر'}
          </span>
        </div>
      </div>

      {/* Manually Added Offline MACs */}
      {manualOnlyMacs.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
          <h3 className="text-xs font-bold text-slate-700">
            {listTab === 'whitelist'
              ? `عناوين MAC مضافة يدوياً للسماح (${manualOnlyMacs.length})`
              : `عناوين MAC مضافة يدوياً للحظر (${manualOnlyMacs.length})`}
          </h3>
          <div className="flex flex-wrap gap-2">
            {manualOnlyMacs.map((mac) => {
              const isSelfManual = Boolean(selfDeviceMac && mac.toUpperCase() === selfDeviceMac.toUpperCase());
              return (
                <div
                  key={mac}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-mono dir-ltr ${
                    isSelfManual
                      ? 'bg-sky-50 border-sky-200 text-sky-900'
                      : 'bg-slate-50 border-slate-200 text-slate-800'
                  }`}
                >
                  <span>{mac}</span>
                  {listTab === 'whitelist' && isSelfManual ? (
                    <Lock className="w-3.5 h-3.5 text-sky-700" aria-label="جهازك المحمي" />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (listTab === 'whitelist') {
                          setPendingAction({
                            type: 'remove-whitelist',
                            mac,
                            label: mac,
                          });
                        } else {
                          onToggleBlacklistMac(mac);
                        }
                      }}
                      aria-label={`إزالة ${mac}`}
                      className="text-slate-400 hover:text-rose-700 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Devices List */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {filteredDevices.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-800">
              {devices.length === 0 ? 'لم تُقرأ أجهزة من الراوتر بعد' : 'لا توجد أجهزة مطابقة'}
            </p>
            <p className="text-xs text-slate-500">
              {devices.length === 0
                ? 'اضغط «تحديث القائمة» أو راجع تفاصيل رد الراوتر بالأسفل.'
                : 'جرّب تغيير كلمة البحث أو التبديل إلى تبويب «الكل».'}
            </p>
            {devices.length === 0 && diagnosticText && (
              <pre className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-700 dir-ltr text-left overflow-x-auto whitespace-pre-wrap break-all">
                {diagnosticText}
              </pre>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filteredDevices.map((device) => {
              const upper = device.mac.toUpperCase();
              const isEditing = editingMac === device.mac;
              const isExpanded = expandedMac === device.mac;
              const stranger = isStranger(device);
              const isBlocked = blockedSet.has(upper);
              const isAllowed = allowedSet.has(upper);
              const isSelf = Boolean(selfDeviceMac && upper === selfDeviceMac.toUpperCase());

              return (
                <li
                  key={device.mac}
                  className={`p-4 sm:px-5 sm:py-4 transition-colors ${
                    isSelf ? 'bg-sky-50/40' : stranger ? 'bg-amber-50/40' : ''
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    {/* Device Identity */}
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div
                        className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${getCategoryIconClasses(
                          device,
                          listTab,
                          isAllowed
                        )}`}
                      >
                        <DeviceIcon category={device.category} />
                      </div>

                      <div className="min-w-0 flex-1">
                        {isEditing ? (
                          <div className="flex items-center gap-2 mb-1">
                            <input
                              type="text"
                              value={draftAlias}
                              onChange={(e) => setDraftAlias(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitEdit(device.mac);
                                if (e.key === 'Escape') setEditingMac(null);
                              }}
                              autoFocus
                              className="min-h-[38px] px-2.5 py-1 rounded-lg border border-[#5B2D90] text-sm font-semibold text-slate-900 bg-white focus:outline-none w-full max-w-[220px]"
                            />
                            <button
                              type="button"
                              onClick={() => commitEdit(device.mac)}
                              aria-label="حفظ الاسم"
                              className="min-w-[38px] min-h-[38px] rounded-lg bg-[#5B2D90] text-white flex items-center justify-center"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingMac(null)}
                              aria-label="إلغاء التعديل"
                              className="min-w-[38px] min-h-[38px] rounded-lg border border-slate-200 text-slate-600 flex items-center justify-center"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                              {device.alias || device.hostname}
                            </h3>
                            <button
                              type="button"
                              onClick={() => startEdit(device)}
                              aria-label="تعديل اسم الجهاز"
                              className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-[#5B2D90] hover:bg-violet-50 transition-colors shrink-0"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}

                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                          {listTab === 'whitelist' ? (
                            <span
                              className={`font-semibold ${
                                isAllowed ? 'text-emerald-700' : 'text-slate-500'
                              }`}
                            >
                              {isAllowed ? 'مسموح بالاتصال' : 'خارج القائمة'}
                            </span>
                          ) : (
                            <span
                              className={`font-semibold ${
                                isBlocked
                                  ? 'text-rose-700'
                                  : device.online
                                  ? 'text-emerald-700'
                                  : 'text-slate-500'
                              }`}
                            >
                              {isBlocked ? 'محظور' : device.online ? 'متصل' : 'غير متصل'}
                            </span>
                          )}
                          {isSelf && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-bold text-sky-700 inline-flex items-center gap-1">
                                <Shield className="w-3 h-3" aria-hidden="true" />
                                جهازي (محمي)
                              </span>
                            </>
                          )}
                          {stranger && !isSelf && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-bold text-amber-700">جهاز جديد</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            {device.connectionType === 'lan' ? (
                              <Cable className="w-3 h-3 text-sky-700" aria-hidden="true" />
                            ) : (
                              <Wifi
                                className={`w-3 h-3 ${
                                  device.connectionType === 'wifi-5g'
                                    ? 'text-indigo-700'
                                    : 'text-emerald-700'
                                }`}
                                aria-hidden="true"
                              />
                            )}
                            {device.connectionType === 'lan'
                              ? 'LAN'
                              : device.connectionType === 'wifi-5g'
                              ? 'Wi-Fi 5G'
                              : 'Wi-Fi 2.4G'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums dir-ltr">
                            {device.ip}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums dir-ltr">
                            {device.mac}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!selfDeviceMac && !isBlocked && (
                        <button
                          type="button"
                          onClick={() => onSetSelfDevice(device.mac)}
                          className="min-h-[44px] px-3 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors active:scale-[0.98]"
                        >
                          <Shield className="w-4 h-4" />
                          <span>هذا جهازي</span>
                        </button>
                      )}

                      {stranger && !isSelf && (
                        <button
                          type="button"
                          onClick={() => onTrustDevice(device.mac)}
                          className="min-h-[44px] px-3 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors active:scale-[0.98]"
                        >
                          <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                          <span>اعتماد</span>
                        </button>
                      )}

                      {!isSelf && (
                        <button
                          type="button"
                          onClick={() => onJumpToSchedule(device.mac)}
                          className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 active:scale-[0.98] text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-all"
                        >
                          <CalendarClock className="w-4 h-4 text-emerald-700" />
                          <span>جدولة</span>
                        </button>
                      )}

                      {listTab === 'whitelist' ? (
                        isSelf && isAllowed ? (
                          <button
                            type="button"
                            disabled
                            aria-label="جهازك محمي داخل القائمة البيضاء"
                            className="min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap min-w-[104px] bg-sky-50 text-sky-800 border border-sky-200 cursor-not-allowed"
                          >
                            <Lock className="w-4 h-4" />
                            <span>محمي</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              if (isAllowed) {
                                setPendingAction({
                                  type: 'remove-whitelist',
                                  mac: device.mac,
                                  label: device.alias || device.hostname,
                                  ip: device.ip,
                                });
                              } else {
                                onToggleWhitelistMac(device.mac);
                              }
                            }}
                            className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all active:scale-[0.98] min-w-[104px] ${
                              isAllowed
                                ? 'bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 border border-slate-200'
                                : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                            }`}
                          >
                            <ShieldCheck className="w-4 h-4" />
                            <span>{isAllowed ? 'إزالة' : 'سماح'}</span>
                          </button>
                        )
                      ) : isSelf && !isBlocked ? (
                        <button
                          type="button"
                          disabled
                          aria-label="جهازك محمي من الحظر"
                          className="min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap min-w-[104px] bg-sky-50 text-sky-800 border border-sky-200 cursor-not-allowed"
                        >
                          <Lock className="w-4 h-4" />
                          <span>محمي</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (isBlocked) {
                              onToggleBlacklistMac(device.mac);
                            } else {
                              setPendingAction({
                                type: 'block',
                                mac: device.mac,
                                label: device.alias || device.hostname,
                                ip: device.ip,
                              });
                            }
                          }}
                          className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all active:scale-[0.98] min-w-[104px] ${
                            isBlocked
                              ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                              : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                          }`}
                        >
                          <Ban className="w-4 h-4" />
                          <span>{isBlocked ? 'فك الحظر' : 'حظر'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedMac(isExpanded ? null : device.mac)
                        }
                        aria-label="تفاصيل الجهاز"
                        aria-expanded={isExpanded}
                        className={`min-w-[44px] min-h-[44px] rounded-xl border flex items-center justify-center transition-colors ${
                          isExpanded
                            ? 'border-[#5B2D90]/40 bg-[#F3EEF9] text-[#5B2D90]'
                            : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                        }`}
                      >
                        <Info className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="mt-3 pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
                        <div>
                          <span className="text-slate-400 block mb-0.5">
                            اسم المضيف بالراوتر
                          </span>
                          <span className="font-mono dir-ltr inline-block text-slate-800">
                            {device.hostname}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block mb-0.5">
                            حالة الإشارة / الاتصال
                          </span>
                          <span className="text-slate-800">
                            {device.signalLabel || device.leaseOrUptime}
                          </span>
                        </div>
                      </div>
                      {!isSelf && !selfDeviceAutoDetected && (
                        <button
                          type="button"
                          onClick={() => onSetSelfDevice(device.mac)}
                          className="min-h-[38px] px-3 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                          <Shield className="w-3.5 h-3.5" />
                          <span>تعيين كجهازي (محمي)</span>
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Safety Confirmation Modal Before Blocking or Removing from Whitelist */}
      {pendingAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="block-confirm-title"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPendingAction(null)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-2xl p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center">
              <Ban className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h3 id="block-confirm-title" className="text-base font-bold text-slate-900">
                {pendingAction.type === 'remove-whitelist'
                  ? 'تأكيد إزالة الجهاز من القائمة البيضاء'
                  : 'تأكيد حظر الجهاز'}
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {pendingAction.type === 'remove-whitelist'
                  ? 'سيتم إزالة هذا الجهاز من القائمة البيضاء، وإذا كانت مفعّلة سينفصل عنه الواي فاي فوراً.'
                  : 'هل أنت متأكد من حظر هذا الجهاز من شبكة الواي فاي؟ يمكنك فك الحظر عنه في أي وقت من القائمة السوداء.'}
              </p>
              <div className="mt-2 p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-0.5 text-xs">
                <div className="font-bold text-slate-900 truncate">{pendingAction.label}</div>
                <div className="font-mono text-slate-600 dir-ltr text-right">
                  {pendingAction.mac}
                  {pendingAction.ip && pendingAction.ip !== '0.0.0.0' ? ` · ${pendingAction.ip}` : ''}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  const act = pendingAction;
                  setPendingAction(null);
                  if (act.type === 'remove-whitelist') {
                    onToggleWhitelistMac(act.mac);
                  } else if (act.type === 'block-manual') {
                    onAddManualMac('blacklist', act.mac);
                  } else {
                    onToggleBlacklistMac(act.mac);
                  }
                }}
                className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-sm font-semibold text-white"
              >
                {pendingAction.type === 'remove-whitelist' ? 'تأكيد الإزالة' : 'تأكيد الحظر'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Safety Lockout Confirmation Modal for Whitelist Activation */}
      {confirmWhitelistModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="wl-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setConfirmWhitelistModal(false)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-2xl p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
              <ShieldAlert className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h3 id="wl-modal-title" className="text-base font-bold text-slate-900">
                تنبيه أمان قبل تفعيل القائمة البيضاء
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                في وضع القائمة البيضاء، أي جهاز غير موجود ضمن الـ{' '}
                <strong className="tabular-nums">{counts.allowed}</strong> جهاز المسموحين
                سينفصل عنه الواي فاي فوراً.
              </p>
              {selfDeviceMac ? (
                <p className="text-xs font-semibold text-sky-900 bg-sky-50 border border-sky-200 rounded-xl px-3 py-2">
                  جهازك المحمي (<span className="font-mono dir-ltr">{selfDeviceMac}</span>) سيُحفظ تلقائياً ضمن القائمة البيضاء.
                </p>
              ) : (
                <p className="text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  لم تحدد جهازك بعد — يُنصح بالضغط على «هذا جهازي» أو «إضافة كل المعروفة» أولاً.
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setConfirmWhitelistModal(false)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700"
              >
                رجوع
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmWhitelistModal(false);
                  onActivateFilterMode('whitelist');
                }}
                className="min-h-[44px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-sm font-semibold text-white"
              >
                تفعيل الآن
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
