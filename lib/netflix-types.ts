export interface NetflixLinks {
  mobile?: string;
  browser?: string;
  tv?: string;
  [key: string]: string | undefined;
}

export interface NetflixAccountInfoItem {
  label: string;
  value: string;
}

export interface NetflixResult {
  ok?: boolean;
  country?: string;
  links?: NetflixLinks;
  expires?: number;
  accountInfo?: NetflixAccountInfoItem[];
  remaining?: number;
  [key: string]: unknown;
}

export interface NetflixUsage {
  used: number;
  limit: number;
  remaining: number;
}

export interface NetflixApiResponse {
  creator?: string;
  status: boolean;
  message?: string;
  error?: string;
  result?: NetflixResult;
  usage?: NetflixUsage;
}

export interface NetflixHistoryItem {
  id: string;
  fetchedAt: string;
  requestedCountry: string;
  keySlot?: number;
  totalKeys?: number;
  data: NetflixApiResponse;
}

export interface NetflixUserQuota {
  used: number;
  limit: number;
  remaining: number;
  resetAt: string;
  resetLabel: string;
  dayKey: string;
}

export interface NetflixProxyConfigResponse {
  configured: boolean;
  endpointHost: string;
  keyCount: number;
  fallbackEnabled?: boolean;
  fallbackHost?: string;
  defaultCountry: string;
  userQuota?: NetflixUserQuota;
}

export interface NetflixProxyFetchResponse {
  ok: boolean;
  data?: NetflixApiResponse;
  error?: string;
  upstreamStatus?: number;
  source?: "server";
  requestedCountry?: string;
  keySlot?: number;
  totalKeys?: number;
  rotatedAttempts?: number;
  fallbackUsed?: boolean;
  fallbackProvider?: string;
  fallbackReason?: string;
  userQuota?: NetflixUserQuota;
}
