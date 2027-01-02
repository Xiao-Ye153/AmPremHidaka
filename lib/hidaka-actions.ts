/**
 * Hidaka AI — Action Protocol
 *
 * Backend AI Hidaka (unlimitedai.chat, lihat src/lib/unlimitedai.ts) adalah scraper
 * chat biasa — BUKAN API function-calling asli (tidak ada "tools"/"tool_calls" kayak
 * OpenAI/Anthropic). Jadi "function calling" di sini diimplementasikan manual lewat
 * protokol teks: system prompt (lihat src/routes/api/hidaka-ai.ts) menyuruh AI
 * menambahkan blok JSON di akhir balasannya kalau mau MENGUSULKAN sebuah aksi.
 *
 * ATURAN KEAMANAN INTI (jangan dilonggarkan):
 * 1. AI tidak pernah mengeksekusi apa pun sendiri. Blok aksi ini cuma USULAN teks.
 * 2. Usulan itu di-parse & divalidasi ketat di sini (whitelist jenis aksi + bentuk
 *    datanya), BUKAN dipercaya mentah-mentah. Aksi yang tidak valid/tidak dikenal
 *    dibuang diam-diam, tidak pernah diteruskan ke eksekusi.
 * 3. Walaupun valid, eksekusi HANYA jalan kalau user sendiri yang menekan tombol
 *    konfirmasi di kartu (lihat HidakaAI.tsx) — tidak ada aksi yang auto-run. Ini
 *    lapisan pertahanan utama terhadap prompt injection: walau AI "dikadalin" buat
 *    mengusulkan aksi aneh-aneh, paling jauh cuma bisa mengusulkan aksi yang SUDAH
 *    di-whitelist di bawah, dan tetap butuh klik manusia sebelum jalan.
 * 4. Semua eksekusi aksi (fetch Viu/Netflix, cek kuota) jalan dari BROWSER user
 *    sendiri (lihat HidakaAI.tsx), bukan dari server — supaya IP & cookie kuota
 *    5x/hari yang kepakai punya user itu sendiri, bukan server Vercel.
 */

import { getSiteCatalog } from "@/lib/site-catalog";

export const ACTION_BLOCK_START = "[[HIDAKA_ACTION]]";
export const ACTION_BLOCK_END = "[[/HIDAKA_ACTION]]";

const MAX_ACTIONS_PER_MESSAGE = 3;
const MAX_LABEL_LENGTH = 80;
const MAX_COUNTRY_LENGTH = 48;
// Negara cuma huruf/angka/spasi/tanda baca umum — senada dengan validasi di api/netflix.ts.
const SAFE_COUNTRY_REGEX = /^[\p{L}\p{N} .'-]+$/u;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface HidakaActionNavigate {
  type: "navigate";
  path: string;
  label: string;
}
export interface HidakaActionFetchViu {
  type: "fetch_viu";
  label: string;
}
export interface HidakaActionFetchNetflix {
  type: "fetch_netflix";
  country?: string;
  label: string;
}
export interface HidakaActionCheckQuotaViu {
  type: "check_quota_viu";
  label: string;
}
export interface HidakaActionCheckQuotaNetflix {
  type: "check_quota_netflix";
  label: string;
}
export interface HidakaActionStartActivation {
  type: "start_activation";
  email: string;
  label: string;
}

export type HidakaAction =
  | HidakaActionNavigate
  | HidakaActionFetchViu
  | HidakaActionFetchNetflix
  | HidakaActionCheckQuotaViu
  | HidakaActionCheckQuotaNetflix
  | HidakaActionStartActivation;

function sanitizeLabel(raw: unknown, fallback: string): string {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed.length > 0 && trimmed.length <= MAX_LABEL_LENGTH) return trimmed;
  }
  return fallback;
}

function validateOne(raw: unknown, validPaths: ReadonlySet<string>): HidakaAction | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  switch (obj["action"]) {
    case "navigate": {
      const path = obj["path"];
      if (typeof path !== "string" || !validPaths.has(path)) return null;
      return { type: "navigate", path, label: sanitizeLabel(obj["label"], `Buka halaman ${path}`) };
    }

    case "fetch_viu": {
      return {
        type: "fetch_viu",
        label: sanitizeLabel(obj["label"], "Ambil 1 akun Viu Premium"),
      };
    }

    case "fetch_netflix": {
      const rawCountry = obj["country"];
      const country =
        typeof rawCountry === "string" &&
        rawCountry.trim().length > 0 &&
        rawCountry.trim().length <= MAX_COUNTRY_LENGTH &&
        SAFE_COUNTRY_REGEX.test(rawCountry.trim())
          ? rawCountry.trim()
          : undefined;
      return {
        type: "fetch_netflix",
        ...(country ? { country } : {}),
        label: sanitizeLabel(
          obj["label"],
          country ? `Ambil link Netflix Premium (${country})` : "Ambil link Netflix Premium",
        ),
      };
    }

    case "check_quota_viu": {
      return {
        type: "check_quota_viu",
        label: sanitizeLabel(obj["label"], "Cek sisa kuota Viu hari ini"),
      };
    }

    case "check_quota_netflix": {
      return {
        type: "check_quota_netflix",
        label: sanitizeLabel(obj["label"], "Cek sisa kuota Netflix hari ini"),
      };
    }

    case "start_activation": {
      const rawEmail = obj["email"];
      if (typeof rawEmail !== "string") return null;
      const email = rawEmail.trim();
      if (!EMAIL_REGEX.test(email) || email.length > 320) return null;
      return {
        type: "start_activation",
        email,
        label: sanitizeLabel(obj["label"], `Kirim link aktivasi AM Premium ke ${email}`),
      };
    }

    default:
      return null;
  }
}

/**
 * Ambil semua blok [[HIDAKA_ACTION]]...[[/HIDAKA_ACTION]] dari teks balasan AI,
 * validasi tiap isinya, dan kembalikan teks bersih (tanpa blok mentah) + daftar
 * aksi yang SUDAH lolos validasi dan aman ditampilkan sebagai kartu konfirmasi.
 */
export function parseActionBlocks(rawText: string): { cleanText: string; actions: HidakaAction[] } {
  const validPaths = new Set(getSiteCatalog().map((page) => page.path));
  const actions: HidakaAction[] = [];
  const blockRegex = /\[\[HIDAKA_ACTION\]\]([\s\S]*?)\[\[\/HIDAKA_ACTION\]\]/g;

  const cleanText = rawText
    .replace(blockRegex, (_match, jsonStr: string) => {
      if (actions.length >= MAX_ACTIONS_PER_MESSAGE) return "";
      try {
        const parsed: unknown = JSON.parse(jsonStr.trim());
        const action = validateOne(parsed, validPaths);
        if (action) actions.push(action);
      } catch {
        // Blok rusak/bukan JSON valid — dibuang diam-diam, jangan sampai bikin chat error.
      }
      return "";
    })
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { cleanText, actions };
}

/** Potong teks di batas blok aksi pertama, buat preview selagi masih streaming (belum selesai). */
export function stripStreamingPreview(rawText: string): string {
  const idx = rawText.indexOf(ACTION_BLOCK_START);
  return idx === -1 ? rawText : rawText.slice(0, idx);
}
