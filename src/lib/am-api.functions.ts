import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { GATEWAYS, PLAN_FALLBACK, type Gateway } from "@/config/api";

export type HealthResult = {
  online: boolean;
  version?: string | undefined;
  uptime?: number | undefined;
  ts?: string | undefined;
  total?: number | undefined;
  today?: number | undefined;
  checkedAt: string;
  httpStatus?: number | undefined;
  reason?: string | undefined;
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
  const base =
    generic && status === 402
      ? "Kuota layanan sedang habis. Coba lagi nanti atau hubungi pengelola."
      : SENSITIVE.test(message)
        ? errorMessageFor(code)
        : message;
  return {
    ok: false,
    ...(generic ? {} : { code }),
    // Untuk error generik, sertakan kode HTTP supaya gampang dilacak.
    message: generic && status >= 400 ? `${base} (HTTP ${status})` : base,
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

type ApiResponse = { status: number; payload: Record<string, unknown> };

async function callApi(
  gateway: Gateway,
  path: string,
  init?: RequestInit,
  timeoutMs = 30000,
): Promise<ApiResponse | null> {
  try {
    const response = await fetch(`${gateway.baseUrl}${path}`, {
      ...init,
      headers: {
        "content-type": "application/json",
        origin: gateway.baseUrl,
        referer: `${gateway.baseUrl}/`,
        ...(init?.headers ?? {}),
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    let payload: Record<string, unknown> = {};
    try {
      const parsed = await response.json();
      if (parsed && typeof parsed === "object") payload = parsed as Record<string, unknown>;
    } catch {
      payload = {};
    }
    if (response.status >= 400) {
      console.error(
        `[api:${gateway.id}] HTTP ${response.status} dari ${path}:`,
        JSON.stringify(payload).slice(0, 300),
      );
    }
    return { status: response.status, payload };
  } catch (error) {
    console.error(`[api:${gateway.id}] gagal terhubung ke ${gateway.baseUrl}${path}:`, error);
    return null;
  }
}

/**
 * Gateway dianggap "tidak bisa dipakai" kalau tidak terhubung, HTTP 5xx,
 * ditolak/dibatasi (401/402/403/404/405/408/429), atau error 4xx tanpa pesan apa pun.
 * Error validasi biasa (400/422 dengan pesan) tidak memicu pindah gateway.
 */
function isGatewayDown(result: ApiResponse | null): boolean {
  if (result === null) return true;
  if (result.status >= 500) return true;
  if ([401, 402, 403, 404, 405, 408, 429].includes(result.status)) return true;
  return result.status >= 400 && Object.keys(result.payload).length === 0;
}

/** Coba tiap gateway berurutan sampai ada yang bisa dipakai. */
async function callWithFallback(
  pick: (gateway: Gateway) => { path: string; init?: RequestInit },
): Promise<ApiResponse | null> {
  let last: ApiResponse | null = null;
  for (const gateway of GATEWAYS) {
    const { path, init } = pick(gateway);
    const result = await callApi(gateway, path, init);
    if (!isGatewayDown(result)) return result;
    if (result) last = result;
    console.error(`[api:${gateway.id}] tidak bisa dipakai, mencoba gateway berikutnya`);
  }
  // Semua gagal: kembalikan respons terakhir (kalau ada) supaya pesan errornya akurat.
  return last;
}

async function checkGateway(gateway: Gateway, checkedAt: string): Promise<HealthResult> {
  const result = await callApi(gateway, gateway.health ?? "/", undefined, 10000);
  if (!result) return { online: false, checkedAt, reason: "network" };
  if (gateway.health === null) {
    // Tidak ada endpoint status: yang penting server menjawab (bukan 5xx).
    return result.status < 500
      ? { online: true, httpStatus: result.status, checkedAt }
      : { online: false, httpStatus: result.status, checkedAt, reason: "http" };
  }
  if (result.status >= 400) {
    return { online: false, httpStatus: result.status, checkedAt, reason: "http" };
  }
  const payload = result.payload;
  const stats = (payload["data"] ?? payload["result"] ?? payload["stats"] ?? payload) as Record<
    string,
    unknown
  >;
  const pick = (k: string) => payload[k] ?? stats[k];
  const total = pick("total");
  const today = pick("today");
  const explicitFail =
    payload["status"] === false || payload["success"] === false || payload["status"] === "offline";
  const gotJson = Object.keys(payload).length > 0;
  return {
    online: gotJson && !explicitFail,
    httpStatus: result.status,
    ...(gotJson ? {} : { reason: "empty" }),
    version: typeof pick("version") === "string" ? (pick("version") as string) : undefined,
    uptime: typeof pick("uptime") === "number" ? (pick("uptime") as number) : undefined,
    ts: typeof pick("ts") === "string" ? (pick("ts") as string) : undefined,
    total: total !== undefined && Number.isFinite(Number(total)) ? Number(total) : undefined,
    today: today !== undefined && Number.isFinite(Number(today)) ? Number(today) : undefined,
    checkedAt,
  };
}

export const getHealth = createServerFn({ method: "GET" }).handler(
  async (): Promise<HealthResult> => {
    const checkedAt = new Date().toISOString();
    let last: HealthResult = { online: false, checkedAt };
    for (const gateway of GATEWAYS) {
      const result = await checkGateway(gateway, checkedAt);
      if (result.online) return result;
      last = result;
    }
    return last;
  },
);

export const getInfo = createServerFn({ method: "GET" }).handler(async (): Promise<InfoResult> => {
  // Tidak ada gateway yang punya endpoint info: pakai data statis.
  return {
    ok: true,
    plan: {
      name: PLAN_FALLBACK.name,
      type: PLAN_FALLBACK.type,
      duration: PLAN_FALLBACK.duration,
    },
    benefits: PLAN_FALLBACK.benefits,
  };
});

const emailSchema = z.object({ email: z.string().trim().min(3).max(320) });

export async function performSendMagicLink(data: { email: string }): Promise<ActionResult> {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email)) {
    return { ok: false, code: "INVALID_EMAIL", message: errorMessageFor("INVALID_EMAIL") };
  }
  const result = await callWithFallback((g) => ({
    path: g.sendLink,
    init: { method: "POST", body: JSON.stringify({ email: data.email }) },
  }));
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
  const result = await callWithFallback((g) => ({
    path: g.verify,
    init: {
      method: "POST",
      body: JSON.stringify({ email: data.email, [g.verifyLinkField]: data.magicLink }),
    },
  }));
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

  const payload = result.payload;
  // API asli membungkus data di payload.result: { user: {...}, premium: {...} }
  const nested = (payload["data"] ?? payload["userData"] ?? payload["result"] ?? {}) as Record<
    string,
    unknown
  >;
  const userObj = (nested["user"] ?? payload["userProfile"] ?? {}) as Record<string, unknown>;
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
    validUntil: pickString({ ...premiumObj, ...nested, ...payload }, [
      "validUntil",
      "expiresAt",
      "expiry",
      "expireAt",
      "until",
    ]),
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
