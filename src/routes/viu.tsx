import { Link, createFileRoute } from "@tanstack/react-router";

import { Reveal, SpotlightSurface } from "@/components/site/MotionPrimitives";
import { ViuPremWorkspace } from "@/components/site/ViuPremWorkspace";
import { Button } from "@/components/ui/button";
import { buildPageSeo } from "@/config/site";

const description =
  "Ambil tiket akun Viu Premium dengan aman lewat server proxy /api/viu, lengkap dengan pemantau kuota harian, salin cepat, dan arsip lokal.";

export const Route = createFileRoute("/viu")({
  head: () =>
    buildPageSeo({
      title: "Viu Premium — Portal Akun oleh Hidaka",
      description,
      path: "/viu",
      keywords:
        "viu premium gratis, akun viu premium, viu prem hidaka, portal viu, streaming viu premium",
    }),
  component: ViuPage,
});

const sideNotes = [
  {
    icon: "fa-solid fa-shield-halved",
    title: "API Key Terlindungi",
    desc: "Permintaan diteruskan lewat route server /api/viu menggunakan env THERESAV_API_KEYS / THERESAV_API_KEY dengan rotasi otomatis saat limit (429), jadi tidak terbaca di DevTools.",
  },
  {
    icon: "fa-solid fa-gauge-high",
    title: "Batas 2 Akun / Hari",
    desc: "Setiap pengguna/IP dibatasi maksimal 2 pengambilan akun Viu Premium per hari (reset 00:00 WIB). Kuota hanya berkurang saat pengambilan berhasil.",
  },
  {
    icon: "fa-solid fa-box-archive",
    title: "Arsip Otomatis",
    desc: "Setiap tiket akun yang berhasil diambil otomatis disimpan ke localStorage browser agar tidak hilang saat refresh.",
  },
];

function ViuPage() {
  return (
    <>
      <section className="container-page pt-10 pb-8 sm:pt-14">
        <div className="animate-fade-up flex min-w-0 flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
          <div className="min-w-0">
            {/* Viu Cinema Reel Marker (parallels AM keyframe SectionIndex) */}
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span
                aria-hidden="true"
                className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border border-foreground bg-[var(--viu-gold)] text-[7px] text-[var(--viu-ink)]"
              >
                <i className="fa-solid fa-play" />
              </span>
              <span className="font-mono font-semibold text-foreground tabular-nums">REEL 01</span>
              <span aria-hidden="true" className="text-border">
                ·
              </span>
              <span className="font-medium text-foreground">Bioskop &amp; Drama</span>
              <span aria-hidden="true" className="text-border">
                ·
              </span>
              <span>Proxy Aman · Tanpa Auto-Fetch</span>
            </div>

            <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              Viu <span className="hl-viu">Premium</span>
            </h1>
            <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-muted-foreground">
              Ambil tiket akun Viu Premium dalam satu klik. Tampilan dan arsip tersimpan lokal di
              browser, sementara API key tetap aman di server Vercel.
            </p>
          </div>

          <div className="flex max-w-full min-w-0 items-center gap-2 rounded-xl border border-foreground bg-[var(--viu-ink)] px-3.5 py-2 font-mono text-xs text-white shadow-[3px_3px_0_0_var(--viu-gold)]">
            <i
              className="fa-solid fa-clapperboard shrink-0 text-[var(--viu-gold)]"
              aria-hidden="true"
            />
            <span className="truncate">NOW PLAYING · VIU</span>
          </div>
        </div>

        <div className="mt-8 grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          <div className="animate-fade-up stagger-1 min-w-0 lg:col-span-8">
            <ViuPremWorkspace />
          </div>

          <aside className="animate-fade-up stagger-2 min-w-0 space-y-4 lg:col-span-4">
            {/* Compact Cinema Pass Card */}
            <div className="viu-reel-card min-w-0 overflow-hidden rounded-xl border border-foreground shadow-[4px_4px_0_0_var(--ink)]">
              <div className="p-5">
                <div className="flex items-center justify-between font-mono text-[10px] tracking-widest text-white/60 uppercase">
                  <span>ADMIT ONE</span>
                  <span>HD · STREAMING</span>
                </div>
                <p className="mt-3 font-display text-lg font-semibold leading-snug text-white">
                  Satu klik untuk akses <span className="text-[var(--viu-gold)]">Viu Prem</span>
                </p>
                <p className="mt-2 text-xs leading-relaxed text-white/70">
                  Cocok untuk nonton drama, film, dan variety show langsung di aplikasi atau web
                  resmi Viu.
                </p>
                <div className="mt-4 flex flex-wrap gap-1.5 font-mono text-[10px]">
                  <span className="rounded border border-white/15 bg-white/10 px-2 py-0.5 text-white/85">
                    Server Proxy
                  </span>
                  <span className="rounded border border-white/15 bg-white/10 px-2 py-0.5 text-white/85">
                    Salin Cepat
                  </span>
                  <span className="rounded border border-white/15 bg-white/10 px-2 py-0.5 text-white/85">
                    Arsip Lokal
                  </span>
                </div>
              </div>
              <div className="viu-sprocket-bar opacity-90" aria-hidden="true" />
            </div>

            <SpotlightSurface className="p-5" interactive={false}>
              <h2 className="flex items-center gap-2 font-mono text-xs font-semibold text-foreground">
                <i className="fa-solid fa-circle-info text-primary" aria-hidden="true" />
                <span>CATATAN PENGGUNAAN</span>
              </h2>
              <ul className="mt-4 divide-y divide-border/70">
                {sideNotes.map((note) => (
                  <li key={note.title} className="py-3 first:pt-0 last:pb-0">
                    <p className="flex items-center gap-2 text-xs font-semibold text-foreground">
                      <i className={`${note.icon} shrink-0 text-primary`} aria-hidden="true" />
                      <span>{note.title}</span>
                    </p>
                    <p className="mt-1 break-words text-xs leading-relaxed text-muted-foreground">
                      {note.desc}
                    </p>
                  </li>
                ))}
              </ul>
            </SpotlightSurface>

            <Reveal>
              <div className="grid grid-cols-2 gap-2.5">
                <Button
                  asChild
                  variant="outline"
                  className="motion-press w-full min-w-0 gap-2 text-xs"
                >
                  <Link to="/aktivasi">
                    <i className="fa-solid fa-bolt shrink-0 text-xs" aria-hidden="true" />
                    <span className="truncate">AM Premium</span>
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  className="motion-press w-full min-w-0 gap-2 text-xs"
                >
                  <Link to="/status">
                    <i className="fa-solid fa-server shrink-0 text-xs" aria-hidden="true" />
                    <span className="truncate">Status API</span>
                  </Link>
                </Button>
              </div>
            </Reveal>
          </aside>
        </div>
      </section>
    </>
  );
}
