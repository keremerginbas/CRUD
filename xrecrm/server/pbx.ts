// Santral entegrasyonu: tıkla-ara, gelen aramada müşteri kartı (screen-pop)
// ve santral arama kayıtlarının (CDR) CRM'e işlenmesi.
//
// Sürücüler:
//  - asterisk: Asterisk / FreePBX / Issabel AMI (TCP 5038). Originate ile arama
//    başlatır; DialBegin olaylarıyla çalan dahiliye kart açar; Cdr olaylarını kaydeder.
//  - http: URL tabanlı santraller. Tıkla-ara için URL şablonu çağrılır; çalma/CDR
//    bilgisi Webhook merkezindeki call.ringing / call.log ile gelir.
//  - netsantral: Netgsm Netsantral bulut santrali (bkz. netsantral.ts). Tıkla-ara
//    Netgsm API'siyle yapılır; olaylar /api/webhooks/netsantral adresine gelir.
import crypto from "node:crypto";
import net from "node:net";
import type { Express, Request, Response } from "express";
import type { Store } from "./db.js";
import type { AuthContext, Lead } from "./types.js";
import { canAccess, ownsLead, rawStoreOf } from "./access.js";
import { fetchWithTimeout, normalizePhone } from "./security.js";
import { lines } from "../shared/lines.js";
import { decryptValue, encryptValue, ensureGeneratedSecret } from "./integration-settings.js";
import { forwardedOrigin } from "./auth.js";
import {
  NETSANTRAL_PORTAL_PATH,
  NETSANTRAL_PROVIDER,
  netsantralConfigured,
  netsantralEventsActive,
  netsantralMissing,
  netsantralOriginate,
  netsantralWebhookUrl,
} from "./netsantral.js";
import type { WebphoneConfig, WebphoneIceServer } from "../shared/webphone.js";

const EXT_KIND = "pbx-extension";
const env = (k: string) => process.env[k]?.trim() || "";

export function pbxDriver(): "asterisk" | "http" | "netsantral" | "" {
  const d = env("PBX_DRIVER").toLowerCase();
  if (d === "asterisk" || d === "ami") return "asterisk";
  if (d === "http") return "http";
  if (d === "netsantral" || d === "netgsm") return "netsantral";
  if (env("AMI_HOST") && env("AMI_USERNAME")) return "asterisk";
  if (env("PBX_CLICK_TO_CALL_URL")) return "http";
  if (netsantralConfigured()) return "netsantral";
  return "";
}

// ---------------------------------------------------------------------------
// AMI istemcisi
// ---------------------------------------------------------------------------

export type AmiMessage = Record<string, string>;

export function parseAmiBlock(block: string): AmiMessage {
  const message: AmiMessage = {};
  for (const line of block.split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i > 0) message[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return message;
}

function amiAction(fields: Record<string, string>): string {
  return (
    Object.entries(fields)
      .map(([k, v]) => `${k}: ${String(v).replace(/[\r\n]/g, " ")}`)
      .join("\r\n") + "\r\n\r\n"
  );
}

export class AmiClient {
  private socket: net.Socket | null = null;
  private buffer = "";
  private pending = new Map<string, (m: AmiMessage) => void>();
  onEvent: (m: AmiMessage) => void = () => {};
  onClose: () => void = () => {};

  constructor(
    private opts: { host: string; port: number; username: string; secret: string; events: boolean },
  ) {}

  connect(timeoutMs = 8000): Promise<void> {
    return new Promise((resolve, reject) => {
      const socket = net.connect({ host: this.opts.host, port: this.opts.port });
      this.socket = socket;
      const timer = setTimeout(() => {
        socket.destroy();
        reject(new Error("Santral (AMI) bağlantısı zaman aşımına uğradı."));
      }, timeoutMs);
      socket.setEncoding("utf8");
      socket.on("data", (chunk: string) => this.receive(chunk));
      socket.on("error", (error) => {
        clearTimeout(timer);
        reject(new Error(`Santral (AMI) bağlantı hatası: ${error.message}`));
      });
      socket.on("close", () => this.onClose());
      socket.once("connect", async () => {
        try {
          const login = await this.send({
            Action: "Login",
            Username: this.opts.username,
            Secret: this.opts.secret,
            Events: this.opts.events ? "on" : "off",
          });
          clearTimeout(timer);
          if (login.Response !== "Success")
            return reject(new Error(`AMI girişi reddedildi: ${login.Message || "yetki hatası"}`));
          resolve();
        } catch (error) {
          clearTimeout(timer);
          reject(error);
        }
      });
    });
  }

  private receive(chunk: string) {
    this.buffer += chunk;
    // İlk satır "Asterisk Call Manager/x.y" karşılamasıdır.
    this.buffer = this.buffer.replace(/^Asterisk Call Manager\/[^\r\n]*\r?\n/, "");
    const blocks = this.buffer.split(/\r?\n\r?\n/);
    this.buffer = blocks.pop() || "";
    for (const block of blocks) {
      if (!block.trim()) continue;
      const message = parseAmiBlock(block);
      const waiter = message.ActionID ? this.pending.get(message.ActionID) : undefined;
      if (waiter && message.Response) {
        this.pending.delete(message.ActionID);
        waiter(message);
      } else if (message.Event) this.onEvent(message);
    }
  }

  send(fields: Record<string, string>, timeoutMs = 10000): Promise<AmiMessage> {
    const socket = this.socket;
    if (!socket) return Promise.reject(new Error("AMI bağlı değil."));
    const ActionID = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(ActionID);
        reject(new Error("Santral yanıt vermedi."));
      }, timeoutMs);
      this.pending.set(ActionID, (m) => {
        clearTimeout(timer);
        resolve(m);
      });
      socket.write(amiAction({ ...fields, ActionID }));
    });
  }

  close() {
    try {
      this.socket?.write(amiAction({ Action: "Logoff" }));
    } catch {
      /* zaten kapalı */
    }
    this.socket?.destroy();
    this.socket = null;
  }
}

function amiOptions(events: boolean) {
  return {
    host: env("AMI_HOST"),
    port: Number(env("AMI_PORT") || 5038),
    username: env("AMI_USERNAME"),
    secret: env("AMI_SECRET"),
    events,
  };
}

async function withAmi<T>(fn: (client: AmiClient) => Promise<T>): Promise<T> {
  const options = amiOptions(false);
  if (!options.host || !options.username || !options.secret)
    throw Object.assign(new Error("AMI sunucu, kullanıcı ve şifresi girilmeli."), { statusCode: 503 });
  const client = new AmiClient(options);
  await client.connect();
  try {
    return await fn(client);
  } finally {
    client.close();
  }
}

/** Arama numarasını santralin beklediği yerel biçime çevirir (905xx → 05xx). */
export function dialNumber(phone: string): string {
  const digits = normalizePhone(phone);
  const prefix = env("PBX_DIAL_PREFIX");
  const local = digits.startsWith("90") && digits.length === 12 ? `0${digits.slice(2)}` : digits;
  return `${prefix}${local}`;
}

export async function originateCall(input: {
  ext: string;
  phone: string;
  lineId?: string;
  leadId?: string;
  callId: string;
}): Promise<{ driver: string; message: string; providerCallId?: string }> {
  const driver = pbxDriver();
  const number = dialNumber(input.phone);
  if (!number) throw Object.assign(new Error("Geçerli müşteri telefonu yok."), { statusCode: 400 });
  const line = lines.find((l) => l.id === input.lineId);
  if (driver === "asterisk") {
    const channel = (env("AMI_CHANNEL_TEMPLATE") || "PJSIP/{ext}").replace("{ext}", input.ext);
    const response = await withAmi((ami) =>
      ami.send(
        {
          Action: "Originate",
          Channel: channel,
          Context: env("AMI_ORIGINATE_CONTEXT") || "from-internal",
          Exten: number,
          Priority: "1",
          CallerID: `XRE CRM <${number}>`,
          Timeout: "30000",
          Async: "true",
          Variable: `XRE_CALL_ID=${input.callId},XRE_LEAD_ID=${input.leadId || ""}${line ? `,XRE_LINE=${normalizePhone(line.phone)}` : ""}`,
        },
        15000,
      ),
    );
    if (response.Response !== "Success")
      throw Object.assign(new Error(`Santral aramayı başlatmadı: ${response.Message || "bilinmeyen hata"}`), { statusCode: 502 });
    return { driver, message: response.Message || "Originate kabul edildi" };
  }
  if (driver === "http") {
    const template = env("PBX_CLICK_TO_CALL_URL");
    const url = template
      .replace("{ext}", encodeURIComponent(input.ext))
      .replace("{number}", encodeURIComponent(number))
      .replace("{line}", encodeURIComponent(line ? normalizePhone(line.phone) : ""))
      .replace("{callId}", encodeURIComponent(input.callId));
    const token = env("PBX_CLICK_TO_CALL_TOKEN");
    const response = await fetchWithTimeout(url, {
      method: "GET",
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
    const text = (await response.text()).slice(0, 300);
    if (!response.ok)
      throw Object.assign(new Error(`Santral HTTP ${response.status}: ${text}`), { statusCode: 502 });
    return { driver, message: text || `HTTP ${response.status}` };
  }
  if (driver === "netsantral") {
    const result = await netsantralOriginate({ ext: input.ext, number, callId: input.callId });
    return { driver, message: result.message, providerCallId: result.providerCallId || undefined };
  }
  throw Object.assign(new Error("Santral sürücüsü yapılandırılmamış. Entegrasyonlar → Santral ayarlarını girin."), { statusCode: 503 });
}

// ---------------------------------------------------------------------------
// Canlı arama bildirimleri (Server-Sent Events)
// ---------------------------------------------------------------------------

interface StreamClient {
  res: Response;
  owner: string;
  openId: string;
  ext: string;
  canCalls: boolean;
  names: string[];
  modules: Set<string>;
}
const clients = new Set<StreamClient>();

export interface LiveNotice {
  id: string;
  kind: "message" | "missed-call" | "task";
  title: string;
  body: string;
  leadId?: string | null;
  at: string;
}

/** Canlı bildirim gönderir: modül yetkisi olanlara, isim verilirse yalnız o kişiye. */
export function pushNotice(notice: LiveNotice, filter: { module: string; assigneeName?: string; owner?: string }): number {
  let delivered = 0;
  const assignee = filter.assigneeName?.trim().toLocaleLowerCase("tr-TR");
  for (const client of clients) {
    // Bildirim yalnız kaydın ait olduğu çalışma alanının oturumlarına gider.
    if (filter.owner && client.owner !== filter.owner) continue;
    if (!client.modules.has(filter.module)) continue;
    if (assignee && !client.names.includes(assignee)) continue;
    client.res.write(`event: notice\ndata: ${JSON.stringify(notice)}\n\n`);
    delivered += 1;
  }
  return delivered;
}

export interface RingingEvent {
  id: string;
  phone: string;
  ext?: string;
  lineId?: string;
  direction: "inbound" | "outbound";
  lead: Record<string, unknown> | null;
  at: string;
}

export function pushRinging(event: RingingEvent): number {
  let delivered = 0;
  const targeted = [...clients].filter((c) => c.canCalls && event.ext && c.ext === event.ext);
  // Dahili bilinmiyorsa (ör. genel gelen hat) arama yetkisi olan herkese gösterilir.
  const audience = targeted.length ? targeted : event.ext ? [] : [...clients].filter((c) => c.canCalls);
  for (const client of audience) {
    client.res.write(`event: ringing\ndata: ${JSON.stringify(event)}\n\n`);
    delivered += 1;
  }
  return delivered;
}

async function leadByPhone(store: Store, owner: string, phone: string): Promise<Lead | null> {
  const target = normalizePhone(phone);
  if (!target) return null;
  return (
    (await rawStoreOf(store).list<Lead>("lead", owner))
      .map((r) => r.payload)
      .find((l) => normalizePhone(l.phone) === target) || null
  );
}

export async function announceRinging(
  store: Store,
  owner: string,
  input: { phone: string; ext?: string; lineId?: string; direction?: "inbound" | "outbound"; id?: string },
): Promise<{ delivered: number; leadId: string | null }> {
  const lead = await leadByPhone(store, owner, input.phone);
  const event: RingingEvent = {
    id: input.id || crypto.randomUUID(),
    phone: normalizePhone(input.phone),
    ext: input.ext || undefined,
    lineId: input.lineId,
    direction: input.direction || "inbound",
    lead: lead
      ? { id: lead.id, name: lead.name, phone: lead.phone, stage: lead.stage, owner: lead.owner, company: lead.company, pipelineId: lead.pipelineId || "sales" }
      : null,
    at: new Date().toISOString(),
  };
  return { delivered: pushRinging(event), leadId: lead?.id || null };
}

// ---------------------------------------------------------------------------
// AMI dinleyici (gelen arama + CDR)
// ---------------------------------------------------------------------------

export type CallLogger = (store: Store, owner: string, input: Record<string, unknown>) => Promise<unknown>;

export function extensionFromChannel(channel: string): string {
  return channel.match(/^(?:PJSIP|SIP|IAX2|DAHDI|Local)\/(\d{2,6})(?:[-@]|$)/i)?.[1] || "";
}

export function cdrToCallLog(event: AmiMessage): Record<string, unknown> | null {
  const src = event.Source || event.CallerID?.match(/<([^>]+)>/)?.[1] || "";
  const dst = event.Destination || "";
  const srcExt = extensionFromChannel(event.Channel || "") || (/^\d{2,6}$/.test(src) ? src : "");
  const dstExt = extensionFromChannel(event.DestinationChannel || "") || (/^\d{2,6}$/.test(dst) ? dst : "");
  // Dahiliden dahiliye aramalar CRM'e yazılmaz.
  if (srcExt && dstExt) return null;
  const outbound = Boolean(srcExt);
  const phone = outbound ? dst : src;
  if (!normalizePhone(phone) || normalizePhone(phone).length < 10) return null;
  const disposition = (event.Disposition || "").toUpperCase();
  return {
    phone,
    direction: outbound ? "outbound" : "inbound",
    status: disposition === "ANSWERED" ? "answered" : "no-answer",
    durationSeconds: Number(event.BillableSeconds || 0),
    startedAt: event.StartTime ? `${event.StartTime.replace(" ", "T")}+03:00` : undefined,
    endedAt: event.EndTime ? `${event.EndTime.replace(" ", "T")}+03:00` : undefined,
    agent: outbound ? srcExt : dstExt || undefined,
    callId: event.UniqueID,
    line: outbound ? undefined : dst,
    provider: "asterisk",
    createLead: !outbound,
  };
}

let supervisor: NodeJS.Timeout | null = null;
let listener: { client: AmiClient; key: string } | null = null;

export function startPbxSupervisor(store: Store, logCall: CallLogger, intervalMs = 15000) {
  if (supervisor) return;
  let backoffUntil = 0;
  const tick = async () => {
    const key = pbxDriver() === "asterisk" ? JSON.stringify(amiOptions(true)) : "";
    if (listener && listener.key !== key) {
      listener.client.close();
      listener = null;
    }
    if (!key || listener || Date.now() < backoffUntil) return;
    const owner = await rawStoreOf(store).resolveOwner().catch(() => undefined);
    if (!owner) return;
    const client = new AmiClient(amiOptions(true));
    const ringing = new Map<string, number>();
    client.onEvent = (event) => {
      if (event.Event === "DialBegin") {
        const ext = extensionFromChannel(event.DestChannel || "");
        const caller = event.CallerIDNum || "";
        if (ext && normalizePhone(caller).length >= 10) {
          const id = event.DestUniqueid || event.Uniqueid || crypto.randomUUID();
          if (ringing.has(id)) return;
          ringing.set(id, Date.now());
          for (const [k, t] of ringing) if (Date.now() - t > 120_000) ringing.delete(k);
          void announceRinging(store, owner, { phone: caller, ext, id, direction: "inbound" }).catch(() => undefined);
        }
      } else if (event.Event === "Cdr") {
        const input = cdrToCallLog(event);
        if (input) void logCall(store, owner, input).catch((e) => console.warn("CDR kaydedilemedi:", e?.message || e));
      }
    };
    client.onClose = () => {
      if (listener?.client === client) listener = null;
    };
    try {
      await client.connect();
      listener = { client, key };
      console.log("Santral (AMI) olay dinleyicisi bağlandı.");
    } catch (error) {
      backoffUntil = Date.now() + 60_000;
      console.warn("Santral (AMI) dinleyicisi bağlanamadı:", error instanceof Error ? error.message : error);
    }
  };
  void tick();
  supervisor = setInterval(() => void tick(), intervalMs);
  supervisor.unref?.();
}

/** Dinleyiciyi ve denetçiyi durdurur (testler ve kapanış için). */
export function stopPbxSupervisor() {
  if (supervisor) clearInterval(supervisor);
  supervisor = null;
  listener?.client.close();
  listener = null;
}

/**
 * Görüşmeleri sunucu kendisi kaydediyor mu? (Asterisk dinleyicisi bağlıyken ya da
 * Netsantral bildirimleri gelirken.) Öyleyse tarayıcı telefonu aynı görüşmeyi
 * ikinci kez yazmaz.
 */
export function pbxServerLogsCalls() {
  return pbxListenerConnected() || (pbxDriver() === "netsantral" && netsantralEventsActive());
}

export function pbxListenerConnected() {
  return Boolean(listener);
}

// ---------------------------------------------------------------------------
// Tarayıcı telefonu (webphone): SIP.js için WSS, SIP ve ICE bilgileri
// ---------------------------------------------------------------------------

interface ExtensionRecord {
  ext: string;
  openId?: string;
  updatedAt?: string;
  /** Santraldeki SIP kullanıcı adı dahiliden farklıysa (ör. Netgsm 850xxxxxxx-101). */
  sipUser?: string;
  sipPasswordEnc?: string;
  /** Hesabın görünen adları; müşteri sorumlusu adından dahiliye ulaşmak için. */
  names?: string[];
}

const foldName = (value: unknown) => String(value ?? "").trim().toLocaleLowerCase("tr-TR");

/**
 * Müşterinin CRM'deki sorumlusunun dahilisini bulur. Sorumlu alanı ad, çalışan
 * kimliği veya hesap kimliği olabilir; pasif çalışanlara yönlendirilmez.
 */
export async function extensionForOwner(store: Store, owner: string, leadOwner: unknown): Promise<string> {
  const target = foldName(leadOwner);
  if (!target) return "";
  const raw = rawStoreOf(store);
  const records = (await raw.list<ExtensionRecord>(EXT_KIND, owner)).filter((r) => r.payload?.ext);
  if (!records.length) return "";
  const employees = (await raw.list<{ id: string; name: string; openId: string; active?: boolean }>("employee", owner)).map((r) => r.payload);
  const inactive = new Set(employees.filter((e) => e.active === false).map((e) => e.openId));
  const openIds = new Set<string>();
  for (const e of employees)
    if (e.openId && [e.openId, e.id, e.name].some((v) => foldName(v) === target)) openIds.add(e.openId);
  const match = records.find((r) => {
    const openId = r.payload.openId || r.id;
    if (inactive.has(openId)) return false;
    return openIds.has(openId) || foldName(openId) === target || (r.payload.names || []).some((n) => foldName(n) === target);
  });
  return match?.payload.ext || "";
}

const splitList = (value: string) => value.split(/[\s,]+/).map((v) => v.trim()).filter(Boolean);

export function webphoneServer(): { wssUrl: string; domain: string } | null {
  const wssUrl = env("WEBPHONE_WSS_URL");
  let host = "";
  try {
    const url = new URL(wssUrl);
    if (url.protocol !== "wss:" && url.protocol !== "ws:") return null;
    host = url.hostname;
  } catch {
    return null;
  }
  return { wssUrl, domain: env("WEBPHONE_SIP_DOMAIN") || host };
}

/**
 * STUN/TURN listesi. TURN için coturn "use-auth-secret" kipinde süreli (varsayılan
 * 1 saat) kimlik üretilir; kalıcı TURN şifresi tarayıcıya gönderilmez. Paylaşılan
 * sır yoksa sabit kullanıcı adı/şifre kullanılır.
 */
export function webphoneIceServers(userId: string, nowMs = Date.now()): WebphoneIceServer[] {
  const servers: WebphoneIceServer[] = [];
  const stunRaw = env("WEBPHONE_STUN_URLS");
  const stun = stunRaw.toLowerCase() === "none" ? [] : splitList(stunRaw || "stun:stun.l.google.com:19302");
  if (stun.length) servers.push({ urls: stun });
  const turn = splitList(env("WEBPHONE_TURN_URLS"));
  if (turn.length) {
    const secret = env("WEBPHONE_TURN_SECRET");
    if (secret) {
      const ttl = Math.min(86_400, Math.max(300, Number(env("WEBPHONE_TURN_TTL")) || 3600));
      const username = `${Math.floor(nowMs / 1000) + ttl}:${userId.replace(/[^\w.-]/g, "").slice(0, 60) || "crm"}`;
      servers.push({ urls: turn, username, credential: crypto.createHmac("sha1", secret).update(username).digest("base64") });
    } else if (env("WEBPHONE_TURN_USERNAME") && env("WEBPHONE_TURN_PASSWORD")) {
      servers.push({ urls: turn, username: env("WEBPHONE_TURN_USERNAME"), credential: env("WEBPHONE_TURN_PASSWORD") });
    }
  }
  return servers;
}

function sipPasswordOf(record: ExtensionRecord | undefined): string {
  if (!record?.sipPasswordEnc) return "";
  try {
    return decryptValue(record.sipPasswordEnc);
  } catch {
    return "";
  }
}

/**
 * Müşteri sorumlusunun adını ve e-postasını çözer. Ayrı bir santral uygulaması
 * (kendi kullanıcı listesiyle) sorumluyu bu e-postayla eşleştirir.
 */
export async function resolveLeadOwner(store: Store, owner: string, leadOwner: unknown): Promise<{ name: string; email: string } | null> {
  const target = foldName(leadOwner);
  if (!target) return null;
  const raw = rawStoreOf(store);
  const employees = (await raw.list<{ id: string; name: string; email: string; openId: string; active?: boolean }>("employee", owner)).map((r) => r.payload);
  const employee = employees.find((e) => [e.openId, e.id, e.name, e.email].some((v) => foldName(v) === target));
  if (employee) return employee.active === false ? null : { name: employee.name, email: employee.email || "" };
  const accounts = (await raw.list<{ openId: string; name: string; email: string; active?: boolean }>("local-account", owner)).map((r) => r.payload);
  const account = accounts.find((a) => [a.openId, a.name, a.email].some((v) => foldName(v) === target));
  if (account) return account.active === false ? null : { name: account.name, email: account.email || "" };
  return null;
}

// ---------------------------------------------------------------------------
// HTTP rotaları (requireAuth sonrasında)
// ---------------------------------------------------------------------------

export function registerPbxRoutes(app: Express, store: Store) {
  const raw = rawStoreOf(store);
  const authOf = (req: Request) => (req as Request & { auth: AuthContext }).auth;
  const recordOf = async (auth: AuthContext) =>
    (await raw.get<ExtensionRecord>(EXT_KIND, auth.user.openId, auth.ownerOpenId))?.payload;
  const extensionOf = async (auth: AuthContext) => (await recordOf(auth))?.ext || "";

  const namesOf = (auth: AuthContext) =>
    [...new Set([auth.displayName, auth.user.name].filter(Boolean).map((n) => String(n).trim().slice(0, 120)))];

  app.get("/api/pbx/me", async (req, res) => {
    const auth = authOf(req);
    let record = await recordOf(auth);
    // Adı sonradan değişen hesabın yönlendirme eşleşmesi güncel kalsın.
    const names = namesOf(auth);
    if (record?.ext && JSON.stringify(record.names || []) !== JSON.stringify(names)) {
      record = { ...record, names };
      await raw.put(EXT_KIND, auth.user.openId, record, auth.ownerOpenId);
    }
    res.json({
      driver: pbxDriver(),
      extension: record?.ext || "",
      listener: pbxListenerConnected(),
      webphone: {
        configured: Boolean(webphoneServer()),
        sipUser: record?.sipUser || "",
        hasPassword: Boolean(record?.sipPasswordEnc),
      },
    });
  });

  // Netsantral kurulum bilgisi: eksik alanlar ve Netsantral paneline yapıştırılacak
  // bildirim adresi. API şifresi tarayıcıya hiçbir zaman gönderilmez.
  const netsantralInfo = async (req: Request) => {
    const auth = authOf(req);
    const secret = await ensureGeneratedSecret(store, auth.ownerOpenId, "NETSANTRAL_WEBHOOK_SECRET");
    const origin = (env("PUBLIC_ORIGIN") || forwardedOrigin(req)).replace(/\/$/, "");
    return {
      active: pbxDriver() === "netsantral",
      missing: [...netsantralMissing(), ...(secret.length < 16 ? ["Bildirim adresi anahtarı (en az 16 karakter; silip boş bırakın)"] : [])],
      webhookUrl: origin && secret.length >= 16 ? netsantralWebhookUrl(origin, secret) : "",
      portalPath: NETSANTRAL_PORTAL_PATH,
    };
  };

  app.get("/api/pbx/netsantral", async (req, res) => {
    if (!authOf(req).isOwner) return res.status(403).json({ error: "OWNER_REQUIRED", message: "Bu bilgiyi yalnız çalışma alanı sahibi görebilir." });
    res.setHeader("cache-control", "no-store");
    try {
      res.json(await netsantralInfo(req));
    } catch (error) {
      const status = Number((error as any)?.statusCode) || 500;
      res.status(status).json({ error: "NETSANTRAL_INFO_FAILED", message: status === 500 ? "Netsantral bilgisi okunamadı." : (error as Error).message });
    }
  });

  app.put("/api/pbx/me", async (req, res) => {
    const auth = authOf(req);
    const current = await recordOf(auth);
    const body = req.body || {};
    const ext = body.extension === undefined ? current?.ext || "" : String(body.extension || "").trim();
    if (ext && !/^\d{2,6}$/.test(ext))
      return res.status(400).json({ error: "INVALID_EXTENSION", message: "Dahili 2-6 haneli sayı olmalı." });
    const sipUser = body.sipUser === undefined ? current?.sipUser || "" : String(body.sipUser || "").trim();
    if (sipUser && !/^[\w.+-]{1,64}$/.test(sipUser))
      return res.status(400).json({ error: "INVALID_SIP_USER", message: "SIP kullanıcı adı yalnız harf, rakam ve . _ + - içerebilir." });
    let sipPasswordEnc = current?.sipPasswordEnc;
    if (body.sipPassword !== undefined) {
      const password = String(body.sipPassword || "");
      if (password.length > 128 || /[\r\n]/.test(password))
        return res.status(400).json({ error: "INVALID_SIP_PASSWORD", message: "SIP şifresi en fazla 128 karakter olabilir." });
      sipPasswordEnc = password ? encryptValue(password) : undefined;
    }
    await raw.put(
      EXT_KIND,
      auth.user.openId,
      { ext, sipUser: sipUser || undefined, sipPasswordEnc, names: namesOf(auth), openId: auth.user.openId, updatedAt: new Date().toISOString() },
      auth.ownerOpenId,
    );
    res.json({ extension: ext, webphone: { configured: Boolean(webphoneServer()), sipUser, hasPassword: Boolean(sipPasswordEnc) } });
  });

  // Tarayıcı telefonunun bağlanma bilgileri. SIP şifresi yalnız sahibine döner.
  app.get("/api/pbx/webphone", async (req, res) => {
    const auth = authOf(req);
    res.setHeader("cache-control", "no-store");
    const server = webphoneServer();
    if (!server) return res.json({ enabled: false, reason: "not-configured" } satisfies WebphoneConfig);
    const record = await recordOf(auth);
    const authUser = record?.sipUser || record?.ext || "";
    const password = sipPasswordOf(record);
    if (!authUser || !password) return res.json({ enabled: false, reason: "no-credentials" } satisfies WebphoneConfig);
    res.json({
      enabled: true,
      wssUrl: server.wssUrl,
      domain: server.domain,
      extension: record?.ext || "",
      authUser,
      password,
      displayName: (auth.displayName || auth.user.name || "").slice(0, 60),
      dialPrefix: env("PBX_DIAL_PREFIX"),
      iceServers: webphoneIceServers(auth.user.openId),
      serverLogsCalls: pbxServerLogsCalls(),
    } satisfies WebphoneConfig);
  });

  // Tarayıcıdan yapılan/karşılanan görüşmenin kaydı. Asterisk dinleyicisi bağlıyken
  // ya da Netsantral bildirimleri gelirken görüşme zaten yazıldığından çift kayıt
  // olmaması için atlanır.
  app.post("/api/pbx/webphone/log", async (req, res) => {
    const auth = authOf(req);
    if (pbxServerLogsCalls()) return res.json({ ok: true, skipped: true });
    const body = req.body || {};
    const phone = normalizePhone(body.phone);
    if (phone.length < 10) return res.json({ ok: true, skipped: true });
    const sessionId = String(body.sessionId || "").replace(/[^\w.:-]/g, "").slice(0, 80);
    if (!sessionId) return res.status(400).json({ error: "INVALID_SESSION", message: "Görüşme kimliği gerekli." });
    const leadId = String(body.leadId || "");
    let lead = leadId ? (await store.get<Lead>("lead", leadId, auth.ownerOpenId))?.payload || null : null;
    if (lead && normalizePhone(lead.phone) !== phone) lead = null;
    if (!lead) lead = await leadByPhone(store, auth.ownerOpenId, phone);
    if (lead && !auth.isOwner && auth.permissions?.calls.scope === "own" && !(await ownsLead(raw, auth, lead.id))) lead = null;
    const iso = (value: unknown, fallback: string) => {
      const time = Date.parse(String(value || ""));
      return Number.isFinite(time) ? new Date(time).toISOString() : fallback;
    };
    const stamp = new Date().toISOString();
    const id = `pbx-web-${auth.user.openId.replace(/[^\w-]/g, "").slice(0, 40)}-${sessionId}`;
    const existing = (await store.get<any>("call", id, auth.ownerOpenId))?.payload;
    const duration = Math.min(86_400, Math.max(0, Math.round(Number(body.durationSeconds) || 0)));
    await store.put(
      "call",
      id,
      {
        ...(existing || {}),
        id,
        leadId: lead?.id || null,
        lineId: null,
        provider: "webphone",
        direction: body.direction === "inbound" ? "inbound" : "outbound",
        status: body.answered === true ? "ended" : "missed",
        phone,
        agent: (await extensionOf(auth)) || auth.displayName || auth.user.name || null,
        durationSeconds: duration,
        startedAt: iso(body.startedAt, existing?.startedAt || stamp),
        endedAt: iso(body.endedAt, stamp),
        createdAt: existing?.createdAt || stamp,
        updatedAt: stamp,
      },
      auth.ownerOpenId,
    );
    res.json({ ok: true, callId: id, leadId: lead?.id || null });
  });

  app.post("/api/pbx/call", async (req, res) => {
    const auth = authOf(req);
    try {
      const ext = await extensionOf(auth);
      if (!ext)
        return res.status(400).json({ error: "NO_EXTENSION", message: "Önce dahili numaranızı girin (arama penceresinde)." });
      const leadId = String(req.body?.leadId || "");
      const lead = leadId ? (await store.get<Lead>("lead", leadId, auth.ownerOpenId))?.payload : null;
      if (leadId && !lead) return res.status(404).json({ error: "NOT_FOUND", message: "Müşteri bulunamadı." });
      if (lead && !auth.isOwner && auth.permissions?.calls.scope === "own" && !(await ownsLead(raw, auth, lead.id)))
        return res.status(403).json({ error: "FORBIDDEN", message: "Bu müşteri kayıt kapsamınızda değil." });
      const phone = lead?.phone || String(req.body?.phone || "");
      const callId = `pbx-orig-${crypto.randomUUID()}`;
      const owner = auth.ownerOpenId;
      const stamp = new Date().toISOString();
      const netsantral = pbxDriver() === "netsantral";
      const queued: Record<string, any> = {
        id: callId,
        leadId: lead?.id || null,
        lineId: req.body?.lineId || null,
        provider: NETSANTRAL_PROVIDER,
        direction: "outbound",
        status: "queued",
        phone: normalizePhone(phone),
        agent: ext,
        startedAt: stamp,
        createdAt: stamp,
        updatedAt: stamp,
      };
      // Netsantral'da kayıt istekten ÖNCE yazılır: santralin ilk olayı tıkla-ara
      // yanıtından önce gelse bile bu kayda işlenir, ikinci bir kayıt açılmaz.
      if (netsantral) await store.put("call", callId, queued, owner);
      let result: Awaited<ReturnType<typeof originateCall>>;
      try {
        result = await originateCall({ ext, phone, lineId: req.body?.lineId, leadId: lead?.id, callId });
      } catch (error) {
        if (netsantral) await store.delete("call", callId, owner).catch(() => undefined);
        throw error;
      }
      let recordId = callId;
      if (netsantral) {
        // Arada gelen olaylar kaydı ilerletmiş olabilir; güncel hâli korunur.
        const current = (await store.get<any>("call", callId, owner))?.payload || queued;
        const uid = result.providerCallId || "";
        // Olay yine de santral kimliğiyle ayrı bir kayıt açtıysa (numara eşleşmediyse) o kayıt kullanılır.
        const early = uid ? (await store.get<any>("call", `pbx-${uid}`, owner))?.payload : null;
        if (early) {
          recordId = early.id;
          await store.put(
            "call",
            recordId,
            { ...early, leadId: lead?.id || early.leadId || null, lineId: req.body?.lineId || early.lineId || null, direction: "outbound", agent: ext, providerCallId: uid, updatedAt: stamp },
            owner,
          );
          await store.delete("call", callId, owner).catch(() => undefined);
        } else if (uid && current.providerCallId !== uid) {
          // Santralin döndürdüğü kimlik kayda yazılır; olaylar başka bir kimlikle
          // geldiyse (aynı aramanın diğer bacağı) ikisi de aynı kayda bağlanır.
          const altIds: string[] = Array.isArray(current.providerMeta?.altIds) ? current.providerMeta.altIds : [];
          await store.put(
            "call",
            callId,
            current.providerCallId
              ? { ...current, providerMeta: { ...(current.providerMeta || {}), altIds: altIds.includes(uid) ? altIds : [...altIds, uid].slice(-8) } }
              : { ...current, providerCallId: uid },
            owner,
          );
        }
      } else {
        await store.put("call", callId, { ...queued, provider: result.driver === "asterisk" ? "asterisk" : "pbx" }, owner);
      }
      res.json({ ok: true, callId: recordId, message: "Dahili telefonunuz çalıyor; açınca müşteri aranacak." });
    } catch (error) {
      const status = Number((error as any)?.statusCode) || 502;
      res.status(status).json({ error: "PBX_CALL_FAILED", message: (error as Error).message });
    }
  });

  app.post("/api/pbx/test", async (req, res) => {
    if (!authOf(req).isOwner) return res.status(403).json({ error: "OWNER_REQUIRED", message: "Yalnız sahip test edebilir." });
    try {
      const driver = pbxDriver();
      if (driver === "netsantral" || String(req.body?.driver || "").toLowerCase() === "netsantral") {
        const info = await netsantralInfo(req);
        if (info.missing.length)
          return res.status(503).json({
            error: "NOT_CONFIGURED",
            message: `Netsantral ayarları eksik: ${info.missing.join(", ")}. Alanları doldurup kaydedin, sonra yeniden deneyin.`,
          });
        // Netgsm zararsız bir "deneme" isteği belgelemediği için burada santrale istek gönderilmez.
        return res.json({
          ok: true,
          webhookUrl: info.webhookUrl,
          message:
            "Netsantral ayarları tamam. Buradan gerçek arama yapılmaz; ilk denemeyi bir müşteri kartındaki Ara düğmesiyle yapın. " +
            (info.webhookUrl
              ? `Gelen aramaların ve görüşme kayıtlarının CRM'e düşmesi için Netsantral panelinde ${NETSANTRAL_PORTAL_PATH} bölümüne şu adresi yapıştırın: ${info.webhookUrl}`
              : "Bildirim adresi oluşturulamadı: Entegrasyonlar → Genel bölümüne CRM genel adresini yazın.") +
            (info.active ? "" : " Not: şu an başka bir santral sürücüsü seçili; Netsantral'ı kullanmak için Santral bölümündeki Sürücü alanına netsantral yazın."),
        });
      }
      if (driver === "asterisk") {
        const ping = await withAmi((ami) => ami.send({ Action: "Ping" }));
        return res.json({ ok: true, message: `Asterisk AMI bağlantısı başarılı (${ping.Ping || ping.Response}).${pbxListenerConnected() ? " Olay dinleyicisi aktif." : ""}` });
      }
      if (driver === "http")
        return res.json({ ok: true, message: "URL tabanlı tıkla-ara yapılandırıldı. Gerçek denemeyi müşteri kartından yapın." });
      return res.status(503).json({ error: "NOT_CONFIGURED", message: "Santral sürücüsü yapılandırılmamış." });
    } catch (error) {
      res.status(502).json({ error: "PBX_TEST_FAILED", message: (error as Error).message });
    }
  });

  // Canlı arama bildirimi akışı
  app.get("/api/pbx/stream", async (req, res) => {
    const auth = authOf(req);
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });
    res.write(": bağlandı\n\n");
    const client: StreamClient = {
      res,
      owner: auth.ownerOpenId,
      openId: auth.user.openId,
      ext: await extensionOf(auth),
      canCalls: auth.isOwner || canAccess(auth, "calls", "read"),
      names: [auth.displayName, auth.user.name, auth.user.email]
        .filter(Boolean)
        .map((n) => String(n).trim().toLocaleLowerCase("tr-TR")),
      modules: new Set(
        (["calls", "whatsapp", "tasks", "crm"] as const).filter(
          (m) => auth.isOwner || canAccess(auth, m, "read"),
        ),
      ),
    };
    clients.add(client);
    const ping = setInterval(() => res.write(": ping\n\n"), 25_000);
    req.on("close", () => {
      clearInterval(ping);
      clients.delete(client);
    });
  });
}

/** Testler için açık akışları kapatır. */
export function resetPbxClients() {
  for (const c of clients) c.res.end();
  clients.clear();
}
