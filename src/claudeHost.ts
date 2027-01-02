// Claude 아티팩트 안에서 돌 때 쓰는 기능 (AI, 저장, 파일 내보내기).
// GitHub Pages 등 다른 곳에서는 window.claude가 없어서 전부 기존 방식으로 동작한다.

type ClaudeWindow = Window & { claude?: { use?: (name: string) => Promise<unknown> } };

export function insideClaude(): boolean {
  return typeof (window as ClaudeWindow).claude?.use === "function";
}

const cache = new Map<string, Promise<unknown>>();

export function claudeUse<T = unknown>(name: string): Promise<T | null> {
  if (!insideClaude()) return Promise.resolve(null);
  if (!cache.has(name)) {
    const use = (window as ClaudeWindow).claude!.use!;
    cache.set(name, use(name).catch(() => null));
  }
  return cache.get(name) as Promise<T | null>;
}

// ---------- AI (sample) ----------
interface SampleResult {
  text: string;
  truncated?: boolean;
  sources?: { url: string; title?: string }[];
}
type SampleFn = ((input: string, opts?: Record<string, unknown>) => Promise<SampleResult>) & {
  limits?: () => Promise<{ webSearch?: boolean; images?: boolean }>;
};

export async function claudeSample(): Promise<SampleFn | null> {
  return claudeUse<SampleFn>("sample");
}

let searchCheck: Promise<boolean> | null = null;
export function claudeCanSearch(): Promise<boolean> {
  if (!searchCheck) {
    searchCheck = claudeSample()
      .then(async (sample) => !!sample?.limits && !!(await sample.limits())?.webSearch)
      .catch(() => false);
  }
  return searchCheck;
}

export async function askClaude(prompt: string, webSearch: boolean): Promise<{ text: string; links: { title: string; url: string }[]; searched: boolean }> {
  const sample = await claudeSample();
  if (!sample) throw new Error("Claude AI를 쓸 수 없어요. 페이지를 새로고침해 주세요.");
  const search = webSearch && (await claudeCanSearch());
  try {
    const result = await sample(prompt, { modelTier: "default", ...(search ? { webSearch: true } : {}) });
    const links = (result.sources ?? [])
      .filter((source) => typeof source.url === "string" && source.url.startsWith("https://"))
      .map((source) => ({ title: source.title || source.url, url: source.url }));
    return { text: (result.text ?? "").trim(), links, searched: search };
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === "not_granted") throw new Error("Claude AI 사용을 허락해야 쓸 수 있어요. 다시 눌러서 허락해 주세요.");
    if (code === "rate_limited") throw new Error("잠깐 너무 많이 썼어요. 1분쯤 뒤에 다시 눌러 주세요.");
    throw new Error((error as { message?: string })?.message || "Claude AI 요청에 실패했어요.");
  }
}

// ---------- 파일 내보내기 ----------
interface DownloadsNs {
  save: (request: { filename: string; data: string | Blob | ArrayBuffer }) => Promise<{ status: string }>;
}

export async function saveFile(filename: string, data: Blob | string): Promise<void> {
  if (insideClaude()) {
    const downloads = await claudeUse<DownloadsNs>("downloads");
    if (downloads) {
      try {
        await downloads.save({ filename, data });
      } catch (error) {
        const code = (error as { code?: string })?.code;
        if (code !== "declined") throw new Error("파일을 저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.");
      }
      return;
    }
  }
  const blob = typeof data === "string" ? new Blob([data]) : data;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- 클라우드 저장 (db) ----------
interface DocSnap { exists: boolean; data: () => Record<string, unknown>; metadata?: { fromCache?: boolean } }
interface DocRef { get: () => Promise<DocSnap>; set: (value: Record<string, unknown>) => Promise<void>; delete: () => Promise<void> }
interface DbNs { doc: (path: string) => DocRef }
interface UserNs { id: () => Promise<string> }

const CHUNK = 300_000;

async function cloudBase(): Promise<{ db: DbNs; base: string } | null> {
  if (!insideClaude()) return null;
  const [db, user] = await Promise.all([claudeUse<DbNs>("db"), claudeUse<UserNs>("user")]);
  if (!db || !user) return null;
  const id = await user.id();
  if (!id) return null;
  return { db, base: `data/users/${id}` };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("timeout")), ms);
    promise.then((value) => { window.clearTimeout(timer); resolve(value); }, (error) => { window.clearTimeout(timer); reject(error); });
  });
}

export type CloudLoad = { status: "found"; json: string } | { status: "empty" } | { status: "unavailable" };

let lastChunks: string[] = [];

export async function cloudLoad(): Promise<CloudLoad> {
  try {
    const cloud = await withTimeout(cloudBase(), 15000);
    if (!cloud) return { status: "unavailable" };
    const meta = await withTimeout(cloud.db.doc(`${cloud.base}/workspace-meta`).get(), 10000);
    if (!meta.exists) {
      // 캐시에서만 비어 보이면 아직 모르는 상태라 저장하지 않는다.
      return meta.metadata?.fromCache ? { status: "unavailable" } : { status: "empty" };
    }
    const count = Number(meta.data().count) || 0;
    const parts: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const snap = await withTimeout(cloud.db.doc(`${cloud.base}/workspace-${index}`).get(), 10000);
      if (!snap.exists) return { status: "unavailable" };
      parts.push(String(snap.data().text ?? ""));
    }
    lastChunks = parts;
    return { status: "found", json: parts.join("") };
  } catch {
    return { status: "unavailable" };
  }
}

let writing: Promise<void> = Promise.resolve();

export function cloudSave(json: string): Promise<void> {
  writing = writing.catch(() => undefined).then(async () => {
    const cloud = await cloudBase();
    if (!cloud) throw new Error("클라우드 저장을 쓸 수 없어요.");
    const chunks: string[] = [];
    for (let start = 0; start < json.length; start += CHUNK) chunks.push(json.slice(start, start + CHUNK));
    if (!chunks.length) chunks.push("");
    for (let index = 0; index < chunks.length; index += 1) {
      if (lastChunks[index] !== chunks[index]) await cloud.db.doc(`${cloud.base}/workspace-${index}`).set({ text: chunks[index] });
    }
    await cloud.db.doc(`${cloud.base}/workspace-meta`).set({ count: chunks.length, savedAt: new Date().toISOString() });
    for (let index = chunks.length; index < lastChunks.length; index += 1) {
      await cloud.db.doc(`${cloud.base}/workspace-${index}`).delete().catch(() => undefined);
    }
    lastChunks = chunks;
  });
  return writing;
}
