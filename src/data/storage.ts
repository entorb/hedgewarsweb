// Key-value persistence: IndexedDB, falls back to localStorage (private mode, old browsers),
// and to nothing when both fail (values then live for the session only).
const DB_NAME = "hedgewars"
const STORE = "kv"
const PREFIX = "hw."

let dbPromise: Promise<IDBDatabase> | undefined

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error("indexedDB open failed"))
  })
  return dbPromise
}

function request<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode)
        const req = run(tx.objectStore(STORE))
        // resolve after the commit: a failed commit must reach save()'s localStorage fallback
        tx.oncomplete = () => resolve(req.result as T)
        tx.onabort = () => reject(tx.error ?? req.error ?? new Error("IDB abort"))
        tx.onerror = () => reject(tx.error ?? req.error ?? new Error("IDB error"))
      }),
  )
}

function readFallback<T>(key: string): T | undefined {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    return raw === null ? undefined : (JSON.parse(raw) as T)
  } catch {
    return undefined
  }
}

// A localStorage copy only exists while the latest save failed in IndexedDB (a successful
// IndexedDB save removes it), so it is never older than the IndexedDB value.
export async function load<T>(key: string): Promise<T | undefined> {
  const fallback = readFallback<T>(key)
  if (fallback !== undefined) return fallback
  try {
    return await request<T | undefined>("readonly", (s) => s.get(key))
  } catch {
    return undefined
  }
}

export async function save(key: string, value: unknown): Promise<void> {
  try {
    await request("readwrite", (s) => s.put(value, key))
    try {
      localStorage.removeItem(PREFIX + key)
    } catch {
      // localStorage disabled: nothing to clear
    }
  } catch {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value))
    } catch {
      // storage full or disabled: keep the in-memory state only
    }
  }
}
