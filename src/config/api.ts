export type Gateway = {
  id: string;
  baseUrl: string;
  /** Endpoint cek status. null = gateway tidak punya, cukup cek bisa dijangkau atau tidak. */
  health: string | null;
  sendLink: string;
  verify: string;
  /** Nama field untuk magic link di body request verify. */
  verifyLinkField: "magicLink" | "rawLink" | "link";
};

// Urutan = prioritas. Gateway pertama dicoba dulu; kalau tidak bisa dihubungi
// (jaringan putus / HTTP 5xx), otomatis pindah ke gateway berikutnya.
export const GATEWAYS: Gateway[] = [
  {
    id: "utama",
    baseUrl: import.meta.env["VITE_API_BASE_URL"] || "https://am-premiumms.ai.studio",
    health: "/api/stats",
    sendLink: "/api/send-link",
    verify: "/api/verify-link",
    verifyLinkField: "magicLink",
  },
  {
    id: "cadangan",
    baseUrl: import.meta.env["VITE_API_BASE_URL_BACKUP"] || "https://am.rafaelxd.my.id",
    health: null,
    sendLink: "/api/send",
    verify: "/api/verify",
    verifyLinkField: "rawLink",
  },
];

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
