/**
 * AM Premium Generator & Bulk (generator.email)
 * Creator: IzzXd
 * Base: https://am-premium-free-hanzpiw.vercel.app
 * Saluran: https://whatsapp.com/channel/0029VbDyL6d9RZAh3JjEM325
 * Note: pliss guys jangan di klaim 100% buatan lu, lu boleh kok modifikasi trs share lagi tapi tolong jangan ilangin header creator sama ch-nya
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { API_BASE_URL, API_ENDPOINTS, FIREBASE_API_KEY, PLAN_FALLBACK } from "@/config/api";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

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
        requestId?: string | undefined;
        idToken?: string | undefined;
        plan?: string | undefined;
        duration?: string | undefined;
        validUntil?: string | undefined;
        benefits?: string[] | undefined;
        magicLink?: string | undefined;
      }
    | undefined;
};

const SENSITIVE = /token|secret|credential|password|cookie|refresh|idtoken|apikey/i;

function randomHex(bytes: number): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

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
    case "MISSING_SESSION":
      return "Sesi verifikasi tidak ditemukan atau sudah kedaluwarsa. Silakan kirim ulang link.";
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
  urlOrPath: string,
  init?: RequestInit,
  timeoutMs = 60000,
): Promise<{ status: number; payload: Record<string, unknown>; rawText: string } | null> {
  const url = /^https?:\/\//i.test(urlOrPath) ? urlOrPath : `${API_BASE_URL}${urlOrPath}`;
  try {
    const response = await fetch(url, {
      ...init,
      headers: {
        "content-type": "application/json",
        "user-agent": UA,
        origin: API_BASE_URL,
        ...(init?.headers ?? {}),
      },
      signal: AbortSignal.timeout(timeoutMs),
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

async function registerWebSession(): Promise<
  { ok: true; idToken: string; uid: string } | { ok: false; error: ActionResult }
> {
  const rnd = randomHex(5);
  const authEmail = `izzam_${rnd}@gmail.com`;
  const password = `Izz_${randomHex(6)}!1`;
  const username = `izz${rnd}`;
  const name = `Izz ${rnd}`;

  const fbRes = await callApi(
    `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${FIREBASE_API_KEY}`,
    {
      method: "POST",
      body: JSON.stringify({ email: authEmail, password, returnSecureToken: true }),
    },
    15000,
  );
  if (!fbRes) {
    return {
      ok: false,
      error: { ok: false, code: "API_OFFLINE", message: "Gagal terhubung ke sesi autentikasi." },
    };
  }

  const idToken =
    typeof fbRes.payload["idToken"] === "string" ? fbRes.payload["idToken"] : undefined;
  const uid =
    typeof fbRes.payload["localId"] === "string" ? fbRes.payload["localId"] : undefined;
  if (!idToken || !uid) {
    return { ok: false, error: readableError(fbRes.payload, fbRes.status) };
  }

  const regRes = await callApi(
    API_ENDPOINTS.register,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ uid, name, username, email: authEmail }),
    },
    15000,
  );
  if (!regRes) {
    return {
      ok: false,
      error: { ok: false, code: "API_OFFLINE", message: errorMessageFor("API_OFFLINE") },
    };
  }
  if (regRes.status >= 400 || regRes.payload["success"] === false) {
    return { ok: false, error: readableError(regRes.payload, regRes.status) };
  }

  return { ok: true, idToken, uid };
}

export const getHealth = createServerFn({ method: "GET" }).handler(
  async (): Promise<HealthResult> => {
    const checkedAt = new Date().toISOString();
    const result = await callApi(API_ENDPOINTS.health, { method: "GET" }, 10000);
    if (!result || result.status >= 500) return { online: false, checkedAt };
    return {
      online: result.status < 500,
      checkedAt,
    };
  },
);

export const getInfo = createServerFn({ method: "GET" }).handler(async (): Promise<InfoResult> => {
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
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
    return { ok: false, code: "INVALID_EMAIL", message: errorMessageFor("INVALID_EMAIL") };
  }

  const session = await registerWebSession();
  if (!session.ok) return session.error;

  const result = await callApi(API_ENDPOINTS.sendLink, {
    method: "POST",
    headers: { Authorization: `Bearer ${session.idToken}` },
    body: JSON.stringify({ email: data.email, method: "email" }),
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

  const nested =
    result.payload["data"] && typeof result.payload["data"] === "object"
      ? (result.payload["data"] as Record<string, unknown>)
      : {};
  const requestId =
    typeof result.payload["requestId"] === "string"
      ? result.payload["requestId"]
      : typeof nested["requestId"] === "string"
        ? nested["requestId"]
        : undefined;

  if (!requestId) {
    return {
      ok: false,
      code: "ACTIVATION_FAILED",
      message:
        pickString(result.payload, ["message", "msg"]) ??
        "Gagal mengirim verifikasi AM Premium.",
    };
  }

  return {
    ok: true,
    message:
      pickString(result.payload, ["message", "msg"]) ??
      "Link berhasil dikirim. Sekarang buka inbox email kamu.",
    data: {
      email: data.email,
      requestId,
      idToken: session.idToken,
    },
  };
}

export const sendMagicLink = createServerFn({ method: "POST" })
  .validator((data: unknown) => emailSchema.parse(data))
  .handler(({ data }): Promise<ActionResult> => performSendMagicLink(data));

const verifySchema = z.object({
  email: z.string().trim().min(3).max(320),
  magicLink: z.string().trim().min(10).max(4000),
  requestId: z.string().trim().min(1),
  idToken: z.string().trim().min(1),
});

export async function performVerifyMagicLink(data: {
  email: string;
  magicLink: string;
  requestId: string;
  idToken: string;
}): Promise<ActionResult> {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
    return { ok: false, code: "INVALID_EMAIL", message: errorMessageFor("INVALID_EMAIL") };
  }
  if (!data.requestId || !data.idToken) {
    return { ok: false, code: "MISSING_SESSION", message: errorMessageFor("MISSING_SESSION") };
  }

  const result = await callApi(API_ENDPOINTS.verify, {
    method: "POST",
    headers: { Authorization: `Bearer ${data.idToken}` },
    body: JSON.stringify({
      email: data.email,
      link: data.magicLink,
      requestId: data.requestId,
      method: "email",
    }),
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

  const uid =
    pickString({ ...userObj, ...nested, ...payload }, ["uid", "localId", "local_id", "id"]) ??
    undefined;
  const orderId =
    pickString({ ...premiumObj, ...nested, ...payload }, ["orderId", "order_id"]) ??
    data.requestId;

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
