import { migrateWorkspace, validateWorkspace } from "./domain";
import { defaultWorkspace } from "./domain";
import type { WorkspaceData } from "./types";
import { cloudLoad, cloudSave, insideClaude } from "./claudeHost";

// "cloud": Claude 계정에 저장, "local": 이 브라우저에만 저장, "offline": Claude 안이지만 클라우드를 못 읽어서 이 브라우저에만 임시 저장
export let storageMode: "cloud" | "local" | "offline" = "local";

const DATABASE_NAME = "research-workspace";
const STORE_NAME = "workspace";
const RECORD_KEY = "project";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("이 브라우저에서는 IndexedDB를 사용할 수 없습니다."));
      return;
    }
    const request = indexedDB.open(DATABASE_NAME, 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("저장소를 열지 못했습니다."));
  });
}

async function loadLocal(): Promise<WorkspaceData> {
  const db = await openDatabase();
  try {
    const value = await new Promise<unknown>((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(RECORD_KEY);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("저장 데이터를 읽지 못했습니다."));
    });
    if (value === undefined) return defaultWorkspace();
    const workspace = migrateWorkspace(value);
    if (
      typeof value === "object" &&
      value !== null &&
      "schemaVersion" in value &&
      value.schemaVersion !== workspace.schemaVersion
    ) {
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, "readwrite");
        transaction.objectStore(STORE_NAME).put(workspace, RECORD_KEY);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error ?? new Error("마이그레이션 데이터를 저장하지 못했습니다."));
        transaction.onabort = () => reject(transaction.error ?? new Error("마이그레이션 저장이 취소되었습니다."));
      });
    }
    return workspace;
  } finally {
    db.close();
  }
}

async function saveLocal(validated: WorkspaceData): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).put(validated, RECORD_KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("저장하지 못했습니다."));
      transaction.onabort = () => reject(transaction.error ?? new Error("저장이 취소되었습니다."));
    });
  } finally {
    db.close();
  }
}

export async function loadWorkspace(): Promise<WorkspaceData> {
  if (!insideClaude()) {
    storageMode = "local";
    return loadLocal();
  }
  const cloud = await cloudLoad();
  if (cloud.status === "found") {
    storageMode = "cloud";
    return migrateWorkspace(JSON.parse(cloud.json));
  }
  if (cloud.status === "empty") {
    storageMode = "cloud";
    try {
      return await loadLocal();
    } catch {
      return defaultWorkspace();
    }
  }
  storageMode = "offline";
  try {
    return await loadLocal();
  } catch {
    return defaultWorkspace();
  }
}

export async function saveWorkspace(data: WorkspaceData): Promise<void> {
  const validated = validateWorkspace(data);
  if (storageMode === "cloud") {
    await cloudSave(JSON.stringify(validated));
    await saveLocal(validated).catch(() => undefined);
    return;
  }
  await saveLocal(validated);
}
