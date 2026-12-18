import type { StratMeetV2OperationInput } from "./realtime";

export type StratMeetV2QueuedOperation = StratMeetV2OperationInput & {
  queuedAt: number;
  attempts: number;
};

const DB_NAME = "squad-os-strat-meet-v2";
const STORE_NAME = "pending-operations";
const DB_VERSION = 1;

function openQueueDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("offline_queue_storage_unavailable"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: ["sessionId", "opId"] });
        store.createIndex("by-session-order", ["sessionId", "queuedAt"], { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("offline_queue_open_failed"));
    request.onblocked = () => reject(new Error("offline_queue_upgrade_blocked"));
  });
}

function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore, resolve: (value: T) => void, reject: (reason: unknown) => void) => void): Promise<T> {
  return openQueueDb().then(db => new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, mode);
    let result: T | undefined;
    let hasResult = false;
    run(transaction.objectStore(STORE_NAME), value => { result = value; hasResult = true; }, reject);
    transaction.oncomplete = () => {
      db.close();
      if (hasResult) resolve(result as T);
      else reject(new Error("offline_queue_transaction_completed_without_result"));
    };
    transaction.onerror = () => { db.close(); reject(transaction.error ?? new Error("offline_queue_transaction_failed")); };
    transaction.onabort = () => { db.close(); reject(transaction.error ?? new Error("offline_queue_transaction_aborted")); };
  }));
}

export async function enqueueStratMeetV2Operation(input: StratMeetV2OperationInput): Promise<void> {
  await withStore<void>("readwrite", (store, resolve, reject) => {
    const request = store.put({ ...input, queuedAt: Date.now(), attempts: 0 } satisfies StratMeetV2QueuedOperation);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error("offline_queue_write_failed"));
  });
}

export async function listStratMeetV2QueuedOperations(sessionId: string): Promise<StratMeetV2QueuedOperation[]> {
  return withStore<StratMeetV2QueuedOperation[]>("readonly", (store, resolve, reject) => {
    const request = store.index("by-session-order").getAll(IDBKeyRange.bound([sessionId, 0], [sessionId, Number.MAX_SAFE_INTEGER]));
    request.onsuccess = () => resolve((request.result as StratMeetV2QueuedOperation[]).sort((a, b) => a.queuedAt - b.queuedAt || a.clientSequence - b.clientSequence));
    request.onerror = () => reject(request.error ?? new Error("offline_queue_read_failed"));
  });
}

export async function removeStratMeetV2QueuedOperation(sessionId: string, opId: string): Promise<void> {
  await withStore<void>("readwrite", (store, resolve, reject) => {
    const request = store.delete([sessionId, opId]);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error("offline_queue_delete_failed"));
  });
}

export async function markStratMeetV2QueuedOperationAttempt(sessionId: string, opId: string): Promise<void> {
  await withStore<void>("readwrite", (store, resolve, reject) => {
    const get = store.get([sessionId, opId]);
    get.onsuccess = () => {
      if (!get.result) { resolve(); return; }
      const request = store.put({ ...get.result, attempts: Number(get.result.attempts ?? 0) + 1 });
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error ?? new Error("offline_queue_update_failed"));
    };
    get.onerror = () => reject(get.error ?? new Error("offline_queue_read_failed"));
  });
}

export function isRetryableStratMeetV2Error(error: unknown): boolean {
  const message = error instanceof Error ? error.message.toLowerCase() : String(error ?? "").toLowerCase();
  return typeof navigator !== "undefined" && navigator.onLine === false
    || /network|fetch failed|failed to fetch|timeout|timed out|connection|websocket|temporarily unavailable|503|502|504/i.test(message);
}
