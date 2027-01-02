/**
 * NFTOKEK Gen Scraper
 * Creator: IzzXd
 * Base: https://tokenpremjyyd.vercel.app
 * Saluran: https://whatsapp.com/channel/0029VbDyL6d9RZAh3JjEM325
 * Note: pliss guys jangan di klaim 100% buatan lu, lu boleh kok modifikasi trs share lagi tapi tolong jangan ilangin header creator sama ch-nya
 */

import { createFileRoute } from "@tanstack/react-router";

import type { NetflixApiResponse } from "@/lib/netflix-types";

const DEFAULT_API_URL = "https://api.theresav.com/api/premium/netflix/link";
const DEFAULT_COUNTRY = "Indonesia";
const MAX_COUNTRY_LENGTH = 48;

const DEFAULT_UPSTREAM_TIMEOUT_MS = 40_000;
const MIN_UPSTREAM_TIMEOUT_MS = 5_000;
const MAX_UPSTREAM_TIMEOUT_MS = 120_000;

// Konfigurasi fallback scraper (NFTOKEK Gen Scraper - Creator: IzzXd)
const FALLBACK_CREATOR = "IzzXd";
const FALLBACK_SALURAN = "https://whatsapp.com/channel/0029VbDyL6d9RZAh3JjEM325";
const DEFAULT_FALLBACK_BASE_URL = "https://tokenpremjyyd.vercel.app";
const DEFAULT_FALLBACK_TIMEOUT_MS = 15_000;
const FALLBACK_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const RATE_LIMIT_COOLDOWN_MS = 60 * 1000;
const QUOTA_COOLDOWN_MS = 60 * 60 * 1000;
const MIN_RETRY_AFTER_MS = 5 * 1000;
const MAX_RETRY_AFTER_MS = 24 * 60 * 60 * 1000;

const LIMIT_MESSAGE_REGEX =
  /\b(429|rate[\s_-]?limit|too many requests|limit|quota|kuota|habis|exceeded|exhausted)\b/i;
const QUOTA_MESSAGE_REGEX = /\b(quota|kuota|habis|daily|harian|exhausted)\b/i;

// Pointer rotasi & cooldown terpisah khusus endpoint Netflix agar tidak bentrok dengan cooldown Viu.
let currentKeyIndex = 0;
const keyCooldowns = new Map<string, number>();

type PrimaryFailure = {
  status: number;
  error: string;
  data?: NetflixApiResponse;
};

type FallbackRawResponse = {
  success?: boolean;
  token?: unknown;
  url?: unknown;
  links?: {
    pc?: unknown;
    android?: unknown;
    tv?: unknown;
  };
  expiry?: unknown;
  expiryHuman?: unknown;
  profile?: unknown;
  error?: unknown;
  message?: unknown;
};

type FallbackAttemptResult =
  | { ok: true; status: number; host: string; data: NetflixApiResponse }
  | { ok: false; host: string; error: string };

function getApiUrl(): string {
  const raw = process.env["THERESAV_NETFLIX_API_URL"]?.trim();
  if (!raw) return DEFAULT_API_URL;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return DEFAULT_API_URL;
    }
    return parsed.toString();
  } catch {
    return DEFAULT_API_URL;
  }
}

function getFallbackBaseUrl(): { baseUrl: string; originUrl: string } {
  const raw = process.env["NFTOKEN_FALLBACK_URL"]?.trim();
  if (!raw) {
    return {
      baseUrl: DEFAULT_FALLBACK_BASE_URL,
      originUrl: DEFAULT_FALLBACK_BASE_URL,
    };
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return {
        baseUrl: DEFAULT_FALLBACK_BASE_URL,
        originUrl: DEFAULT_FALLBACK_BASE_URL,
      };
    }
    return {
      baseUrl: parsed.toString().replace(/\/+$/, ""),
      originUrl: parsed.origin,
    };
  } catch {
    return {
      baseUrl: DEFAULT_FALLBACK_BASE_URL,
      originUrl: DEFAULT_FALLBACK_BASE_URL,
    };
  }
}

function isFallbackEnabled(): boolean {
  const raw = process.env["ENABLE_NFTOKEN_FALLBACK"]?.trim().toLowerCase();
  if (raw === "false" || raw === "0" || raw === "off" || raw === "no") {
    return false;
  }
  return true;
}

function parseTimeoutEnv(name: string, defaultMs: number, maxMs: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return defaultMs;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return defaultMs;
  return Math.min(maxMs, Math.max(MIN_UPSTREAM_TIMEOUT_MS, Math.round(parsed)));
}

function getUpstreamTimeoutMs(): number {
  return parseTimeoutEnv(
    "THERESAV_NETFLIX_TIMEOUT_MS",
    DEFAULT_UPSTREAM_TIMEOUT_MS,
    MAX_UPSTREAM_TIMEOUT_MS,
  );
}

function getFallbackTimeoutMs(): number {
  return parseTimeoutEnv("NFTOKEN_FALLBACK_TIMEOUT_MS", DEFAULT_FALLBACK_TIMEOUT_MS, 45_000);
}

function getEndpointHost(urlStr: string): string {
  try {
    return new URL(urlStr).host;
  } catch {
    return "api.theresav.com";
  }
}

function pickSafeUrl(value: unknown, fallback: string): string {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed) {
      try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === "https:" || parsed.protocol === "http:") {
          return parsed.toString();
        }
      } catch {
        // Fallback ke URL default
      }
    }
  }
  return fallback;
}

function normalizeFallbackExpiry(raw: unknown): number | undefined {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return raw > 1_000_000_000_000 ? Math.floor(raw / 1000) : Math.floor(raw);
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    const asNum = Number(trimmed);
    if (Number.isFinite(asNum) && asNum > 0) {
      return asNum > 1_000_000_000_000 ? Math.floor(asNum / 1000) : Math.floor(asNum);
    }
    const asDate = Date.parse(trimmed);
    if (Number.isFinite(asDate) && asDate > 0) {
      return Math.floor(asDate / 1000);
    }
  }
  return undefined;
}

function hasInfoLabel(info: Array<{ label: string; value: string }>, label: string): boolean {
  const target = label.trim().toLowerCase();
  return info.some((item) => item.label.trim().toLowerCase() === target);
}

function buildFallbackAccountInfo(
  json: FallbackRawResponse,
  originUrl: string,
): Array<{ label: string; value: string }> {
  const info: Array<{ label: string; value: string }> = [
    { label: "Plan", value: "Netflix Premium" },
    { label: "Status", value: "Active · Fallback" },
    { label: "Country", value: "Global (Auto)" },
    { label: "Source", value: getEndpointHost(originUrl) },
    { label: "Creator", value: FALLBACK_CREATOR },
  ];

  if (json.expiryHuman !== undefined && json.expiryHuman !== null) {
    const expStr = String(json.expiryHuman).trim();
    if (expStr) {
      info.push({ label: "Expiry", value: expStr });
    }
  }

  const profile = json.profile;
  if (typeof profile === "string" && profile.trim()) {
    info.push({
      label: "Profile Sub-System",
      value: `Profiles: ${profile.trim()}`,
    });
  } else if (Array.isArray(profile)) {
    const names = profile
      .map((item) => (typeof item === "string" ? item.trim() : ""))
      .filter(Boolean);
    if (names.length > 0) {
      info.push({
        label: "Profile Sub-System",
        value: `Profiles: ${names.join(", ")}`,
      });
    }
  } else if (profile && typeof profile === "object") {
    const obj = profile as Record<string, unknown>;
    const profileNames: string[] = [];
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v !== "string" || !v.trim()) continue;
      if (/name|profile/i.test(k)) {
        profileNames.push(v.trim());
      } else if (/^(email|phone|plan|status|country|region)$/i.test(k)) {
        const label = k.toUpperCase();
        if (!hasInfoLabel(info, label)) {
          info.push({ label, value: v.trim() });
        }
      }
    }
    if (profileNames.length > 0) {
      info.push({
        label: "Profile Sub-System",
        value: `Profiles: ${profileNames.join(", ")}`,
      });
    }
  }

  info.push({ label: "Saluran", value: FALLBACK_SALURAN });
  return info;
}

async function fetchFallbackToken(
  primaryUsage?: NetflixApiResponse["usage"],
): Promise<FallbackAttemptResult> {
  const { baseUrl, originUrl } = getFallbackBaseUrl();
  const host = getEndpointHost(baseUrl);
  const timeoutMs = getFallbackTimeoutMs();
  const timeoutSec = Math.round(timeoutMs / 1000);

  try {
    const res = await fetch(`${baseUrl}/api/auto-generate`, {
      method: "POST",
      headers: {
        "User-Agent": FALLBACK_UA,
        "Content-Type": "application/json",
        Accept: "application/json",
        Origin: originUrl,
        Referer: `${originUrl}/`,
      },
      body: JSON.stringify({}),
      signal: AbortSignal.timeout(timeoutMs),
    });

    const rawText = await res.text();
    let json: FallbackRawResponse | null = null;
    if (rawText) {
      try {
        const parsed = JSON.parse(rawText) as unknown;
        if (parsed && typeof parsed === "object") {
          json = parsed as FallbackRawResponse;
        }
      } catch {
        json = null;
      }
    }

    const token = typeof json?.token === "string" ? json.token.trim() : "";
    if (!res.ok || !json || !json.success || !token) {
      const msg =
        (typeof json?.error === "string" && json.error.trim()) ||
        (typeof json?.message === "string" && json.message.trim()) ||
        `Gagal generate token fallback (HTTP ${res.status})`;
      return { ok: false, host, error: msg };
    }

    const encodedToken = encodeURIComponent(token);
    const links = json.links && typeof json.links === "object" ? json.links : {};
    const defaultPc = pickSafeUrl(json.url, `https://netflix.com/?nftoken=${encodedToken}`);
    const browserUrl = pickSafeUrl(links.pc, defaultPc);
    const mobileUrl = pickSafeUrl(
      links.android,
      `https://netflix.com/unsupported?nftoken=${encodedToken}`,
    );
    const tvUrl = pickSafeUrl(links.tv, `https://netflix.com/tv2?nftoken=${encodedToken}`);
    const expires = normalizeFallbackExpiry(json.expiry);

    const data: NetflixApiResponse = {
      status: true,
      creator: `${FALLBACK_CREATOR} (${host})`,
      ...(primaryUsage ? { usage: primaryUsage } : {}),
      result: {
        ok: true,
        country: "Global (Auto)",
        links: {
          browser: browserUrl,
          mobile: mobileUrl,
          tv: tvUrl,
        },
        accountInfo: buildFallbackAccountInfo(json, originUrl),
        ...(expires !== undefined ? { expires } : {}),
      },
    };

    return { ok: true, status: res.status, host, data };
  } catch (err) {
    const isTimeout =
      err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    return {
      ok: false,
      host,
      error: isTimeout
        ? `Fallback timeout (${timeoutSec} detik).`
        : "Gagal terhubung ke server fallback.",
    };
  }
}

function normalizeCountry(raw: unknown): string {
  if (typeof raw !== "string") return DEFAULT_COUNTRY;
  const cleaned = raw.replace(/\s+/g, " ").trim().slice(0, MAX_COUNTRY_LENGTH);
  return cleaned || DEFAULT_COUNTRY;
}

function splitKeys(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/[\r\n,;]+/)
    .map((key) => key.trim())
    .filter(Boolean);
}

function getApiKeys(): string[] {
  const collected: string[] = [];

  // 1. Pool utama: THERESAV_API_KEYS (pisahkan koma, titik koma, atau baris baru)
  collected.push(...splitKeys(process.env["THERESAV_API_KEYS"]));

  // 2. Fallback / kompatibel mundur: THERESAV_API_KEY (tunggal atau banyak)
  collected.push(...splitKeys(process.env["THERESAV_API_KEY"]));

  // 3. Fallback bernomor: THERESAV_API_KEY_1, THERESAV_API_KEY_2, dst.
  const numberedEntries = Object.entries(process.env)
    .map(([name, value]) => {
      const match = /^THERESAV_API_KEY_(\d+)$/.exec(name);
      return match && value ? { order: Number(match[1]), value } : null;
    })
    .filter((entry): entry is { order: number; value: string } => entry !== null)
    .sort((a, b) => a.order - b.order);

  for (const entry of numberedEntries) {
    collected.push(...splitKeys(entry.value));
  }

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const key of collected) {
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(key);
    }
  }
  return unique;
}

function getOrderedCandidateIndices(keys: string[], now: number): number[] {
  const count = keys.length;
  if (count === 0) return [];

  for (const [key, until] of keyCooldowns.entries()) {
    if (until <= now) {
      keyCooldowns.delete(key);
    }
  }

  const startIndex = currentKeyIndex % count;
  const available: number[] = [];
  const coolingDown: Array<{ index: number; until: number }> = [];

  for (let offset = 0; offset < count; offset++) {
    const index = (startIndex + offset) % count;
    const key = keys[index]!;
    const cooldownUntil = keyCooldowns.get(key) ?? 0;
    if (cooldownUntil <= now) {
      available.push(index);
    } else {
      coolingDown.push({ index, until: cooldownUntil });
    }
  }

  if (available.length > 0) {
    return available;
  }

  return coolingDown.sort((a, b) => a.until - b.until).map((item) => item.index);
}

function getUpstreamMessage(body?: Partial<NetflixApiResponse> | null): string {
  return (
    (typeof body?.message === "string" && body.message.trim()) ||
    (typeof body?.error === "string" && body.error.trim()) ||
    ""
  );
}

function isRateLimitOrQuotaError(
  status: number,
  body?: Partial<NetflixApiResponse> | null,
): boolean {
  if (status === 429) return true;

  const isErrorResponse = status >= 400 || body?.status === false || body?.result?.ok === false;
  if (!isErrorResponse) return false;

  const remaining = body?.usage?.remaining;
  if (typeof remaining === "number" && remaining <= 0) return true;

  const msg = getUpstreamMessage(body);
  return msg.length > 0 && LIMIT_MESSAGE_REGEX.test(msg);
}

function parseCooldownMs(
  retryAfterHeader: string | null,
  body?: Partial<NetflixApiResponse> | null,
): number {
  if (retryAfterHeader) {
    const asSeconds = Number(retryAfterHeader.trim());
    if (Number.isFinite(asSeconds) && asSeconds > 0) {
      return Math.min(MAX_RETRY_AFTER_MS, Math.max(MIN_RETRY_AFTER_MS, asSeconds * 1000));
    }
    const asDate = Date.parse(retryAfterHeader);
    if (Number.isFinite(asDate)) {
      const diff = asDate - Date.now();
      if (diff > 0) {
        return Math.min(MAX_RETRY_AFTER_MS, Math.max(MIN_RETRY_AFTER_MS, diff));
      }
    }
  }

  const remaining = body?.usage?.remaining;
  const msg = getUpstreamMessage(body);
  if ((typeof remaining === "number" && remaining <= 0) || QUOTA_MESSAGE_REGEX.test(msg)) {
    return QUOTA_COOLDOWN_MS;
  }

  return RATE_LIMIT_COOLDOWN_MS;
}

function mapErrorMessage(status: number, body?: Partial<NetflixApiResponse>): string {
  const upstreamMsg = getUpstreamMessage(body);
  if (upstreamMsg) return upstreamMsg;
  if (status === 401 || status === 403) {
    return "API key tidak valid atau tidak memiliki izin untuk endpoint Netflix.";
  }
  if (status === 429) {
    return "Kuota harian API Netflix sudah habis atau terlalu banyak permintaan. Coba lagi nanti.";
  }
  if (status === 404) {
    return "Endpoint API Netflix tidak ditemukan. Periksa konfigurasi THERESAV_NETFLIX_API_URL.";
  }
  if (status >= 500) {
    return "Server API sedang bermasalah. Silakan coba beberapa saat lagi.";
  }
  return `Permintaan gagal dengan status HTTP ${status}.`;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store, max-age=0",
    },
  });
}

export const Route = createFileRoute("/api/netflix")({
  server: {
    handlers: {
      GET: async () => {
        const apiUrl = getApiUrl();
        const keys = getApiKeys();
        const fallbackEnabled = isFallbackEnabled();
        return jsonResponse({
          configured: keys.length > 0 || fallbackEnabled,
          endpointHost: getEndpointHost(apiUrl),
          keyCount: keys.length,
          fallbackEnabled,
          fallbackHost: getEndpointHost(getFallbackBaseUrl().baseUrl),
          defaultCountry: DEFAULT_COUNTRY,
        });
      },
      POST: async ({ request }) => {
        const keys = getApiKeys();
        const totalKeys = keys.length;
        const fallbackEnabled = isFallbackEnabled();

        let requestedCountry = DEFAULT_COUNTRY;
        try {
          const text = await request.text();
          if (text) {
            const payload = JSON.parse(text) as { country?: unknown };
            requestedCountry = normalizeCountry(payload.country);
          }
        } catch {
          requestedCountry = DEFAULT_COUNTRY;
        }

        let rotatedAttempts = 0;
        let lastKeyIndex = 0;
        let lastLimitStatus = 429;
        let lastLimitData: NetflixApiResponse | undefined;
        let lastLimitError = "";
        let primaryFailure: PrimaryFailure | null = null;

        if (totalKeys === 0) {
          primaryFailure = {
            status: 400,
            error:
              "API key belum diatur. Tambahkan THERESAV_API_KEYS (atau THERESAV_API_KEY) di Environment Variables Vercel.",
          };
        } else {
          const targetUrl = new URL(getApiUrl());
          targetUrl.searchParams.set("country", requestedCountry);

          const candidateIndices = getOrderedCandidateIndices(keys, Date.now());
          const upstreamTimeoutMs = getUpstreamTimeoutMs();
          const timeoutSec = Math.round(upstreamTimeoutMs / 1000);
          const deadline = Date.now() + upstreamTimeoutMs;
          lastKeyIndex = candidateIndices[0] ?? 0;

          for (let attempt = 0; attempt < candidateIndices.length; attempt++) {
            const remainingMs = deadline - Date.now();
            if (remainingMs < 1_000) {
              primaryFailure = {
                status: 504,
                error: `Koneksi ke server API melebihi batas waktu (${timeoutSec} detik).`,
              };
              break;
            }

            const keyIndex = candidateIndices[attempt]!;
            const apiKey = keys[keyIndex]!;
            lastKeyIndex = keyIndex;

            try {
              const upstream = await fetch(targetUrl.toString(), {
                method: "GET",
                headers: {
                  "x-api-key": apiKey,
                  Accept: "application/json",
                },
                signal: AbortSignal.timeout(remainingMs),
              });

              const rawText = await upstream.text();
              let parsed: NetflixApiResponse | null = null;

              if (rawText) {
                try {
                  parsed = JSON.parse(rawText) as NetflixApiResponse;
                } catch {
                  parsed = null;
                }
              }

              if (!upstream.ok) {
                if (isRateLimitOrQuotaError(upstream.status, parsed)) {
                  const cooldownMs = parseCooldownMs(upstream.headers.get("retry-after"), parsed);
                  keyCooldowns.set(apiKey, Date.now() + cooldownMs);
                  currentKeyIndex = (keyIndex + 1) % totalKeys;
                  rotatedAttempts += 1;
                  lastLimitStatus =
                    upstream.status >= 400 && upstream.status < 600 ? upstream.status : 429;
                  lastLimitData = parsed ?? undefined;
                  lastLimitError = mapErrorMessage(upstream.status, parsed ?? undefined);
                  continue;
                }

                currentKeyIndex = keyIndex;
                primaryFailure = {
                  status: upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502,
                  error: mapErrorMessage(upstream.status, parsed ?? undefined),
                  ...(parsed ? { data: parsed } : {}),
                };
                break;
              }

              if (!parsed || typeof parsed !== "object") {
                currentKeyIndex = keyIndex;
                primaryFailure = {
                  status: 502,
                  error: "Respons dari API bukan format JSON yang valid.",
                };
                break;
              }

              if (parsed.status === false || parsed.result?.ok === false) {
                if (isRateLimitOrQuotaError(upstream.status, parsed)) {
                  const cooldownMs = parseCooldownMs(upstream.headers.get("retry-after"), parsed);
                  keyCooldowns.set(apiKey, Date.now() + cooldownMs);
                  currentKeyIndex = (keyIndex + 1) % totalKeys;
                  rotatedAttempts += 1;
                  lastLimitStatus = 429;
                  lastLimitData = parsed;
                  lastLimitError = mapErrorMessage(upstream.status, parsed);
                  continue;
                }

                currentKeyIndex = keyIndex;
                primaryFailure = {
                  status: 422,
                  error: mapErrorMessage(upstream.status, parsed),
                  data: parsed,
                };
                break;
              }

              if (typeof parsed.usage?.remaining === "number" && parsed.usage.remaining <= 0) {
                keyCooldowns.set(apiKey, Date.now() + QUOTA_COOLDOWN_MS);
                currentKeyIndex = (keyIndex + 1) % totalKeys;
              } else {
                currentKeyIndex = keyIndex;
              }

              return jsonResponse({
                ok: true,
                upstreamStatus: upstream.status,
                source: "server",
                fallbackUsed: false,
                requestedCountry,
                keySlot: keyIndex + 1,
                totalKeys,
                rotatedAttempts,
                data: parsed,
              });
            } catch (err) {
              const isTimeout =
                err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");

              currentKeyIndex = keyIndex;
              primaryFailure = {
                status: isTimeout ? 504 : 502,
                error: isTimeout
                  ? `Koneksi ke server API melebihi batas waktu (${timeoutSec} detik).`
                  : "Gagal terhubung ke server API.",
              };
              break;
            }
          }

          if (!primaryFailure) {
            const allLimitedError =
              totalKeys > 1
                ? `Semua API key (${totalKeys} key) sedang mencapai batas/limit (429).`
                : lastLimitError || mapErrorMessage(429);

            primaryFailure = {
              status: lastLimitStatus,
              error: allLimitedError,
              ...(lastLimitData ? { data: lastLimitData } : {}),
            };
          }
        }

        // Jalankan fallback scraper saat API utama gagal / semua key limit / key kosong
        if (fallbackEnabled) {
          const fallbackResult = await fetchFallbackToken(primaryFailure.data?.usage);
          if (fallbackResult.ok) {
            return jsonResponse({
              ok: true,
              upstreamStatus: fallbackResult.status,
              source: "server",
              fallbackUsed: true,
              fallbackProvider: fallbackResult.host,
              fallbackReason: primaryFailure.error,
              requestedCountry,
              ...(totalKeys > 0 ? { keySlot: lastKeyIndex + 1 } : {}),
              totalKeys,
              rotatedAttempts,
              data: fallbackResult.data,
            });
          }

          return jsonResponse(
            {
              ok: false,
              upstreamStatus: primaryFailure.status,
              source: "server",
              fallbackUsed: true,
              fallbackProvider: fallbackResult.host,
              requestedCountry,
              ...(totalKeys > 0 ? { keySlot: lastKeyIndex + 1 } : {}),
              totalKeys,
              rotatedAttempts,
              error: `${primaryFailure.error} Fallback (${fallbackResult.host}) juga gagal: ${fallbackResult.error}`,
              ...(primaryFailure.data ? { data: primaryFailure.data } : {}),
            },
            totalKeys === 0 ? 502 : primaryFailure.status,
          );
        }

        return jsonResponse(
          {
            ok: false,
            upstreamStatus: primaryFailure.status,
            source: "server",
            requestedCountry,
            ...(totalKeys > 0 ? { keySlot: lastKeyIndex + 1 } : {}),
            totalKeys,
            rotatedAttempts,
            error: primaryFailure.error,
            ...(primaryFailure.data ? { data: primaryFailure.data } : {}),
          },
          primaryFailure.status,
        );
      },
    },
  },
});
