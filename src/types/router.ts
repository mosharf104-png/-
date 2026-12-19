export type AppView =
  | 'devices'
  | 'network'
  | 'schedules'
  | 'router-web'
  | 'more';

export type ConnectionMode = 'disconnected' | 'preview' | 'live';

export type MacFilterMode = 'blacklist' | 'whitelist';

export type MacFilterState = 'off' | 'blacklist' | 'whitelist';

export interface RouterCredentials {
  host: string;
  username: string;
  password: string;
  rememberPassword: boolean;
  proxyUrl: string;
}

export type DeviceConnectionType = 'wifi-5g' | 'wifi-2.4g' | 'lan';

export type DeviceCategory =
  | 'phone'
  | 'laptop'
  | 'tv'
  | 'tablet'
  | 'console'
  | 'other';

export interface ConnectedDevice {
  mac: string;
  ip: string;
  hostname: string;
  alias?: string;
  connectionType: DeviceConnectionType;
  category: DeviceCategory;
  online: boolean;
  blocked: boolean;
  leaseOrUptime: string;
  signalLabel?: string;
  plannedDownloadMbps?: number;
  plannedUploadMbps?: number;
}

export type DayCode = 'sat' | 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri';

export interface AccessSchedule {
  id: string;
  title: string;
  deviceMac: string;
  mode: 'block' | 'allow';
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  days: DayCode[];
  enabled: boolean;
}

export type SupportLevel = 'supported' | 'partial' | 'unsupported';

export interface FeatureSupportItem {
  id: string;
  title: string;
  support: SupportLevel;
  supportLabel: string;
  endpointOrPath: string;
  summary: string;
  honestNote: string;
}

export interface ApiEndpointDoc {
  id: string;
  step: string;
  title: string;
  method: 'GET' | 'POST';
  path: string;
  purpose: string;
  headers?: string;
  bodyExample?: string;
  responseNote: string;
  support: SupportLevel;
}

export interface CommandLogEntry {
  id: string;
  timestamp: string;
  action: string;
  method: 'GET' | 'POST' | 'WEBVIEW';
  url: string;
  body?: string;
  statusNote: string;
}

export interface RouterShortcut {
  id: string;
  label: string;
  path: string;
  description: string;
  color: 'violet' | 'blue' | 'emerald' | 'amber' | 'rose' | 'cyan' | 'indigo' | 'teal' | 'orange';
}

export interface LineStats {
  model: string;
  firmware: string;
  uptime: string;
  wanIp: string;
  dns: string;
  downSpeedMbps: string;
  upSpeedMbps: string;
  maxDownMbps: string;
  maxUpMbps: string;
  snrDownDb: string;
  snrUpDb: string;
  attenuationDownDb: string;
  attenuationUpDb: string;
  crcErrors?: string;
  fecErrors?: string;
  hecErrors?: string;
  esErrors?: string;
  modulation?: string;
  statusLabel: string;
  sourceDiag?: string;
}

export interface WifiNetworkInfo {
  index: number; // 1 = 2.4GHz, 5 = 5GHz
  bandLabel: string;
  ssid: string;
  password: string;
  enabled: boolean;
  hidden: boolean;
  channel: string;
  security: string;
}

export interface GitHubReleaseAsset {
  name: string;
  downloadCount: number;
  sizeBytes: number;
  downloadUrl: string;
}

export interface GitHubReleaseInfo {
  tagName: string;
  name: string;
  publishedAt: string;
  htmlUrl: string;
  assets: GitHubReleaseAsset[];
  totalDownloads: number;
}
