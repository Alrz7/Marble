import initSqlJs, { type Database, type SqlValue } from "sql.js";
import sqlWasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import { MG1, SCHEMA_VERSION } from "./dbMigrations";
import { commonErrors, err, fromPromiseErr, ok, Result } from "@internal/golog";

export interface WebDB {
  select<T>(sql: string, params?: unknown[]): Promise<T>;
  execute(sql: string, params?: unknown[]): Promise<void>;
}

export let db: WebDB | null = null;

export let beenInited: boolean = false;
let Initting: boolean = false;
let sqlDb: Database | null = null;

// --- persistence: the whole sqlite file lives as bytes in IndexedDB ---
const IDB_NAME = "marble-web-v2";
const STORE = "kv";
const DB_KEY = "app.db";

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function loadBytes(): Promise<Uint8Array | null> {
  const idb = await openIdb();
  return await new Promise((resolve, reject) => {
    const tx = idb.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).get(DB_KEY);
    req.onsuccess = () =>
      resolve((req.result as Uint8Array | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function saveBytes(bytes: Uint8Array): Promise<void> {
  const idb = await openIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = idb.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(bytes, DB_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

// shortcut: debounced whole-file write after each mutation; batch the flush if
// message inserts ever make the sqlite file large enough to make this visible.
function schedulePersist() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    if (!sqlDb) return;
    void saveBytes(sqlDb.export());
  }, 100);
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    if (sqlDb) void saveBytes(sqlDb.export());
  });
}

function requireDb(): Database {
  if (!sqlDb) throw new Error("db is not connected");
  return sqlDb;
}

export async function InitAndMigrate() {
  if (beenInited && sqlDb) {
    return ok(undefined);
  }
  if (Initting) {
    while (Initting) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return;
  }
  Initting = true;
  try {
    const load = await LoadDb();
    if (!load.ok) {
      return err(load.error);
    }

    db = load.value;

    // ON DELETE CASCADE on audience/session/message/pgp/tokens relies on this
    // being enabled per connection; sqlite defaults it off.
    await db.execute("PRAGMA foreign_keys = ON;");

    const res = await db.select<{ user_version: number }[]>(
      "PRAGMA user_version;",
    );
    const currentVersion = res[0]?.user_version ?? 0;

    // Run the idempotent schema on every startup so a partial/old local DB gets
    // its missing tables back instead of failing with "no such table".
    await db.execute(MG1);
    // v1 -> v2 migration. Detect by column/rows instead of user_version so a DB
    // whose version never got stamped still upgrades. Passphrase rows/keys are
    // never touched; only data that only keychain modes could unlock is dropped.
    const cols = await db.select<{ name: string }[]>("PRAGMA table_info(users);");
    if (cols.some((c) => c.name === "server_url")) {
      await db.execute("ALTER TABLE users DROP COLUMN server_url;");
    }
    await db.execute("DELETE FROM users WHERE auth_method != 'passphrase';");
    await db.execute(
      "UPDATE app_settings SET value = -1 WHERE key = 'active_user_id' AND value NOT IN (SELECT id FROM users);",
    );
    // keyChain.ts persisted its wrapping key there; it is useless for passphrase
    // rows, so remove only that namespaced key instead of clearing localStorage.
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("keychain:Marble:")) localStorage.removeItem(key);
    }
    if (currentVersion < SCHEMA_VERSION) {
      await db.execute(`PRAGMA user_version = ${SCHEMA_VERSION};`);
    }
    await saveBytes(requireDb().export());
    beenInited = true;
    return ok(undefined);
  } catch (e) {
    return err({
      ...commonErrors.dbConnectionFailed,
      message: `db init failed: ${e instanceof Error ? e.message : String(e)}`,
    });
  } finally {
    Initting = false;
  }
}

// sql.js only binds Uint8Array blobs; ArrayBuffer has no `.length` and throws
// "unknown type". Tauri's sqlite plugin accepted ArrayBuffer, so normalize both.
function bindParam(v: unknown): SqlValue {
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  if (ArrayBuffer.isView(v))
    return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  return v as SqlValue;
}

// sql.js binds an array by placeholder order, not by the $N number like
// Tauri's sqlite plugin did. `UPDATE ... SET a=$2 WHERE id=$1` would bind the
// id to a and the value to id. Rewrite $N to ?N so binding honors the index.
function bindSql(sql: string): string {
  return sql.replace(/\$(\d+)/g, "?$1");
}

async function LoadDb(): Promise<Result<WebDB>> {
  const SQL = await fromPromiseErr(
    initSqlJs({ locateFile: () => sqlWasmUrl }),
    commonErrors.dbConnectionFailed,
  );
  if (!SQL.ok) return err(SQL.error);

  const existing = await fromPromiseErr(
    loadBytes(),
    commonErrors.dbConnectionFailed,
  );
  if (!existing.ok) return err(existing.error);

  sqlDb = new SQL.value.Database(existing.value ?? undefined);

  const api: WebDB = {
    async select<T>(sql: string, params: unknown[] = []): Promise<T> {
      const stmt = requireDb().prepare(bindSql(sql));
      try {
        if (params.length > 0) stmt.bind(params.map(bindParam) as SqlValue[]);
        const rows: unknown[] = [];
        while (stmt.step()) rows.push(stmt.getAsObject());
        // callers also run INSERT/UPDATE ... RETURNING through select()
        schedulePersist();
        return rows as T;
      } finally {
        stmt.free();
      }
    },
    async execute(sql: string, params: unknown[] = []): Promise<void> {
      const d = requireDb();
      // shortcut: sql.js runs only the FIRST statement when given a params
      // array, so the multi-statement migration must take the no-params path.
      const q = bindSql(sql);
      if (params.length > 0) d.run(q, params.map(bindParam) as SqlValue[]);
      else d.run(q);
      schedulePersist();
    },
  };

  return ok(api);
}
