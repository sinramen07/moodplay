import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MoodPlay — 미니멀 유튜브 플레이어",
  description:
    "썸네일 색감에 맞춰 원톤 배경이 부드럽게 변하는 미니멀 유튜브 재생목록 플레이어",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
