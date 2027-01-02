import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";

import { Button } from "@/components/ui/button";
import { sendMagicLink } from "@/lib/am-api.functions";
import {
  parseActionBlocks,
  stripStreamingPreview,
  type HidakaAction,
} from "@/lib/hidaka-actions";
import type { ViuProxyConfigResponse, ViuProxyFetchResponse } from "@/lib/viu-types";
import type { NetflixProxyConfigResponse, NetflixProxyFetchResponse } from "@/lib/netflix-types";

type HidakaActionStatus = "pending" | "running" | "done" | "error" | "dismissed";

type HidakaActionState = {
  id: string;
  action: HidakaAction;
  status: HidakaActionStatus;
  resultText?: string;
};

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  actions?: HidakaActionState[];
};

function generateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function safeJsonFetch<T>(res: Response): Promise<T | null> {
  try {
    const rawText = await res.text();
    if (!rawText) return null;
    const parsed: unknown = JSON.parse(rawText);
    return parsed && typeof parsed === "object" ? (parsed as T) : null;
  } catch {
    return null;
  }
}

function formatViuResult(payload: ViuProxyFetchResponse | null, res: Response): string {
  if (!payload) {
    return res.status === 504
      ? "Server kehabisan waktu (504) saat menunggu respons API Viu."
      : `Gagal membaca respons dari /api/viu (HTTP ${res.status}).`;
  }
  if (!res.ok || !payload.ok || !payload.data?.result) {
    return payload.error || "Gagal mengambil akun Viu dari server.";
  }
  const r = payload.data.result;
  const lines = [
    "Akun Viu Premium berhasil diambil:",
    r.email ? `Email: ${r.email}` : null,
    r.password ? `Password: ${r.password}` : null,
    r.packageStatus ? `Paket: ${r.packageStatus}` : null,
    payload.userQuota
      ? `Sisa kuota hari ini: ${payload.userQuota.remaining}/${payload.userQuota.limit}`
      : null,
    "",
    "Buka halaman /viu buat lihat detail & riwayat lengkap.",
  ].filter((l): l is string => l !== null);
  return lines.join("\n");
}

function formatNetflixResult(payload: NetflixProxyFetchResponse | null, res: Response): string {
  if (!payload) {
    return res.status === 504
      ? "Server kehabisan waktu (504) saat menunggu respons API Netflix."
      : `Gagal membaca respons dari /api/netflix (HTTP ${res.status}).`;
  }
  if (!res.ok || !payload.ok || !payload.data?.result) {
    return payload.error || "Gagal mengambil link Netflix dari server.";
  }
  const links = payload.data.result.links ?? {};
  const lines = [
    `Link Netflix Premium (${payload.requestedCountry ?? "Indonesia"}) berhasil diambil:`,
    links.browser ? `Browser: ${links.browser}` : null,
    links.mobile ? `Mobile: ${links.mobile}` : null,
    links.tv ? `Smart TV: ${links.tv}` : null,
    payload.userQuota
      ? `Sisa kuota hari ini: ${payload.userQuota.remaining}/${payload.userQuota.limit}`
      : null,
    "",
    "Buka halaman /netflix buat lihat detail & riwayat lengkap.",
  ].filter((l): l is string => l !== null);
  return lines.join("\n");
}

const STORAGE_KEY = "hidaka_ai_chat_history";

const INITIAL_MESSAGE: ChatMessage = {
  role: "assistant",
  content:
    "Halo, saya Hidaka AI. Saya bisa bantu soal aktivasi Alight Motion Premium, Viu Premium, Netflix, atau fitur lain di website ini — tanyakan aja di sini.",
};

const SUGGESTIONS = [
  "Abis kirim link, terus ngapain?",
  "Emailnya nggak ketemu, gimana?",
  "Link-nya udah expired",
  "Viu/Netflix di sini gimana caranya?",
];

function renderContent(content: string) {
  return content.split("\n").map((line, i, arr) => (
    <span key={i}>
      {line}
      {i < arr.length - 1 && <br />}
    </span>
  ));
}

export function HidakaAI() {
  const navigate = useNavigate();
  const sendMagicLinkFn = useServerFn(sendMagicLink);
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_MESSAGE]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) setMessages(parsed);
      }
    } catch {
      // ignore corrupt storage
    }
  }, []);

  useEffect(() => {
    if (messages.length > 1 || messages[0]?.content !== INITIAL_MESSAGE.content) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
      } catch {
        // ignore storage quota errors
      }
    }
  }, [messages]);

  useEffect(() => {
    if (!isOpen) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, streamingText, isOpen]);

  async function sendMessage(text: string) {
    const content = text.trim();
    if (!content || isLoading) return;

    const newMessages = [...messages, { role: "user" as const, content }];
    setMessages(newMessages);
    setInput("");
    setIsLoading(true);
    setStreamingText("");

    try {
      const response = await fetch("/api/hidaka-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: newMessages.slice(-10) }),
      });

      if (!response.ok || !response.body) {
        throw new Error("Request failed");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let full = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        full += chunk;
        setStreamingText(stripStreamingPreview(full));
      }

      const { cleanText, actions } = parseActionBlocks(full);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: cleanText || full.trim(),
          ...(actions.length > 0
            ? {
                actions: actions.map((action) => ({
                  id: generateId(),
                  action,
                  status: "pending" as const,
                })),
              }
            : {}),
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: "Koneksi asisten sedang mengalami gangguan. Silakan coba sesaat lagi.",
        },
      ]);
    } finally {
      setIsLoading(false);
      setStreamingText("");
    }
  }

  function updateActionState(messageIdx: number, actionId: string, patch: Partial<HidakaActionState>) {
    setMessages((prev) =>
      prev.map((msg, idx) => {
        if (idx !== messageIdx || !msg.actions) return msg;
        return {
          ...msg,
          actions: msg.actions.map((a) => (a.id === actionId ? { ...a, ...patch } : a)),
        };
      }),
    );
  }

  function dismissAction(messageIdx: number, actionId: string) {
    updateActionState(messageIdx, actionId, { status: "dismissed" });
  }

  async function executeAction(messageIdx: number, actionId: string, action: HidakaAction) {
    updateActionState(messageIdx, actionId, { status: "running" });

    try {
      switch (action.type) {
        case "navigate": {
          // path sudah divalidasi ketat lewat whitelist [PETA HALAMAN WEBSITE] di
          // src/lib/hidaka-actions.ts — aman dipakai walau bentuknya string dinamis.
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          void navigate({ to: action.path as any });
          updateActionState(messageIdx, actionId, {
            status: "done",
            resultText: `Oke, membuka ${action.path}.`,
          });
          return;
        }

        case "fetch_viu": {
          const res = await fetch("/api/viu", { method: "POST", cache: "no-store" });
          const payload = await safeJsonFetch<ViuProxyFetchResponse>(res);
          const ok = Boolean(payload?.ok);
          updateActionState(messageIdx, actionId, {
            status: ok ? "done" : "error",
            resultText: formatViuResult(payload, res),
          });
          return;
        }

        case "fetch_netflix": {
          const res = await fetch("/api/netflix", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ country: action.country ?? "Indonesia" }),
            cache: "no-store",
          });
          const payload = await safeJsonFetch<NetflixProxyFetchResponse>(res);
          const ok = Boolean(payload?.ok);
          updateActionState(messageIdx, actionId, {
            status: ok ? "done" : "error",
            resultText: formatNetflixResult(payload, res),
          });
          return;
        }

        case "check_quota_viu": {
          const res = await fetch("/api/viu", { cache: "no-store" });
          const payload = await safeJsonFetch<ViuProxyConfigResponse>(res);
          const q = payload?.userQuota;
          updateActionState(messageIdx, actionId, {
            status: q ? "done" : "error",
            resultText: q
              ? `Kuota Viu hari ini: ${q.used}/${q.limit} terpakai · sisa ${q.remaining} · reset ${q.resetLabel}.`
              : "Gagal membaca kuota Viu saat ini.",
          });
          return;
        }

        case "check_quota_netflix": {
          const res = await fetch("/api/netflix", { cache: "no-store" });
          const payload = await safeJsonFetch<NetflixProxyConfigResponse>(res);
          const q = payload?.userQuota;
          updateActionState(messageIdx, actionId, {
            status: q ? "done" : "error",
            resultText: q
              ? `Kuota Netflix hari ini: ${q.used}/${q.limit} terpakai · sisa ${q.remaining} · reset ${q.resetLabel}.`
              : "Gagal membaca kuota Netflix saat ini.",
          });
          return;
        }

        case "start_activation": {
          const result = await sendMagicLinkFn({ data: { email: action.email } });
          updateActionState(messageIdx, actionId, {
            status: result.ok ? "done" : "error",
            resultText: result.ok
              ? `Link aktivasi terkirim ke ${action.email}. Buka Gmail/email kamu, klik link-nya, lalu tempel link itu di sini lagi buat diverifikasi.`
              : result.message || "Gagal mengirim link aktivasi.",
          });
          return;
        }

        default:
          return;
      }
    } catch {
      updateActionState(messageIdx, actionId, {
        status: "error",
        resultText: "Terjadi gangguan saat menjalankan aksi ini. Coba lagi sesaat lagi.",
      });
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendMessage(input);
  }

  function handleReset() {
    setMessages([INITIAL_MESSAGE]);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/25 backdrop-blur-xs"
          onClick={() => setIsOpen(false)}
          aria-hidden="true"
        />
      )}
      <div className="fixed right-4 bottom-[calc(6.25rem+env(safe-area-inset-bottom))] z-50 flex flex-col items-end gap-3 lg:bottom-5">
        {isOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-menu-pop flex h-[68vh] max-h-[540px] w-[92vw] max-w-sm flex-col overflow-hidden glass-strong rounded-3xl border"
          >
            <div className="flex items-center justify-between border-b border-foreground/10 bg-white/30 px-4 py-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-7 w-7 items-center justify-center rounded-md border border-border bg-card text-primary">
                  <i className="fa-solid fa-headset text-xs" aria-hidden="true" />
                </div>
                <div>
                  <h4 className="text-sm font-semibold leading-none text-foreground">Hidaka AI</h4>
                  <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                    Asisten Hidaka · Semua Fitur Website
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleReset}
                  title="Bersihkan riwayat percakapan"
                  className="motion-press rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <i className="fa-regular fa-trash-can text-xs" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Tutup jendela bantuan"
                  className="motion-press rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <i className="fa-solid fa-xmark text-sm" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
              {messages.map((msg, idx) => (
                <div
                  key={idx}
                  className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div className="flex max-w-[85%] min-w-0 flex-col gap-2">
                    <div
                      className={`rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                        msg.role === "user"
                          ? "bg-primary text-primary-foreground"
                          : "border border-border bg-surface text-foreground"
                      }`}
                    >
                      {renderContent(msg.content)}
                    </div>

                    {msg.actions?.map((a) => (
                      <div
                        key={a.id}
                        className="rounded-xl border border-border bg-card px-3 py-2.5 text-xs"
                      >
                        <div className="flex items-center gap-2 font-medium text-foreground">
                          <i
                            className={`fa-solid ${
                              a.status === "done"
                                ? "fa-circle-check text-success"
                                : a.status === "error"
                                  ? "fa-circle-exclamation text-destructive"
                                  : a.status === "dismissed"
                                    ? "fa-ban text-muted-foreground"
                                    : "fa-bolt text-primary"
                            } text-[11px]`}
                            aria-hidden="true"
                          />
                          <span>{a.action.label}</span>
                        </div>

                        {a.status === "pending" && (
                          <div className="mt-2 flex gap-2">
                            <button
                              type="button"
                              onClick={() => void executeAction(idx, a.id, a.action)}
                              className="motion-press rounded-lg bg-primary px-3 py-1.5 text-[11px] font-semibold text-primary-foreground"
                            >
                              Konfirmasi
                            </button>
                            <button
                              type="button"
                              onClick={() => dismissAction(idx, a.id)}
                              className="motion-press rounded-lg border border-border px-3 py-1.5 text-[11px] text-muted-foreground"
                            >
                              Batal
                            </button>
                          </div>
                        )}

                        {a.status === "running" && (
                          <div className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground">
                            <i
                              className="fa-solid fa-circle-notch fa-spin text-primary"
                              aria-hidden="true"
                            />
                            <span>Menjalankan...</span>
                          </div>
                        )}

                        {(a.status === "done" || a.status === "error") && a.resultText && (
                          <div className="mt-2 whitespace-pre-line text-[11px] text-muted-foreground">
                            {a.resultText}
                          </div>
                        )}

                        {a.status === "dismissed" && (
                          <div className="mt-2 text-[11px] text-muted-foreground">Dibatalkan.</div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              {isLoading && (
                <div className="flex justify-start">
                  <div className="max-w-[85%] rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm leading-relaxed text-foreground">
                    {streamingText ? (
                      renderContent(streamingText)
                    ) : (
                      <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                        <i
                          className="fa-solid fa-circle-notch fa-spin text-primary"
                          aria-hidden="true"
                        />
                        <span>Menyiapkan jawaban...</span>
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {messages.length <= 1 && (
              <div className="flex flex-wrap gap-1.5 border-t border-border bg-surface/50 px-3 py-2.5">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => void sendMessage(s)}
                    disabled={isLoading}
                    className="motion-press rounded-md border border-border bg-card px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={handleSubmit}
              className="flex items-center gap-2 border-t border-foreground/10 bg-white/30 p-3"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={isLoading ? "Memproses..." : "Tanyakan langkah aktivasi..."}
                disabled={isLoading}
                className="glass-input h-10 flex-1 rounded-xl border border-input px-3.5 text-sm placeholder:text-muted-foreground"
              />
              <Button
                type="submit"
                size="icon"
                className="motion-press h-9 w-9 shrink-0"
                disabled={isLoading || !input.trim()}
                aria-label="Kirim pesan"
              >
                <i className="fa-solid fa-paper-plane text-xs" aria-hidden="true" />
              </Button>
            </form>
          </div>
        )}

        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          aria-label={isOpen ? "Tutup asisten Hidaka AI" : "Buka asisten Hidaka AI"}
          className="motion-press flex h-12 items-center gap-2.5 rounded-full border border-white/30 bg-primary px-5 text-xs font-semibold text-primary-foreground hover:bg-primary/92"
        >
          <i
            className={`fa-solid ${isOpen ? "fa-xmark" : "fa-headset"} text-sm`}
            aria-hidden="true"
          />
          <span>{isOpen ? "Tutup Bantuan" : "Tanya Hidaka AI"}</span>
        </button>
      </div>
    </>
  );
}
