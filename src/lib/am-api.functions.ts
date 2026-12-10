import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { API_BASE_URL, API_ENDPOINTS, API_KEY, PLAN_FALLBACK } from "@/config/api";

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
        magicLink?: string | undefined;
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

function extractMagicLink(payload: Record<string, unknown>, rawText?: string): string | undefined {
  const nested =
    payload["data"] && typeof payload["data"] === "object"
      ? (payload["data"] as Record<string, unknown>)
      : {};
  const resultObj =
    payload["result"] && typeof payload["result"] === "object"
      ? (payload["result"] as Record<string, unknown>)
      : {};

  const direct = pickString({ ...resultObj, ...nested, ...payload }, [
    "link",
    "magicLink",
    "magic_link",
    "url",
    "verifyLink",
  ]);
  if (direct && /^https?:\/\//i.test(direct)) return direct;

  if (rawText) {
    const match = rawText.match(/https?:\/\/[^\s"'<>]+/i);
    if (match) return match[0];
  }
  return undefined;
}

function readableError(payload: Record<string, unknown>, status: number): ActionResult {
  const rawCode =
    pickString(payload, ["code", "error", "errorCode", "reason"]) ??
    (status >= 500 ? "SERVER_ERROR" : "UNKNOWN_ERROR");
  const code = rawCode.toUpperCase().replace(/[^A-Z_]/g, "_");
  const message =
    pickString(payload, ["message", "msg", "detail", "description", "error"]) ??
    errorMessageFor(code);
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

async function callApi(
  path: string,
  init?: RequestInit,
): Promise<{ status: number; payload: Record<string, unknown>; rawText: string } | null> {
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: {
        "content-type": "application/json",
        "x-api-key": API_KEY,
        accept: "*/*",
        origin: API_BASE_URL,
        referer: `${API_BASE_URL}/`,
        "user-agent":
          "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36",
        ...(init?.headers ?? {}),
      },
      signal: AbortSignal.timeout(20000),
    });

    const rawText = await response.text().catch(() => "");
    let payload: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(rawText);
      if (parsed && typeof parsed === "object") {
        payload = parsed as Record<string, unknown>;
      }
    } catch {
      payload = rawText ? { message: rawText } : {};
    }
    return { status: response.status, payload, rawText };
  } catch {
    return null;
  }
}

export const getHealth = createServerFn({ method: "GET" }).handler(
  async (): Promise<HealthResult> => {
    const checkedAt = new Date().toISOString();
    const result = await callApi(API_ENDPOINTS.health, { method: "GET" });
    if (!result || result.status >= 500) return { online: false, checkedAt };
    const payload = result.payload;
    return {
      online: result.status < 500 && payload["status"] !== false && payload["success"] !== false,
      version: typeof payload["version"] === "string" ? payload["version"] : undefined,
      uptime: typeof payload["uptime"] === "number" ? payload["uptime"] : undefined,
      ts: typeof payload["ts"] === "string" ? payload["ts"] : undefined,
      total: Number.isFinite(Number(payload["total"])) ? Number(payload["total"]) : undefined,
      today: Number.isFinite(Number(payload["today"])) ? Number(payload["today"]) : undefined,
      checkedAt,
    };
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
  const result = await callApi(API_ENDPOINTS.info);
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
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
    return { ok: false, code: "INVALID_EMAIL", message: errorMessageFor("INVALID_EMAIL") };
  }
  // DapjiSync endpoint /api/send memakai payload { gmail }
  const result = await callApi(API_ENDPOINTS.sendLink, {
    method: "POST",
    body: JSON.stringify({ gmail: data.email }),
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

  const extractedLink = extractMagicLink(result.payload, result.rawText);
  const msg =
    pickString(result.payload, ["message", "msg"]) ??
    "Link berhasil dikirim. Sekarang buka inbox email kamu.";

  return {
    ok: true,
    message: msg,
    data: {
      email: data.email,
      ...(extractedLink ? { magicLink: extractedLink } : {}),
    },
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
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
    return { ok: false, code: "INVALID_EMAIL", message: errorMessageFor("INVALID_EMAIL") };
  }
  // DapjiSync endpoint /api/verif memakai payload { gmail, link }
  const result = await callApi(API_ENDPOINTS.verify, {
    method: "POST",
    body: JSON.stringify({ gmail: data.email, link: data.magicLink }),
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

  const payload = result.payload;
  const nested = (payload["data"] ?? payload["userData"] ?? payload["result"] ?? {}) as Record<
    string,
    unknown
  >;
  const userObj = (nested["user"] ?? payload["user"] ?? {}) as Record<string, unknown>;
  const premiumObj = (nested["premium"] ?? payload["premium"] ?? nested) as Record<string, unknown>;
  const plan = (premiumObj["plan"] ?? payload["plan"] ?? nested["plan"] ?? {}) as
    | Record<string, unknown>
    | string;
  const planObject = typeof plan === "string" ? { name: plan } : plan;
  const benefits = [premiumObj["benefits"], payload["benefits"], nested["benefits"]].find((value) =>
    Array.isArray(value),
  ) as unknown[] | undefined;

  // Mendukung format response DapjiSync (user.localId / localId / id) maupun uid standar
  const uid =
    pickString({ ...userObj, ...nested, ...payload }, ["uid", "localId", "local_id", "id"]) ??
    undefined;
  const orderId =
    pickString({ ...premiumObj, ...nested, ...payload }, ["orderId", "order_id"]) ?? undefined;

  const verifiedData = {
    email: pickString({ ...userObj, ...nested, ...payload }, ["email", "gmail"]) ?? data.email,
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
    message: pickString(payload, ["message", "msg"]) ?? "Verifikasi berhasil.",
    data: verifiedData,
  };
}

export const verifyMagicLink = createServerFn({ method: "POST" })
  .validator((data: unknown) => verifySchema.parse(data))
  .handler(({ data }): Promise<ActionResult> => performVerifyMagicLink(data));
