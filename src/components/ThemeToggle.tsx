'use client';

import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

/** 主题切换：写入 localStorage，并广播事件让 ECharts 等 canvas 组件重绘 */
export default function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const [dark, setDark] = useState(true);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setDark(document.documentElement.dataset.theme !== 'light');
    setMounted(true);
  }, []);

  const toggle = () => {
    const next = !dark;
    const root = document.documentElement;
    // 切换主题时短暂冻结过渡，避免全站颜色过渡一起拖影
    root.classList.add('theme-switching');
    setDark(next);
    root.dataset.theme = next ? 'dark' : 'light';
    try { localStorage.setItem('puhe-theme', next ? 'dark' : 'light'); } catch { /* ignore */ }
    void root.offsetHeight;
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('theme-switching')));
    window.dispatchEvent(new CustomEvent('puhe-theme-change', { detail: next ? 'dark' : 'light' }));
  };

  return (
    <button onClick={toggle} title={dark ? '切换到明亮模式' : '切换到深色模式'} aria-label="切换主题"
      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-ink-200/80 bg-surface px-2.5 text-ink-500 transition-[color,background-color,border-color] duration-150 hover:border-brand-300 hover:text-brand-700">
      {mounted && dark ? <Moon size={14} strokeWidth={1.8} /> : <Sun size={14} strokeWidth={1.8} />}
      {!compact && <span className="hidden text-[11.5px] font-medium xl:inline">{dark ? '深色' : '明亮'}</span>}
    </button>
  );
}
