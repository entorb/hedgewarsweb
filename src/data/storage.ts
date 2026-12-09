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
    req.onerror = () => reject(req.error)
  })
  return dbPromise
}

function request<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const req = run(db.transaction(STORE, mode).objectStore(STORE))
        req.onsuccess = () => resolve(req.result as T)
        req.onerror = () => reject(req.error)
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

export async function load<T>(key: string): Promise<T | undefined> {
  try {
    return (await request<T | undefined>("readonly", (s) => s.get(key))) ?? readFallback<T>(key)
  } catch {
    return readFallback<T>(key)
  }
}

export async function save(key: string, value: unknown): Promise<void> {
  try {
    await request("readwrite", (s) => s.put(value, key))
  } catch {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value))
    } catch {
      // storage full or disabled: keep the in-memory state only
    }
  }
}
