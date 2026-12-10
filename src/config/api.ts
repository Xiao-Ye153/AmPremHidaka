/**
 * Konfigurasi upstream (backend aktivasi).
 *
 * Ada 2 jenis upstream, dicoba BERURUTAN. Kalau yang pertama mati
 * (network error / HTTP 5xx), otomatis pindah ke berikutnya.
 *
 *  - "gateway":  POST JSON  -> /api/send-link, /api/verify-link, /api/stats
 *  - "query":    GET query  -> ?action=send|verif&apikey=...&email=...&url=...
 *                (format restapidhan / Zhinnx)
 *
 * Semua bisa diganti lewat environment variable (Vercel > Settings > Env),
 * tanpa perlu edit kode:
 *
 *   VITE_API_BASE_URL   base gateway utama          (opsional)
 *   AM_QUERY_BASE       base upstream gaya query    (opsional)
 *   AM_QUERY_KEY        apikey upstream gaya query  (opsional, server-side saja)
 *   AM_UPSTREAM_ORDER   "gateway,query" atau "query,gateway"
 */

function serverEnv(name: string): string | undefined {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  const value = proc?.env?.[name];
  return value && value.trim() !== "" ? value.trim() : undefined;
}

export const GATEWAY_BASE_URL: string =
  serverEnv("VITE_API_BASE_URL") ??
  (import.meta.env["VITE_API_BASE_URL"] as string | undefined) ??
  "https://am-premiumms.ai.studio";

export const QUERY_BASE_URL: string =
  serverEnv("AM_QUERY_BASE") ?? "https://restapidhan.vercel.app/api/am";

export const QUERY_API_KEY: string = serverEnv("AM_QUERY_KEY") ?? "freeapikeydhan26";

export type UpstreamKind = "gateway" | "query";

export function upstreamOrder(): UpstreamKind[] {
  const raw = serverEnv("AM_UPSTREAM_ORDER");
  const parsed = (raw ?? "gateway,query")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s): s is UpstreamKind => s === "gateway" || s === "query");
  return parsed.length > 0 ? parsed : ["gateway", "query"];
}

// Dipertahankan supaya import lama tidak rusak.
export const API_BASE_URL = GATEWAY_BASE_URL;

export const API_ENDPOINTS = {
  // Gateway baru tidak punya /api/health, jadi /api/stats dipakai sebagai cek status.
  health: "/api/stats",
  // Gateway baru tidak punya /api/info (null = dilewati, UI pakai fallback).
  info: null as string | null,
  sendLink: "/api/send-link",
  verify: "/api/verify-link",
};

// Gateway baru tidak mengirim detail paket, jadi diisi manual (statis, bukan dari API).
export const PLAN_FALLBACK = {
  name: "Alight Motion Pro",
  type: "Premium",
  duration: "1 Tahun",
  benefits: [
    "Ekspor video tanpa watermark",
    "Efek, font, dan fitur Pro terbuka",
    "Aktif 1 tahun pada akun email kamu",
    "Aktivasi lewat magic link, tanpa input password",
  ],
};