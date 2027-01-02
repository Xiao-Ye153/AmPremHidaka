/**
 * Site Catalog — Dynamic Site Discovery untuk Hidaka AI
 *
 * Masalah lama: system prompt Hidaka AI di-hardcode manual cuma buat AM Premium,
 * jadi tiap nambah halaman baru (Viu, Netflix, dst) harus edit prompt manual,
 * dan kalau lupa, Hidaka AI "ngaku nggak tahu" fitur yang udah ada di web.
 *
 * Solusi: pakai import.meta.glob buat auto-scan semua file halaman di
 * src/routes/**\/*.tsx (Vite resolve ini secara statis saat build, jadi jalan
 * juga di server function Vercel, bukan cuma dev server). Title & deskripsi
 * tiap halaman diambil dari head() bawaan route itu sendiri (buildPageSeo),
 * jadi sumber kebenarannya cuma satu — metadata SEO yang sudah ada.
 *
 * PENTING — KEAMANAN:
 * - Pattern glob cuma menyasar file `.tsx`. Semua route API (`src/routes/api/**`)
 *   memakai ekstensi `.ts`, jadi otomatis TIDAK IKUT ke-scan. Ini disengaja.
 * - `deriveRoutePath` juga punya penjaga tambahan: kalau suatu saat ada file
 *   `.tsx` nyasar di dalam folder `api/` atau filenya `__root.tsx`, tetap
 *   di-skip, tidak pernah masuk katalog.
 * - Yang diekspos ke Hidaka AI cuma `path`, `title`, dan `description` milik
 *   tiap halaman (data publik yang sama persis dengan yang sudah tampil di
 *   <head> HTML/SEO). Tidak ada isi file, nama komponen, import, env var,
 *   atau apa pun yang berasal dari src/routes/api/** maupun file config.
 */

export interface SitePageEntry {
  path: string;
  title: string;
  description: string;
}

type HeadResult = { meta?: Array<Record<string, unknown>> } | null | undefined | void;
type HeadFn = () => HeadResult;

type RouteModule = {
  Route?: {
    options?: {
      head?: HeadFn;
    };
  };
};

// Eager: semua modul sudah diresolve Vite saat build, jadi tidak ada biaya
// async tambahan tiap request (penting karena ini dipanggil tiap chat masuk).
const routeModules = import.meta.glob<RouteModule>("/src/routes/**/*.tsx", {
  eager: true,
});

function deriveRoutePath(globKey: string): string | null {
  const match = /^\/src\/routes\/(.+)\.tsx$/.exec(globKey);
  if (!match) return null;
  const raw = match[1];
  if (!raw) return null;

  const segments = raw.split("/");
  // Jangan pernah masukkan __root, atau apa pun di bawah folder api/**
  // (lapis pertahanan kedua di luar filter ekstensi .tsx di atas).
  if (segments.some((seg) => seg === "__root" || seg === "api")) return null;

  if (raw === "index") return "/";
  const cleaned = raw.endsWith("/index") ? raw.slice(0, -"/index".length) : raw;
  return `/${cleaned}`;
}

function extractMeta(head: HeadFn | undefined): { title: string; description: string } {
  if (typeof head !== "function") return { title: "", description: "" };

  try {
    const result = head();
    const meta = (result && Array.isArray(result.meta) ? result.meta : []) as Array<
      Record<string, unknown>
    >;

    let title = "";
    let description = "";
    for (const entry of meta) {
      if (!entry || typeof entry !== "object") continue;
      if (!title && typeof entry["title"] === "string") {
        title = entry["title"] as string;
      }
      if (
        !description &&
        entry["name"] === "description" &&
        typeof entry["content"] === "string"
      ) {
        description = entry["content"] as string;
      }
      if (title && description) break;
    }
    return { title, description };
  } catch {
    // Kalau head() throw karena alasan apa pun, jangan sampai bikin seluruh
    // chat Hidaka AI ikut error — cukup halaman itu tampil tanpa deskripsi.
    return { title: "", description: "" };
  }
}

let cachedCatalog: SitePageEntry[] | null = null;

/** Daftar semua halaman publik (bukan /api/**) beserta title & deskripsi SEO-nya. */
export function getSiteCatalog(): SitePageEntry[] {
  if (cachedCatalog) return cachedCatalog;

  const entries: SitePageEntry[] = [];
  for (const [globKey, mod] of Object.entries(routeModules)) {
    const path = deriveRoutePath(globKey);
    if (!path) continue;

    const head = mod?.Route?.options?.head;
    const { title, description } = extractMeta(head);

    entries.push({
      path,
      title: title || path,
      description,
    });
  }

  entries.sort((a, b) => a.path.localeCompare(b.path));
  cachedCatalog = entries;
  return cachedCatalog;
}

/** Blok siap-tempel buat system prompt Hidaka AI, berisi peta seluruh halaman web. */
export function buildSiteCatalogPromptBlock(): string {
  const catalog = getSiteCatalog();
  if (catalog.length === 0) return "";

  const lines = catalog.map((page) => {
    const desc = page.description ? ` — ${page.description}` : "";
    return `- ${page.path} (${page.title})${desc}`;
  });

  return [
    "[PETA HALAMAN WEBSITE — auto-update, jangan dihafal manual]",
    "Ini daftar SEMUA halaman publik yang benar-benar ada di website ini sekarang, hasil scan otomatis. Kalau user tanya fitur/halaman apa pun, cek dulu daftar ini sebelum jawab \"tidak tahu\". Kalau ada halaman baru muncul di sini yang belum kamu kenal detailnya, jelaskan seadanya dari title & deskripsinya saja, jangan mengarang detail teknis di luar itu.",
    ...lines,
  ].join("\n");
}
