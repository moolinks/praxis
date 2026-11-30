import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'praxis — 把任何材料变成一门课',
  description: '输入主题、长文或文档，得到一门结构化、可多轮追问的课。',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
