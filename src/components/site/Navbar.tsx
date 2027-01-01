import { Link, useLocation } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

const navItems = [
  { to: "/", label: "Beranda" },
  { to: "/aktivasi", label: "Aktivasi" },
  { to: "/viu", label: "Viu Prem" },
  { to: "/netflix", label: "Netflix" },
  { to: "/testimoni", label: "Testimoni" },
  { to: "/panduan", label: "Panduan" },
  { to: "/troubleshooting", label: "Bantuan" },
  { to: "/status", label: "Status" },
  { to: "/kontribusi", label: "Kontribusi" },
] as const;

const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

function isActivePath(pathname: string, to: string) {
  if (to === "/") return pathname === "/";
  return pathname === to || pathname.startsWith(`${to}/`);
}

export function Navbar() {
  const [open, setOpen] = useState(false);
  const pathname = useLocation({ select: (location) => location.pathname });

  const itemRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const navRef = useRef<HTMLElement>(null);
  const [lens, setLens] = useState<{ l: number; r: number } | null>(null);
  const [dir, setDir] = useState<"left" | "right">("right");
  const lastLeft = useRef<number | null>(null);
  const [animate, setAnimate] = useState(false);
  const playheadRef = useRef<HTMLSpanElement>(null);

  const activeIndex = navItems.findIndex((item) => isActivePath(pathname, item.to));

  // Ukur posisi item aktif supaya "lens" kaca bisa meluncur mulus antar menu.
  useIsoLayoutEffect(() => {
    const measure = () => {
      const el = activeIndex >= 0 ? itemRefs.current[activeIndex] : null;
      const nav = navRef.current;
      if (!el || !nav || el.offsetWidth === 0) {
        setLens(null);
        return;
      }
      const l = el.offsetLeft;
      const r = nav.offsetWidth - (el.offsetLeft + el.offsetWidth);
      if (lastLeft.current !== null && l !== lastLeft.current) {
        setDir(l > lastLeft.current ? "right" : "left");
      }
      lastLeft.current = l;
      setLens({ l, r });
    };

    measure();
    window.addEventListener("resize", measure);
    void document.fonts?.ready.then(measure);
    return () => window.removeEventListener("resize", measure);
  }, [activeIndex]);

  // Aktifkan transisi setelah pengukuran pertama, biar tidak "terbang" dari pojok saat load.
  useEffect(() => {
    const id = requestAnimationFrame(() => setAnimate(true));
    return () => cancelAnimationFrame(id);
  }, []);

  // Playhead: penanda keyframe di tepi bawah navbar bergerak sesuai posisi scroll.
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const p = max > 0 ? Math.min(Math.max(window.scrollY / max, 0), 1) : 0;
      if (playheadRef.current) playheadRef.current.style.left = `${p * 100}%`;
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [pathname]);

  return (
    <header className="sticky top-0 z-40 px-3 pt-3 sm:px-5 sm:pt-4">
      <div className="glass relative z-40 mx-auto max-w-[74rem] rounded-[1.375rem] border">
        <div className="flex h-14 items-center justify-between gap-4 pr-2.5 pl-4 sm:pl-5">
          {/* Zone 1: Brand */}
          <Link
            to="/"
            className="group flex shrink-0 items-center gap-2.5 whitespace-nowrap"
            onClick={() => setOpen(false)}
          >
            <img
              src="/images/logo.png"
              alt="Logo Alight Motion Premium Creator"
              width={30}
              height={30}
              referrerPolicy="no-referrer"
              className="h-7.5 w-7.5 rounded-xl border border-white/60 object-cover shadow-sm transition-transform duration-500 ease-[var(--ease-spring)] group-hover:scale-110 group-hover:-rotate-3"
            />
            <span className="font-display text-sm font-semibold tracking-tight text-foreground">
              Alight Motion Creator
            </span>
          </Link>

          {/* Zone 2: Navigasi dengan lens kaca yang meluncur */}
          <nav
            ref={navRef}
            aria-label="Navigasi utama"
            className="relative hidden items-center gap-0.5 xl:flex"
          >
            <span
              aria-hidden="true"
              data-animate={animate}
              data-dir={dir}
              className="nav-lens pointer-events-none absolute top-0 bottom-0 rounded-full"
              style={{
                left: lens ? lens.l : 0,
                right: lens ? lens.r : 0,
                opacity: lens ? 1 : 0,
              }}
            />
            {navItems.map((item, idx) => (
              <Link
                key={item.to}
                to={item.to}
                ref={(node) => {
                  itemRefs.current[idx] = node;
                }}
                activeOptions={{ exact: item.to === "/" }}
                className="relative z-10 shrink-0 rounded-full px-2.5 py-2 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors duration-300 hover:text-foreground data-[status=active]:text-foreground"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          {/* Zone 3: Aksi utama */}
          <div className="flex shrink-0 items-center gap-2.5">
            <Link
              to="/aktivasi"
              className="motion-press hidden items-center gap-2 rounded-full bg-primary px-4.5 py-2.5 text-xs font-semibold whitespace-nowrap text-primary-foreground hover:bg-primary/92 sm:inline-flex"
            >
              <span>Mulai Aktivasi</span>
              <i className="fa-solid fa-arrow-right text-[11px]" aria-hidden="true" />
            </Link>

            <button
              type="button"
              className="motion-press btn-glass inline-flex h-10 w-10 items-center justify-center rounded-full border text-foreground xl:hidden"
              aria-label={open ? "Tutup menu navigasi" : "Buka menu navigasi"}
              aria-expanded={open}
              onClick={() => setOpen((value) => !value)}
            >
              <i
                className={open ? "fa-solid fa-xmark text-sm" : "fa-solid fa-bars text-sm"}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-6 bottom-0 h-px bg-foreground/10"
        >
          <span
            ref={playheadRef}
            className="absolute top-1/2 left-0 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-signal ring-1 ring-foreground"
          />
        </div>
      </div>

      {open && (
        <>
          <div
            className="animate-fade-in fixed inset-0 z-30 bg-[oklch(0.2_0.06_268/0.25)] backdrop-blur-sm xl:hidden"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div className="animate-menu-pop glass-strong absolute inset-x-3 top-[calc(100%+0.5rem)] z-40 origin-top rounded-3xl border p-2 sm:inset-x-5 xl:hidden">
            <ul className="space-y-0.5">
              {navItems.map((item, idx) => {
                const active = isActivePath(pathname, item.to);
                return (
                  <li
                    key={item.to}
                    className="animate-menu-item"
                    style={{ animationDelay: `${60 + idx * 45}ms` }}
                  >
                    <Link
                      to={item.to}
                      onClick={() => setOpen(false)}
                      className={`flex items-center justify-between rounded-2xl px-4 py-3 text-sm font-medium transition-colors duration-300 ${
                        active
                          ? "nav-lens text-foreground"
                          : "text-muted-foreground hover:bg-white/50 hover:text-foreground"
                      }`}
                    >
                      <span>{item.label}</span>
                      <i
                        className="fa-solid fa-chevron-right text-[11px] text-muted-foreground/60"
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                );
              })}
              <li
                className="animate-menu-item pt-2"
                style={{ animationDelay: `${60 + navItems.length * 45}ms` }}
              >
                <Link
                  to="/aktivasi"
                  onClick={() => setOpen(false)}
                  className="motion-press flex w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground"
                >
                  <span>Mulai Aktivasi</span>
                  <i className="fa-solid fa-arrow-right text-xs" aria-hidden="true" />
                </Link>
              </li>
            </ul>
          </div>
        </>
      )}
    </header>
  );
}
