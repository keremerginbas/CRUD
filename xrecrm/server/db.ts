import mysql, {
  type Pool,
  type PoolConnection,
  type ResultSetHeader,
  type RowDataPacket,
} from "mysql2/promise";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import type { StoredEvent, StoredRecord, UserIdentity } from "./types.js";
import { emitStoreChange } from "./live.js";
import { PgStore } from "./pg-store.js";

export interface Store {
  init(): Promise<void>;
  readiness(): Promise<{ database: boolean }>;
  resolveOwner(): Promise<string | undefined>;
  claimOwner(
    user: UserIdentity,
  ): Promise<{ ownerOpenId: string; isOwner: boolean }>;
  list<T = unknown>(
    kind: string,
    ownerOpenId: string,
  ): Promise<StoredRecord<T>[]>;
  get<T = unknown>(
    kind: string,
    id: string,
    ownerOpenId: string,
  ): Promise<StoredRecord<T> | null>;
  put<T = unknown>(
    kind: string,
    id: string,
    payload: T,
    ownerOpenId: string,
  ): Promise<StoredRecord<T>>;
  insertIfAbsent<T = unknown>(
    kind: string,
    id: string,
    payload: T,
    ownerOpenId: string,
  ): Promise<{ inserted: boolean; record: StoredRecord<T> | null }>;
  delete(kind: string, id: string, ownerOpenId: string): Promise<void>;
  appendEvent(
    ownerOpenId: string,
    eventKey: string,
    payload: Record<string, unknown>,
    status?: StoredEvent["status"],
    scheduledAt?: string | null,
  ): Promise<{ inserted: boolean; event: StoredEvent }>;
  getEvent(id: string, ownerOpenId: string): Promise<StoredEvent | null>;
  listEvents(ownerOpenId: string): Promise<StoredEvent[]>;
  updateEvent(
    id: string,
    ownerOpenId: string,
    patch: Partial<
      Pick<
        StoredEvent,
        "status" | "attempts" | "nextAttemptAt" | "lastError" | "payload"
      >
    >,
  ): Promise<StoredEvent | null>;
  claimDueEvents(limit?: number): Promise<StoredEvent[]>;
  /** Yedekleme: tüm kayıt ve olayları döndürür. */
  dumpAll?(): Promise<StoreDump>;
  /** Geri yükleme: mevcut tüm veriyi yedektekiyle değiştirir. */
  restoreAll?(dump: StoreDump): Promise<void>;
}

export interface StoreDump {
  format: "xrecrm-backup";
  version: 1;
  createdAt: string;
  records: StoredRecord[];
  events: StoredEvent[];
}

export function assertDump(value: any): StoreDump {
  if (!value || value.format !== "xrecrm-backup" || value.version !== 1 || !Array.isArray(value.records) || !Array.isArray(value.events))
    throw Object.assign(new Error("Geçerli bir XRE CRM yedeği değil."), { statusCode: 400 });
  return value as StoreDump;
}

export class DatabaseUnavailableError extends Error {
  statusCode = 503;
  constructor(
    message = "Kalıcı veritabanı yapılandırılmamış veya erişilemiyor.",
  ) {
    super(message);
    this.name = "DatabaseUnavailableError";
  }
}

function configuredOwner(): string | undefined {
  return (
    process.env.XRE_OWNER_OPEN_ID?.trim() ||
    process.env.MANUS_OWNER_OPEN_ID?.trim()
  );
}

function decodeJson<T>(value: unknown): T {
  if (typeof value === "string") return JSON.parse(value) as T;
  return (value ?? {}) as T;
}

function rowRecord<T>(row: any): StoredRecord<T> {
  return {
    kind: String(row.kind),
    id: String(row.id),
    payload: decodeJson<T>(row.payload),
    ownerOpenId: String(row.owner_open_id),
    createdAt: row.created_at
      ? new Date(row.created_at).toISOString()
      : undefined,
    updatedAt: row.updated_at
      ? new Date(row.updated_at).toISOString()
      : undefined,
  };
}

function rowEvent(row: any): StoredEvent {
  return {
    id: String(row.id),
    eventKey: String(row.event_key),
    ownerOpenId: String(row.owner_open_id),
    status: row.status,
    attempts: Number(row.attempts || 0),
    nextAttemptAt: row.next_attempt_at
      ? new Date(row.next_attempt_at).toISOString()
      : null,
    lastError: row.last_error ?? null,
    payload: decodeJson<Record<string, unknown>>(row.payload),
    createdAt: row.created_at
      ? new Date(row.created_at).toISOString()
      : undefined,
    updatedAt: row.updated_at
      ? new Date(row.updated_at).toISOString()
      : undefined,
  };
}

export class MysqlStore implements Store {
  private pool: Pool | null = null;
  private initialized = false;

  private getPool(): Pool {
    if (this.pool) return this.pool;
    const dsn = process.env.DATABASE_URL;
    if (!dsn) throw new DatabaseUnavailableError();
    this.pool = mysql.createPool({
      uri: dsn,
      waitForConnections: true,
      connectionLimit: Number(process.env.DB_POOL_SIZE || 10),
      charset: "utf8mb4",
      timezone: "Z",
      enableKeepAlive: true,
    });
    return this.pool;
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    const pool = this.getPool();
    await pool.query(`
      CREATE TABLE IF NOT EXISTS xre_records (
        owner_open_id VARCHAR(191) NOT NULL,
        kind VARCHAR(64) NOT NULL,
        id VARCHAR(191) NOT NULL,
        payload JSON NOT NULL,
        created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (owner_open_id, kind, id),
        KEY idx_xre_records_kind_owner (kind, owner_open_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS xre_events (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        owner_open_id VARCHAR(191) NOT NULL,
        event_key VARCHAR(255) NOT NULL,
        status VARCHAR(32) NOT NULL DEFAULT 'pending',
        attempts INT UNSIGNED NOT NULL DEFAULT 0,
        next_attempt_at TIMESTAMP(3) NULL,
        last_error VARCHAR(1000) NULL,
        payload JSON NOT NULL,
        created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (id),
        UNIQUE KEY uq_xre_events_owner_key (owner_open_id, event_key),
        KEY idx_xre_events_owner_status (owner_open_id, status, next_attempt_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    this.initialized = true;
  }

  async readiness(): Promise<{ database: boolean }> {
    try {
      await this.getPool().query("SELECT 1");
      return { database: true };
    } catch {
      return { database: false };
    }
  }

  private async ready(): Promise<Pool> {
    await this.init();
    return this.getPool();
  }

  async resolveOwner(): Promise<string | undefined> {
    const configured = configuredOwner();
    if (configured) return configured;
    const pool = await this.ready();
    const [rows] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM xre_records WHERE kind = 'user' ORDER BY created_at ASC LIMIT 1",
    );
    return rows[0]?.id ? String(rows[0].id) : undefined;
  }

  async claimOwner(
    user: UserIdentity,
  ): Promise<{ ownerOpenId: string; isOwner: boolean }> {
    const configured = configuredOwner();
    if (configured) {
      await this.put(
        "user",
        user.openId,
        { ...user, isOwner: user.openId === configured },
        configured,
      );
      return { ownerOpenId: configured, isOwner: user.openId === configured };
    }
    const pool = await this.ready();
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      // GET_LOCK is connection-scoped and makes the first-user claim atomic across app workers.
      await conn.query("SELECT GET_LOCK(?, 10)", ["xrecrm-owner-claim"]);
      const [rows] = await conn.execute<RowDataPacket[]>(
        "SELECT id FROM xre_records WHERE kind = 'user' ORDER BY created_at ASC LIMIT 1 FOR UPDATE",
      );
      const ownerOpenId = rows[0]?.id ? String(rows[0].id) : user.openId;
      await conn.execute(
        `INSERT INTO xre_records (owner_open_id, kind, id, payload) VALUES (?, 'user', ?, ?)
         ON DUPLICATE KEY UPDATE payload = VALUES(payload)`,
        [
          ownerOpenId,
          user.openId,
          JSON.stringify({ ...user, isOwner: user.openId === ownerOpenId }),
        ],
      );
      await conn.query("SELECT RELEASE_LOCK(?)", ["xrecrm-owner-claim"]);
      await conn.commit();
      return { ownerOpenId, isOwner: user.openId === ownerOpenId };
    } catch (error) {
      await conn.rollback();
      try {
        await conn.query("SELECT RELEASE_LOCK(?)", ["xrecrm-owner-claim"]);
      } catch {
        /* best effort */
      }
      throw error;
    } finally {
      conn.release();
    }
  }

  async list<T = unknown>(
    kind: string,
    ownerOpenId: string,
  ): Promise<StoredRecord<T>[]> {
    const pool = await this.ready();
    const [rows] = await pool.execute<RowDataPacket[]>(
      "SELECT * FROM xre_records WHERE owner_open_id = ? AND kind = ? ORDER BY created_at ASC",
      [ownerOpenId, kind],
    );
    return rows.map(rowRecord<T>);
  }

  async get<T = unknown>(
    kind: string,
    id: string,
    ownerOpenId: string,
  ): Promise<StoredRecord<T> | null> {
    const pool = await this.ready();
    const [rows] = await pool.execute<RowDataPacket[]>(
      "SELECT * FROM xre_records WHERE owner_open_id = ? AND kind = ? AND id = ? LIMIT 1",
      [ownerOpenId, kind, id],
    );
    return rows[0] ? rowRecord<T>(rows[0]) : null;
  }

  async put<T = unknown>(
    kind: string,
    id: string,
    payload: T,
    ownerOpenId: string,
  ): Promise<StoredRecord<T>> {
    const pool = await this.ready();
    await pool.execute(
      `INSERT INTO xre_records (owner_open_id, kind, id, payload) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE payload = VALUES(payload), updated_at = CURRENT_TIMESTAMP(3)`,
      [ownerOpenId, kind, id, JSON.stringify(payload)],
    );
    const value = await this.get<T>(kind, id, ownerOpenId);
    if (!value) throw new Error("Kayıt yazıldıktan sonra okunamadı.");
    emitStoreChange(ownerOpenId, kind);
    return value;
  }

  async insertIfAbsent<T = unknown>(
    kind: string,
    id: string,
    payload: T,
    ownerOpenId: string,
  ) {
    const pool = await this.ready();
    const [result] = await pool.execute<ResultSetHeader>(
      "INSERT IGNORE INTO xre_records(owner_open_id,kind,id,payload) VALUES(?,?,?,?)",
      [ownerOpenId, kind, id, JSON.stringify(payload)],
    );
    const inserted = Number(result.affectedRows) > 0;
    if (inserted) emitStoreChange(ownerOpenId, kind);
    return {
      inserted,
      record: inserted ? await this.get<T>(kind, id, ownerOpenId) : null,
    };
  }

  async delete(kind: string, id: string, ownerOpenId: string): Promise<void> {
    const pool = await this.ready();
    await pool.execute(
      "DELETE FROM xre_records WHERE owner_open_id = ? AND kind = ? AND id = ?",
      [ownerOpenId, kind, id],
    );
    emitStoreChange(ownerOpenId, kind);
  }

  async appendEvent(
    ownerOpenId: string,
    eventKey: string,
    payload: Record<string, unknown>,
    status: StoredEvent["status"] = "pending",
    scheduledAt?: string | null,
  ) {
    const pool = await this.ready();
    const [insertResult] = await pool.execute<ResultSetHeader>(
      `INSERT IGNORE INTO xre_events (owner_open_id, event_key, status, payload, next_attempt_at)
       VALUES (?, ?, ?, ?, CASE WHEN ? = 'pending' THEN COALESCE(?,CURRENT_TIMESTAMP(3)) ELSE NULL END)`,
      [
        ownerOpenId,
        eventKey,
        status,
        JSON.stringify(payload),
        status,
        scheduledAt ? new Date(scheduledAt) : null,
      ],
    );
    const [rows] = await pool.execute<RowDataPacket[]>(
      "SELECT * FROM xre_events WHERE owner_open_id = ? AND event_key = ? LIMIT 1",
      [ownerOpenId, eventKey],
    );
    if (!rows[0]) throw new Error("Olay kaydı okunamadı.");
    const event = rowEvent(rows[0]);
    if (Number((insertResult as ResultSetHeader).affectedRows || 0) > 0) emitStoreChange(ownerOpenId, "event");
    return {
      inserted: Number((insertResult as ResultSetHeader).affectedRows || 0) > 0,
      event,
    };
  }

  async getEvent(id: string, ownerOpenId: string): Promise<StoredEvent | null> {
    const pool = await this.ready();
    const [rows] = await pool.execute<RowDataPacket[]>(
      "SELECT * FROM xre_events WHERE owner_open_id = ? AND id = ? LIMIT 1",
      [ownerOpenId, id],
    );
    return rows[0] ? rowEvent(rows[0]) : null;
  }

  async listEvents(ownerOpenId: string): Promise<StoredEvent[]> {
    const pool = await this.ready();
    const [rows] = await pool.execute<RowDataPacket[]>(
      "SELECT * FROM xre_events WHERE owner_open_id = ? ORDER BY created_at DESC",
      [ownerOpenId],
    );
    return rows.map(rowEvent);
  }

  async updateEvent(
    id: string,
    ownerOpenId: string,
    patch: Partial<
      Pick<
        StoredEvent,
        "status" | "attempts" | "nextAttemptAt" | "lastError" | "payload"
      >
    >,
  ): Promise<StoredEvent | null> {
    const pool = await this.ready();
    const fields: string[] = [];
    const values: unknown[] = [];
    if (patch.status !== undefined) {
      fields.push("status = ?");
      values.push(patch.status);
    }
    if (patch.attempts !== undefined) {
      fields.push("attempts = ?");
      values.push(patch.attempts);
    }
    if (patch.nextAttemptAt !== undefined) {
      fields.push("next_attempt_at = ?");
      values.push(patch.nextAttemptAt ? new Date(patch.nextAttemptAt) : null);
    }
    if (patch.lastError !== undefined) {
      fields.push("last_error = ?");
      values.push(patch.lastError);
    }
    if (patch.payload !== undefined) {
      fields.push("payload = ?");
      values.push(JSON.stringify(patch.payload));
    }
    if (fields.length) {
      values.push(ownerOpenId, id);
      await pool.execute(
        `UPDATE xre_events SET ${fields.join(", ")}, updated_at = CURRENT_TIMESTAMP(3) WHERE owner_open_id = ? AND id = ?`,
        values as any[],
      );
    }
    return this.getEvent(id, ownerOpenId);
  }

  async claimDueEvents(limit = 10): Promise<StoredEvent[]> {
    const pool = await this.ready();
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.execute(
        "UPDATE xre_events SET status='failed', next_attempt_at=UTC_TIMESTAMP(3), last_error='Yarım kalan gelen webhook yeniden işlenecek.' WHERE status='received' AND updated_at < DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 10 MINUTE)",
      );
      await conn.execute(
        "UPDATE xre_events SET status = 'needs_review', attempts = 5, next_attempt_at = NULL, last_error = 'İşlem süresi aşıldı veya çalışan kesildi; çift gönderimi önlemek için insan incelemesi gerekli.', updated_at = UTC_TIMESTAMP(3) WHERE status = 'processing' AND updated_at < DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 10 MINUTE)",
      );
      const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
      const [rows] = await conn.execute<RowDataPacket[]>(
        `SELECT * FROM xre_events
         WHERE status IN ('pending', 'failed') AND attempts < 5
           AND (next_attempt_at IS NULL OR next_attempt_at <= UTC_TIMESTAMP(3))
         ORDER BY created_at ASC LIMIT ${safeLimit} FOR UPDATE`,
      );
      const claimed: StoredEvent[] = [];
      for (const row of rows) {
        await conn.execute(
          "UPDATE xre_events SET status = 'processing', attempts = attempts + 1, updated_at = CURRENT_TIMESTAMP(3) WHERE id = ? AND status IN ('pending', 'failed')",
          [row.id],
        );
        claimed.push(
          rowEvent({
            ...row,
            status: "processing",
            attempts: Number(row.attempts || 0) + 1,
          }),
        );
      }
      await conn.commit();
      return claimed;
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  }

  async dumpAll(): Promise<StoreDump> {
    const pool = await this.ready();
    const [records] = await pool.query<RowDataPacket[]>("SELECT * FROM xre_records");
    const [events] = await pool.query<RowDataPacket[]>("SELECT * FROM xre_events");
    return {
      format: "xrecrm-backup",
      version: 1,
      createdAt: new Date().toISOString(),
      records: records.map((row) => rowRecord(row)),
      events: events.map((row) => rowEvent(row)),
    };
  }

  async restoreAll(dump: StoreDump): Promise<void> {
    assertDump(dump);
    const pool = await this.ready();
    const conn = await pool.getConnection();
    const ts = (v?: string | null) => (v ? new Date(v) : null);
    try {
      await conn.beginTransaction();
      await conn.query("DELETE FROM xre_events");
      await conn.query("DELETE FROM xre_records");
      for (const r of dump.records)
        await conn.execute(
          "INSERT INTO xre_records (owner_open_id, kind, id, payload, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
          [r.ownerOpenId, r.kind, r.id, JSON.stringify(r.payload), ts(r.createdAt) || new Date(), ts(r.updatedAt) || new Date()],
        );
      for (const e of dump.events)
        await conn.execute(
          "INSERT INTO xre_events (id, owner_open_id, event_key, status, attempts, next_attempt_at, last_error, payload, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          [e.id, e.ownerOpenId, e.eventKey, e.status, e.attempts, ts(e.nextAttemptAt), e.lastError ?? null, JSON.stringify(e.payload), ts(e.createdAt) || new Date(), ts(e.updatedAt) || new Date()],
        );
      await conn.commit();
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  }
}

export class MemoryStore implements Store {
  protected records = new Map<string, StoredRecord>();
  protected events = new Map<string, StoredEvent>();
  protected nextEventId = 1;
  // Dizinler: her listelemede tüm kayıtları taramamak için sahip+tür ve olay anahtarı bazında tutulur.
  // Kayıtlar toplu yüklendiğinde (dosyadan okuma, geri yükleme) null yapılır ve ilk kullanımda yeniden kurulur.
  protected kindIndex: Map<string, Map<string, StoredRecord>> | null = null;
  protected eventKeyIndex: Map<string, string> | null = null;
  protected bucket(owner: string, kind: string, create = false) {
    if (!this.kindIndex) {
      this.kindIndex = new Map();
      for (const r of this.records.values()) {
        const k = `${r.ownerOpenId}\u0000${r.kind}`;
        let b = this.kindIndex.get(k);
        if (!b) this.kindIndex.set(k, (b = new Map()));
        b.set(r.id, r);
      }
    }
    const k = `${owner}\u0000${kind}`;
    let b = this.kindIndex.get(k);
    if (!b && create) this.kindIndex.set(k, (b = new Map()));
    return b;
  }
  protected eventKeys() {
    if (!this.eventKeyIndex) {
      this.eventKeyIndex = new Map();
      for (const e of this.events.values()) this.eventKeyIndex.set(`${e.ownerOpenId}\u0000${e.eventKey}`, e.id);
    }
    return this.eventKeyIndex;
  }
  protected dropIndexes() {
    this.kindIndex = null;
    this.eventKeyIndex = null;
  }
  async init() {
    /* Test-only store: deliberately not used by production. */
  }
  async readiness() {
    return { database: true };
  }
  async resolveOwner() {
    return (
      configuredOwner() ||
      [...this.records.values()].find((r) => r.kind === "user")?.id
    );
  }
  async claimOwner(user: UserIdentity) {
    const configured = configuredOwner();
    const existing = configured || (await this.resolveOwner());
    const ownerOpenId = existing || user.openId;
    const isOwner = user.openId === ownerOpenId;
    await this.put("user", user.openId, { ...user, isOwner }, ownerOpenId);
    return { ownerOpenId, isOwner };
  }
  protected key(owner: string, kind: string, id: string) {
    return `${owner}\u0000${kind}\u0000${id}`;
  }
  async list<T = unknown>(kind: string, ownerOpenId: string) {
    return [...(this.bucket(ownerOpenId, kind)?.values() || [])]
      .sort(
        (a, b) =>
          Date.parse(String(b.createdAt || "")) -
          Date.parse(String(a.createdAt || "")),
      )
      .map((r) => structuredClone(r) as StoredRecord<T>);
  }
  async get<T = unknown>(kind: string, id: string, ownerOpenId: string) {
    const row = this.records.get(this.key(ownerOpenId, kind, id));
    return row ? (structuredClone(row) as StoredRecord<T>) : null;
  }
  async put<T = unknown>(
    kind: string,
    id: string,
    payload: T,
    ownerOpenId: string,
  ) {
    const now = new Date().toISOString();
    const old = this.records.get(this.key(ownerOpenId, kind, id));
    const row: StoredRecord<T> = {
      kind,
      id,
      payload: structuredClone(payload),
      ownerOpenId,
      createdAt: old?.createdAt || now,
      updatedAt: now,
    };
    this.records.set(this.key(ownerOpenId, kind, id), row);
    this.bucket(ownerOpenId, kind, true)!.set(id, row);
    emitStoreChange(ownerOpenId, kind);
    return structuredClone(row);
  }
  async insertIfAbsent<T = unknown>(
    kind: string,
    id: string,
    payload: T,
    ownerOpenId: string,
  ) {
    if (this.records.has(this.key(ownerOpenId, kind, id)))
      return { inserted: false, record: null };
    return {
      inserted: true,
      record: await this.put(kind, id, payload, ownerOpenId),
    };
  }

  async delete(kind: string, id: string, ownerOpenId: string) {
    this.records.delete(this.key(ownerOpenId, kind, id));
    this.bucket(ownerOpenId, kind)?.delete(id);
    emitStoreChange(ownerOpenId, kind);
  }
  async appendEvent(
    ownerOpenId: string,
    eventKey: string,
    payload: Record<string, unknown>,
    status: StoredEvent["status"] = "pending",
    scheduledAt?: string | null,
  ) {
    const oldId = this.eventKeys().get(`${ownerOpenId}\u0000${eventKey}`);
    const old = oldId ? this.events.get(oldId) : undefined;
    if (old) return { inserted: false, event: structuredClone(old) };
    const event: StoredEvent = {
      id: String(this.nextEventId++),
      eventKey,
      ownerOpenId,
      status,
      attempts: 0,
      nextAttemptAt:
        status === "pending" ? scheduledAt || new Date().toISOString() : null,
      lastError: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      payload: structuredClone(payload),
    };
    this.events.set(event.id, event);
    this.eventKeys().set(`${ownerOpenId}\u0000${eventKey}`, event.id);
    emitStoreChange(ownerOpenId, "event");
    return { inserted: true, event: structuredClone(event) };
  }
  async getEvent(id: string, ownerOpenId: string) {
    const e = this.events.get(id);
    return e?.ownerOpenId === ownerOpenId ? structuredClone(e) : null;
  }
  async listEvents(ownerOpenId: string) {
    return [...this.events.values()]
      .filter((e) => e.ownerOpenId === ownerOpenId)
      .sort(
        (a, b) =>
          Date.parse(String(b.createdAt || "")) -
          Date.parse(String(a.createdAt || "")),
      )
      .map((e) => structuredClone(e));
  }
  async updateEvent(
    id: string,
    ownerOpenId: string,
    patch: Partial<
      Pick<
        StoredEvent,
        "status" | "attempts" | "nextAttemptAt" | "lastError" | "payload"
      >
    >,
  ) {
    const e = this.events.get(id);
    if (!e || e.ownerOpenId !== ownerOpenId) return null;
    Object.assign(e, structuredClone(patch));
    e.updatedAt = new Date().toISOString();
    return structuredClone(e);
  }
  async claimDueEvents(limit = 10) {
    const now = Date.now();
    const claimed: StoredEvent[] = [];
    for (const e of this.events.values()) {
      if (
        e.status === "received" &&
        e.updatedAt &&
        Date.parse(e.updatedAt) < now - 600_000
      ) {
        e.status = "failed";
        // Aynı an kullanılır: saat bir milisaniye ilerlerse olay bu turda "zamanı gelmemiş" sayılmasın.
        e.nextAttemptAt = new Date(now).toISOString();
        e.lastError = "Yarım kalan gelen webhook yeniden işlenecek.";
      }
      if (
        e.status === "processing" &&
        e.updatedAt &&
        Date.parse(e.updatedAt) < now - 600_000
      ) {
        e.status = "needs_review";
        e.attempts = 5;
        e.nextAttemptAt = null;
        e.lastError =
          "İşlem süresi aşıldı veya çalışan kesildi; çift gönderimi önlemek için insan incelemesi gerekli.";
        e.updatedAt = new Date().toISOString();
      }
      if (claimed.length >= limit) break;
      if (
        !["pending", "failed"].includes(e.status) ||
        e.attempts >= 5 ||
        (e.nextAttemptAt && Date.parse(e.nextAttemptAt) > now)
      )
        continue;
      e.status = "processing";
      e.attempts += 1;
      e.updatedAt = new Date().toISOString();
      claimed.push(structuredClone(e));
    }
    return claimed;
  }
  async dumpAll(): Promise<StoreDump> {
    return {
      format: "xrecrm-backup",
      version: 1,
      createdAt: new Date().toISOString(),
      records: [...this.records.values()].map((r) => structuredClone(r)),
      events: [...this.events.values()].map((e) => structuredClone(e)),
    };
  }
  async restoreAll(dump: StoreDump): Promise<void> {
    assertDump(dump);
    this.records.clear();
    this.events.clear();
    this.dropIndexes();
    for (const r of dump.records)
      this.records.set(this.key(r.ownerOpenId, r.kind, r.id), structuredClone(r));
    for (const e of dump.events) this.events.set(String(e.id), structuredClone(e));
    this.nextEventId = Math.max(0, ...dump.events.map((e) => Number(e.id) || 0)) + 1;
  }
}

/**
 * MySQL olmadan kalıcı çalışma: tüm kayıtlar tek JSON dosyasında tutulur.
 * Küçük ekipler ve tek sunucu için uygundur; yazımlar atomik (geçici dosya +
 * yeniden adlandırma) ve 250 ms toplu yapılır. Birden çok sunucu süreci için MySQL kullanın.
 */
export class FileStore extends MemoryStore {
  private timer: NodeJS.Timeout | null = null;
  private writing = false;
  private loaded = false;
  constructor(private readonly file: string) {
    super();
  }
  async init() {
    if (this.loaded) return;
    this.loaded = true;
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    try {
      const data = JSON.parse(await fs.readFile(this.file, "utf8"));
      for (const record of data.records || [])
        this.records.set(`${record.ownerOpenId}\u0000${record.kind}\u0000${record.id}`, record);
      for (const event of data.events || []) this.events.set(String(event.id), event);
      this.nextEventId = Number(data.nextEventId) || this.events.size + 1;
      this.dropIndexes();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    const flush = () => this.flushSync();
    process.once("exit", flush);
    for (const signal of ["SIGINT", "SIGTERM"] as const)
      process.once(signal, () => {
        flush();
        process.exit(0);
      });
  }
  private snapshot() {
    return JSON.stringify({
      version: 1,
      nextEventId: this.nextEventId,
      records: [...this.records.values()],
      events: [...this.events.values()],
    });
  }
  private schedule() {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      // Önceki yazım sürerken ikincisi başlamaz: ikisi aynı geçici dosyayı kullanır.
      if (this.writing) return this.schedule();
      this.writing = true;
      const tmp = `${this.file}.tmp`;
      fs.writeFile(tmp, this.snapshot(), { mode: 0o600 })
        .then(() => fs.rename(tmp, this.file))
        .catch((error) => console.error("Yerel veritabanı yazılamadı:", error))
        .finally(() => {
          this.writing = false;
        });
      // Dosyanın tamamı yazıldığı için art arda kayıtlar (toplu içe aktarma) tek yazımda toplanır.
    }, 1000);
  }
  flushSync() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.loaded) return;
    // Süren bir yazımla çakışmasın diye kapanış ayrı geçici dosya kullanır.
    const tmp = `${this.file}.kapanis.tmp`;
    fsSync.writeFileSync(tmp, this.snapshot(), { mode: 0o600 });
    fsSync.renameSync(tmp, this.file);
  }
  async put<T = unknown>(kind: string, id: string, payload: T, ownerOpenId: string) {
    const result = await super.put(kind, id, payload, ownerOpenId);
    this.schedule();
    return result;
  }
  async delete(kind: string, id: string, ownerOpenId: string) {
    await super.delete(kind, id, ownerOpenId);
    this.schedule();
  }
  async appendEvent(
    ownerOpenId: string,
    eventKey: string,
    payload: Record<string, unknown>,
    status?: StoredEvent["status"],
    scheduledAt?: string | null,
  ) {
    const result = await super.appendEvent(ownerOpenId, eventKey, payload, status, scheduledAt);
    if (result.inserted) this.schedule();
    return result;
  }
  async updateEvent(id: string, ownerOpenId: string, patch: Parameters<MemoryStore["updateEvent"]>[2]) {
    const result = await super.updateEvent(id, ownerOpenId, patch);
    this.schedule();
    return result;
  }
  async claimDueEvents(limit = 10) {
    const result = await super.claimDueEvents(limit);
    if (result.length) this.schedule();
    return result;
  }
  async restoreAll(dump: StoreDump) {
    await super.restoreAll(dump);
    this.flushSync();
  }
}

/** Kullanılan depo türü: "postgresql" | "mysql" | "dosya" (yedekleme ekranı ve sağlık kontrolü için). */
export function storageKind(): "postgresql" | "mysql" | "dosya" {
  const dsn = process.env.DATABASE_URL?.trim() || "";
  if (/^postgres(ql)?:\/\//i.test(dsn)) return "postgresql";
  return dsn ? "mysql" : "dosya";
}

export function createStore(): Store {
  const kind = storageKind();
  if (kind === "postgresql") {
    console.log("Veritabanı: PostgreSQL (DATABASE_URL).");
    return new PgStore();
  }
  if (kind === "mysql") return new MysqlStore();
  const file = path.resolve(
    process.env.XRE_DATA_DIR || "data",
    "xrecrm-data.json",
  );
  console.log(`DATABASE_URL yok; yerel dosya veritabanı kullanılıyor: ${file}`);
  return new FileStore(file);
}
export function createMemoryStore(): Store {
  return new MemoryStore();
}
