"use client";

// 画面はすべてブラウザで組み立てる（データは利用者の Google ドライブにあり、静的書き出しには含めない）。
import { useEffect, useState } from "react";
import AppShell from "@/app/_components/AppShell";
import { IconMic } from "@/app/_components/Icons";

export default function Home() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) {
    return (
      <div className="splash" aria-label="読み込み中">
        <div className="brand-mark"><IconMic size={26} /></div>
      </div>
    );
  }
  return <AppShell />;
}
