import type { ZkConnectionParams, ZkPullResult, ZkRawRecord, ZkTestResult } from "../types";

/**
 * عميل جسر أجهزة ZKTeco.
 *
 * المتصفح لا يستطيع فتح اتصال TCP/UDP مباشر بالجهاز (بروتوكول ZK على المنفذ 4370)،
 * لذلك يتم الاتصال عبر خدمة وسيطة (zk-bridge في جذر المشروع) تستقبل IP/Port من
 * المستخدم وتتصل بالجهاز فعلياً. لا توجد أي قيم ثابتة للجهاز هنا.
 */
const BRIDGE_URL: string =
  (import.meta.env.VITE_ZK_BRIDGE_URL as string | undefined)?.replace(/\/+$/, "") ||
  "http://localhost:4010";

const TEST_TIMEOUT_MS = 12_000;
const PULL_TIMEOUT_MS = 120_000;

export class ZkError extends Error {}

const IPV4_RE = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;

/** تحقق من صحة IP/Port قبل أي اتصال. يعيد رسالة خطأ أو null. */
export function validateConnection(ip: string, portText: string): string | null {
  if (!ip.trim()) return "أدخل عنوان IP الخاص بجهاز البصمة.";
  if (!IPV4_RE.test(ip.trim())) return "عنوان IP غير صالح (مثال: 192.168.31.193).";
  if (!/^\d+$/.test(portText.trim())) return "رقم Port يجب أن يكون رقماً.";
  const port = Number(portText);
  if (port < 1 || port > 65535) return "رقم Port يجب أن يكون بين 1 و 65535.";
  return null;
}

interface BridgeError { ok: false; error?: string }

async function call<T>(path: string, body: unknown, timeoutMs: number): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${BRIDGE_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") {
      throw new ZkError("انتهت مهلة الاتصال دون رد من الجهاز أو من خدمة الجسر.");
    }
    throw new ZkError(
      `تعذّر الوصول إلى خدمة الجسر (zk-bridge) على ${BRIDGE_URL}. تأكد من تشغيلها على هذا الجهاز.`,
    );
  } finally {
    clearTimeout(timer);
  }

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new ZkError("رد غير مفهوم من خدمة الجسر.");
  }
  const d = data as (T & { ok?: boolean }) | BridgeError;
  if (!res.ok || d.ok === false) {
    throw new ZkError((d as BridgeError).error || `فشل الطلب (${res.status}).`);
  }
  return data as T;
}

export async function testConnection(p: ZkConnectionParams): Promise<ZkTestResult> {
  try {
    const r = await call<{ ok: true; deviceName?: string; serialNumber?: string }>(
      "/api/zk/test", { ip: p.ip, port: p.port }, TEST_TIMEOUT_MS,
    );
    return { ok: true, message: "تم الاتصال بالجهاز بنجاح.", deviceName: r.deviceName, serialNumber: r.serialNumber };
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
}

/** يسحب الحركات الفعلية من الجهاز ضمن الفترة (تواريخ yyyy-mm-dd). يرمي ZkError عند الفشل. */
export async function pullAttendance(
  p: ZkConnectionParams, from: string, to: string,
): Promise<ZkPullResult> {
  const r = await call<{ ok: true; records: ZkRawRecord[]; deviceName?: string; serialNumber?: string }>(
    "/api/zk/logs", { ip: p.ip, port: p.port, from, to }, PULL_TIMEOUT_MS,
  );
  return { records: r.records ?? [], deviceName: r.deviceName, serialNumber: r.serialNumber };
}
