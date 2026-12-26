import { validateWorkspace } from "./domain";
import { defaultWorkspace } from "./domain";
import type { WorkspaceData } from "./types";

const DATABASE_NAME = "research-workspace";
const STORE_NAME = "workspace";
const RECORD_KEY = "project";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("이 브라우저에서는 IndexedDB를 사용할 수 없습니다."));
      return;
    }
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("저장소를 열지 못했습니다."));
  });
}

export async function loadWorkspace(): Promise<WorkspaceData> {
  const db = await openDatabase();
  try {
    const value = await new Promise<unknown>((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(RECORD_KEY);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("저장 데이터를 읽지 못했습니다."));
    });
    return value === undefined ? defaultWorkspace() : validateWorkspace(value);
  } finally {
    db.close();
  }
}

export async function saveWorkspace(data: WorkspaceData): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).put(data, RECORD_KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("저장하지 못했습니다."));
      transaction.onabort = () => reject(transaction.error ?? new Error("저장이 취소되었습니다."));
    });
  } finally {
    db.close();
  }
}
