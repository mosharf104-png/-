import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CalendarClock,
  Globe,
  LogOut,
  MoreHorizontal,
  Smartphone,
} from 'lucide-react';
import {
  AccessSchedule,
  AppView,
  CommandLogEntry,
  ConnectedDevice,
  ConnectionMode,
  LineStats,
  MacFilterMode,
  MacFilterState,
  RouterCredentials,
  WifiNetworkInfo,
} from './types/router';
import {
  PREVIEW_DEVICES,
  PREVIEW_LINE_STATS,
  PREVIEW_WIFI_NETWORKS,
} from './data/huaweiDn8245v';
import {
  clearSavedCredentials,
  loadAllowedMacs,
  loadBlockedMacs,
  loadCredentials,
  loadDeviceAliases,
  loadKnownMacs,
  loadMacFilterState,
  loadSchedules,
  loadSelfMac,
  saveAllowedMacs,
  saveBlockedMacs,
  saveCredentials,
  saveDeviceAliases,
  saveKnownMacs,
  saveMacFilterState,
  saveSchedules,
  saveSelfMac,
} from './lib/storage';
import {
  applyNativeParentalSchedule,
  attemptRouterLogin,
  buildBlockMacRequestSpec,
  buildFilterModeRequestSpec,
  buildLoginRequestSpec,
  buildRebootRequestSpec,
  buildScheduleRequestSpec,
  fetchLiveDevices,
  fetchLiveLineStats,
  fetchLiveWifiInfo,
  getNativeLocalIp,
  hasNativeAndroidBridge,
  HttpDebugRecord,
  logoutNativeRouter,
  normalizeRouterHost,
  setNativeMacBlocked,
  setNativeMacFilterMode,
  syncNativeProtectedMac,
  triggerNativeReboot,
} from './lib/huaweiClient';
import routerIconUrl from './assets/images/we_router_icon.png';
import { LoginScreen } from './components/LoginScreen';
import { DevicesView } from './components/DevicesView';
import { RouterToolsView } from './components/RouterToolsView';
import { ScheduleView } from './components/ScheduleView';
import { RouterWebView } from './components/RouterWebView';
import { MoreView } from './components/MoreView';

const NAV_ITEMS: {
  id: AppView;
  label: string;
  shortLabel: string;
  icon: typeof Smartphone;
  activeText: string;
  activeBg: string;
}[] = [
  {
    id: 'devices',
    label: 'الأجهزة المتصلة',
    shortLabel: 'الأجهزة',
    icon: Smartphone,
    activeText: 'text-[#5B2D90]',
    activeBg: 'bg-violet-50',
  },
  {
    id: 'network',
    label: 'الشبكة والأدوات',
    shortLabel: 'الشبكة',
    icon: Activity,
    activeText: 'text-sky-700',
    activeBg: 'bg-sky-50',
  },
  {
    id: 'schedules',
    label: 'الجدول الزمني',
    shortLabel: 'الجدول',
    icon: CalendarClock,
    activeText: 'text-emerald-700',
    activeBg: 'bg-emerald-50',
  },
  {
    id: 'router-web',
    label: 'صفحة الراوتر',
    shortLabel: 'الراوتر',
    icon: Globe,
    activeText: 'text-indigo-700',
    activeBg: 'bg-indigo-50',
  },
  {
    id: 'more',
    label: 'المزيد والتحميلات',
    shortLabel: 'المزيد',
    icon: MoreHorizontal,
    activeText: 'text-amber-700',
    activeBg: 'bg-amber-50',
  },
];

const VIEW_TITLES: Record<AppView, string> = {
  devices: 'الأجهزة المتصلة',
  network: 'الشبكة والأدوات',
  schedules: 'الجدول الزمني',
  'router-web': 'صفحة الراوتر الأصلية',
  more: 'التطبيق والتحميلات',
};

const EMPTY_LIVE_LINE_STATS: LineStats = {
  model: 'Huawei DN8245V-56',
  firmware: '—',
  uptime: '—',
  wanIp: '—',
  dns: '—',
  downSpeedMbps: '—',
  upSpeedMbps: '—',
  maxDownMbps: '—',
  maxUpMbps: '—',
  snrDownDb: '—',
  snrUpDb: '—',
  attenuationDownDb: '—',
  attenuationUpDb: '—',
  statusLabel: 'اضغط «تحديث الحالة» لقراءة الخط',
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
  const [lastLoginDebug, setLastLoginDebug] = useState<HttpDebugRecord | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshingLine, setRefreshingLine] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [aliases, setAliases] = useState<Record<string, string>>(() =>
    loadDeviceAliases()
  );
  const [blockedMacs, setBlockedMacs] = useState<string[] | null>(() =>
    loadBlockedMacs()
  );
  const [allowedMacs, setAllowedMacs] = useState<string[]>(() => loadAllowedMacs());
  const [routerFilterMode, setRouterFilterMode] = useState<MacFilterState>(() =>
    loadMacFilterState()
  );
  const [liveFilterMacs, setLiveFilterMacs] = useState<string[]>([]);
  const [knownMacs, setKnownMacs] = useState<string[]>(() => loadKnownMacs());
  const [savedSelfMac, setSavedSelfMac] = useState<string | null>(() => loadSelfMac());
  const [selfLocalIp, setSelfLocalIp] = useState<string | null>(() => getNativeLocalIp());
  const [rawDevices, setRawDevices] = useState<ConnectedDevice[]>(PREVIEW_DEVICES);
  const [lineStats, setLineStats] = useState<LineStats>(PREVIEW_LINE_STATS);
  const [wifiNetworks, setWifiNetworks] = useState<WifiNetworkInfo[]>(PREVIEW_WIFI_NETWORKS);
  const [schedules, setSchedules] = useState<AccessSchedule[]>(() =>
    loadSchedules()
  );
  const [diagnosticText, setDiagnosticText] = useState<string | null>(null);
  const [accountPrivilege, setAccountPrivilege] = useState<{
    level: string;
    isAdmin: boolean;
  } | null>(null);
  const [commandLog, setCommandLog] = useState<CommandLogEntry[]>([]);

  const appVersion = useMemo(() => {
    try {
      return window.AndroidRouter?.getVersionName?.() || '3.2.0';
    } catch {
      return '3.2.0';
    }
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [toast]);

  const devices = useMemo(
    () => applyLocalOverrides(rawDevices, aliases, blockedMacs, mode === 'live'),
    [rawDevices, aliases, blockedMacs, mode]
  );

  const autoDetectedSelfMac = useMemo(() => {
    if (!selfLocalIp || mode !== 'live') return null;
    const match = rawDevices.find(
      (d) => d.ip && d.ip !== '0.0.0.0' && d.ip === selfLocalIp
    );
    return match ? match.mac.toUpperCase().replace(/-/g, ':') : null;
  }, [selfLocalIp, rawDevices, mode]);

  const effectiveSelfMac = autoDetectedSelfMac || savedSelfMac;

  useEffect(() => {
    if (autoDetectedSelfMac && autoDetectedSelfMac !== savedSelfMac) {
      setSavedSelfMac(autoDetectedSelfMac);
      saveSelfMac(autoDetectedSelfMac);
    }
  }, [autoDetectedSelfMac, savedSelfMac]);

  useEffect(() => {
    syncNativeProtectedMac(effectiveSelfMac);
  }, [effectiveSelfMac]);

  const pushLog = useCallback((entry: CommandLogEntry) => {
    setCommandLog((prev) => [entry, ...prev].slice(0, 20));
  }, []);

  const maybeSeedKnownMacs = useCallback((list: ConnectedDevice[]) => {
    if (list.length === 0) return;
    setKnownMacs((prev) => {
      if (prev.length > 0) return prev;
      const seeded = list.filter((d) => !d.blocked).map((d) => d.mac.toUpperCase());
      saveKnownMacs(seeded);
      return seeded;
    });
  }, []);

  const loadLiveDevicesList = async (proxyUrl: string) => {
    const res = await fetchLiveDevices(proxyUrl);
    if (res && res.devices.length > 0) {
      setRawDevices(res.devices);
      setDiagnosticText(null);
      maybeSeedKnownMacs(res.devices);
      if (res.filterMode) {
        setRouterFilterMode(res.filterMode);
        saveMacFilterState(res.filterMode);
      }
      if (res.filterMacs) {
        setLiveFilterMacs(res.filterMacs.map((m) => m.toUpperCase()));
      }
      return res.devices.length;
    }
    if (res) {
      const diagOut = [
        res.error,
        res.diag,
        res.sampleSnippet ? `--- sample ---\n${res.sampleSnippet}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');
      setDiagnosticText(diagOut || null);
      if (diagOut) {
        pushLog({
          id: `diag-${Date.now()}`,
          timestamp: new Date().toLocaleTimeString('ar-EG', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
          action: 'فحص مسارات قراءة الأجهزة',
          method: 'GET',
          url: `https://${credentials.host}/html/bbsp/...`,
          body: diagOut,
          statusNote:
            res.error || 'لم تُطابق البيانات صيغة الأجهزة المعروفة — راجع المخرجات.',
        });
      }
      if (res.error) setToast(res.error);
      setRawDevices([]);
      return 0;
    }
    setDiagnosticText(null);
    return null;
  };

  const loadLiveLineAndWifi = useCallback(() => {
    const liveStats = fetchLiveLineStats();
    if (liveStats) setLineStats(liveStats);
    const liveWifi = fetchLiveWifiInfo();
    if (liveWifi) setWifiNetworks(liveWifi);
  }, []);

  const handleLogin = async (creds: RouterCredentials) => {
    const normalized: RouterCredentials = {
      ...creds,
      host: normalizeRouterHost(creds.host),
    };
    setCredentials(normalized);
    saveCredentials(normalized);
    setLoginLoading(true);
    setLoginError(null);
    setLastLoginDebug(null);

    await new Promise((r) => window.setTimeout(r, 40));

    const result = await attemptRouterLogin(normalized);
    if (result.loginDebug) {
      setLastLoginDebug(result.loginDebug);
    }

    const loginSpec = buildLoginRequestSpec(normalized);
    if (result.loginDebug?.url) loginSpec.url = result.loginDebug.url;
    if (result.loginDebug?.body) loginSpec.body = result.loginDebug.body;

    if (result.ok) {
      setMode('live');
      setActiveView('devices');
      setSelfLocalIp(getNativeLocalIp());
      setLineStats(EMPTY_LIVE_LINE_STATS);
      setWifiNetworks([]);
      if (result.privilegeLevel !== undefined) {
        setAccountPrivilege({
          level: result.privilegeLevel,
          isAdmin: result.isAdmin !== false,
        });
        loginSpec.statusNote = `نجاح الدخول — الصلاحية: ${result.privilegeLevel || (result.isAdmin === false ? 'محدود' : 'Admin')}`;
      } else {
        setAccountPrivilege(null);
        loginSpec.statusNote = result.message;
      }
      pushLog(loginSpec);
      const count = await loadLiveDevicesList(normalized.proxyUrl);
      loadLiveLineAndWifi();
      if (result.isAdmin === false && result.privilegeLevel) {
        setToast(`تنبيه: حسابك (${result.privilegeLevel}) ليس Admin كامل.`);
      } else if (count !== null && count > 0) {
        setToast(`تم الاتصال بالراوتر وجلب ${count} جهاز فعلي!`);
      } else if (count === 0) {
        setToast(
          'تم الاتصال بالراوتر، لكن لم تُقرأ قائمة الأجهزة تلقائياً. راجع التفاصيل أسفل القائمة.'
        );
      } else {
        setToast(result.message);
      }
    } else {
      setAccountPrivilege(null);
      setLoginError(result.message);
      loginSpec.statusNote = result.message;
      pushLog(loginSpec);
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
    setDiagnosticText(null);
    setRawDevices(PREVIEW_DEVICES);
    setLineStats(PREVIEW_LINE_STATS);
    setWifiNetworks(PREVIEW_WIFI_NETWORKS);
    if (knownMacs.length === 0) {
      // Leave one device intentionally unmarked in preview to showcase stranger detection
      const initialKnown = PREVIEW_DEVICES.filter(
        (d) => !d.blocked && d.mac !== '3C:28:6D:08:7A:4E'
      ).map((d) => d.mac.toUpperCase());
      setKnownMacs(initialKnown);
      saveKnownMacs(initialKnown);
    }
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
    if (mode === 'live') {
      logoutNativeRouter();
    }
    setMode('disconnected');
    setLoginError(null);
    setLastLoginDebug(null);
    setDiagnosticText(null);
  };

  const handleRefreshDevices = async () => {
    setRefreshing(true);
    await new Promise((r) => window.setTimeout(r, 40));
    if (mode === 'live') {
      setSelfLocalIp(getNativeLocalIp());
      const count = await loadLiveDevicesList(credentials.proxyUrl);
      if (count !== null && count > 0) {
        setToast(`تم تحديث القائمة من الراوتر (${count} جهاز).`);
      } else if (count === 0) {
        setToast('تم الاتصال بالراوتر، لكن لم تُقرأ أجهزة. راجع التفاصيل أسفل القائمة.');
      } else {
        setToast('تعذّر تحديث القائمة من الراوتر. تأكد من الاتصال بالواي فاي.');
      }
    } else {
      await new Promise((r) => window.setTimeout(r, 280));
      setToast('تم تحديث بيانات المعاينة.');
    }
    setRefreshing(false);
  };

  const handleRefreshLineAndWifi = async () => {
    setRefreshingLine(true);
    await new Promise((r) => window.setTimeout(r, 40));
    if (mode === 'live') {
      loadLiveLineAndWifi();
      setToast('تم تحديث بيانات الخط وشبكات الواي فاي من الراوتر.');
    } else {
      await new Promise((r) => window.setTimeout(r, 260));
      setToast('تم تحديث بيانات المعاينة.');
    }
    setRefreshingLine(false);
  };

  const handleRebootRouter = async () => {
    if (mode === 'live' && hasNativeAndroidBridge()) {
      const res = triggerNativeReboot();
      const spec = buildRebootRequestSpec(credentials.host, res?.message);
      if (res?.diag) spec.body = `${spec.body}\n\n--- diag ---\n${res.diag}`;
      pushLog(spec);
      setToast(
        res?.message || 'تعذّر إرسال أمر إعادة التشغيل — افتح تبويب «الراوتر».'
      );
      return;
    }
    pushLog(buildRebootRequestSpec(credentials.host, 'معاينة: تم تسجيل الأمر في سجل API دون إعادة تشغيل فعلي.'));
    setToast('وضع المعاينة: تم تجهيز أمر إعادة التشغيل في تبويب «المزيد ← مسارات الـ API».');
  };

  const effectiveBlockedList = useMemo(() => {
    if (mode === 'live' && routerFilterMode === 'blacklist') {
      return liveFilterMacs;
    }
    return blockedMacs ?? rawDevices.filter((d) => d.blocked).map((d) => d.mac.toUpperCase());
  }, [mode, routerFilterMode, liveFilterMacs, blockedMacs, rawDevices]);

  const effectiveAllowedList = useMemo(() => {
    if (mode === 'live' && routerFilterMode === 'whitelist') {
      return liveFilterMacs;
    }
    return allowedMacs;
  }, [mode, routerFilterMode, liveFilterMacs, allowedMacs]);

  const handleSetSelfDevice = (mac: string | null) => {
    const normalized = mac ? mac.toUpperCase().replace(/-/g, ':') : null;
    setSavedSelfMac(normalized);
    saveSelfMac(normalized);
    syncNativeProtectedMac(normalized);
    setToast(
      normalized
        ? `تم تعيين ${normalized} كجهازك — محمي الآن من الحظر تلقائياً.`
        : 'تم إلغاء تحديد الجهاز المحمي يدوياً.'
    );
  };

  const handleToggleBlacklistMac = async (mac: string) => {
    const upper = mac.toUpperCase();
    const isCurrentlyBlocked = effectiveBlockedList.includes(upper);
    const willBlock = !isCurrentlyBlocked;

    if (willBlock && effectiveSelfMac && upper === effectiveSelfMac) {
      setToast('ممنوع حظر جهازك المفتوح منه التطبيق — جهازك محمي تلقائياً.');
      return;
    }

    if (mode === 'live' && hasNativeAndroidBridge()) {
      const res = setNativeMacBlocked(upper, willBlock);
      const spec = buildBlockMacRequestSpec(credentials.host, upper, willBlock, res?.message);
      if (res?.diag) spec.body = `${spec.body}\n\n--- diag ---\n${res.diag}`;
      pushLog(spec);
      if (res?.ok) {
        setLiveFilterMacs((prev) =>
          willBlock ? Array.from(new Set([...prev, upper])) : prev.filter((m) => m !== upper)
        );
        setToast(
          res.message ||
            (willBlock
              ? `تم حظر ${upper} وتأكيده داخل الراوتر.`
              : `تم إزالة ${upper} من القائمة السوداء.`)
        );
        window.setTimeout(() => {
          void loadLiveDevicesList(credentials.proxyUrl);
        }, 900);
      } else {
        setToast(
          res?.message || 'تعذّر تنفيذ الأمر — افتح «الراوتر ← حظر MAC».'
        );
      }
      return;
    }

    const nextSet = new Set(effectiveBlockedList);
    if (willBlock) nextSet.add(upper);
    else nextSet.delete(upper);
    const updatedList = Array.from(nextSet);
    setBlockedMacs(updatedList);
    saveBlockedMacs(updatedList);
    pushLog(buildBlockMacRequestSpec(credentials.host, upper, willBlock));
    setToast(
      willBlock
        ? `تم إضافة ${upper} للقائمة السوداء (معاينة محلية).`
        : `تم فك حظر ${upper} من القائمة السوداء (معاينة محلية).`
    );
  };

  const handleToggleWhitelistMac = async (mac: string) => {
    const upper = mac.toUpperCase();
    const isCurrentlyAllowed = effectiveAllowedList.includes(upper);
    const willAllow = !isCurrentlyAllowed;

    if (!willAllow && effectiveSelfMac && upper === effectiveSelfMac) {
      setToast('ممنوع إزالة جهازك من القائمة البيضاء حتى لا ينقطع عنك الواي فاي.');
      return;
    }

    if (mode === 'live' && hasNativeAndroidBridge()) {
      if (routerFilterMode !== 'whitelist') {
        const nextSet = new Set(allowedMacs);
        if (willAllow) nextSet.add(upper);
        else nextSet.delete(upper);
        const updated = Array.from(nextSet);
        setAllowedMacs(updated);
        saveAllowedMacs(updated);
        setToast(
          willAllow
            ? `تم تجهيز ${upper} في مسودة القائمة البيضاء — اضغط «البيضاء» بالأعلى لتفعيلها.`
            : `تم إزالة ${upper} من مسودة القائمة البيضاء.`
        );
        return;
      }
      const res = setNativeMacBlocked(upper, willAllow);
      pushLog(buildBlockMacRequestSpec(credentials.host, upper, willAllow, res?.message));
      if (res?.ok) {
        setLiveFilterMacs((prev) =>
          willAllow ? Array.from(new Set([...prev, upper])) : prev.filter((m) => m !== upper)
        );
        setToast(
          willAllow
            ? `تم السماح للجهاز ${upper} بالاتصال.`
            : `تم إزالة ${upper} من القائمة البيضاء.`
        );
      } else {
        setToast(res?.message || 'تعذّر تعديل القائمة البيضاء.');
      }
      return;
    }

    const nextSet = new Set(effectiveAllowedList);
    if (willAllow) nextSet.add(upper);
    else nextSet.delete(upper);
    const updated = Array.from(nextSet);
    setAllowedMacs(updated);
    saveAllowedMacs(updated);
    setToast(
      willAllow
        ? `تم إضافة ${upper} للقائمة البيضاء (معاينة محلية).`
        : `تم إزالة ${upper} من القائمة البيضاء (معاينة محلية).`
    );
  };

  const handleAddManualMac = (list: MacFilterMode, mac: string) => {
    const upper = mac.toUpperCase();
    if (list === 'whitelist') {
      if (!effectiveAllowedList.includes(upper)) {
        void handleToggleWhitelistMac(upper);
      } else {
        setToast('هذا الـ MAC موجود بالفعل في القائمة البيضاء.');
      }
    } else {
      if (effectiveSelfMac && upper === effectiveSelfMac) {
        setToast('ممنوع حظر جهازك المفتوح منه التطبيق — جهازك محمي تلقائياً.');
        return;
      }
      if (!effectiveBlockedList.includes(upper)) {
        void handleToggleBlacklistMac(upper);
      } else {
        setToast('هذا الـ MAC موجود بالفعل في القائمة السوداء.');
      }
    }
  };

  const handleAllowAllKnown = () => {
    const allKnown = Array.from(
      new Set([
        ...allowedMacs,
        ...knownMacs,
        ...(effectiveSelfMac ? [effectiveSelfMac] : []),
        ...devices.filter((d) => !d.blocked).map((d) => d.mac.toUpperCase()),
      ])
    );
    setAllowedMacs(allKnown);
    saveAllowedMacs(allKnown);
    setToast(`تم إضافة ${allKnown.length} جهاز معروف إلى القائمة البيضاء.`);
  };

  const handleActivateFilterMode = (targetMode: MacFilterState) => {
    if (targetMode === 'whitelist' && effectiveSelfMac) {
      const nextAllowed = Array.from(new Set([...allowedMacs, effectiveSelfMac]));
      setAllowedMacs(nextAllowed);
      saveAllowedMacs(nextAllowed);
      if (
        mode === 'live' &&
        hasNativeAndroidBridge() &&
        !liveFilterMacs.includes(effectiveSelfMac)
      ) {
        // Ensure the user's own device is in the router table before flipping to Whitelist
        const addSelfRes = setNativeMacBlocked(effectiveSelfMac, true);
        if (addSelfRes?.ok) {
          setLiveFilterMacs((prev) => Array.from(new Set([...prev, effectiveSelfMac])));
        }
      }
    }

    if (mode === 'live' && hasNativeAndroidBridge()) {
      const res = setNativeMacFilterMode(targetMode);
      const spec = buildFilterModeRequestSpec(credentials.host, targetMode, res?.message);
      if (res?.diag) spec.body = `${spec.body}\n\n--- diag ---\n${res.diag}`;
      pushLog(spec);
      if (res?.ok) {
        setRouterFilterMode(targetMode);
        saveMacFilterState(targetMode);
        window.setTimeout(() => {
          void loadLiveDevicesList(credentials.proxyUrl);
        }, 900);
      }
      setToast(res?.message || 'تم إرسال أمر تغيير وضع القائمة للراوتر.');
      return;
    }

    setRouterFilterMode(targetMode);
    saveMacFilterState(targetMode);
    pushLog(buildFilterModeRequestSpec(credentials.host, targetMode));
    setToast(
      targetMode === 'off'
        ? 'معاينة: تم إيقاف فلترة MAC.'
        : targetMode === 'whitelist'
        ? 'معاينة: تم تفعيل القائمة البيضاء (السماح للمضافين فقط).'
        : 'معاينة: تم تفعيل القائمة السوداء (حظر المضافين فقط).'
    );
  };

  const handleBlockDeviceNow = (mac: string) => {
    const upper = mac.toUpperCase();
    if (effectiveSelfMac && upper === effectiveSelfMac) {
      setToast('ممنوع حظر جهازك المفتوح منه التطبيق — جهازك محمي تلقائياً.');
      return;
    }
    if (!effectiveBlockedList.includes(upper)) {
      void handleToggleBlacklistMac(upper);
    } else {
      setToast('هذا الجهاز موجود بالفعل في قائمة الحظر.');
    }
  };

  const handleRenameDevice = (mac: string, newAlias: string) => {
    const next = { ...aliases };
    if (newAlias) next[mac] = newAlias;
    else delete next[mac];
    setAliases(next);
    saveDeviceAliases(next);
    setToast('تم حفظ الاسم محلياً.');
  };

  const handleTrustDevice = (mac: string) => {
    const upper = mac.toUpperCase();
    const next = Array.from(new Set([...knownMacs, upper]));
    setKnownMacs(next);
    saveKnownMacs(next);
    setToast('تم اعتماد الجهاز ضمن الأجهزة المعروفة.');
  };

  const handleTrustAllDevices = () => {
    const all = Array.from(
      new Set([...knownMacs, ...devices.filter((d) => !d.blocked).map((d) => d.mac.toUpperCase())])
    );
    setKnownMacs(all);
    saveKnownMacs(all);
    setToast('تم اعتماد جميع الأجهزة الحالية كمعروفة.');
  };

  const handleAddSchedule = (schedule: AccessSchedule) => {
    const next = [schedule, ...schedules];
    setSchedules(next);
    saveSchedules(next);
    pushLog(buildScheduleRequestSpec(credentials.host, schedule));
    setToast('تم حفظ الجدول الزمني وتجهيز أمر الرقابة الأبوية.');
  };

  const handleApplyScheduleToRouter = (schedule: AccessSchedule) => {
    if (mode === 'live' && hasNativeAndroidBridge()) {
      const res = applyNativeParentalSchedule(schedule);
      pushLog(buildScheduleRequestSpec(credentials.host, schedule));
      setToast(
        res?.message ||
          'تعذّر تطبيق الجدول تلقائياً — افتح «صفحة الرقابة الأبوية» بالأسفل.'
      );
      return;
    }
    pushLog(buildScheduleRequestSpec(credentials.host, schedule));
    setToast('تم تجهيز أمر الجدول في تبويب «المزيد ← مسارات الـ API».');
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
        loginDebug={lastLoginDebug}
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
                    ? `${item.activeBg} ${item.activeText}`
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
              {mode === 'live' ? 'متصل فعلياً' : 'معاينة (تجريبي)'}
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
          {mode === 'preview' && activeView !== 'router-web' && activeView !== 'more' && (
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

          {mode === 'live' && accountPrivilege && !accountPrivilege.isAdmin && (
            <div className="mb-4 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
              <strong>تنبيه صلاحية الحساب:</strong> الحساب المتصل حالياً مستواه{' '}
              <span className="font-mono font-semibold">{accountPrivilege.level}</span> وليس صلاحية
              مدير كاملة (Admin)، لذلك قد يرفض الراوتر أوامر النظام المحمية مثل إعادة التشغيل أو بعض تعديلات الأمان.
            </div>
          )}

          {toast && (
            <div
              role="status"
              className="mb-4 px-4 py-3 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-medium transition-opacity"
            >
              {toast}
            </div>
          )}

          {activeView === 'devices' && (
            <DevicesView
              devices={devices}
              knownMacs={knownMacs}
              blockedMacList={effectiveBlockedList}
              allowedMacList={effectiveAllowedList}
              activeRouterFilterMode={routerFilterMode}
              selfDeviceMac={effectiveSelfMac}
              selfDeviceAutoDetected={Boolean(autoDetectedSelfMac)}
              mode={mode}
              refreshing={refreshing}
              diagnosticText={diagnosticText}
              onRefresh={handleRefreshDevices}
              onToggleBlacklistMac={handleToggleBlacklistMac}
              onToggleWhitelistMac={handleToggleWhitelistMac}
              onAddManualMac={handleAddManualMac}
              onAllowAllKnown={handleAllowAllKnown}
              onActivateFilterMode={handleActivateFilterMode}
              onSetSelfDevice={handleSetSelfDevice}
              onRenameDevice={handleRenameDevice}
              onTrustDevice={handleTrustDevice}
              onTrustAllDevices={handleTrustAllDevices}
              onJumpToSchedule={handleJumpToSchedule}
            />
          )}

          {activeView === 'network' && (
            <RouterToolsView
              mode={mode}
              lineStats={lineStats}
              wifiNetworks={wifiNetworks}
              refreshing={refreshingLine}
              onRefreshLineAndWifi={handleRefreshLineAndWifi}
              onRebootRouter={handleRebootRouter}
              onOpenRouterShortcut={handleOpenRouterShortcut}
            />
          )}

          {activeView === 'schedules' && (
            <ScheduleView
              key={scheduleTargetMac || 'default-schedule'}
              devices={devices}
              schedules={schedules}
              mode={mode}
              preselectedMac={scheduleTargetMac}
              selfDeviceMac={effectiveSelfMac}
              onAddSchedule={handleAddSchedule}
              onToggleSchedule={handleToggleSchedule}
              onDeleteSchedule={handleDeleteSchedule}
              onApplyScheduleToRouter={handleApplyScheduleToRouter}
              onBlockDeviceNow={handleBlockDeviceNow}
              onOpenRouterShortcut={handleOpenRouterShortcut}
            />
          )}

          {activeView === 'router-web' && (
            <RouterWebView
              credentials={credentials}
              initialPath={routerWebPath}
            />
          )}

          {activeView === 'more' && (
            <MoreView commandLog={commandLog} appVersion={appVersion} mode={mode} />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar — 5 Colorful Thumb-Zone Tabs */}
      <nav
        aria-label="تنقل الموبايل"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 items-center px-1 pt-1.5 pb-safe"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors active:scale-[0.96] ${
                active ? item.activeText : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <div
                className={`px-2.5 py-0.5 rounded-lg transition-colors ${
                  active ? item.activeBg : ''
                }`}
              >
                <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2.4 : 1.9} />
              </div>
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
