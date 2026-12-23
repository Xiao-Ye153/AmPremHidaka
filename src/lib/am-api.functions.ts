/**
 * AM Premium Generator — Multi-Provider (Hanzpiw Primary + Direct Fallback)
 * Primary Creator: IzzXd (https://am-premium-free-hanzpiw.vercel.app)
 * Saluran: https://whatsapp.com/channel/0029VbDyL6d9RZAh3JjEM325
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { API_BASE_URL, API_ENDPOINTS, FIREBASE_API_KEY, PLAN_FALLBACK } from "@/config/api";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const DIRECT_MARKER = "DIRECT_FIREBASE";

const DIRECT_CFG = {
  key: "AIzaSyDtG1AU22ErnQD60AzBAcaknySiz9_CEq0",
  idt: "https://www.googleapis.com/identitytoolkit/v3/relyingparty",
  vfy: "https://us-central1-alight-creative.cloudfunctions.net/verifyPurchase",
  playToken:
    "mmgaobamlahbbeccfplmbkbb.AO-J1OzqG0or_GJJIx-ms8GrTm-jaglCRfhQSRPUZKpl2YspYS-oN7_94uv8RC5vQbvd_Ios2pPDStZ2n7F0hLE3FiOU7HS3R6Fquulv5xLXFECSv4ctElw",
  instanceIdToken:
    "cSDnCyp3T-uwp07z3tL86T:APA91bFkmvvsHw5nnqa1SBFci-99DRsKClLiETdRrVcJjS5yBx1v_FbCb1d8WhBuea_zmwnYBktyTIzcRhN4b6uNOUur9wPc0gKXmJDoZic0LhNq5V2s0xI",
};

const DIRECT_H1 = {
  "content-type": "application/json",
  "x-android-package": "com.alightcreative.motion",
  "x-android-cert": "ECA6BF91B8715A6F810ED0BBFC65B6CD578F52A8",
  "user-agent": "dalvik/2.1.0 (linux; u; android 15; 23127pn0cc build/bp1a.250505.005)",
};

const DIRECT_H2 = {
  "content-type": "application/json; charset=utf-8",
  "user-agent": "okhttp/3.12.1",
  "accept-encoding": "gzip",
};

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

function randomIp(): string {
  const arr = new Uint8Array(4);
  crypto.getRandomValues(arr);
  return `${((arr[0] ?? 1) % 254) + 1}.${arr[1] ?? 0}.${arr[2] ?? 0}.${arr[3] ?? 1}`;
}

function spoofHeaders(base: Record<string, string>): Record<string, string> {
  return {
    ...base,
    "x-forwarded-for": randomIp(),
    "x-real-ip": randomIp(),
    "client-ip": randomIp(),
    "x-client-ip": randomIp(),
    "x-originating-ip": randomIp(),
    "x-cluster-client-ip": randomIp(),
  };
}

function extractOobCode(raw: string): string | null {
  if (!raw) return null;
  let s = String(raw).replace(/&amp;/g, "&");
  try {
    s = decodeURIComponent(s);
  } catch {
    // ignore
  }
  try {
    const u = new URL(s);
    let c = u.searchParams.get("oobCode");
    if (!c) {
      const nested =
        u.searchParams.get("link") || u.searchParams.get("q") || u.searchParams.get("url");
      if (nested) {
        try {
          c = new URL(nested).searchParams.get("oobCode");
        } catch {
          // ignore
        }
      }
    }
    if (c) return c.replace(/[^a-zA-Z0-9_-]/g, "");
  } catch {
    // ignore
  }
  const m = s.match(/oobCode=([a-zA-Z0-9_-]+)/i);
  if (m && m[1]) return m[1];
  const t = raw.trim();
  if (/^[a-zA-Z0-9_-]{10,}$/.test(t) && !t.includes("://")) return t;
  return null;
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
  timeoutMs = 30000,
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

/* ---------------- PRIMARY: HANZPIW ---------------- */

async function registerHanzpiwSession(): Promise<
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

async function sendViaHanzpiw(email: string): Promise<ActionResult> {
  const session = await registerHanzpiwSession();
  if (!session.ok) return session.error;

  const result = await callApi(API_ENDPOINTS.sendLink, {
    method: "POST",
    headers: { Authorization: `Bearer ${session.idToken}` },
    body: JSON.stringify({ email, method: "email" }),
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
        pickString(result.payload, ["message", "msg"]) ?? "Gagal mengirim verifikasi AM Premium.",
    };
  }

  return {
    ok: true,
    message:
      pickString(result.payload, ["message", "msg"]) ??
      "Link berhasil dikirim. Sekarang buka inbox email kamu.",
    data: {
      email,
      requestId,
      idToken: session.idToken,
    },
  };
}

/* ---------------- FALLBACK: DIRECT FIREBASE + VERIFY PURCHASE ---------------- */

async function sendViaDirect(email: string): Promise<ActionResult> {
  await callApi(
    `${DIRECT_CFG.idt}/createAuthUri?key=${DIRECT_CFG.key}`,
    {
      method: "POST",
      headers: spoofHeaders(DIRECT_H1),
      body: JSON.stringify({ identifier: email, continueUri: "http://localhost" }),
    },
    15000,
  );

  const result = await callApi(
    `${DIRECT_CFG.idt}/getOobConfirmationCode?key=${DIRECT_CFG.key}`,
    {
      method: "POST",
      headers: spoofHeaders(DIRECT_H1),
      body: JSON.stringify({
        requestType: 6,
        email,
        androidInstallApp: true,
        canHandleCodeInApp: true,
        continueUrl: "https://alightcreative.com?ui_sid=0366624874&ui_sd=0",
        iosBundleId: "com.alightcreative.motion",
        androidPackageName: "com.alightcreative.motion",
        androidMinimumVersion: "585",
        clientType: "CLIENT_TYPE_ANDROID",
      }),
    },
    15000,
  );

  if (!result) {
    return { ok: false, code: "API_OFFLINE", message: errorMessageFor("API_OFFLINE") };
  }
  if (result.status >= 400 || result.payload["error"]) {
    return readableError(result.payload, result.status);
  }

  return {
    ok: true,
    message: "Link berhasil dikirim (jalur cadangan). Sekarang buka inbox email kamu.",
    data: {
      email,
      requestId: DIRECT_MARKER,
      idToken: DIRECT_MARKER,
    },
  };
}

async function verifyViaDirect(email: string, magicLink: string): Promise<ActionResult> {
  const oobCode = extractOobCode(magicLink);
  if (!oobCode) {
    return { ok: false, code: "INVALID_OOB_CODE", message: errorMessageFor("INVALID_OOB_CODE") };
  }

  const signRes = await callApi(
    `${DIRECT_CFG.idt}/emailLinkSignin?key=${DIRECT_CFG.key}`,
    {
      method: "POST",
      headers: spoofHeaders(DIRECT_H1),
      body: JSON.stringify({ email, oobCode, clientType: "CLIENT_TYPE_ANDROID" }),
    },
    15000,
  );

  if (!signRes) {
    return { ok: false, code: "API_OFFLINE", message: errorMessageFor("API_OFFLINE") };
  }
  if (signRes.status >= 400 || signRes.payload["error"]) {
    return readableError(signRes.payload, signRes.status);
  }

  const idToken =
    typeof signRes.payload["idToken"] === "string" ? signRes.payload["idToken"] : undefined;
  const uid =
    typeof signRes.payload["localId"] === "string" ? signRes.payload["localId"] : undefined;

  if (!idToken) {
    return { ok: false, code: "ACTIVATION_FAILED", message: errorMessageFor("ACTIVATION_FAILED") };
  }

  const orderId = `neo-${randomHex(6)}`;
  const vfyRes = await callApi(
    DIRECT_CFG.vfy,
    {
      method: "POST",
      headers: spoofHeaders({
        ...DIRECT_H2,
        authorization: `Bearer ${idToken}`,
        "firebase-instance-id-token": DIRECT_CFG.instanceIdToken,
      }),
      body: JSON.stringify({
        data: {
          productId: "am.full.sub.annual.19q4",
          token: DIRECT_CFG.playToken,
          skuType: "subs",
          orderId,
        },
      }),
    },
    20000,
  );

  if (!vfyRes) {
    return { ok: false, code: "API_OFFLINE", message: errorMessageFor("API_OFFLINE") };
  }
  if (vfyRes.status >= 400 || vfyRes.payload["error"]) {
    return readableError(vfyRes.payload, vfyRes.status);
  }

  const verifiedData = {
    email,
    uid,
    orderId,
    plan: PLAN_FALLBACK.name,
    duration: PLAN_FALLBACK.duration,
    validUntil: undefined,
    benefits: PLAN_FALLBACK.benefits,
  };

  try {
    const { recordActivationTestimonial } = await import("@/lib/testimonials.functions");
    recordActivationTestimonial(verifiedData);
  } catch {
    // non-blocking testimonial recording
  }

  return {
    ok: true,
    message: "Verifikasi berhasil (jalur cadangan).",
    data: verifiedData,
  };
}

/* ---------------- EXPORTED SERVER FUNCTIONS ---------------- */

export const getHealth = createServerFn({ method: "GET" }).handler(
  async (): Promise<HealthResult> => {
    const checkedAt = new Date().toISOString();
    const result = await callApi(API_ENDPOINTS.health, { method: "GET" }, 8000);
    return {
      online: Boolean(result && result.status < 500),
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

  const primary = await sendViaHanzpiw(data.email);
  if (primary.ok) return primary;

  const fallback = await sendViaDirect(data.email);
  if (fallback.ok) return fallback;

  return primary;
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

  if (data.requestId === DIRECT_MARKER || data.idToken === DIRECT_MARKER) {
    return verifyViaDirect(data.email, data.magicLink);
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

  if (!result || result.status >= 500) {
    return verifyViaDirect(data.email, data.magicLink);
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
