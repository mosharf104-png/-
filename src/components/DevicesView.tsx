import { useMemo, useState } from 'react';
import {
  Ban,
  CalendarClock,
  Check,
  Gamepad2,
  Laptop,
  Pencil,
  RefreshCw,
  Search,
  Smartphone,
  Tablet,
  Tv,
  Wifi,
  Cable,
  X,
  Info,
} from 'lucide-react';
import { ConnectedDevice, ConnectionMode } from '../types/router';

interface DevicesViewProps {
  devices: ConnectedDevice[];
  mode: ConnectionMode;
  refreshing: boolean;
  diagnosticText?: string | null;
  onRefresh: () => void;
  onToggleBlock: (mac: string) => void;
  onRenameDevice: (mac: string, newAlias: string) => void;
  onJumpToSchedule: (mac: string) => void;
}

type DeviceFilter = 'all' | 'online' | 'blocked';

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

export function DevicesView({
  devices,
  mode,
  refreshing,
  diagnosticText,
  onRefresh,
  onToggleBlock,
  onRenameDevice,
  onJumpToSchedule,
}: DevicesViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<DeviceFilter>('all');
  const [editingMac, setEditingMac] = useState<string | null>(null);
  const [draftAlias, setDraftAlias] = useState('');
  const [expandedMac, setExpandedMac] = useState<string | null>(null);

  const counts = useMemo(() => {
    const online = devices.filter((d) => d.online && !d.blocked).length;
    const blocked = devices.filter((d) => d.blocked).length;
    return { all: devices.length, online, blocked };
  }, [devices]);

  const filteredDevices = useMemo(() => {
    const q = query.trim().toLowerCase();
    return devices.filter((d) => {
      if (filter === 'online' && (!d.online || d.blocked)) return false;
      if (filter === 'blocked' && !d.blocked) return false;
      if (!q) return true;
      return (
        (d.alias || '').toLowerCase().includes(q) ||
        d.hostname.toLowerCase().includes(q) ||
        d.ip.toLowerCase().includes(q) ||
        d.mac.toLowerCase().includes(q)
      );
    });
  }, [devices, filter, query]);

  const startEdit = (device: ConnectedDevice) => {
    setEditingMac(device.mac);
    setDraftAlias(device.alias || device.hostname);
  };

  const commitEdit = (mac: string) => {
    onRenameDevice(mac, draftAlias.trim());
    setEditingMac(null);
  };

  return (
    <div className="space-y-5">
      {/* Compact Stats Row — equal height & baseline */}
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col justify-between">
          <div className="text-xs text-slate-500 whitespace-nowrap">الإجمالي</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {counts.all}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col justify-between">
          <div className="text-xs text-slate-500 whitespace-nowrap">متصل الآن</div>
          <div className="text-2xl font-bold text-emerald-700 tabular-nums mt-1">
            {counts.online}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col justify-between">
          <div className="text-xs text-slate-500 whitespace-nowrap">محظور</div>
          <div className="text-2xl font-bold text-rose-700 tabular-nums mt-1">
            {counts.blocked}
          </div>
        </div>
      </div>

      {/* Toolbar: Search + Filter Tabs + Refresh */}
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
            className="min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            <span>تحديث القائمة</span>
          </button>
        </div>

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
                { id: 'blocked', label: `محظور (${counts.blocked})` },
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
            {mode === 'preview'
              ? 'بيانات معاينة تجريبية · الحظر يُسجَّل كأمر مرجعي لـ wlanmacfilter'
              : 'مقروء مباشرة من الراوتر'}
          </span>
        </div>
      </div>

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
              const isEditing = editingMac === device.mac;
              const isExpanded = expandedMac === device.mac;

              return (
                <li key={device.mac} className="p-4 sm:px-5 sm:py-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    {/* Device Identity */}
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div
                        className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                          device.blocked
                            ? 'bg-rose-50 text-rose-700'
                            : device.online
                            ? 'bg-[#F3EEF9] text-[#5B2D90]'
                            : 'bg-slate-100 text-slate-500'
                        }`}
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
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                              {device.alias || device.hostname}
                            </h3>
                            <button
                              type="button"
                              onClick={() => startEdit(device)}
                              aria-label="تعديل اسم الجهاز"
                              className="min-w-[28px] min-h-[28px] inline-flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}

                        {/* Clean unboxed metadata separated by typographic dots */}
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                          <span
                            className={`font-semibold ${
                              device.blocked
                                ? 'text-rose-700'
                                : device.online
                                ? 'text-emerald-700'
                                : 'text-slate-500'
                            }`}
                          >
                            {device.blocked
                              ? 'محظور'
                              : device.online
                              ? 'متصل'
                              : 'غير متصل'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            {device.connectionType === 'lan' ? (
                              <Cable className="w-3 h-3" aria-hidden="true" />
                            ) : (
                              <Wifi className="w-3 h-3" aria-hidden="true" />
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
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onJumpToSchedule(device.mac)}
                        className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                      >
                        <CalendarClock className="w-4 h-4" />
                        <span>جدولة</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleBlock(device.mac)}
                        className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors min-w-[104px] ${
                          device.blocked
                            ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                            : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                        }`}
                      >
                        <Ban className="w-4 h-4" />
                        <span>{device.blocked ? 'فك الحظر' : 'حظر'}</span>
                      </button>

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
                    <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-600">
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
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
