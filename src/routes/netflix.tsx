import { Link, createFileRoute } from "@tanstack/react-router";

import { Reveal, SpotlightSurface } from "@/components/site/MotionPrimitives";
import { NetflixWorkspace } from "@/components/site/NetflixWorkspace";
import { Button } from "@/components/ui/button";
import { buildPageSeo } from "@/config/site";

const description =
  "Buat link login Netflix Premium (Browser, Mobile, dan Smart TV) lengkap dengan info paket, profil, hitung mundur token, dan rotasi API key aman lewat /api/netflix.";

export const Route = createFileRoute("/netflix")({
  head: () =>
    buildPageSeo({
      title: "Netflix Premium — Portal Link Login oleh Hidaka",
      description,
      path: "/netflix",
      keywords:
        "netflix premium, link login netflix, nftoken netflix, netflix tv2, netflix prem hidaka",
    }),
  component: NetflixPage,
});

const sideNotes = [
  {
    icon: "fa-solid fa-shield-halved",
    title: "API Key Terlindungi",
    desc: "Semua permintaan dikirim lewat route server /api/netflix memakai env THERESAV_API_KEYS / THERESAV_API_KEY dengan rotasi otomatis saat limit (429).",
  },
  {
    icon: "fa-solid fa-clock",
    title: "Perhatikan Masa Aktif",
    desc: "Link NFToken memiliki batas kedaluwarsa (ditampilkan lewat hitung mundur). Segera buka di perangkat pilihan sebelum waktu habis.",
  },
  {
    icon: "fa-solid fa-display",
    title: "3 Mode Perangkat",
    desc: "Tersedia link khusus untuk Browser, Mobile App, dan Smart TV (netflix.com/tv2). Semua detail juga tersimpan otomatis di arsip browser.",
  },
];

function NetflixPage() {
  return (
    <>
      <section className="container-page pt-10 pb-8 sm:pt-14">
        <div className="animate-fade-up flex min-w-0 flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
          <div className="min-w-0">
            {/* Netflix Screening Marker (parallels AM keyframe & Viu Reel markers) */}
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span
                aria-hidden="true"
                className="inline-flex h-4 w-4 items-center justify-center rounded-[4px] border border-foreground bg-[var(--nf-red)] font-display text-[9px] font-black text-white"
              >
                N
              </span>
              <span className="font-mono font-semibold text-foreground tabular-nums">
                SERIES 02
              </span>
              <span aria-hidden="true" className="text-border">
                ·
              </span>
              <span className="font-medium text-foreground">4K UHD &amp; HDR</span>
              <span aria-hidden="true" className="text-border">
                ·
              </span>
              <span>NFToken · Browser, HP &amp; TV</span>
            </div>

            <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              Netflix <span className="hl-nf">Premium</span>
            </h1>
            <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-muted-foreground">
              Ambil link login Netflix berbasis NFToken per negara lengkap dengan info paket, daftar
              profil, dan penghitung mundur kedaluwarsa token.
            </p>
          </div>

          <div className="flex max-w-full min-w-0 items-center gap-2 rounded-xl border border-foreground bg-[var(--nf-ink)] px-3.5 py-2 font-mono text-xs text-white shadow-[3px_3px_0_0_var(--nf-red)]">
            <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--nf-red)]" aria-hidden="true" />
            <span className="truncate">NOW STREAMING · NETFLIX</span>
          </div>
        </div>

        <div className="mt-8 grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          <div className="animate-fade-up stagger-1 min-w-0 lg:col-span-8">
            <NetflixWorkspace />
          </div>

          <aside className="animate-fade-up stagger-2 min-w-0 space-y-4 lg:col-span-4">
            {/* Compact Matte Obsidian Screening Pass */}
            <div className="nf-stage-card overflow-hidden rounded-xl border border-foreground shadow-[4px_4px_0_0_var(--ink)]">
              <div className="p-5">
                <div className="flex items-center justify-between font-mono text-[10px] tracking-widest text-white/60 uppercase">
                  <span>NFTOKEN PASS</span>
                  <span>UHD · 4K</span>
                </div>
                <p className="mt-3 font-display text-lg font-semibold leading-snug text-white">
                  Satu klik untuk link <span className="text-[var(--nf-red)]">Netflix Prem</span>
                </p>
                <p className="mt-2 text-xs leading-relaxed text-white/70">
                  Pilih region lalu buka langsung lewat browser, aplikasi HP, atau verifikasi Smart
                  TV tanpa perlu ketik password manual.
                </p>
                <div className="mt-4 flex flex-wrap gap-1.5 font-mono text-[10px]">
                  <span className="rounded border border-white/15 bg-white/10 px-2 py-0.5 text-white/85">
                    Multi-Device
                  </span>
                  <span className="rounded border border-white/15 bg-white/10 px-2 py-0.5 text-white/85">
                    Rotasi Key
                  </span>
                  <span className="rounded border border-white/15 bg-white/10 px-2 py-0.5 text-white/85">
                    Arsip Lokal
                  </span>
                </div>
              </div>
              <div className="nf-ribbon-bar h-[10px] opacity-90" aria-hidden="true" />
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
                      <i className={`${note.icon} text-primary`} aria-hidden="true" />
                      <span>{note.title}</span>
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {note.desc}
                    </p>
                  </li>
                ))}
              </ul>
            </SpotlightSurface>

            <Reveal>
              <div className="grid grid-cols-2 gap-2.5">
                <Button asChild variant="outline" className="motion-press w-full gap-2 text-xs">
                  <Link to="/aktivasi">
                    <i className="fa-solid fa-bolt text-xs" aria-hidden="true" />
                    <span>AM Premium</span>
                  </Link>
                </Button>
                <Button asChild variant="outline" className="motion-press w-full gap-2 text-xs">
                  <Link to="/viu">
                    <i className="fa-solid fa-clapperboard text-xs" aria-hidden="true" />
                    <span>Viu Premium</span>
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
