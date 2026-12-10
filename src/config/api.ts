export const API_BASE_URL =
  import.meta.env["VITE_API_BASE_URL"] ?? "https://am.dapjisync.my.id";

export const API_KEY =
  import.meta.env["VITE_API_KEY"] ?? "FREE";

export const API_ENDPOINTS = {
  // DapjiSync tidak memiliki endpoint /api/stats khusus, jadi cek root "/" untuk status online/offline.
  health: "/",
  // Gateway baru tidak memiliki /api/info (null = dilewati, UI memakai PLAN_FALLBACK).
  info: null as string | null,
  sendLink: "/api/send",
  verify: "/api/verif",
};

// Detail paket statis karena gateway tidak mengembalikan endpoint /api/info.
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
