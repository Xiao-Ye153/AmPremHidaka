import { createFileRoute } from "@tanstack/react-router";

import type { ViuApiResponse } from "@/lib/viu-types";

const DEFAULT_API_URL = "https://api.theresav.com/api/premium/viu";

function getApiUrl(): string {
  const raw = process.env["THERESAV_API_URL"]?.trim();
  if (!raw) return DEFAULT_API_URL;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return DEFAULT_API_URL;
    }
    return parsed.toString();
  } catch {
    return DEFAULT_API_URL;
  }
}

function getEndpointHost(urlStr: string): string {
  try {
    return new URL(urlStr).host;
  } catch {
    return "api.theresav.com";
  }
}

function mapErrorMessage(status: number, body?: Partial<ViuApiResponse>): string {
  const upstreamMsg =
    (typeof body?.message === "string" && body.message.trim()) ||
    (typeof body?.error === "string" && body.error.trim()) ||
    "";

  if (upstreamMsg) return upstreamMsg;
  if (status === 401 || status === 403) {
    return "API key tidak valid atau tidak memiliki izin untuk endpoint ini.";
  }
  if (status === 429) {
    return "Kuota harian API sudah habis atau terlalu banyak permintaan. Coba lagi nanti.";
  }
  if (status === 404) {
    return "Endpoint API tidak ditemukan. Periksa konfigurasi THERESAV_API_URL.";
  }
  if (status >= 500) {
    return "Server API sedang bermasalah. Silakan coba beberapa saat lagi.";
  }
  return `Permintaan gagal dengan status HTTP ${status}.`;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store, max-age=0",
    },
  });
}

export const Route = createFileRoute("/api/viu")({
  server: {
    handlers: {
      GET: async () => {
        const apiUrl = getApiUrl();
        const configured = Boolean(process.env["THERESAV_API_KEY"]?.trim());
        return jsonResponse({
          configured,
          endpointHost: getEndpointHost(apiUrl),
        });
      },
      POST: async ({ request }) => {
        const customKey = request.headers.get("x-custom-api-key")?.trim() || "";
        const envKey = process.env["THERESAV_API_KEY"]?.trim() || "";
        const apiKey = customKey || envKey;
        const source = customKey ? "custom" : "server";

        if (!apiKey) {
          return jsonResponse(
            {
              ok: false,
              error:
                "API key belum diatur. Tambahkan THERESAV_API_KEY di Environment Variables Vercel atau masukkan API key kustom di menu Pengaturan.",
            },
            400,
          );
        }

        const apiUrl = getApiUrl();

        try {
          const upstream = await fetch(apiUrl, {
            method: "GET",
            headers: {
              "x-api-key": apiKey,
              Accept: "application/json",
            },
            signal: AbortSignal.timeout(15000),
          });

          const rawText = await upstream.text();
          let parsed: ViuApiResponse | null = null;

          if (rawText) {
            try {
              parsed = JSON.parse(rawText) as ViuApiResponse;
            } catch {
              parsed = null;
            }
          }

          if (!upstream.ok) {
            return jsonResponse(
              {
                ok: false,
                upstreamStatus: upstream.status,
                source,
                error: mapErrorMessage(upstream.status, parsed ?? undefined),
                ...(parsed ? { data: parsed } : {}),
              },
              upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502,
            );
          }

          if (!parsed || typeof parsed !== "object") {
            return jsonResponse(
              {
                ok: false,
                upstreamStatus: upstream.status,
                source,
                error: "Respons dari API bukan format JSON yang valid.",
              },
              502,
            );
          }

          if (parsed.status === false) {
            return jsonResponse(
              {
                ok: false,
                upstreamStatus: upstream.status,
                source,
                error: mapErrorMessage(upstream.status, parsed),
                data: parsed,
              },
              422,
            );
          }

          return jsonResponse({
            ok: true,
            upstreamStatus: upstream.status,
            source,
            data: parsed,
          });
        } catch (err) {
          const isTimeout =
            err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");

          return jsonResponse(
            {
              ok: false,
              source,
              error: isTimeout
                ? "Koneksi ke server API melebihi batas waktu (15 detik). Silakan coba lagi."
                : "Gagal terhubung ke server API. Periksa koneksi jaringan atau coba beberapa saat lagi.",
            },
            isTimeout ? 504 : 502,
          );
        }
      },
    },
  },
});
