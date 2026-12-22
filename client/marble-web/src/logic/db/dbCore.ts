import initSqlJs, { type Database, type SqlValue } from "sql.js";
import sqlWasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import { MG1 } from "./dbMigrations";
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
const IDB_NAME = "marble-web";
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
  if (Initting) {
    while (Initting) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return;
  }
  Initting = true;

  const load = await LoadDb();
  if (!load.ok) {
    Initting = false;
    return err(load.error);
  }

  db = load.value;

  const res = await db.select<{ user_version: number }[]>(
    "PRAGMA user_version;",
  );
  let currentVersion = res[0]?.user_version;

  switch (currentVersion) {
    case 0:
      await db.execute(MG1);
      await db.execute("PRAGMA user_version = 1;");
      currentVersion = 1;
      break;
  }
  Initting = false;
  beenInited = true;
  return ok(undefined);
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
      const stmt = requireDb().prepare(sql);
      try {
        if (params.length > 0) stmt.bind(params as SqlValue[]);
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
      if (params.length > 0) d.run(sql, params as SqlValue[]);
      else d.run(sql);
      schedulePersist();
    },
  };

  return ok(api);
}
