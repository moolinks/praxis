import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'praxis — 个人知识工作台',
  description: '把主题、文本或文档变成一门课，边学边写代码，学习痕迹长期沉淀。',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" data-theme="light" suppressHydrationWarning>
      <head>
        <script
          // Apply the saved theme before paint to avoid a flash.
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('praxis:theme')||'light';document.documentElement.dataset.theme=t}catch(e){}`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
