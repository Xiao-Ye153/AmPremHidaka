import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { SpotlightSurface } from "@/components/site/MotionPrimitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type {
  NetflixAccountInfoItem,
  NetflixApiResponse,
  NetflixHistoryItem,
  NetflixProxyConfigResponse,
  NetflixProxyFetchResponse,
  NetflixUsage,
  NetflixUserQuota,
} from "@/lib/netflix-types";

const HISTORY_STORAGE_KEY = "amprem_netflix_history_v1";
const MAX_HISTORY_ITEMS = 20;

const QUICK_COUNTRIES = ["Indonesia", "US", "JP", "SG", "KR", "GB"] as const;

const PROFILE_SWATCHES = [
  "bg-[#b81d24] text-white",
  "bg-[#1f3b4d] text-white",
  "bg-[#2f5d50] text-white",
  "bg-[#7a4b1f] text-white",
  "bg-[#4c335c] text-white",
  "bg-[#333842] text-white",
] as const;

const streamSteps = [
  { icon: "fa-solid fa-earth-asia", title: "Pilih Negara", subtitle: "Default Indonesia" },
  { icon: "fa-solid fa-shield-halved", title: "Proxy Aman", subtitle: "Route /api/netflix" },
  { icon: "fa-solid fa-rotate", title: "Rotasi Key", subtitle: "Auto switch 429" },
  { icon: "fa-solid fa-tv", title: "Link NFToken", subtitle: "Browser · HP · TV" },
];

type DeviceKey = "browser" | "mobile" | "tv";

const deviceMeta: Array<{
  key: DeviceKey;
  label: string;
  subtitle: string;
  icon: string;
  hint: string;
}> = [
  {
    key: "browser",
    label: "Browser",
    subtitle: "PC / Laptop / Chrome",
    icon: "fa-solid fa-laptop",
    hint: "Login langsung di web netflix.com lewat token sesi.",
  },
  {
    key: "mobile",
    label: "Mobile",
    subtitle: "Android / iOS",
    icon: "fa-solid fa-mobile-screen-button",
    hint: "Untuk membuka atau mengarahkan sesi ke aplikasi Netflix HP.",
  },
  {
    key: "tv",
    label: "Smart TV",
    subtitle: "netflix.com/tv2",
    icon: "fa-solid fa-tv",
    hint: "Login cepat perangkat TV menggunakan halaman verifikasi tv2.",
  },
];

function isSafeHttpsUrl(raw: string | undefined): raw is string {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function formatTimeId(iso: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function formatExpiryDateId(unixSec: number): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(unixSec * 1000));
  } catch {
    return String(unixSec);
  }
}

function formatCountdown(remainingSec: number): string {
  if (remainingSec <= 0) return "00:00";
  const days = Math.floor(remainingSec / 86400);
  const hours = Math.floor((remainingSec % 86400) / 3600);
  const mins = Math.floor((remainingSec % 3600) / 60);
  const secs = Math.floor(remainingSec % 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  if (days > 0) return `${days}h ${pad(hours)}:${pad(mins)}:${pad(secs)}`;
  if (hours > 0) return `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}

function parseProfiles(info: NetflixAccountInfoItem[]): string[] {
  const subItem = info.find((item) => /profile\s*sub-?system/i.test(item.label));
  if (!subItem?.value) return [];
  const colonIdx = subItem.value.indexOf(":");
  const listPart = colonIdx >= 0 ? subItem.value.slice(colonIdx + 1) : subItem.value;
  return listPart
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean)
    .slice(0, 8);
}

function getProfileInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "NF";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
}

function findInfoValue(info: NetflixAccountInfoItem[], pattern: RegExp): string | undefined {
  return info.find((item) => pattern.test(item.label))?.value?.trim();
}

function buildCopyAllText(data: NetflixApiResponse, fallbackCountry: string): string {
  const res = data.result;
  const info = Array.isArray(res?.accountInfo) ? res.accountInfo : [];
  const plan = findInfoValue(info, /^plan$/i);
  const email = findInfoValue(info, /^email$/i);
  const connection = findInfoValue(info, /connection/i);
  const status = findInfoValue(info, /^status$/i);

  return [
    "Netflix Premium Login Pass",
    `Negara: ${res?.country || fallbackCountry}`,
    plan ? `Plan: ${plan}` : null,
    status ? `Status: ${status}` : null,
    connection ? `Koneksi: ${connection}` : null,
    email ? `Email: ${email}` : null,
    res?.links?.browser ? `Browser: ${res.links.browser}` : null,
    res?.links?.mobile ? `Mobile: ${res.links.mobile}` : null,
    res?.links?.tv ? `TV: ${res.links.tv}` : null,
    typeof res?.expires === "number" ? `Expires: ${formatExpiryDateId(res.expires)}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

function generateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function isCopyableLabel(label: string): boolean {
  return /^(email|phone|plan|country|status)$/i.test(label.trim());
}

export function NetflixWorkspace() {
  const [config, setConfig] = useState<NetflixProxyConfigResponse | null>(null);
  const [configError, setConfigError] = useState(false);

  const [country, setCountry] = useState("Indonesia");
  const [activeDevice, setActiveDevice] = useState<DeviceKey>("browser");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [activeItem, setActiveItem] = useState<NetflixHistoryItem | null>(null);
  const [history, setHistory] = useState<NetflixHistoryItem[]>([]);
  const [lastUsage, setLastUsage] = useState<NetflixUsage | null>(null);
  const [userQuota, setUserQuota] = useState<NetflixUserQuota | null>(null);

  const [showJson, setShowJson] = useState(false);
  const [showSensitive, setShowSensitive] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [nowSec, setNowSec] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setNowSec(Math.floor(Date.now() / 1000));
      try {
        const savedHistory = localStorage.getItem(HISTORY_STORAGE_KEY);
        if (savedHistory) {
          const parsed = JSON.parse(savedHistory) as NetflixHistoryItem[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            setHistory(parsed);
            setActiveItem(parsed[0] ?? null);
            const firstUsage = parsed[0]?.data?.usage;
            if (firstUsage && typeof firstUsage.limit === "number") {
              setLastUsage(firstUsage);
            }
          }
        }
      } catch {
        // Ignore storage errors
      }
    });

    fetch("/api/netflix", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("Config check failed"))))
      .then((data: NetflixProxyConfigResponse) => {
        if (!cancelled) {
          setConfig(data);
          setConfigError(false);
          if (data.defaultCountry) {
            setCountry(data.defaultCountry);
          }
          if (data.userQuota) {
            setUserQuota(data.userQuota);
          }
        }
      })
      .catch(() => {
        if (!cancelled) setConfigError(true);
      });

    const timer = window.setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 1000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const persistHistory = useCallback((next: NetflixHistoryItem[]) => {
    setHistory(next);
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const copyText = useCallback(async (text: string, fieldKey: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(fieldKey);
      toast.success(`${label} berhasil disalin`);
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === fieldKey ? null : prev));
      }, 1600);
    } catch {
      toast.error("Gagal menyalin ke clipboard");
    }
  }, []);

  const handleFetchLink = useCallback(async () => {
    if (loading) return;
    setLoading(true);
    setErrorMsg(null);
    setShowSensitive(false);

    const requestedCountry = country.trim() || "Indonesia";

    try {
      const res = await fetch("/api/netflix", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ country: requestedCountry }),
        cache: "no-store",
      });

      const rawText = await res.text();
      let payload: NetflixProxyFetchResponse | null = null;
      if (rawText) {
        try {
          const parsed = JSON.parse(rawText) as unknown;
          if (parsed && typeof parsed === "object") {
            payload = parsed as NetflixProxyFetchResponse;
          }
        } catch {
          payload = null;
        }
      }

      if (!payload) {
        const message =
          res.status === 504
            ? "Server hosting kehabisan waktu (504 Gateway Timeout) saat menunggu respons API."
            : `Respons dari /api/netflix bukan JSON yang valid (HTTP ${res.status}).`;
        setErrorMsg(message);
        toast.error(message);
        return;
      }

      if (payload.data?.usage && typeof payload.data.usage.limit === "number") {
        setLastUsage(payload.data.usage);
      }
      if (payload.userQuota) {
        setUserQuota(payload.userQuota);
      }

      if (!res.ok || !payload.ok || !payload.data) {
        const message = payload.error || "Gagal mengambil link Netflix dari server API.";
        setErrorMsg(message);
        toast.error(message);
        return;
      }

      const item: NetflixHistoryItem = {
        id: generateId(),
        fetchedAt: new Date().toISOString(),
        requestedCountry: payload.requestedCountry || requestedCountry,
        ...(payload.keySlot ? { keySlot: payload.keySlot } : {}),
        ...(payload.totalKeys ? { totalKeys: payload.totalKeys } : {}),
        data: payload.data,
      };

      setActiveItem(item);
      persistHistory([item, ...history].slice(0, MAX_HISTORY_ITEMS));

      if (payload.rotatedAttempts && payload.rotatedAttempts > 0 && payload.keySlot) {
        const totalLabel = payload.totalKeys ? `/${payload.totalKeys}` : "";
        toast.success(`Link Netflix siap (rotasi ke key #${payload.keySlot}${totalLabel})`);
      } else {
        toast.success("Pass login Netflix Premium siap digunakan");
      }
    } catch {
      const message = "Tidak dapat terhubung ke endpoint /api/netflix.";
      setErrorMsg(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, [country, history, loading, persistHistory]);

  const handleDeleteHistory = (id: string) => {
    const next = history.filter((item) => item.id !== id);
    persistHistory(next);
    if (activeItem?.id === id) {
      setActiveItem(next[0] ?? null);
    }
    toast.success("Item dihapus dari arsip");
  };

  const handleClearHistory = () => {
    persistHistory([]);
    setActiveItem(null);
    setShowJson(false);
    toast.success("Semua arsip link dibersihkan");
  };

  const usagePercent = useMemo(() => {
    if (!lastUsage || lastUsage.limit <= 0) return 0;
    return Math.min(100, Math.max(0, (lastUsage.used / lastUsage.limit) * 100));
  }, [lastUsage]);

  // NB: "lastUsage"/"isQuotaEmpty" di atas itu kuota milik API upstream (theresav.com),
  // BUKAN jatah 5x/hari per-pengguna kita sendiri — makanya ditampilkan terpisah di
  // bawah sebagai "Upstream API Quota Scrubber". Jatah harian per-pengguna yang betulan
  // dipakai buat kunci tombol ada di "userQuota"/"isUserQuotaEmpty" di bawah ini.
  const isQuotaEmpty = lastUsage !== null && lastUsage.remaining <= 0;

  const userQuotaPercent = useMemo(() => {
    if (!userQuota || userQuota.limit <= 0) return 0;
    return Math.min(100, Math.max(0, (userQuota.used / userQuota.limit) * 100));
  }, [userQuota]);

  const isUserQuotaEmpty = userQuota !== null && userQuota.remaining <= 0;

  const statusLabel = config?.configured
    ? config.keyCount > 1
      ? `Key server siap (${config.keyCount} rotasi)`
      : "Key server siap"
    : configError
      ? "Gagal cek status"
      : config && !config.configured
        ? "Key belum diset"
        : "Memeriksa status...";

  const statusTone = config?.configured
    ? "bg-success"
    : config && !config.configured
      ? "bg-destructive"
      : "bg-muted-foreground/50";

  const activeResult = activeItem?.data?.result;
  const accountInfo = useMemo(
    () => (Array.isArray(activeResult?.accountInfo) ? activeResult.accountInfo : []),
    [activeResult],
  );
  const profiles = useMemo(() => parseProfiles(accountInfo), [accountInfo]);
  const specItems = useMemo(
    () => accountInfo.filter((item) => !/profile\s*sub-?system/i.test(item.label)),
    [accountInfo],
  );

  const planLabel = findInfoValue(accountInfo, /^plan$/i) || "PREMIUM";
  const accountStatus = findInfoValue(accountInfo, /^status$/i) || "Active";
  const connectionInfo = findInfoValue(accountInfo, /connection/i);
  const accountCountry =
    findInfoValue(accountInfo, /^country$/i) ||
    activeResult?.country ||
    activeItem?.requestedCountry ||
    "GLOBAL";

  const expiresSec = typeof activeResult?.expires === "number" ? activeResult.expires : null;
  const remainingSec = expiresSec !== null && nowSec !== null ? expiresSec - nowSec : null;
  const isExpired = remainingSec !== null && remainingSec <= 0;

  const selectedDeviceMeta = deviceMeta.find((item) => item.key === activeDevice) ?? deviceMeta[0]!;
  const selectedLink = activeResult?.links?.[activeDevice];
  const selectedLinkSafe = isSafeHttpsUrl(selectedLink) ? selectedLink : null;

  return (
    <div className="w-full max-w-full min-w-0 space-y-8">
      {/* Control Deck with Netflix Crimson Ribbon */}
      <div className="w-full max-w-full min-w-0 overflow-hidden rounded-2xl border border-foreground bg-card shadow-[6px_6px_0_0_var(--ink)]">
        <div className="nf-ribbon-bar" aria-hidden="true" />

        <div className="min-w-0 p-5 sm:p-6">
          {/* Region / Country Selector */}
          <div className="mb-5 min-w-0 space-y-2.5">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="input-nf-country"
                className="flex items-center gap-2 font-mono text-[11px] font-semibold tracking-wider text-muted-foreground uppercase"
              >
                <i className="fa-solid fa-earth-asia text-[10px]" aria-hidden="true" />
                <span>Wilayah / Negara (country)</span>
              </label>
              <span className="font-mono text-[11px] text-muted-foreground">
                GET /api/premium/netflix/link
              </span>
            </div>

            <div className="flex min-w-0 flex-col gap-2.5 sm:flex-row sm:items-center">
              <Input
                id="input-nf-country"
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                maxLength={48}
                placeholder="Contoh: Indonesia, US, JP"
                className="glass-input h-10 w-full font-mono text-xs sm:max-w-[14rem]"
                autoComplete="off"
                spellCheck={false}
              />

              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_COUNTRIES.map((code) => {
                  const selected = country.trim().toLowerCase() === code.toLowerCase();
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setCountry(code)}
                      className={`cursor-pointer rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-semibold transition-colors ${
                        selected
                          ? "border-foreground bg-[var(--nf-red)] text-white"
                          : "border-border bg-surface text-muted-foreground hover:border-foreground hover:text-foreground"
                      }`}
                    >
                      {code}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-4 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                id="btn-nf-fetch"
                onClick={handleFetchLink}
                disabled={loading || isUserQuotaEmpty}
                className="nf-btn-red inline-flex h-11 cursor-pointer items-center justify-center gap-2.5 rounded-xl px-5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <i className="fa-solid fa-circle-notch fa-spin text-xs" aria-hidden="true" />
                    <span>Menyiapkan link... (±15–45 dtk)</span>
                  </>
                ) : isUserQuotaEmpty && userQuota ? (
                  <>
                    <i className="fa-solid fa-lock text-xs" aria-hidden="true" />
                    <span>
                      Batas Tercapai ({userQuota.used}/{userQuota.limit})
                    </span>
                  </>
                ) : (
                  <>
                    <i className="fa-solid fa-play text-xs" aria-hidden="true" />
                    <span>{activeItem ? "Ambil Link Baru" : "Ambil Link Netflix"}</span>
                  </>
                )}
              </button>

              {activeItem && (
                <Button
                  type="button"
                  id="btn-nf-copy-all"
                  variant="outline"
                  size="lg"
                  className="h-11 gap-2 px-4 text-sm"
                  onClick={() =>
                    copyText(
                      buildCopyAllText(activeItem.data, activeItem.requestedCountry),
                      "all",
                      "Detail & link Netflix",
                    )
                  }
                >
                  <i
                    className={
                      copiedField === "all"
                        ? "fa-solid fa-check text-xs text-success"
                        : "fa-regular fa-copy text-xs"
                    }
                    aria-hidden="true"
                  />
                  <span>{copiedField === "all" ? "Tersalin" : "Salin Semua"}</span>
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-foreground">
                <span className={`h-2 w-2 shrink-0 rounded-full ${statusTone}`} aria-hidden="true" />
                <span>{statusLabel}</span>
              </span>
            </div>
          </div>

          {/* Per-User Daily Quota Bar */}
          {userQuota && (
            <div className="mt-5 min-w-0 border-t border-border pt-4" id="nf-user-quota">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                <span className="flex items-center gap-2 text-muted-foreground">
                  <i className="fa-solid fa-user-shield text-[10px]" aria-hidden="true" />
                  <span>JATAH KAMU HARI INI</span>
                </span>
                <span className="tabular-nums text-foreground">
                  {userQuota.used}/{userQuota.limit} terpakai ·{" "}
                  <strong className={isUserQuotaEmpty ? "text-destructive" : "text-foreground"}>
                    sisa {userQuota.remaining}
                  </strong>{" "}
                  · reset {userQuota.resetLabel}
                </span>
              </div>

              <div
                className="relative mt-2.5 h-2 w-full rounded-full bg-surface ring-1 ring-border"
                role="progressbar"
                aria-valuenow={userQuota.used}
                aria-valuemin={0}
                aria-valuemax={userQuota.limit}
                aria-label="Batas harian pengambilan link Netflix per pengguna"
              >
                <div
                  className={`h-full rounded-full transition-[width] duration-500 ${
                    isUserQuotaEmpty ? "bg-destructive" : "bg-[var(--nf-red)]"
                  }`}
                  style={{ width: `${userQuotaPercent}%` }}
                />
                <span
                  aria-hidden="true"
                  className={`absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-foreground transition-[left] duration-500 ${
                    isUserQuotaEmpty ? "bg-destructive" : "bg-[var(--nf-red)]"
                  }`}
                  style={{ left: `${userQuotaPercent}%` }}
                />
              </div>
            </div>
          )}

          {/* Upstream API Quota Scrubber */}
          {lastUsage && (
            <div className="mt-5 min-w-0 border-t border-border pt-4" id="nf-quota-scrubber">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                <span className="flex items-center gap-2 text-muted-foreground">
                  <i className="fa-solid fa-film text-[10px]" aria-hidden="true" />
                  <span>KUOTA HARIAN API</span>
                </span>
                <span className="tabular-nums text-foreground">
                  {lastUsage.used}/{lastUsage.limit} terpakai ·{" "}
                  <strong className={isQuotaEmpty ? "text-destructive" : "text-foreground"}>
                    sisa {lastUsage.remaining}
                  </strong>
                  {typeof activeResult?.remaining === "number" && (
                    <span className="text-muted-foreground">
                      {" "}
                      · stok region {activeResult.remaining}
                    </span>
                  )}
                </span>
              </div>

              <div
                className="relative mt-2.5 h-2 w-full rounded-full bg-surface ring-1 ring-border"
                role="progressbar"
                aria-valuenow={lastUsage.used}
                aria-valuemin={0}
                aria-valuemax={lastUsage.limit}
                aria-label="Pemakaian kuota API Netflix"
              >
                <div
                  className={`h-full rounded-full transition-[width] duration-500 ${
                    isQuotaEmpty ? "bg-destructive" : "bg-[var(--nf-red)]"
                  }`}
                  style={{ width: `${usagePercent}%` }}
                />
                <span
                  aria-hidden="true"
                  className={`absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-foreground transition-[left] duration-500 ${
                    isQuotaEmpty ? "bg-destructive" : "bg-[var(--nf-red)]"
                  }`}
                  style={{ left: `${usagePercent}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Error Banner */}
      {errorMsg && (
        <div
          role="alert"
          id="nf-error-banner"
          className="flex w-full min-w-0 items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3.5 text-sm text-foreground"
        >
          <i
            className="fa-solid fa-circle-exclamation mt-0.5 shrink-0 text-destructive"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="font-semibold">Permintaan gagal</p>
            <p className="mt-0.5 break-words text-xs leading-relaxed text-muted-foreground">
              {errorMsg}
            </p>
          </div>
        </div>
      )}

      {/* Screening Pass Card */}
      {loading ? (
        <div
          aria-busy="true"
          className="w-full max-w-full min-w-0 overflow-hidden rounded-2xl border border-foreground bg-card p-6 shadow-soft"
        >
          <div className="animate-pulse space-y-3">
            <div className="h-3 w-32 rounded bg-surface" />
            <div className="h-6 w-full max-w-72 rounded bg-surface" />
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="h-14 rounded-xl bg-surface" />
              <div className="h-14 rounded-xl bg-surface" />
              <div className="h-14 rounded-xl bg-surface" />
            </div>
            <div className="h-24 w-full rounded-xl bg-surface" />
          </div>
        </div>
      ) : activeItem ? (
        <article
          id="nf-pass-card"
          className="animate-fade-up w-full max-w-full min-w-0 overflow-hidden rounded-2xl border border-foreground bg-card shadow-[6px_6px_0_0_var(--ink)]"
        >
          {/* Matte Obsidian Screening Stage Header */}
          <div className="nf-stage-card relative min-w-0 p-5 sm:p-6">
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="flex items-center gap-2 font-mono text-[11px] tracking-wider text-white/70 uppercase">
                  <span
                    className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] bg-[var(--nf-red)] font-display text-[10px] font-black text-white"
                    aria-hidden="true"
                  >
                    N
                  </span>
                  <span className="truncate">NETFLIX SERIES PASS · {accountCountry}</span>
                </p>
                <h2 className="mt-2 break-words font-display text-xl font-semibold text-white sm:text-2xl">
                  {planLabel}{" "}
                  <span className="font-mono text-sm font-medium text-white/70">
                    {connectionInfo ? `· ${connectionInfo}` : "· UHD"}
                  </span>
                </h2>
                <p className="mt-1.5 break-words font-mono text-xs text-white/70">
                  {accountStatus}
                </p>
              </div>

              <div className="flex flex-col items-start gap-2 font-mono text-[11px] sm:items-end">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-[var(--nf-red)] px-2.5 py-1 font-semibold text-white">
                    {isExpired ? "KEDALUWARSA" : "AKTIF"}
                  </span>
                  {expiresSec !== null && (
                    <span
                      id="nf-expiry-countdown"
                      className="rounded-md border border-white/20 bg-white/10 px-2.5 py-1 font-semibold text-white tabular-nums"
                    >
                      {remainingSec === null
                        ? "--:--"
                        : isExpired
                          ? "00:00"
                          : `SISA ${formatCountdown(remainingSec)}`}
                    </span>
                  )}
                </div>
                {expiresSec !== null && (
                  <span className="text-[11px] text-white/55">
                    Exp: {formatExpiryDateId(expiresSec)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="nf-ribbon-bar h-[5px]" aria-hidden="true" />

          <div className="min-w-0 space-y-6 p-5 sm:p-6">
            {/* Device Login Link Selector */}
            <section aria-label="Link login perangkat Netflix" className="min-w-0">
              <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2">
                <h3 className="font-mono text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                  Pilih Perangkat Login (NFToken)
                </h3>
                <span className="font-mono text-[11px] text-muted-foreground">
                  Region req: {activeItem.requestedCountry}
                </span>
              </div>

              <div className="grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-3" role="tablist">
                {deviceMeta.map((device) => {
                  const isSelected = activeDevice === device.key;
                  const hasLink = isSafeHttpsUrl(activeResult?.links?.[device.key]);
                  return (
                    <button
                      key={device.key}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      id={`tab-nf-${device.key}`}
                      onClick={() => setActiveDevice(device.key)}
                      disabled={!hasLink}
                      className={`flex w-full min-w-0 cursor-pointer items-center gap-3 overflow-hidden rounded-xl border px-3.5 py-3 text-left transition-all disabled:cursor-not-allowed disabled:opacity-45 ${
                        isSelected
                          ? "border-foreground bg-[var(--nf-red-soft)] shadow-[3px_3px_0_0_var(--ink)]"
                          : "border-border bg-surface hover:border-foreground"
                      }`}
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                          isSelected
                            ? "border-foreground bg-[var(--nf-red)] text-white"
                            : "border-border bg-card text-foreground"
                        }`}
                      >
                        <i className={`${device.icon} text-xs`} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold text-foreground">
                          {device.label}
                        </span>
                        <span className="block truncate font-mono text-[10px] text-muted-foreground">
                          {device.subtitle}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Active Device Action Box */}
              <div className="mt-3 w-full max-w-full min-w-0 overflow-hidden rounded-xl border border-foreground/25 bg-surface p-4">
                <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground">
                      Link {selectedDeviceMeta.label}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {selectedDeviceMeta.hint}
                    </p>
                  </div>

                  {selectedLinkSafe ? (
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        id="btn-nf-copy-link"
                        variant="outline"
                        size="sm"
                        className="gap-1.5"
                        onClick={() =>
                          copyText(
                            selectedLinkSafe,
                            `link-${activeDevice}`,
                            `Link ${selectedDeviceMeta.label}`,
                          )
                        }
                      >
                        <i
                          className={
                            copiedField === `link-${activeDevice}`
                              ? "fa-solid fa-check text-success"
                              : "fa-regular fa-copy"
                          }
                          aria-hidden="true"
                        />
                        <span>
                          {copiedField === `link-${activeDevice}` ? "Disalin" : "Salin Link"}
                        </span>
                      </Button>
                      <a
                        href={selectedLinkSafe}
                        target="_blank"
                        rel="noopener noreferrer"
                        id="btn-nf-open-link"
                        className="nf-btn-red inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold"
                      >
                        <span>Buka {selectedDeviceMeta.label}</span>
                        <i
                          className="fa-solid fa-arrow-up-right-from-square text-[10px]"
                          aria-hidden="true"
                        />
                      </a>
                    </div>
                  ) : (
                    <span className="font-mono text-xs text-muted-foreground">
                      Link tidak tersedia
                    </span>
                  )}
                </div>

                {selectedLinkSafe && (
                  <div className="mt-3 w-full max-w-full min-w-0 overflow-hidden rounded-lg border border-border bg-card px-3 py-2">
                    <p
                      title={selectedLinkSafe}
                      className="block w-0 min-w-full truncate font-mono text-[11px] text-muted-foreground"
                    >
                      {selectedLinkSafe}
                    </p>
                  </div>
                )}
              </div>
            </section>

            {/* Profile Tiles Strip (Netflix Profile Switcher Motif) */}
            {profiles.length > 0 && (
              <section aria-label="Profil tersedia di akun Netflix" className="min-w-0">
                <h3 className="mb-2.5 font-mono text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                  Profil Akun ({profiles.length})
                </h3>
                <div className="flex min-w-0 flex-wrap gap-2.5">
                  {profiles.map((profileName, idx) => (
                    <div
                      key={`${profileName}-${idx}`}
                      className="flex max-w-full min-w-0 items-center gap-2 rounded-xl border border-border bg-surface px-2.5 py-2"
                    >
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-foreground/30 font-display text-[11px] font-bold ${
                          PROFILE_SWATCHES[idx % PROFILE_SWATCHES.length]
                        }`}
                        aria-hidden="true"
                      >
                        {getProfileInitials(profileName)}
                      </span>
                      <span className="max-w-[9rem] truncate text-xs font-medium text-foreground">
                        {profileName}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Account Metadata Spec Sheet */}
            {specItems.length > 0 && (
              <section aria-label="Informasi detail akun Netflix" className="min-w-0">
                <div className="mb-2.5 flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <h3 className="font-mono text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                    Spesifikasi Akun
                  </h3>
                  <button
                    type="button"
                    id="btn-nf-toggle-sensitive"
                    onClick={() => setShowSensitive((v) => !v)}
                    className="cursor-pointer font-mono text-[11px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                  >
                    {showSensitive ? "Sembunyikan kontak" : "Tampilkan email & HP"}
                  </button>
                </div>

                <div className="grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {specItems.map((item) => {
                    const isContact = /^(email|phone)$/i.test(item.label.trim());
                    const displayValue = isContact && !showSensitive ? "••••••••••••" : item.value;
                    const copyKey = `info-${item.label}`;
                    return (
                      <div
                        key={item.label}
                        className="flex min-w-0 items-center justify-between gap-2 overflow-hidden rounded-xl border border-border bg-surface/70 px-3.5 py-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-mono text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                            {item.label}
                          </p>
                          <p className="mt-0.5 break-all font-mono text-xs font-semibold text-foreground">
                            {displayValue}
                          </p>
                        </div>
                        {isCopyableLabel(item.label) && (
                          <button
                            type="button"
                            onClick={() => copyText(item.value, copyKey, item.label)}
                            aria-label={`Salin ${item.label}`}
                            className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:border-foreground hover:text-foreground"
                          >
                            <i
                              className={
                                copiedField === copyKey
                                  ? "fa-solid fa-check text-[11px] text-success"
                                  : "fa-regular fa-copy text-[11px]"
                              }
                              aria-hidden="true"
                            />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Footer Meta + Raw JSON Toggle */}
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-xs text-muted-foreground">
              <div className="flex min-w-0 flex-wrap items-center gap-3 font-mono text-[11px]">
                <span>Diambil {formatTimeId(activeItem.fetchedAt)}</span>
                {activeItem.data.creator && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="break-all">Creator: {activeItem.data.creator}</span>
                  </>
                )}
              </div>

              <button
                type="button"
                id="btn-nf-toggle-json"
                onClick={() => setShowJson((v) => !v)}
                aria-expanded={showJson}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-[11px] font-medium text-foreground transition-colors hover:border-foreground"
              >
                <i className="fa-solid fa-code text-[10px]" aria-hidden="true" />
                <span>{showJson ? "Tutup JSON" : "Respons JSON"}</span>
              </button>
            </div>
          </div>

          {showJson && (
            <div className="w-full max-w-full min-w-0 overflow-hidden border-t border-foreground/20 bg-[var(--nf-ink)] text-white/90">
              <div className="flex min-w-0 items-center justify-between gap-2 border-b border-white/10 px-5 py-2.5 font-mono text-[11px] text-white/65">
                <span className="min-w-0 flex-1 truncate">
                  GET /api/premium/netflix/link?country={activeItem.requestedCountry}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    copyText(JSON.stringify(activeItem.data, null, 2), "json", "Respons JSON")
                  }
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-white/80 hover:bg-white/10 hover:text-white"
                >
                  <i
                    className={copiedField === "json" ? "fa-solid fa-check" : "fa-regular fa-copy"}
                    aria-hidden="true"
                  />
                  <span>{copiedField === "json" ? "Tersalin" : "Salin"}</span>
                </button>
              </div>
              <pre className="w-0 min-w-full max-w-full overflow-x-auto px-5 py-4 font-mono text-xs leading-relaxed">
                <code>{JSON.stringify(activeItem.data, null, 2)}</code>
              </pre>
            </div>
          )}
        </article>
      ) : (
        <div
          id="nf-empty-state"
          className="w-full max-w-full min-w-0 overflow-hidden rounded-2xl border border-dashed border-input bg-card/70"
        >
          <div className="flex flex-col items-center px-6 py-12 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-foreground bg-[var(--nf-red)] font-display text-2xl font-black text-white shadow-[3px_3px_0_0_var(--ink)]">
              N
            </div>
            <h2 className="mt-4 font-display text-lg font-semibold text-foreground">
              Belum ada pass Netflix
            </h2>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
              Pilih negara di atas lalu tekan{" "}
              <strong className="text-foreground">Ambil Link Netflix</strong>. Tidak ada auto-fetch
              agar kuota harian API tetap aman.
            </p>
          </div>
          <div className="nf-ribbon-bar opacity-80" aria-hidden="true" />
        </div>
      )}

      {/* NFToken Pipeline */}
      <div
        className="w-full max-w-full min-w-0 overflow-hidden rounded-xl border border-border bg-surface p-4 sm:p-5"
        aria-label="Alur pengambilan link login Netflix Premium"
      >
        <div className="mb-3 flex min-w-0 items-center justify-between gap-2 font-mono text-[11px] text-muted-foreground">
          <span className="flex min-w-0 items-center gap-2">
            <i className="fa-solid fa-tv shrink-0 text-[10px] text-foreground" aria-hidden="true" />
            <span className="truncate">ALUR TOKEN LOGIN NETFLIX</span>
          </span>
          <span className="shrink-0">{config?.endpointHost || "api.theresav.com"}</span>
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-4">
          {streamSteps.map((step, idx) => (
            <div
              key={step.title}
              className="relative flex min-w-0 items-center gap-3 sm:flex-col sm:items-start"
            >
              <div className="flex w-full min-w-0 items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-foreground/20 bg-card text-foreground shadow-2xs">
                  <i className={`${step.icon} text-xs`} aria-hidden="true" />
                </div>
                {idx < streamSteps.length - 1 && (
                  <div
                    className="relative hidden h-[2px] flex-1 overflow-hidden rounded-full bg-border sm:block"
                    aria-hidden="true"
                  >
                    <div
                      className="animate-packet absolute inset-y-0 left-0 w-1/2 rounded-full bg-[var(--nf-red)]"
                      style={{ animationDelay: `${idx * 350}ms` }}
                    />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1 sm:mt-1">
                <p className="truncate text-xs font-semibold text-foreground">{step.title}</p>
                <p className="truncate text-[11px] text-muted-foreground">{step.subtitle}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Arsip Link Tersimpan */}
      {history.length > 0 && (
        <SpotlightSurface interactive={false} className="p-5 sm:p-6">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 pb-4">
            <h2 className="flex items-center gap-2 font-mono text-xs font-semibold text-foreground">
              <i className="fa-solid fa-box-archive text-primary" aria-hidden="true" />
              <span>ARSIP PASS NETFLIX ({history.length})</span>
            </h2>
            <button
              type="button"
              id="btn-nf-clear-history"
              onClick={handleClearHistory}
              className="cursor-pointer font-mono text-[11px] text-muted-foreground hover:text-destructive"
            >
              Hapus semua
            </button>
          </div>

          <ul className="w-full min-w-0 divide-y divide-border/80 overflow-hidden rounded-xl border border-border bg-surface/50">
            {history.map((item) => {
              const isActive = activeItem?.id === item.id;
              const info = Array.isArray(item.data.result?.accountInfo)
                ? item.data.result.accountInfo
                : [];
              const plan = findInfoValue(info, /^plan$/i) || "Premium";
              const region = item.data.result?.country || item.requestedCountry;
              const exp = item.data.result?.expires;
              const expired = typeof exp === "number" && nowSec !== null && exp <= nowSec;

              return (
                <li
                  key={item.id}
                  className={`flex min-w-0 items-center justify-between gap-3 px-4 py-3 transition-colors ${
                    isActive ? "bg-[var(--nf-red-soft)]" : "hover:bg-card/60"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveItem(item);
                      setShowSensitive(false);
                      setErrorMsg(null);
                    }}
                    className="min-w-0 flex-1 cursor-pointer text-left"
                  >
                    <p className="flex flex-wrap items-center gap-2 font-mono text-xs font-semibold text-foreground sm:text-sm">
                      <span className="truncate">
                        {plan} · {region}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] ${
                          expired
                            ? "border-destructive/40 bg-destructive/10 text-destructive"
                            : "border-success/40 bg-success/10 text-success"
                        }`}
                      >
                        {expired ? "EXPIRED" : "AKTIF"}
                      </span>
                    </p>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                      Req {item.requestedCountry} · {formatTimeId(item.fetchedAt)}
                    </p>
                  </button>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-8 w-8 rounded-lg"
                      onClick={() =>
                        copyText(
                          buildCopyAllText(item.data, item.requestedCountry),
                          `hist-${item.id}`,
                          "Detail pass Netflix",
                        )
                      }
                      aria-label="Salin detail pass Netflix"
                    >
                      <i
                        className={
                          copiedField === `hist-${item.id}`
                            ? "fa-solid fa-check text-xs text-success"
                            : "fa-regular fa-copy text-xs"
                        }
                        aria-hidden="true"
                      />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-8 w-8 rounded-lg hover:border-destructive/50 hover:text-destructive"
                      onClick={() => handleDeleteHistory(item.id)}
                      aria-label="Hapus pass dari arsip"
                    >
                      <i className="fa-regular fa-trash-can text-xs" aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </SpotlightSurface>
      )}
    </div>
  );
}
