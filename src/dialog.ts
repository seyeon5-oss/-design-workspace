// Claude 아티팩트 안에서는 window.confirm / alert가 막혀 있어서, 화면 아래 알림으로 대신한다.
// 확인이 필요한 동작은 "같은 버튼을 한 번 더 누르면" 실행된다 (6초 안).
import { insideClaude } from "./claudeHost";

let pending: { message: string; until: number } | null = null;
let timer = 0;

function toast(message: string, kind: "info" | "confirm") {
  let box = document.getElementById("app-toast");
  if (!box) {
    box = document.createElement("div");
    box.id = "app-toast";
    box.setAttribute("role", "status");
    box.setAttribute("aria-live", "polite");
    document.body.appendChild(box);
  }
  box.className = kind === "confirm" ? "app-toast confirm" : "app-toast";
  box.textContent = message;
  box.hidden = false;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => { if (box) box.hidden = true; }, kind === "confirm" ? 6000 : 4500);
}

export function confirmAction(message: string): boolean {
  if (!insideClaude()) return window.confirm(message);
  const now = Date.now();
  if (pending && pending.message === message && now < pending.until) {
    pending = null;
    const box = document.getElementById("app-toast");
    if (box) box.hidden = true;
    return true;
  }
  pending = { message, until: now + 6000 };
  toast(`${message}\n→ 진행하려면 같은 버튼을 한 번 더 누르세요.`, "confirm");
  return false;
}

export function notify(message: string): void {
  if (!insideClaude()) {
    window.alert(message);
    return;
  }
  toast(message, "info");
}
