import type { NextConfig } from "next";

// GitHub Pages はサブパス（/kakei-vow）配信。ローカルでは空。
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  output: "export", // 静的エクスポート（サーバー処理なし）
  basePath,
  images: { unoptimized: true },
  trailingSlash: true,
};

export default nextConfig;
