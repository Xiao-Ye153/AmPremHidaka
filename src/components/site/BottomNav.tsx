import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";

const primaryItems = [
  { to: "/", label: "Beranda", icon: "fa-solid fa-compass" },
  { to: "/aktivasi", label: "Aktivasi", icon: "fa-solid fa-key" },
  { to: "/testimoni", label: "Testimoni", icon: "fa-solid fa-vector-square" },
] as const;

const menuItems = [
  { to: "/viu", label: "Viu Premium", icon: "fa-solid fa-clapperboard" },
  { to: "/netflix", label: "Netflix Premium", icon: "fa-solid fa-tv" },
  { to: "/panduan", label: "Panduan Lengkap", icon: "fa-solid fa-book-open" },
  { to: "/troubleshooting", label: "Troubleshooting", icon: "fa-solid fa-screwdriver-wrench" },
  { to: "/faq", label: "Pertanyaan Umum (FAQ)", icon: "fa-solid fa-circle-question" },
  { to: "/status", label: "Status Gateway API", icon: "fa-solid fa-server" },
  { to: "/sistem", label: "Arsitektur Sistem", icon: "fa-solid fa-diagram-project" },
  { to: "/kontribusi", label: "Profil & Kontribusi", icon: "fa-solid fa-user-astronaut" },
] as const;

const SLOTS = 4; // 3 tombol utama + "Lainnya"
const MENU_SLOT = 3;
const slotLabels = [...primaryItems.map((item) => item.label), "Lainnya"];

// Posisi tepi kiri/kanan lens, dihitung per slot dari lebar dock.
const edgeLeft = (slot: number) => `calc(0.375rem + ${slot} * (100% - 0.75rem) / ${SLOTS})`;
const edgeRight = (slot: number) =>
  `calc(0.375rem + ${SLOTS - 1 - slot} * (100% - 0.75rem) / ${SLOTS})`;

export function BottomNav() {
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = useLocation({ select: (location) => location.pathname });
  const navigate = useNavigate();

  const listRef = useRef<HTMLUListElement>(null);
  const drag = useRef<{ startX: number; pointerId: number; active: boolean } | null>(null);
  const [preview, setPreview] = useState<number | null>(null);

  const isMenuActive = menuItems.some((item) => item.to === pathname);
  const primaryIndex = primaryItems.findIndex((item) => item.to === pathname);
  const routeSlot = primaryIndex >= 0 ? primaryIndex : isMenuActive ? MENU_SLOT : -1;

  // Slot yang sedang disorot lens: preview saat di-scrub > menu terbuka > halaman aktif
  const slot = preview ?? (menuOpen ? MENU_SLOT : routeSlot);

  // Arah gerak dihitung saat render (bukan di effect) supaya CSS langsung tahu
  // sisi mana yang harus jalan duluan begitu lens mulai berpindah.
  const prevSlot = useRef(slot);
  const lastDir = useRef<"left" | "right">("right");
  let dir = lastDir.current;
  if (slot >= 0 && prevSlot.current >= 0 && slot !== prevSlot.current) {
    dir = slot > prevSlot.current ? "right" : "left";
  }

  // Bubble label muncul tiap lens berpindah, lalu hilang sendiri.
  const [flash, setFlash] = useState(false);
  const hideTimer = useRef<number | undefined>(undefined);
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      prevSlot.current = slot;
      return;
    }
    prevSlot.current = slot;
    lastDir.current = dir;
    if (slot < 0) return;
    setFlash(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setFlash(false), 1400);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slot]);
  useEffect(() => () => window.clearTimeout(hideTimer.current), []);

  const showBubble = slot >= 0 && (preview !== null || flash);

  // Scrub: geser jari di atas dock, lens + bubble ikut, lepas = pindah.
  const slotFromX = (clientX: number) => {
    const rect = listRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return 0;
    const ratio = (clientX - rect.left) / rect.width;
    return Math.min(SLOTS - 1, Math.max(0, Math.floor(ratio * SLOTS)));
  };

  const commit = (target: number) => {
    if (target === MENU_SLOT) {
      setMenuOpen(true);
      return;
    }
    const item = primaryItems[target];
    if (item) void navigate({ to: item.to });
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLUListElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    drag.current = { startX: event.clientX, pointerId: event.pointerId, active: false };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLUListElement>) => {
    const state = drag.current;
    if (!state) return;
    if (!state.active) {
      if (Math.abs(event.clientX - state.startX) < 10) return;
      state.active = true;
      listRef.current?.setPointerCapture(state.pointerId);
    }
    setPreview(slotFromX(event.clientX));
  };

  const endDrag = (event: ReactPointerEvent<HTMLUListElement>, cancelled: boolean) => {
    const state = drag.current;
    drag.current = null;
    if (!state?.active) return;
    const target = slotFromX(event.clientX);
    setPreview(null);
    if (!cancelled) commit(target);
  };

  const itemClass = (active: boolean) =>
    `motion-press relative z-10 flex w-full flex-col items-center gap-1 rounded-[1.25rem] py-2.5 text-[11px] font-medium whitespace-nowrap transition-colors duration-300 ${
      active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
    }`;

  const iconClass = (active: boolean) =>
    `text-sm transition-transform duration-500 ease-[var(--ease-spring)] ${
      active ? "-translate-y-0.5 scale-110" : ""
    }`;

  return (
    <>
      <nav
        aria-label="Navigasi seluler"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 lg:hidden"
        style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
      >
        <div className="pointer-events-auto relative mx-auto max-w-md">
          {/* Bubble label: saudara (bukan anak) dari kaca, supaya blur-nya tetap jalan */}
          <span
            aria-hidden="true"
            data-show={showBubble}
            className="dock-bubble glass-strong absolute bottom-[calc(100%+0.5rem)] rounded-full border px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap text-foreground"
            style={{
              left: `calc(0.375rem + ${Math.max(slot, 0) + 0.5} * (100% - 0.75rem) / ${SLOTS})`,
            }}
          >
            {slotLabels[Math.max(slot, 0)]}
          </span>

          <div className="glass relative rounded-[1.75rem] border p-1.5">
            {/* Lens cair: tepi depan jalan duluan, tepi belakang menyusul */}
            <span
              aria-hidden="true"
              data-animate="true"
              data-dir={dir}
              className="nav-lens pointer-events-none absolute top-1.5 bottom-1.5 rounded-[1.25rem]"
              style={{
                left: edgeLeft(Math.max(slot, 0)),
                right: edgeRight(Math.max(slot, 0)),
                opacity: slot >= 0 ? 1 : 0,
              }}
            />
            <ul
              ref={listRef}
              className="relative grid touch-pan-y grid-cols-4"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={(event) => endDrag(event, false)}
              onPointerCancel={(event) => endDrag(event, true)}
            >
              {primaryItems.map((item, index) => {
                const active = slot === index;
                return (
                  <li key={item.to}>
                    <Link to={item.to} draggable={false} className={itemClass(active)}>
                      <i className={`${item.icon} ${iconClass(active)}`} aria-hidden="true" />
                      <span>{item.label}</span>
                    </Link>
                  </li>
                );
              })}
              <li>
                <button
                  type="button"
                  onClick={() => setMenuOpen(true)}
                  className={itemClass(slot === MENU_SLOT)}
                >
                  <i
                    className={`fa-solid fa-grip ${iconClass(slot === MENU_SLOT)}`}
                    aria-hidden="true"
                  />
                  <span>Lainnya</span>
                </button>
              </li>
            </ul>
          </div>
        </div>
      </nav>

      <div className="h-28 lg:hidden" aria-hidden="true" />

      <Drawer open={menuOpen} onOpenChange={setMenuOpen}>
        <DrawerContent className="lg:hidden">
          <DrawerHeader className="pb-3 text-left">
            <DrawerTitle className="font-display text-base">Direktori Halaman</DrawerTitle>
          </DrawerHeader>
          <ul className="space-y-0.5 px-3 py-1 pb-6">
            {menuItems.map((item) => (
              <li key={item.to}>
                <DrawerClose asChild>
                  <Link
                    to={item.to}
                    className={`flex items-center justify-between rounded-2xl px-3 py-3 text-sm font-medium transition-colors duration-300 ${
                      pathname === item.to
                        ? "nav-lens text-foreground"
                        : "text-foreground hover:bg-foreground/5"
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <i
                        className={`${item.icon} w-5 text-center text-muted-foreground`}
                        aria-hidden="true"
                      />
                      <span>{item.label}</span>
                    </span>
                    <i
                      className="fa-solid fa-chevron-right text-[11px] text-muted-foreground/60"
                      aria-hidden="true"
                    />
                  </Link>
                </DrawerClose>
              </li>
            ))}
          </ul>
        </DrawerContent>
      </Drawer>
    </>
  );
}
