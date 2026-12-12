"use client";

// 調べもの用の記録の表示（記録が有効なときだけ、画面の右端に小さく出す。開くと見出しの下に出る）。
import { useEffect, useState, useSyncExternalStore } from "react";
import { clearDebug, debugEntries, debugOn, debugText, subscribeDebug } from "@/app/lib/debug-log";

let version = 0;
const subscribe = (f: () => void) => subscribeDebug(() => { version += 1; f(); });
const snapshot = () => version;

export default function DebugPanel() {
  useSyncExternalStore(subscribe, snapshot, () => 0);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  // 最初の描画はサーバーで作った HTML と合わせるため出さない
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || !debugOn()) return null;
  const list = debugEntries();

  const copy = async () => {
    const text = debugText();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  if (!open) {
    return (
      <button type="button" className="debug-chip" data-debug-panel onClick={() => setOpen(true)} aria-label="調べもの用の記録を開く">
        記録 {list.length}
      </button>
    );
  }
  return (
    <div className="debug-panel" data-debug-panel role="dialog" aria-label="調べもの用の記録">
      <div className="debug-actions">
        <b className="grow">記録 {list.length}</b>
        <button type="button" className="btn btn-sm" onClick={() => void copy()}>{copied ? "コピーした" : "コピー"}</button>
        <button type="button" className="btn btn-sm" onClick={clearDebug}>消す</button>
        <button type="button" className="btn btn-sm" onClick={() => setOpen(false)}>閉じる</button>
      </div>
      <ol className="debug-list">
        {[...list].reverse().map((e, i) => (
          <li key={list.length - i}><span className="num faint">{e.clock.slice(0, 12)}</span> {e.text}</li>
        ))}
      </ol>
    </div>
  );
}
