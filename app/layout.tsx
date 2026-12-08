import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "kakei-vow 音声家計簿",
  description: "音声入力のテキストを家計簿にする。データは自分の Google ドライブに保存。",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
