export interface ViuAccountResult {
  accountNumber?: number | string;
  planDuration?: string;
  password?: string;
  packageStatus?: string;
  phoneNumber?: string;
  [key: string]: unknown;
}

export interface ViuUsage {
  used: number;
  limit: number;
  remaining: number;
}

export interface ViuApiResponse {
  creator?: string;
  status: boolean;
  message?: string;
  error?: string;
  result?: ViuAccountResult;
  usage?: ViuUsage;
}

export interface ViuHistoryItem {
  id: string;
  fetchedAt: string;
  source: "server" | "custom";
  keySlot?: number;
  totalKeys?: number;
  data: ViuApiResponse;
}

export interface ViuUserQuota {
  used: number;
  limit: number;
  remaining: number;
  resetAt: string;
  resetLabel: string;
  dayKey: string;
}

export interface ViuProxyConfigResponse {
  configured: boolean;
  endpointHost: string;
  keyCount: number;
  userQuota?: ViuUserQuota;
}

export interface ViuProxyFetchResponse {
  ok: boolean;
  data?: ViuApiResponse;
  error?: string;
  upstreamStatus?: number;
  source?: "server";
  keySlot?: number;
  totalKeys?: number;
  rotatedAttempts?: number;
  userQuota?: ViuUserQuota;
}
