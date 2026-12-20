import { Link, useLocation } from "@tanstack/react-router";
import { useState } from "react";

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
  { to: "/panduan", label: "Panduan Lengkap", icon: "fa-solid fa-book-open" },
  { to: "/troubleshooting", label: "Troubleshooting", icon: "fa-solid fa-screwdriver-wrench" },
  { to: "/faq", label: "Pertanyaan Umum (FAQ)", icon: "fa-solid fa-circle-question" },
  { to: "/status", label: "Status Gateway API", icon: "fa-solid fa-server" },
  { to: "/sistem", label: "Arsitektur Sistem", icon: "fa-solid fa-diagram-project" },
  { to: "/kontribusi", label: "Profil & Kontribusi", icon: "fa-solid fa-user-astronaut" },
] as const;

export function BottomNav() {
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = useLocation({ select: (location) => location.pathname });

  const isMenuActive = menuItems.some((item) => item.to === pathname);
  const primaryIndex = primaryItems.findIndex((item) => item.to === pathname);
  // 0-2 = tombol utama, 3 = "Lainnya", -1 = tidak ada yang aktif
  const dockIndex = primaryIndex >= 0 ? primaryIndex : isMenuActive ? primaryItems.length : -1;

  const itemClass = (active: boolean) =>
    `motion-press relative z-10 flex w-full flex-col items-center gap-1 rounded-[1.25rem] py-2.5 text-[11px] font-medium whitespace-nowrap transition-colors duration-300 ${
      active ? "text-primary" : "text-muted-foreground hover:text-foreground"
    }`;

  return (
    <>
      <nav
        aria-label="Navigasi seluler"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 lg:hidden"
        style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
      >
        <div className="glass pointer-events-auto relative mx-auto max-w-md rounded-[1.75rem] border p-1.5">
          {/* Lens kaca yang meluncur ke menu aktif */}
          <span
            aria-hidden="true"
            data-animate="true"
            className="nav-lens pointer-events-none absolute top-1.5 bottom-1.5 left-1.5 w-[calc((100%-0.75rem)/4)] rounded-[1.25rem]"
            style={{
              opacity: dockIndex >= 0 ? 1 : 0,
              transform: `translate3d(${Math.max(dockIndex, 0) * 100}%, 0, 0)`,
            }}
          />
          <ul className="relative grid grid-cols-4">
            {primaryItems.map((item) => {
              const active = pathname === item.to;
              return (
                <li key={item.to}>
                  <Link to={item.to} className={itemClass(active)}>
                    <i
                      className={`${item.icon} text-sm transition-transform duration-500 ease-[var(--ease-spring)] ${
                        active ? "-translate-y-0.5 scale-110" : ""
                      }`}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </Link>
                </li>
              );
            })}
            <li>
              <button type="button" onClick={() => setMenuOpen(true)} className={itemClass(isMenuActive)}>
                <i
                  className={`fa-solid fa-grip text-sm transition-transform duration-500 ease-[var(--ease-spring)] ${
                    isMenuActive ? "-translate-y-0.5 scale-110" : ""
                  }`}
                  aria-hidden="true"
                />
                <span>Lainnya</span>
              </button>
            </li>
          </ul>
        </div>
      </nav>

      <div className="h-24 lg:hidden" aria-hidden="true" />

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
                        ? "nav-lens text-primary"
                        : "text-foreground hover:bg-white/50 hover:text-primary"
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
