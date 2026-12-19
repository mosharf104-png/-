import { useEffect, useState } from 'react';
import {
  BarChart3,
  CalendarClock,
  Code2,
  Gauge,
  Globe,
  LogOut,
  Smartphone,
} from 'lucide-react';
import {
  AccessSchedule,
  AppView,
  CommandLogEntry,
  ConnectedDevice,
  ConnectionMode,
  RouterCredentials,
} from './types/router';
import { PREVIEW_DEVICES } from './data/huaweiDn8245v';
import {
  clearSavedCredentials,
  loadBlockedMacs,
  loadCredentials,
  loadDeviceAliases,
  loadSchedules,
  loadSpeedPlans,
  saveBlockedMacs,
  saveCredentials,
  saveDeviceAliases,
  saveSchedules,
  saveSpeedPlans,
  SpeedPlanMap,
} from './lib/storage';
import {
  attemptRouterLogin,
  buildBlockMacRequestSpec,
  buildLoginRequestSpec,
  buildScheduleRequestSpec,
  fetchLiveDevices,
  hasNativeAndroidBridge,
  normalizeRouterHost,
  setNativeMacBlocked,
} from './lib/huaweiClient';
import routerIconUrl from './assets/images/we_router_icon.png';
import { LoginScreen } from './components/LoginScreen';
import { DevicesView } from './components/DevicesView';
import { SpeedControlView } from './components/SpeedControlView';
import { ScheduleView } from './components/ScheduleView';
import { UsageView } from './components/UsageView';
import { RouterWebView } from './components/RouterWebView';
import { ApiGuideView } from './components/ApiGuideView';

const NAV_ITEMS: {
  id: AppView;
  label: string;
  shortLabel: string;
  icon: typeof Smartphone;
}[] = [
  { id: 'devices', label: 'الأجهزة المتصلة', shortLabel: 'الأجهزة', icon: Smartphone },
  { id: 'schedules', label: 'الجدول الزمني', shortLabel: 'الجدول', icon: CalendarClock },
  { id: 'speed', label: 'تحديد السرعة', shortLabel: 'السرعة', icon: Gauge },
  { id: 'usage', label: 'استهلاك البيانات', shortLabel: 'الاستهلاك', icon: BarChart3 },
  { id: 'router-web', label: 'صفحة الراوتر', shortLabel: 'الراوتر', icon: Globe },
  { id: 'api', label: 'مسارات الـ API', shortLabel: 'API', icon: Code2 },
];

const VIEW_TITLES: Record<AppView, string> = {
  devices: 'الأجهزة المتصلة',
  speed: 'تحديد السرعة لكل جهاز',
  schedules: 'الجدول الزمني للإنترنت',
  usage: 'استهلاك البيانات',
  'router-web': 'صفحة الراوتر الأصلية',
  api: 'مسارات الـ API وتقرير الدعم',
};

function applyLocalOverrides(
  baseDevices: ConnectedDevice[],
  aliases: Record<string, string>,
  blockedMacs: string[] | null,
  isLive: boolean
): ConnectedDevice[] {
  return baseDevices.map((d) => ({
    ...d,
    alias: aliases[d.mac] || d.alias,
    // In live mode, trust the router's actual MAC filter list!
    blocked: isLive ? d.blocked : blockedMacs ? blockedMacs.includes(d.mac) : d.blocked,
  }));
}

export default function App() {
  const [credentials, setCredentials] = useState<RouterCredentials>(() =>
    loadCredentials()
  );
  const [mode, setMode] = useState<ConnectionMode>('disconnected');
  const [activeView, setActiveView] = useState<AppView>('devices');
  const [routerWebPath, setRouterWebPath] = useState<string>('/');
  const [scheduleTargetMac, setScheduleTargetMac] = useState<string | null>(null);

  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [aliases, setAliases] = useState<Record<string, string>>(() =>
    loadDeviceAliases()
  );
  const [blockedMacs, setBlockedMacs] = useState<string[] | null>(() =>
    loadBlockedMacs()
  );
  const [rawDevices, setRawDevices] = useState<ConnectedDevice[]>(PREVIEW_DEVICES);
  const [schedules, setSchedules] = useState<AccessSchedule[]>(() =>
    loadSchedules()
  );
  const [speedPlans, setSpeedPlans] = useState<SpeedPlanMap>(() =>
    loadSpeedPlans()
  );
  const [commandLog, setCommandLog] = useState<CommandLogEntry[]>([]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [toast]);

  const devices = applyLocalOverrides(
    rawDevices,
    aliases,
    blockedMacs,
    mode === 'live'
  );

  const pushLog = (entry: CommandLogEntry) => {
    setCommandLog((prev) => [entry, ...prev].slice(0, 20));
  };

  const loadLiveDevicesList = async (proxyUrl: string) => {
    const res = await fetchLiveDevices(proxyUrl);
    if (res && res.devices.length > 0) {
      setRawDevices(res.devices);
      return res.devices.length;
    }
    if (res) {
      setRawDevices([]);
      return 0;
    }
    return null;
  };

  const handleLogin = async (creds: RouterCredentials) => {
    const normalized: RouterCredentials = {
      ...creds,
      host: normalizeRouterHost(creds.host),
    };
    setCredentials(normalized);
    saveCredentials(normalized);
    setLoginLoading(true);
    setLoginError(null);
    pushLog(buildLoginRequestSpec(normalized));

    // Allow React to paint loading indicator before synchronous Android bridge call
    await new Promise((r) => window.setTimeout(r, 40));

    const result = await attemptRouterLogin(normalized);

    if (result.ok) {
      setMode('live');
      setActiveView('devices');
      const count = await loadLiveDevicesList(normalized.proxyUrl);
      if (count !== null && count > 0) {
        setToast(`تم الاتصال بالراوتر وجلب ${count} جهاز فعلي!`);
      } else if (count === 0) {
        setToast(
          'تم الاتصال بالراوتر، لكن لم تُقرأ قائمة الأجهزة تلقائياً. افتح «صفحة الراوتر» للتحقق.'
        );
      } else {
        setToast(result.message);
      }
    } else {
      setLoginError(result.message);
    }
    setLoginLoading(false);
  };

  const handleEnterPreview = (creds: RouterCredentials) => {
    const normalized: RouterCredentials = {
      ...creds,
      host: normalizeRouterHost(creds.host),
    };
    setCredentials(normalized);
    saveCredentials(normalized);
    setLoginError(null);
    setRawDevices(PREVIEW_DEVICES);
    setMode('preview');
    setActiveView('devices');
    setToast('تم الدخول في وضع المعاينة ببيانات تجريبية واضحة.');
  };

  const handleOpenRouterWebFromLogin = (creds: RouterCredentials) => {
    const normalized: RouterCredentials = {
      ...creds,
      host: normalizeRouterHost(creds.host),
    };
    setCredentials(normalized);
    saveCredentials(normalized);
    setLoginError(null);
    setMode('preview');
    setRouterWebPath('/');
    setActiveView('router-web');
  };

  const handleClearSaved = () => {
    clearSavedCredentials();
    setCredentials({
      host: '192.168.1.1',
      username: 'admin',
      password: '',
      rememberPassword: true,
      proxyUrl: '',
    });
    setToast('تم مسح بيانات الدخول المحفوظة من هذا الجهاز.');
  };

  const handleLogout = () => {
    setMode('disconnected');
    setLoginError(null);
  };

  const handleRefreshDevices = async () => {
    setRefreshing(true);
    await new Promise((r) => window.setTimeout(r, 40));
    if (mode === 'live') {
      const count = await loadLiveDevicesList(credentials.proxyUrl);
      if (count !== null) {
        setToast(`تم تحديث القائمة من الراوتر (${count} جهاز).`);
      } else {
        setToast('تعذّر تحديث القائمة من الراوتر. تأكد من الاتصال بالواي فاي.');
      }
    } else {
      await new Promise((r) => window.setTimeout(r, 350));
      setToast('تم تحديث بيانات المعاينة.');
    }
    setRefreshing(false);
  };

  const handleToggleBlock = async (mac: string) => {
    const target = devices.find((d) => d.mac === mac);
    if (!target) return;
    const willBlock = !target.blocked;

    if (mode === 'live' && hasNativeAndroidBridge()) {
      const res = setNativeMacBlocked(mac, willBlock);
      pushLog(buildBlockMacRequestSpec(credentials.host, mac, willBlock, res?.message));
      if (res?.ok) {
        setRawDevices((prev) =>
          prev.map((d) =>
            d.mac === mac ? { ...d, blocked: willBlock, online: willBlock ? false : d.online } : d
          )
        );
        setToast(
          willBlock
            ? `تم إرسال أمر حظر "${target.alias || target.hostname}" للراوتر.`
            : `تم إرسال أمر فك حظر "${target.alias || target.hostname}" للراوتر.`
        );
        window.setTimeout(() => {
          void loadLiveDevicesList(credentials.proxyUrl);
        }, 1200);
      } else {
        setToast(
          res?.message ||
            'تعذّر تنفيذ الحظر عبر API — جرّب فتح قسم «حظر MAC» في تبويب صفحة الراوتر.'
        );
      }
      return;
    }

    const currentBlockedSet = new Set(
      blockedMacs ?? rawDevices.filter((d) => d.blocked).map((d) => d.mac)
    );
    if (willBlock) currentBlockedSet.add(mac);
    else currentBlockedSet.delete(mac);

    const updatedList = Array.from(currentBlockedSet);
    setBlockedMacs(updatedList);
    saveBlockedMacs(updatedList);

    pushLog(buildBlockMacRequestSpec(credentials.host, mac, willBlock));

    setToast(
      willBlock
        ? `تم وضع "${target.alias || target.hostname}" في قائمة الحظر (معاينة محلية).`
        : `تم فك الحظر عن "${target.alias || target.hostname}" (معاينة محلية).`
    );
  };

  const handleRenameDevice = (mac: string, newAlias: string) => {
    const next = { ...aliases };
    if (newAlias) next[mac] = newAlias;
    else delete next[mac];
    setAliases(next);
    saveDeviceAliases(next);
    setToast('تم حفظ الاسم محلياً.');
  };

  const handleAddSchedule = (schedule: AccessSchedule) => {
    const next = [schedule, ...schedules];
    setSchedules(next);
    saveSchedules(next);
    pushLog(buildScheduleRequestSpec(credentials.host, schedule));
    setToast('تم حفظ الجدول الزمني وتجهيز أمر الرقابة الأبوية.');
  };

  const handleToggleSchedule = (id: string) => {
    const next = schedules.map((s) =>
      s.id === id ? { ...s, enabled: !s.enabled } : s
    );
    setSchedules(next);
    saveSchedules(next);
  };

  const handleDeleteSchedule = (id: string) => {
    const next = schedules.filter((s) => s.id !== id);
    setSchedules(next);
    saveSchedules(next);
    setToast('تم حذف الجدول الزمني.');
  };

  const handleSaveSpeedPlan = (mac: string, down: number, up: number) => {
    const next: SpeedPlanMap = {
      ...speedPlans,
      [mac]: { downloadMbps: down, uploadMbps: up },
    };
    setSpeedPlans(next);
    saveSpeedPlans(next);
  };

  const handleOpenRouterShortcut = (path: string) => {
    setRouterWebPath(path);
    setActiveView('router-web');
  };

  const handleJumpToSchedule = (mac: string) => {
    setScheduleTargetMac(mac);
    setActiveView('schedules');
  };

  if (mode === 'disconnected') {
    return (
      <LoginScreen
        initialCredentials={credentials}
        loading={loginLoading}
        errorMessage={loginError}
        onLogin={handleLogin}
        onEnterPreview={handleEnterPreview}
        onOpenRouterWeb={handleOpenRouterWebFromLogin}
        onClearSaved={handleClearSaved}
      />
    );
  }

  return (
    <div className="min-h-dvh bg-[#F5F7FA] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-l border-slate-200 p-4 sticky top-0 h-dvh">
        <div className="flex items-center gap-3 px-2 py-2 mb-5">
          <img
            src={routerIconUrl}
            alt="شعار مدير راوتر WE"
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-xl object-cover shrink-0 shadow-xs"
          />
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-900 truncate">
              راوتر WE
            </div>
            <div className="text-xs text-slate-500 font-mono dir-ltr text-right truncate">
              {credentials.host}
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1" aria-label="التنقل الرئيسي">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`w-full min-h-[44px] px-3 py-2 rounded-xl text-sm font-semibold flex items-center gap-3 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#F3EEF9] text-[#5B2D90]'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="pt-4 mt-4 border-t border-slate-100 space-y-2">
          <div className="px-2 text-xs text-slate-500">
            الوضع:{' '}
            <span className="font-semibold text-slate-800">
              {mode === 'live' ? 'متصل فعلياً بالراوتر' : 'معاينة (تجريبي)'}
            </span>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>تغيير بيانات الدخول</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="min-w-0 flex items-center gap-2.5">
            <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
              {VIEW_TITLES[activeView]}
            </h1>
            <span className="text-xs text-slate-400" aria-hidden="true">
              ·
            </span>
            <span className="text-xs text-slate-500 whitespace-nowrap font-medium">
              {mode === 'live' ? 'متصل فعلياً' : 'معاينة'}
            </span>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="lg:hidden min-h-[40px] px-3 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <LogOut className="w-4 h-4" />
            <span>الدخول</span>
          </button>
        </header>

        <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-5 pb-24 lg:pb-8">
          {mode === 'preview' && activeView !== 'router-web' && activeView !== 'api' && (
            <div className="mb-4 px-4 py-2.5 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
              <span>
                أنت تتصفح <strong>وضع المعاينة التجريبي</strong> (بيانات غير حقيقية).
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="font-semibold text-[#5B2D90] hover:underline whitespace-nowrap"
              >
                تسجيل الدخول للراوتر
              </button>
            </div>
          )}

          {toast && (
            <div
              role="status"
              className="mb-4 px-4 py-3 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-medium"
            >
              {toast}
            </div>
          )}

          {activeView === 'devices' && (
            <DevicesView
              devices={devices}
              mode={mode}
              refreshing={refreshing}
              onRefresh={handleRefreshDevices}
              onToggleBlock={handleToggleBlock}
              onRenameDevice={handleRenameDevice}
              onJumpToSchedule={handleJumpToSchedule}
              onJumpToSpeed={() => setActiveView('speed')}
            />
          )}

          {activeView === 'speed' && (
            <SpeedControlView
              devices={devices}
              speedPlans={speedPlans}
              onSaveSpeedPlan={handleSaveSpeedPlan}
              onOpenRouterShortcut={handleOpenRouterShortcut}
            />
          )}

          {activeView === 'schedules' && (
            <ScheduleView
              key={scheduleTargetMac || 'default-schedule'}
              devices={devices}
              schedules={schedules}
              preselectedMac={scheduleTargetMac}
              onAddSchedule={handleAddSchedule}
              onToggleSchedule={handleToggleSchedule}
              onDeleteSchedule={handleDeleteSchedule}
              onOpenRouterShortcut={handleOpenRouterShortcut}
            />
          )}

          {activeView === 'usage' && (
            <UsageView onOpenRouterShortcut={handleOpenRouterShortcut} />
          )}

          {activeView === 'router-web' && (
            <RouterWebView
              credentials={credentials}
              initialPath={routerWebPath}
            />
          )}

          {activeView === 'api' && <ApiGuideView commandLog={commandLog} />}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="تنقل الموبايل"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-6 items-center px-1 pt-1 pb-safe"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-lg transition-colors ${
                active ? 'text-[#5B2D90]' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2.4 : 1.9} />
              <span className="text-[10px] font-semibold leading-none whitespace-nowrap">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
