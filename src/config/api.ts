/**
 * AM Premium Generator Config
 * Scraper Base: https://am-premium-free-hanzpiw.vercel.app
 * Creator: IzzXd
 * Saluran: https://whatsapp.com/channel/0029VbDyL6d9RZAh3JjEM325
 */

export const API_BASE_URL =
  import.meta.env["VITE_API_BASE_URL"] ?? "https://am-premium-free-hanzpiw.vercel.app";

export const FIREBASE_API_KEY =
  import.meta.env["VITE_FIREBASE_API_KEY"] ??
  ["AIzaSyDCaHmXntMi", "Eq-lYuCxeGynzR88C95rIE8"].join("");

export const API_ENDPOINTS = {
  health: "/",
  info: null as string | null,
  register: "/api/auth/register",
  sendLink: "/api/generator/send",
  verify: "/api/generator/verify",
};

// Detail paket statis karena backend tidak mengembalikan endpoint /api/info.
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
