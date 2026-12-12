"use client";

// ブラウザの音声認識（Web Speech API）。対応していない端末では supported=false。
// iPhone の Safari でも使える。使えない端末は、キーボードのマイクで書き起こしてもらう。
//
// 2 回目以降も確実に始められるように:
// - 1 回ごとに新しい認識を作り、古い認識のイベント（遅れて来る onend など）では状態を変えない。
// - 止めるボタンでは、すぐに「聞いていない」状態に戻す（iPhone の Safari は stop() のあと
//   onend が来ないことがあり、待つと入力欄が読み取り専用のまま固まる）。少し待っても終わらなければ abort() する。
// - 始める前に、前の認識が残っていれば abort() する。start() が例外を投げても固まらない。
import { useCallback, useEffect, useRef, useState } from "react";
import { dlog } from "@/app/lib/debug-log";

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};
type RecognitionCtor = new () => Recognition;

// stop() のあと、この時間内に onend が来なければ abort() で捨てる
const STOP_GRACE_MS = 1500;

function ctor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function quietly(f: () => void) {
  try {
    f();
  } catch {
    // すでに終わった認識への stop/abort は無視する
  }
}

// 認識を止めて、イベントも外す（遅れて来ても何もしない）
function discard(r: Recognition) {
  r.onresult = null;
  r.onerror = null;
  r.onend = null;
  quietly(() => r.abort());
}

// onText: 確定した文字列を渡す。interim: 認識途中の文字列。
export function useSpeech(onText: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const rec = useRef<Recognition | null>(null); // いま聞いている認識
  const stopping = useRef<Recognition | null>(null); // 止めている途中の認識（最後の確定文を待つ）
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cb = useRef(onText);
  useEffect(() => {
    cb.current = onText;
  }, [onText]);

  useEffect(() => setSupported(ctor() !== null), []);

  const clearTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const finishStopping = useCallback(() => {
    clearTimer();
    const s = stopping.current;
    stopping.current = null;
    if (s) discard(s);
  }, []);

  const stop = useCallback(() => {
    const r = rec.current;
    rec.current = null;
    setListening(false);
    setInterim("");
    if (!r) return;
    finishStopping();
    // stop() は最後の確定文を返してから onend を出す。来なければ少し待って捨てる
    stopping.current = r;
    quietly(() => r.stop());
    timer.current = setTimeout(finishStopping, STOP_GRACE_MS);
  }, [finishStopping]);

  const start = useCallback(() => {
    const C = ctor();
    dlog("マイク: 始める");
    if (!C) return;
    setError("");
    // 前の認識が残っていれば捨てる（同時に 2 つは動かせない）
    if (rec.current) discard(rec.current);
    rec.current = null;
    finishStopping();

    const r = new C();
    r.lang = "ja-JP";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let live = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) cb.current(res[0].transcript);
        else live += res[0].transcript;
      }
      if (rec.current === r) setInterim(live);
    };
    r.onerror = (e) => {
      dlog(`マイク: エラー ${e.error}`);
      if (rec.current !== r) return;
      if (e.error === "aborted" || e.error === "no-speech") return; // onend で戻す
      setError(e.error === "not-allowed" ? "マイクの使用が許可されていません" : `音声認識エラー: ${e.error}`);
    };
    r.onend = () => {
      dlog("マイク: 終わった");
      if (stopping.current === r) {
        finishStopping();
        return;
      }
      if (rec.current !== r) return;
      rec.current = null;
      setListening(false);
      setInterim("");
    };
    rec.current = r;
    try {
      r.start();
      dlog("マイク: 聞き取りを開始した");
      setListening(true);
    } catch (err) {
      discard(r);
      rec.current = null;
      setListening(false);
      setError(`音声認識を始められませんでした: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [finishStopping]);

  useEffect(
    () => () => {
      clearTimer();
      if (rec.current) discard(rec.current);
      if (stopping.current) discard(stopping.current);
    },
    [],
  );

  return { supported, listening, interim, error, start, stop };
}
