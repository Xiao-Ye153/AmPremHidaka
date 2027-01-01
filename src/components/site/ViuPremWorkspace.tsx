import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { SpotlightSurface } from "@/components/site/MotionPrimitives";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type {
  ViuApiResponse,
  ViuHistoryItem,
  ViuProxyConfigResponse,
  ViuProxyFetchResponse,
  ViuUsage,
} from "@/lib/viu-types";

const HISTORY_STORAGE_KEY = "amprem_viu_history_v1";
const CUSTOM_KEY_STORAGE_KEY = "amprem_viu_custom_key_v1";
const MAX_HISTORY_ITEMS = 25;

function formatPhoneDisplay(raw: string, spaced: boolean): string {
  if (!spaced) return raw;
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("62") && digits.length >= 10) {
    const rest = digits.slice(2);
    const parts = [rest.slice(0, 3), rest.slice(3, 7), rest.slice(7)].filter(Boolean);
    return `+62 ${parts.join(" ")}`;
  }
  return raw;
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

function buildCopyAllText(data: ViuApiResponse): string {
  const res = data.result ?? {};
  return [
    "Tiket Viu Premium",
    res.accountNumber !== undefined ? `No. Akun: #${res.accountNumber}` : null,
    res.phoneNumber ? `Nomor HP: ${res.phoneNumber}` : null,
    res.password ? `Password: ${res.password}` : null,
    res.planDuration ? `Durasi: ${res.planDuration}` : null,
    res.packageStatus ? `Paket: ${res.packageStatus}` : null,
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

const cinemaSteps = [
  { icon: "fa-solid fa-play", title: "Ambil Tiket", subtitle: "Klik tombol sekali" },
  { icon: "fa-solid fa-shield-halved", title: "Proxy Aman", subtitle: "Route /api/viu" },
  { icon: "fa-solid fa-film", title: "Server API", subtitle: "Validasi x-api-key" },
  { icon: "fa-solid fa-ticket", title: "Akun Siap", subtitle: "Salin & login Viu" },
];

export function ViuPremWorkspace() {
  const [config, setConfig] = useState<ViuProxyConfigResponse | null>(null);
  const [configError, setConfigError] = useState(false);

  const [customKey, setCustomKey] = useState("");
  const [draftKey, setDraftKey] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [activeItem, setActiveItem] = useState<ViuHistoryItem | null>(null);
  const [history, setHistory] = useState<ViuHistoryItem[]>([]);
  const [lastUsage, setLastUsage] = useState<ViuUsage | null>(null);

  const [showPassword, setShowPassword] = useState(false);
  const [formatPhone, setFormatPhone] = useState(false);
  const [showJson, setShowJson] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const savedHistory = localStorage.getItem(HISTORY_STORAGE_KEY);
        if (savedHistory) {
          const parsed = JSON.parse(savedHistory) as ViuHistoryItem[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            setHistory(parsed);
            setActiveItem(parsed[0] ?? null);
            const firstUsage = parsed[0]?.data?.usage;
            if (firstUsage && typeof firstUsage.limit === "number") {
              setLastUsage(firstUsage);
            }
          }
        }
        const savedCustomKey = sessionStorage.getItem(CUSTOM_KEY_STORAGE_KEY);
        if (savedCustomKey) {
          setCustomKey(savedCustomKey);
        }
      } catch {
        // Ignore storage errors
      }
    });

    fetch("/api/viu", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("Config check failed"))))
      .then((data: ViuProxyConfigResponse) => {
        if (!cancelled) {
          setConfig(data);
          setConfigError(false);
        }
      })
      .catch(() => {
        if (!cancelled) setConfigError(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const persistHistory = useCallback((next: ViuHistoryItem[]) => {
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

  const handleFetchAccount = useCallback(async () => {
    if (loading) return;
    setLoading(true);
    setErrorMsg(null);
    setShowPassword(false);

    try {
      const headers: HeadersInit = {};
      if (customKey.trim()) {
        headers["x-custom-api-key"] = customKey.trim();
      }

      const res = await fetch("/api/viu", {
        method: "POST",
        headers,
        cache: "no-store",
      });

      const payload = (await res.json()) as ViuProxyFetchResponse;

      if (payload.data?.usage && typeof payload.data.usage.limit === "number") {
        setLastUsage(payload.data.usage);
      }

      if (!res.ok || !payload.ok || !payload.data) {
        const message = payload.error || "Gagal mengambil akun dari server API.";
        setErrorMsg(message);
        toast.error(message);
        return;
      }

      const item: ViuHistoryItem = {
        id: generateId(),
        fetchedAt: new Date().toISOString(),
        source: payload.source ?? (customKey.trim() ? "custom" : "server"),
        data: payload.data,
      };

      setActiveItem(item);
      persistHistory([item, ...history].slice(0, MAX_HISTORY_ITEMS));
      toast.success("Tiket akun Viu Premium siap digunakan");
    } catch {
      const message = "Tidak dapat terhubung ke endpoint /api/viu.";
      setErrorMsg(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, [customKey, history, loading, persistHistory]);

  const handleSaveCustomKey = () => {
    const trimmed = draftKey.trim();
    setCustomKey(trimmed);
    try {
      if (trimmed) {
        sessionStorage.setItem(CUSTOM_KEY_STORAGE_KEY, trimmed);
        toast.success("API key kustom aktif untuk tab ini");
      } else {
        sessionStorage.removeItem(CUSTOM_KEY_STORAGE_KEY);
        toast.success("Kembali menggunakan API key server");
      }
    } catch {
      // Ignore storage errors
    }
    setSettingsOpen(false);
  };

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
    toast.success("Semua arsip tiket dibersihkan");
  };

  const usagePercent = useMemo(() => {
    if (!lastUsage || lastUsage.limit <= 0) return 0;
    return Math.min(100, Math.max(0, (lastUsage.used / lastUsage.limit) * 100));
  }, [lastUsage]);

  const isQuotaEmpty = lastUsage !== null && lastUsage.remaining <= 0;

  const statusLabel = customKey.trim()
    ? "Key kustom aktif"
    : config?.configured
      ? "Key server siap"
      : configError
        ? "Gagal cek status"
        : config && !config.configured
          ? "Key belum diset"
          : "Memeriksa status...";

  const statusTone = customKey.trim()
    ? "bg-[var(--viu-gold)]"
    : config?.configured
      ? "bg-success"
      : config && !config.configured
        ? "bg-destructive"
        : "bg-muted-foreground/50";

  const activeResult = activeItem?.data?.result;
  const rawPhone = activeResult?.phoneNumber ? String(activeResult.phoneNumber) : "";
  const rawPassword = activeResult?.password ? String(activeResult.password) : "";

  return (
    <div className="space-y-8">
      {/* Control Strip + Playback Quota Scrubber */}
      <div className="overflow-hidden rounded-2xl border border-foreground bg-card shadow-[6px_6px_0_0_var(--ink)]">
        <div className="viu-sprocket-bar" aria-hidden="true" />

        <div className="p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                id="btn-viu-fetch"
                onClick={handleFetchAccount}
                disabled={loading}
                className="viu-btn-gold inline-flex h-11 cursor-pointer items-center justify-center gap-2.5 rounded-xl px-5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <i className="fa-solid fa-circle-notch fa-spin text-xs" aria-hidden="true" />
                    <span>Mengambil tiket...</span>
                  </>
                ) : (
                  <>
                    <i className="fa-solid fa-play text-xs" aria-hidden="true" />
                    <span>{activeItem ? "Ambil Akun Baru" : "Ambil Akun Viu"}</span>
                  </>
                )}
              </button>

              {activeItem && (
                <Button
                  type="button"
                  id="btn-viu-copy-all"
                  variant="outline"
                  size="lg"
                  className="h-11 gap-2 px-4 text-sm"
                  onClick={() =>
                    copyText(buildCopyAllText(activeItem.data), "all", "Detail tiket Viu")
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
                <span className={`h-2 w-2 rounded-full ${statusTone}`} aria-hidden="true" />
                <span>{statusLabel}</span>
              </span>
              <Button
                type="button"
                id="btn-viu-settings"
                variant="outline"
                size="icon"
                className="h-9 w-9 rounded-lg"
                onClick={() => {
                  setDraftKey(customKey);
                  setSettingsOpen(true);
                }}
                aria-label="Pengaturan API key Viu"
                title="Pengaturan API key"
              >
                <i className="fa-solid fa-sliders text-xs" aria-hidden="true" />
              </Button>
            </div>
          </div>

          {/* Playback Scrubber Quota Bar */}
          {lastUsage && (
            <div className="mt-5 border-t border-border pt-4" id="viu-quota-scrubber">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                <span className="flex items-center gap-2 text-muted-foreground">
                  <i className="fa-solid fa-film text-[10px]" aria-hidden="true" />
                  <span>KUOTA HARIAN</span>
                </span>
                <span className="tabular-nums text-foreground">
                  {lastUsage.used}/{lastUsage.limit} terpakai ·{" "}
                  <strong className={isQuotaEmpty ? "text-destructive" : "text-foreground"}>
                    sisa {lastUsage.remaining}
                  </strong>
                </span>
              </div>

              <div
                className="relative mt-2.5 h-2 w-full rounded-full bg-surface ring-1 ring-border"
                role="progressbar"
                aria-valuenow={lastUsage.used}
                aria-valuemin={0}
                aria-valuemax={lastUsage.limit}
                aria-label="Pemakaian kuota API Viu"
              >
                <div
                  className={`h-full rounded-full transition-[width] duration-500 ${
                    isQuotaEmpty ? "bg-destructive" : "bg-[var(--viu-gold)]"
                  }`}
                  style={{ width: `${usagePercent}%` }}
                />
                <span
                  aria-hidden="true"
                  className={`absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-foreground transition-[left] duration-500 ${
                    isQuotaEmpty ? "bg-destructive" : "bg-[var(--viu-gold)]"
                  }`}
                  style={{ left: `${usagePercent}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Error Notice */}
      {errorMsg && (
        <div
          role="alert"
          id="viu-error-banner"
          className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3.5 text-sm text-foreground"
        >
          <i
            className="fa-solid fa-circle-exclamation mt-0.5 text-destructive"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold">Permintaan gagal</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{errorMsg}</p>
          </div>
        </div>
      )}

      {/* Cinema Ticket Credential Card */}
      {loading ? (
        <div
          aria-busy="true"
          className="overflow-hidden rounded-2xl border border-foreground bg-card p-6 shadow-soft"
        >
          <div className="space-y-3 animate-pulse">
            <div className="h-3 w-28 rounded bg-surface" />
            <div className="h-5 w-64 rounded bg-surface" />
            <div className="mt-4 h-12 w-full rounded-xl bg-surface" />
            <div className="h-12 w-full rounded-xl bg-surface" />
          </div>
        </div>
      ) : activeItem ? (
        <article
          id="viu-ticket-card"
          className="animate-fade-up overflow-hidden rounded-2xl border border-foreground bg-card shadow-[6px_6px_0_0_var(--ink)]"
        >
          {/* Matte-Ink Screening Header */}
          <div className="viu-reel-card p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="flex items-center gap-2 font-mono text-[11px] tracking-wider text-white/65 uppercase">
                  <span
                    className="inline-block h-2 w-2 rounded-full bg-[var(--viu-gold)]"
                    aria-hidden="true"
                  />
                  <span>TIKET STREAMING · STATUS PAKET</span>
                </p>
                <h2 className="mt-2 break-words font-mono text-base font-semibold text-white sm:text-lg">
                  {activeResult?.packageStatus || "VIU | PREMIUM"}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] font-semibold">
                <span className="rounded-md bg-[var(--viu-gold)] px-2.5 py-1 text-[var(--viu-ink)]">
                  {activeResult?.planDuration || "PREMIUM"}
                </span>
                {activeResult?.accountNumber !== undefined && (
                  <span className="rounded-md border border-white/20 bg-white/10 px-2.5 py-1 text-white tabular-nums">
                    NO. #{activeResult.accountNumber}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Perforated Ticket Tear Line with Side Punch Notches */}
          <div className="viu-ticket-tear" aria-hidden="true" />

          {/* Credentials Stub */}
          <div className="space-y-4 p-5 sm:p-6">
            {rawPhone && (
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                    Nomor HP / Telepon
                  </span>
                  <button
                    type="button"
                    id="btn-viu-phone-format"
                    onClick={() => setFormatPhone((v) => !v)}
                    className="cursor-pointer font-mono text-[11px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                  >
                    {formatPhone ? "Format asli" : "Format +62"}
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-xl border border-input bg-surface px-3.5 py-2.5">
                  <span
                    id="viu-account-phone"
                    className="break-all font-mono text-sm font-semibold text-foreground sm:text-base"
                  >
                    {formatPhoneDisplay(rawPhone, formatPhone)}
                  </span>
                  <Button
                    type="button"
                    id="btn-viu-copy-phone"
                    variant="outline"
                    size="sm"
                    className="shrink-0 gap-1.5"
                    onClick={() => copyText(rawPhone, "phone", "Nomor HP")}
                  >
                    <i
                      className={
                        copiedField === "phone"
                          ? "fa-solid fa-check text-success"
                          : "fa-regular fa-copy"
                      }
                      aria-hidden="true"
                    />
                    <span>{copiedField === "phone" ? "Disalin" : "Salin"}</span>
                  </Button>
                </div>
              </div>
            )}

            {rawPassword && (
              <div>
                <span className="mb-1.5 block font-mono text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                  Password Akun
                </span>
                <div className="flex items-center justify-between gap-2 rounded-xl border border-input bg-surface px-3.5 py-2.5">
                  <span
                    id="viu-account-password"
                    className={`break-all font-mono text-sm font-semibold sm:text-base ${
                      showPassword ? "text-foreground" : "tracking-[0.2em] text-muted-foreground"
                    }`}
                  >
                    {showPassword ? rawPassword : "•".repeat(Math.max(8, rawPassword.length))}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      type="button"
                      id="btn-viu-toggle-password"
                      variant="outline"
                      size="icon"
                      className="h-8 w-8 rounded-lg"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
                    >
                      <i
                        className={
                          showPassword
                            ? "fa-regular fa-eye-slash text-xs"
                            : "fa-regular fa-eye text-xs"
                        }
                        aria-hidden="true"
                      />
                    </Button>
                    <Button
                      type="button"
                      id="btn-viu-copy-password"
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      onClick={() => copyText(rawPassword, "password", "Password")}
                    >
                      <i
                        className={
                          copiedField === "password"
                            ? "fa-solid fa-check text-success"
                            : "fa-regular fa-copy"
                        }
                        aria-hidden="true"
                      />
                      <span>{copiedField === "password" ? "Disalin" : "Salin"}</span>
                    </Button>
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-xs text-muted-foreground">
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                <span>Diambil {formatTimeId(activeItem.fetchedAt)}</span>
                {activeItem.data.creator && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Creator: {activeItem.data.creator}</span>
                  </>
                )}
              </div>

              <button
                type="button"
                id="btn-viu-toggle-json"
                onClick={() => setShowJson((v) => !v)}
                aria-expanded={showJson}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-[11px] font-medium text-foreground transition-colors hover:border-foreground"
              >
                <i className="fa-solid fa-code text-[10px]" aria-hidden="true" />
                <span>{showJson ? "Tutup JSON" : "Respons JSON"}</span>
              </button>
            </div>
          </div>

          {showJson && (
            <div className="border-t border-foreground/20 bg-[var(--viu-ink)] text-white/90">
              <div className="flex items-center justify-between border-b border-white/10 px-5 py-2.5 font-mono text-[11px] text-white/65">
                <span>GET /api/premium/viu · 200 OK</span>
                <button
                  type="button"
                  onClick={() =>
                    copyText(JSON.stringify(activeItem.data, null, 2), "json", "Respons JSON")
                  }
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-white/80 hover:bg-white/10 hover:text-white"
                >
                  <i
                    className={copiedField === "json" ? "fa-solid fa-check" : "fa-regular fa-copy"}
                    aria-hidden="true"
                  />
                  <span>{copiedField === "json" ? "Tersalin" : "Salin"}</span>
                </button>
              </div>
              <pre className="overflow-x-auto px-5 py-4 font-mono text-xs leading-relaxed">
                <code>{JSON.stringify(activeItem.data, null, 2)}</code>
              </pre>
            </div>
          )}
        </article>
      ) : (
        <div
          id="viu-empty-state"
          className="overflow-hidden rounded-2xl border border-dashed border-input bg-card/70"
        >
          <div className="flex flex-col items-center px-6 py-12 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-foreground bg-[var(--viu-gold)] text-[var(--viu-ink)] shadow-[3px_3px_0_0_var(--ink)]">
              <i className="fa-solid fa-ticket text-lg" aria-hidden="true" />
            </div>
            <h2 className="mt-4 font-display text-lg font-semibold text-foreground">
              Belum ada tiket akun
            </h2>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
              Tekan tombol <strong className="text-foreground">Ambil Akun Viu</strong> di atas.
              Halaman ini sengaja tidak memanggil API secara otomatis agar kuota harian kamu tetap
              aman.
            </p>
          </div>
          <div className="viu-sprocket-bar opacity-80" aria-hidden="true" />
        </div>
      )}

      {/* Cinema Screening Pipeline */}
      <div
        className="rounded-xl border border-border bg-surface p-4 sm:p-5"
        aria-label="Alur pengambilan tiket Viu Premium"
      >
        <div className="mb-3 flex items-center justify-between font-mono text-[11px] text-muted-foreground">
          <span className="flex items-center gap-2">
            <i
              className="fa-solid fa-clapperboard text-[10px] text-foreground"
              aria-hidden="true"
            />
            <span>ALUR SCREENING PROXY</span>
          </span>
          <span>{config?.endpointHost || "api.theresav.com"}</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          {cinemaSteps.map((step, idx) => (
            <div
              key={step.title}
              className="relative flex items-center gap-3 sm:flex-col sm:items-start"
            >
              <div className="flex w-full items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-foreground/20 bg-card text-foreground shadow-2xs">
                  <i className={`${step.icon} text-xs`} aria-hidden="true" />
                </div>
                {idx < cinemaSteps.length - 1 && (
                  <div
                    className="relative hidden h-[2px] flex-1 overflow-hidden rounded-full bg-border sm:block"
                    aria-hidden="true"
                  >
                    <div
                      className="animate-packet absolute inset-y-0 left-0 w-1/2 rounded-full bg-[var(--viu-gold)]"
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

      {/* Arsip Tiket (Local History) */}
      {history.length > 0 && (
        <SpotlightSurface interactive={false} className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
            <h2 className="flex items-center gap-2 font-mono text-xs font-semibold text-foreground">
              <i className="fa-solid fa-film text-primary" aria-hidden="true" />
              <span>ARSIP TIKET TERSIMPAN ({history.length})</span>
            </h2>
            <button
              type="button"
              id="btn-viu-clear-history"
              onClick={handleClearHistory}
              className="cursor-pointer font-mono text-[11px] text-muted-foreground hover:text-destructive"
            >
              Hapus semua
            </button>
          </div>

          <ul className="divide-y divide-border/80 rounded-xl border border-border bg-surface/50">
            {history.map((item) => {
              const isActive = activeItem?.id === item.id;
              const res = item.data.result ?? {};
              const phone = res.phoneNumber ? String(res.phoneNumber) : "Akun Viu";
              return (
                <li
                  key={item.id}
                  className={`flex items-center justify-between gap-3 px-4 py-3 transition-colors ${
                    isActive ? "bg-[var(--viu-gold-soft)]" : "hover:bg-card/60"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveItem(item);
                      setShowPassword(false);
                      setErrorMsg(null);
                    }}
                    className="min-w-0 flex-1 cursor-pointer text-left"
                  >
                    <p className="flex flex-wrap items-center gap-2 font-mono text-xs font-semibold text-foreground sm:text-sm">
                      <span className="truncate">{phone}</span>
                      {res.accountNumber !== undefined && (
                        <span className="rounded border border-border bg-card px-1.5 py-0.5 text-[10px] text-muted-foreground tabular-nums">
                          #{res.accountNumber}
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                      {res.planDuration || "Premium"} · {formatTimeId(item.fetchedAt)}
                    </p>
                  </button>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-8 w-8 rounded-lg"
                      onClick={() =>
                        copyText(buildCopyAllText(item.data), `hist-${item.id}`, "Detail tiket")
                      }
                      aria-label="Salin detail tiket"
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
                      aria-label="Hapus tiket dari arsip"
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

      {/* Settings Dialog */}
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-lg">Pengaturan API Key Viu</DialogTitle>
            <DialogDescription>
              Key server disimpan di environment variable Vercel sehingga tidak terekspos di browser
              pengunjung.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1">
            <div className="flex items-center justify-between rounded-xl border border-border bg-card px-3.5 py-3 text-xs">
              <span className="font-mono font-semibold text-foreground">THERESAV_API_KEY</span>
              <span
                className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold ${
                  config?.configured
                    ? "bg-success/15 text-success"
                    : "bg-surface text-muted-foreground"
                }`}
              >
                {config?.configured ? "Terpasang" : "Belum diset"}
              </span>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="input-viu-custom-key"
                className="block text-xs font-semibold text-foreground"
              >
                API Key Kustom (Opsional)
              </label>
              <Input
                id="input-viu-custom-key"
                type="password"
                value={draftKey}
                onChange={(e) => setDraftKey(e.target.value)}
                placeholder="Kosongkan untuk memakai key server"
                className="glass-input font-mono text-xs"
                autoComplete="off"
                spellCheck={false}
              />
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Jika diisi, key ini hanya tersimpan sementara di{" "}
                <code className="rounded bg-surface px-1 py-0.5 font-mono text-foreground">
                  sessionStorage
                </code>{" "}
                tab browser ini dan diteruskan lewat server proxy{" "}
                <code className="rounded bg-surface px-1 py-0.5 font-mono text-foreground">
                  /api/viu
                </code>
                .
              </p>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" onClick={() => setDraftKey("")}>
              Pakai Key Server
            </Button>
            <Button type="button" onClick={handleSaveCustomKey}>
              Simpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
