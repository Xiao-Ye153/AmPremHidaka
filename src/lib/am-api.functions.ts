import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import {
  API_ENDPOINTS,
  GATEWAY_BASE_URL,
  PLAN_FALLBACK,
  QUERY_API_KEY,
  QUERY_BASE_URL,
  upstreamOrder,
  type UpstreamKind,
} from "@/config/api";

export type HealthResult = {
  online: boolean;
  version?: string | undefined;
  uptime?: number | undefined;
  ts?: string | undefined;
  total?: number | undefined;
  today?: number | undefined;
  checkedAt: string;
};

export type PlanInfo = {
  name?: string | undefined;
  type?: string | undefined;
  duration?: string | undefined;
};

export type InfoResult = {
  ok: boolean;
  plan?: PlanInfo | undefined;
  benefits?: string[] | undefined;
};

export type ActionResult = {
  ok: boolean;
  message: string;
  code?: string | undefined;
  data?:
    | {
        email?: string | undefined;
        uid?: string | undefined;
        orderId?: string | undefined;
        plan?: string | undefined;
        duration?: string | undefined;
        validUntil?: string | undefined;
        benefits?: string[] | undefined;
      }
    | undefined;
};

const SENSITIVE = /token|secret|credential|password|cookie|refresh|idtoken|apikey/i;

function pickString(source: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value.trim() !== "" && !SENSITIVE.test(key)) {
      return value;
    }
  }
  return undefined;
}

function readableError(payload: Record<string, unknown>, status: number): ActionResult {
  const rawCode =
    pickString(payload, ["code", "error", "errorCode", "reason"]) ??
    (status >= 500 ? "SERVER_ERROR" : "UNKNOWN_ERROR");
  const code = rawCode.toUpperCase().replace(/[^A-Z_]/g, "_");
  const message =
    pickString(payload, ["message", "msg", "detail", "description"]) ?? errorMessageFor(code);
  const generic = code === "UNKNOWN_ERROR" || code === "SERVER_ERROR";
  return {
    ok: false,
    ...(generic ? {} : { code }),
    message: SENSITIVE.test(message) ? errorMessageFor(code) : message,
  };
}

export function errorMessageFor(code?: string): string {
  switch (code) {
    case "INVALID_EMAIL":
      return "Format email tidak valid. Contoh yang benar: nama@gmail.com";
    case "INVALID_OOB_CODE":
      return "Link tidak valid atau sudah tidak dapat digunakan. Minta link baru melalui proses pengiriman email.";
    case "EXPIRED_OOB_CODE":
      return "Link sudah kedaluwarsa. Kirim link baru dan gunakan sebelum masa berlakunya habis.";
    case "TOO_MANY_ATTEMPTS":
    case "TOO_MANY_ATTEMPTS_TRY_LATER":
      return "Terlalu banyak percobaan. Tunggu beberapa saat sebelum mencoba lagi.";
    case "API_OFFLINE":
      return "API sedang tidak dapat dihubungi. Periksa koneksi internet lalu tekan Refresh Status.";
    case "ACTIVATION_FAILED":
      return "Link berhasil diproses, tetapi layanan aktivasi belum berhasil menyelesaikan proses. Coba kembali nanti atau hubungi pengelola layanan.";
    default:
      return "Terjadi kesalahan. Silakan coba beberapa saat lagi.";
  }
}

type RawResult = { status: number; payload: Record<string, unknown> } | null;

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try {
    const parsed = await response.json();
    if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
  } catch {
    // body bukan JSON (mis. halaman 404 HTML dari deployment yang sudah dihapus)
  }
  return {};
}

/** Upstream dianggap "mati" (dan layak dicoba fallback) kalau tidak terjangkau atau error server. */
function isDown(result: RawResult): boolean {
  if (result === null) return true;
  if (result.status >= 500 || result.status === 404) return true;
  return result.status >= 400 && Object.keys(result.payload).length === 0;
}

// --- Upstream "gateway": POST JSON ---------------------------------------
async function callGateway(path: string, init?: RequestInit): Promise<RawResult> {
  try {
    const response = await fetch(`${GATEWAY_BASE_URL}${path}`, {
      ...init,
      headers: {
        "content-type": "application/json",
        origin: GATEWAY_BASE_URL,
        referer: `${GATEWAY_BASE_URL}/`,
        ...(init?.headers ?? {}),
      },
      signal: AbortSignal.timeout(30000),
    });
    return { status: response.status, payload: await readJson(response) };
  } catch {
    return null;
  }
}

// --- Upstream "query": GET ?action=...&apikey=... (format restapidhan) ----
async function callQuery(params: Record<string, string>): Promise<RawResult> {
  try {
    const qs = new URLSearchParams({ ...params, apikey: QUERY_API_KEY });
    const response = await fetch(`${QUERY_BASE_URL}?${qs.toString()}`, {
      method: "GET",
      headers: { "user-agent": "AmPremHidaka/2.0" },
      signal: AbortSignal.timeout(30000),
    });
    return { status: response.status, payload: await readJson(response) };
  } catch {
    return null;
  }
}

/** Coba tiap upstream berurutan sampai ada yang hidup. */
async function viaUpstreams(
  runners: Record<UpstreamKind, () => Promise<RawResult>>,
): Promise<RawResult> {
  for (const kind of upstreamOrder()) {
    const result = await runners[kind]();
    if (!isDown(result)) return result;
  }
  return null;
}

/** Samakan bentuk respons upstream "query" ke bentuk gateway agar parser di bawah tetap satu. */
function normalizePayload(payload: Record<string, unknown>): Record<string, unknown> {
  const data = payload["data"];
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const inner = (data as Record<string, unknown>)["result"];
    if (inner && typeof inner === "object" && !Array.isArray(inner)) {
      return { ...payload, data: { ...(data as Record<string, unknown>), ...(inner as object) } };
    }
  }
  return payload;
}

function toIsoIfEpoch(value: unknown): string | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value < 1e12 ? value * 1000 : value;
    return new Date(ms).toISOString();
  }
  return undefined;
}

export const getHealth = createServerFn({ method: "GET" }).handler(
  async (): Promise<HealthResult> => {
    const checkedAt = new Date().toISOString();
    for (const kind of upstreamOrder()) {
      if (kind === "gateway") {
        const result = await callGateway(API_ENDPOINTS.health);
        if (isDown(result) || !result || result.status >= 400) continue;
        const payload = result.payload;
        const online =
          payload["status"] === "online" ||
          payload["status"] === true ||
          payload["success"] === true ||
          typeof payload["total"] !== "undefined";
        if (!online) continue;
        return {
          online: true,
          version: typeof payload["version"] === "string" ? payload["version"] : undefined,
          uptime: typeof payload["uptime"] === "number" ? payload["uptime"] : undefined,
          ts: typeof payload["ts"] === "string" ? payload["ts"] : undefined,
          total: Number.isFinite(Number(payload["total"])) ? Number(payload["total"]) : undefined,
          today: Number.isFinite(Number(payload["today"])) ? Number(payload["today"]) : undefined,
          checkedAt,
        };
      } else {
        // Upstream gaya query tidak punya endpoint stats: cukup pastikan servernya menjawab (<500).
        const result = await callQuery({ action: "ping" });
        if (!isDown(result)) return { online: true, checkedAt };
      }
    }
    return { online: false, checkedAt };
  },
);

export const getInfo = createServerFn({ method: "GET" }).handler(async (): Promise<InfoResult> => {
  if (!API_ENDPOINTS.info) {
    return {
      ok: true,
      plan: {
        name: PLAN_FALLBACK.name,
        type: PLAN_FALLBACK.type,
        duration: PLAN_FALLBACK.duration,
      },
      benefits: PLAN_FALLBACK.benefits,
    };
  }
  const result = await callGateway(API_ENDPOINTS.info);
  if (!result || result.status >= 400) return { ok: false };
  const payload = result.payload;
  const plan = (payload["plan"] ?? {}) as Record<string, unknown>;
  const benefits = Array.isArray(payload["benefits"])
    ? (payload["benefits"] as unknown[]).filter((b): b is string => typeof b === "string")
    : undefined;
  return {
    ok: true,
    plan: {
      name: typeof plan["name"] === "string" ? plan["name"] : undefined,
      type: typeof plan["type"] === "string" ? plan["type"] : undefined,
      duration: typeof plan["duration"] === "string" ? plan["duration"] : undefined,
    },
    benefits,
  };
});

const emailSchema = z.object({ email: z.string().trim().min(3).max(320) });

export async function performSendMagicLink(data: { email: string }): Promise<ActionResult> {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email)) {
    return { ok: false, code: "INVALID_EMAIL", message: errorMessageFor("INVALID_EMAIL") };
  }
  const result = await viaUpstreams({
    gateway: () =>
      callGateway(API_ENDPOINTS.sendLink, {
        method: "POST",
        body: JSON.stringify({ email: data.email }),
      }),
    query: () => callQuery({ action: "send", email: data.email }),
  });
  if (!result) {
    return { ok: false, code: "API_OFFLINE", message: errorMessageFor("API_OFFLINE") };
  }
  if (
    result.status >= 400 ||
    result.payload["status"] === false ||
    result.payload["success"] === false
  ) {
    return readableError(result.payload, result.status);
  }
  return {
    ok: true,
    message: "Link berhasil dikirim. Sekarang buka inbox email kamu.",
    data: { email: data.email },
  };
}

export const sendMagicLink = createServerFn({ method: "POST" })
  .validator((data: unknown) => emailSchema.parse(data))
  .handler(({ data }): Promise<ActionResult> => performSendMagicLink(data));

const verifySchema = z.object({
  email: z.string().trim().min(3).max(320),
  magicLink: z.string().trim().min(10).max(4000),
});

export async function performVerifyMagicLink(data: {
  email: string;
  magicLink: string;
}): Promise<ActionResult> {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email)) {
    return { ok: false, code: "INVALID_EMAIL", message: errorMessageFor("INVALID_EMAIL") };
  }
  const result = await viaUpstreams({
    gateway: () =>
      callGateway(API_ENDPOINTS.verify, {
        method: "POST",
        body: JSON.stringify({ email: data.email, magicLink: data.magicLink }),
      }),
    query: () => callQuery({ action: "verif", email: data.email, url: data.magicLink }),
  });
  if (!result) {
    return { ok: false, code: "API_OFFLINE", message: errorMessageFor("API_OFFLINE") };
  }
  if (
    result.status >= 400 ||
    result.payload["status"] === false ||
    result.payload["success"] === false
  ) {
    return readableError(result.payload, result.status);
  }

  const payload = normalizePayload(result.payload);
  // API asli membungkus data di payload.result: { user: {...}, premium: {...} }
  const nested = (payload["data"] ?? payload["userData"] ?? payload["result"] ?? {}) as Record<
    string,
    unknown
  >;
  const userObj = (nested["user"] ?? {}) as Record<string, unknown>;
  const premiumObj = (nested["premium"] ?? nested) as Record<string, unknown>;
  const plan = (premiumObj["plan"] ?? payload["plan"] ?? nested["plan"] ?? {}) as
    Record<string, unknown> | string;
  const planObject = typeof plan === "string" ? { name: plan } : plan;
  const benefits = [premiumObj["benefits"], payload["benefits"], nested["benefits"]].find((value) =>
    Array.isArray(value),
  ) as unknown[] | undefined;

  // uid dan orderId bukan kata sensitif (beda dari idToken/refreshToken),
  // tapi diambil manual karena pickString() men-skip apa saja yang match /token|.../i
  // dan "uid" / "orderId" kebetulan aman dari regex itu — tetap eksplisit biar jelas asalnya.
  const uid =
    typeof userObj["uid"] === "string" && userObj["uid"].trim() !== ""
      ? userObj["uid"]
      : pickString({ ...nested, ...payload }, ["uid"]);
  const orderId =
    typeof premiumObj["orderId"] === "string" && premiumObj["orderId"].trim() !== ""
      ? premiumObj["orderId"]
      : pickString({ ...nested, ...payload }, ["orderId", "order_id"]);

  const verifiedData = {
    email: pickString({ ...userObj, ...nested, ...payload }, ["email"]) ?? data.email,
    uid,
    orderId,
    plan: pickString(planObject as Record<string, unknown>, ["name", "type"]) ?? PLAN_FALLBACK.name,
    duration:
      pickString(planObject as Record<string, unknown>, ["duration"]) ??
      pickString({ ...premiumObj, ...nested, ...payload }, ["duration"]) ??
      PLAN_FALLBACK.duration,
    validUntil:
      pickString({ ...premiumObj, ...nested, ...payload }, [
        "validUntil",
        "expiresAt",
        "expiry",
        "expireAt",
        "until",
      ]) ??
      toIsoIfEpoch(
        [premiumObj["expiry"], nested["expiry"], premiumObj["expiresAt"], nested["expiresAt"]].find(
          (v) => typeof v === "number",
        ),
      ),
    benefits: benefits?.filter((b): b is string => typeof b === "string") ?? PLAN_FALLBACK.benefits,
  };

  try {
    const { recordActivationTestimonial } = await import("@/lib/testimonials.functions");
    recordActivationTestimonial(verifiedData);
  } catch {
    // non-blocking testimonial recording
  }

  return {
    ok: true,
    message: "Verifikasi berhasil.",
    data: verifiedData,
  };
}

export const verifyMagicLink = createServerFn({ method: "POST" })
  .validator((data: unknown) => verifySchema.parse(data))
  .handler(({ data }): Promise<ActionResult> => performVerifyMagicLink(data));