// zk-bridge: خدمة وسيطة تتصل فعلياً بأجهزة ZKTeco (بروتوكول ZK على IP/Port يحددهما المستخدم)
// وتعرض نتائجها للواجهة عبر HTTP. لا تحتوي أي عنوان جهاز ثابت.
import http from "node:http";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ZKLib = require("node-zklib");

const HOST = process.env.BRIDGE_HOST || "127.0.0.1";
const PORT = Number(process.env.BRIDGE_PORT || 4010);
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS ||
  "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173").split(",").map((s) => s.trim());
// افتراضياً لا يُسمح إلا بعناوين الشبكة الداخلية (حماية من استخدام الجسر كأداة فحص خارجية).
const ALLOW_ANY_IP = process.env.ALLOW_ANY_IP === "1";
const SOCKET_TIMEOUT_MS = Number(process.env.ZK_TIMEOUT_MS || 10000);

const IPV4_RE = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
function isPrivateIp(ip) {
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

// الجهاز يقبل اتصالاً واحداً في الوقت نفسه: نُسلسل كل العمليات.
let chain = Promise.resolve();
function serialize(task) {
  const run = chain.then(task, task);
  chain = run.catch(() => {});
  return run;
}

function pad(n) { return String(n).padStart(2, "0"); }
// وقت الجهاز كما هو (بدون تحويل منطقة زمنية).
function localIso(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function describeError(e) {
  const code = e?.err?.code || e?.code;
  const raw = e?.err?.message || e?.message || String(e?.err ?? e);
  if (code === "ETIMEDOUT" || /timeout|timed out/i.test(raw)) return "انتهت مهلة الاتصال: الجهاز لا يرد على هذا العنوان/المنفذ.";
  if (code === "ECONNREFUSED") return "رفض الجهاز الاتصال: تحقق من رقم Port.";
  if (code === "EHOSTUNREACH" || code === "ENETUNREACH") return "تعذّر الوصول إلى الجهاز: تحقق من IP ومن أن الجهاز على نفس الشبكة.";
  if (code === "ECONNRESET") return "انقطع الاتصال بالجهاز أثناء العملية.";
  return `خطأ من الجهاز: ${raw}`;
}

async function withDevice(ip, port, fn) {
  const zk = new ZKLib(ip, port, SOCKET_TIMEOUT_MS, 4000);
  await zk.createSocket();
  try {
    return await fn(zk);
  } finally {
    try { await zk.disconnect(); } catch { /* ignore */ }
  }
}

async function readIdentity(zk) {
  const out = {};
  try { out.deviceName = String(await zk.getDeviceName()).replace(/\0/g, "").trim() || undefined; } catch { /* غير مدعوم */ }
  try { out.serialNumber = String(await zk.getSerialNumber()).replace(/\0/g, "").trim() || undefined; } catch { /* غير مدعوم */ }
  return out;
}

function parseTarget(body) {
  const ip = String(body?.ip ?? "").trim();
  const port = Number(body?.port);
  if (!IPV4_RE.test(ip)) throw Object.assign(new Error("عنوان IP غير صالح."), { status: 400 });
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Object.assign(new Error("رقم Port غير صالح."), { status: 400 });
  if (!ALLOW_ANY_IP && !isPrivateIp(ip)) {
    throw Object.assign(new Error("مسموح فقط بعناوين الشبكة الداخلية (10.x / 172.16-31.x / 192.168.x)."), { status: 400 });
  }
  return { ip, port };
}

async function handleTest(body) {
  const { ip, port } = parseTarget(body);
  return serialize(() => withDevice(ip, port, async (zk) => {
    await zk.getInfo(); // يتأكد أن الجهاز يرد فعلاً على بروتوكول ZK
    return { ok: true, ...(await readIdentity(zk)) };
  }));
}

async function handleLogs(body) {
  const { ip, port } = parseTarget(body);
  const from = String(body?.from ?? "");
  const to = String(body?.to ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
    throw Object.assign(new Error("الفترة الزمنية غير صحيحة."), { status: 400 });
  }
  return serialize(() => withDevice(ip, port, async (zk) => {
    const identity = await readIdentity(zk);
    const res = await zk.getAttendances();
    const data = Array.isArray(res?.data) ? res.data : [];
    const records = [];
    for (const r of data) {
      const t = r.recordTime instanceof Date ? r.recordTime : new Date(r.recordTime);
      if (Number.isNaN(t.getTime())) continue;
      const iso = localIso(t);
      const day = iso.slice(0, 10);
      if (day < from || day > to) continue;
      // node-zklib لا يفك تشفير نوع الحركة (حضور/انصراف) ولا يوفر معرّف سجل ثابتاً:
      // لا نخمّن، ونترك punchType فارغاً.
      records.push({ zkCode: String(r.deviceUserId), recordTime: iso });
    }
    return { ok: true, records, ...identity };
  }));
}

function cors(req, res) {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Allow-Private-Network", "true");
    return true;
  }
  return !origin; // طلبات بدون Origin (curl) مسموحة؛ أي Origin غير مدرج مرفوض
}

function send(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  if (!cors(req, res)) return send(res, 403, { ok: false, error: "Origin غير مسموح. أضفه إلى ALLOWED_ORIGINS." });
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  if (req.method !== "POST" || !["/api/zk/test", "/api/zk/logs"].includes(req.url)) {
    return send(res, 404, { ok: false, error: "غير موجود." });
  }
  let raw = "";
  for await (const chunk of req) { raw += chunk; if (raw.length > 10_000) return send(res, 413, { ok: false, error: "الطلب كبير." }); }
  try {
    const body = raw ? JSON.parse(raw) : {};
    const result = req.url === "/api/zk/test" ? await handleTest(body) : await handleLogs(body);
    send(res, 200, result);
  } catch (e) {
    if (e?.status) return send(res, e.status, { ok: false, error: e.message });
    send(res, 502, { ok: false, error: describeError(e) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`zk-bridge listening on http://${HOST}:${PORT}`);
  console.log(`Allowed origins: ${ALLOWED_ORIGINS.join(", ")}`);
});
