import { createFileRoute } from "@tanstack/react-router";

import type { NetflixApiResponse } from "@/lib/netflix-types";

const DEFAULT_API_URL = "https://api.theresav.com/api/premium/netflix/link";
const DEFAULT_COUNTRY = "Indonesia";
const MAX_COUNTRY_LENGTH = 48;

const DEFAULT_UPSTREAM_TIMEOUT_MS = 45_000;
const MIN_UPSTREAM_TIMEOUT_MS = 5_000;
const MAX_UPSTREAM_TIMEOUT_MS = 120_000;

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

function getUpstreamTimeoutMs(): number {
  const raw = process.env["THERESAV_NETFLIX_TIMEOUT_MS"]?.trim();
  if (!raw) return DEFAULT_UPSTREAM_TIMEOUT_MS;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_UPSTREAM_TIMEOUT_MS;
  return Math.min(MAX_UPSTREAM_TIMEOUT_MS, Math.max(MIN_UPSTREAM_TIMEOUT_MS, Math.round(parsed)));
}

function getEndpointHost(urlStr: string): string {
  try {
    return new URL(urlStr).host;
  } catch {
    return "api.theresav.com";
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
        return jsonResponse({
          configured: keys.length > 0,
          endpointHost: getEndpointHost(apiUrl),
          keyCount: keys.length,
          defaultCountry: DEFAULT_COUNTRY,
        });
      },
      POST: async ({ request }) => {
        const keys = getApiKeys();
        const totalKeys = keys.length;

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

        if (totalKeys === 0) {
          return jsonResponse(
            {
              ok: false,
              source: "server",
              totalKeys: 0,
              requestedCountry,
              error:
                "API key belum diatur. Tambahkan THERESAV_API_KEYS (atau THERESAV_API_KEY) di Environment Variables Vercel.",
            },
            400,
          );
        }

        const targetUrl = new URL(getApiUrl());
        targetUrl.searchParams.set("country", requestedCountry);

        const candidateIndices = getOrderedCandidateIndices(keys, Date.now());
        const upstreamTimeoutMs = getUpstreamTimeoutMs();
        const timeoutSec = Math.round(upstreamTimeoutMs / 1000);
        const deadline = Date.now() + upstreamTimeoutMs;

        let rotatedAttempts = 0;
        let lastLimitStatus = 429;
        let lastLimitData: NetflixApiResponse | undefined;
        let lastLimitError = "";
        let lastKeyIndex = candidateIndices[0] ?? 0;

        for (let attempt = 0; attempt < candidateIndices.length; attempt++) {
          const remainingMs = deadline - Date.now();
          if (remainingMs < 1_000) {
            return jsonResponse(
              {
                ok: false,
                source: "server",
                requestedCountry,
                keySlot: lastKeyIndex + 1,
                totalKeys,
                rotatedAttempts,
                error: `Koneksi ke server API melebihi batas waktu (${timeoutSec} detik). Silakan coba lagi.`,
              },
              504,
            );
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
              return jsonResponse(
                {
                  ok: false,
                  upstreamStatus: upstream.status,
                  source: "server",
                  requestedCountry,
                  keySlot: keyIndex + 1,
                  totalKeys,
                  rotatedAttempts,
                  error: mapErrorMessage(upstream.status, parsed ?? undefined),
                  ...(parsed ? { data: parsed } : {}),
                },
                upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502,
              );
            }

            if (!parsed || typeof parsed !== "object") {
              currentKeyIndex = keyIndex;
              return jsonResponse(
                {
                  ok: false,
                  upstreamStatus: upstream.status,
                  source: "server",
                  requestedCountry,
                  keySlot: keyIndex + 1,
                  totalKeys,
                  rotatedAttempts,
                  error: "Respons dari API bukan format JSON yang valid.",
                },
                502,
              );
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
              return jsonResponse(
                {
                  ok: false,
                  upstreamStatus: upstream.status,
                  source: "server",
                  requestedCountry,
                  keySlot: keyIndex + 1,
                  totalKeys,
                  rotatedAttempts,
                  error: mapErrorMessage(upstream.status, parsed),
                  data: parsed,
                },
                422,
              );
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
            return jsonResponse(
              {
                ok: false,
                source: "server",
                requestedCountry,
                keySlot: keyIndex + 1,
                totalKeys,
                rotatedAttempts,
                error: isTimeout
                  ? `Koneksi ke server API melebihi batas waktu (${timeoutSec} detik). Silakan coba lagi.`
                  : "Gagal terhubung ke server API. Periksa koneksi jaringan atau coba beberapa saat lagi.",
              },
              isTimeout ? 504 : 502,
            );
          }
        }

        const allLimitedError =
          totalKeys > 1
            ? `Semua API key (${totalKeys} key) sedang mencapai batas/limit (429). Silakan coba lagi beberapa saat lagi.`
            : lastLimitError || mapErrorMessage(429);

        return jsonResponse(
          {
            ok: false,
            upstreamStatus: lastLimitStatus,
            source: "server",
            requestedCountry,
            keySlot: lastKeyIndex + 1,
            totalKeys,
            rotatedAttempts,
            error: allLimitedError,
            ...(lastLimitData ? { data: lastLimitData } : {}),
          },
          429,
        );
      },
    },
  },
});
