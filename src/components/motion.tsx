'use client';

import Link from 'next/link';
import { useRef } from 'react';
import type { CSSProperties, PointerEvent, ReactNode } from 'react';
import clsx from 'clsx';

/**
 * 鼠标跟随柔光（Spotlight）—— 只写 CSS 变量，不触发 React 重渲染。
 * 光斑样式完全由 CSS 控制，仅在 @media (hover: hover) 下显现，触屏不粘滞。
 */
function useSpotlight<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const onPointerMove = (e: PointerEvent<T>) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${(e.clientX - r.left).toFixed(1)}px`);
    el.style.setProperty('--my', `${(e.clientY - r.top).toFixed(1)}px`);
  };
  return { ref, onPointerMove };
}

export function SpotlightBox({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  const s = useSpotlight<HTMLDivElement>();
  return (
    <div ref={s.ref} onPointerMove={s.onPointerMove} style={style} className={clsx('spotlight-card', className)}>
      <span aria-hidden className="spotlight-fill" />
      {children}
    </div>
  );
}

export function SpotlightLink({ href, children, className, style }: { href: string; children: ReactNode; className?: string; style?: CSSProperties }) {
  const s = useSpotlight<HTMLAnchorElement>();
  return (
    <Link href={href} ref={s.ref} onPointerMove={s.onPointerMove} style={style} className={clsx('spotlight-card', className)}>
      <span aria-hidden className="spotlight-fill" />
      {children}
    </Link>
  );
}
