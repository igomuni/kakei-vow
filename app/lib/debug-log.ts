// 調べもの用の記録（iPhone でログイン直後に固まる件など）。
// 設定の「調べもの用の記録」か、URL の ?debug=1 で有効、?debug=0 で無効。端末に覚えておく。
// 記録するのは、読み込みの各段階の時刻・画面が止まっていた時間・タップが届いた時刻・画面の出入りだけ。
// 家計のデータ（店名・金額・メモ）は記録しない。記録は端末のメモリにだけ置き、どこにも送らない。

export type DebugEntry = { ms: number; clock: string; text: string };

const KEY = "kakei:debug";
const MAX = 400;
const BEAT_MS = 100; // 画面の合図の間隔
const STALL_MS = 300; // 合図がこれ以上遅れたら「止まっていた」と記録する
const SLOW_MS = 30; // 計算がこれ以上かかったら記録する

let on = false;
let wired = false;
const entries: DebugEntry[] = [];
const listeners = new Set<() => void>();

export const debugOn = (): boolean => on;

function clock(d: Date): string {
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

function changed() {
  for (const f of listeners) f();
}

export function dlog(text: string): void {
  if (!on) return;
  entries.push({ ms: performance.now(), clock: clock(new Date()), text });
  if (entries.length > MAX) entries.splice(0, entries.length - MAX);
  changed();
}

// 計算にかかった時間を測る（記録が無効なら、そのまま呼ぶだけ）
export function dtime<T>(label: string, f: () => T): T {
  if (!on) return f();
  const t0 = performance.now();
  const v = f();
  const ms = performance.now() - t0;
  if (ms >= SLOW_MS) dlog(`計算 ${label}: ${Math.round(ms)}ms`);
  return v;
}

export const debugEntries = (): readonly DebugEntry[] => entries;

export function subscribeDebug(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

export function clearDebug(): void {
  entries.length = 0;
  changed();
}

export function debugText(): string {
  const head = [
    `kakei-vow 記録 ${new Date().toISOString()}`,
    `端末: ${navigator.userAgent}`,
    `画面: ${window.innerWidth}x${window.innerHeight} standalone=${matchMedia("(display-mode: standalone)").matches}`,
  ];
  return [...head, ...entries.map((e) => `${e.clock} +${(e.ms / 1000).toFixed(2)}s ${e.text}`)].join("\n");
}

// タップした場所の説明（ボタンの名前だけ。一覧の行の中身は書かない）
function describe(t: EventTarget | null): string {
  const el = t instanceof Element ? t : null;
  if (!el) return "?";
  const btn = el.closest("button, a, input, select, textarea, [role=tab], [role=button]");
  if (!btn) return el.closest("tr") ? "一覧の行" : el.tagName.toLowerCase();
  const name = btn.getAttribute("aria-label") || btn.getAttribute("title")
    || (btn.tagName === "BUTTON" || btn.getAttribute("role") === "tab" ? (btn.textContent ?? "").trim().slice(0, 16) : "");
  const dis = btn.matches(":disabled") ? "（押せない状態）" : "";
  return `${btn.tagName.toLowerCase()}${name ? ` 「${name}」` : ""}${dis}`;
}

function inPanel(t: EventTarget | null): boolean {
  return t instanceof Element && !!t.closest("[data-debug-panel]");
}

function wire() {
  if (wired) return;
  wired = true;
  // 画面の合図: 見えている間に合図が遅れたら、その間は画面が止まっていた（タップに応えられない）
  let last = performance.now();
  let visible = document.visibilityState === "visible";
  setInterval(() => {
    const now = performance.now();
    const gap = now - last;
    last = now;
    if (on && visible && document.visibilityState === "visible" && gap > STALL_MS + BEAT_MS) {
      dlog(`画面が ${Math.round(gap)}ms 止まっていた`);
    }
  }, BEAT_MS);
  const opt = { capture: true, passive: true } as const;
  document.addEventListener("pointerdown", (e) => { if (!inPanel(e.target)) dlog(`タップ: ${describe(e.target)}`); }, opt);
  document.addEventListener("click", (e) => { if (!inPanel(e.target)) dlog(`クリック: ${describe(e.target)}`); }, opt);
  document.addEventListener("visibilitychange", () => {
    visible = document.visibilityState === "visible";
    last = performance.now();
    dlog(`画面が${visible ? "表に出た" : "裏に回った"}`);
  });
  window.addEventListener("focus", () => dlog("ウィンドウに戻った"));
  window.addEventListener("blur", () => dlog("ウィンドウを離れた"));
  window.addEventListener("pageshow", (e) => dlog(`ページ表示${e.persisted ? "（戻る操作から）" : ""}`));
}

export function setDebug(enable: boolean): void {
  try {
    if (enable) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {}
  if (enable === on) return;
  on = enable;
  if (on) {
    wire();
    dlog("記録を始めた");
  } else {
    changed();
  }
}

// 起動時に一度呼ぶ（URL の ?debug=1 / ?debug=0 を見て、覚えておいた設定を読む）
export function initDebug(): void {
  if (typeof window === "undefined") return;
  let want = false;
  try {
    const q = new URLSearchParams(location.search).get("debug");
    if (q === "1") localStorage.setItem(KEY, "1");
    if (q === "0") localStorage.removeItem(KEY);
    want = localStorage.getItem(KEY) === "1";
  } catch {}
  if (want) setDebug(true);
}

// モジュールを読んだ時点で始める（画面を描く前の時間も記録したいので）
initDebug();
