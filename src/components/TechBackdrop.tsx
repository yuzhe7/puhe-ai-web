'use client';

import { useEffect, useRef } from 'react';

/**
 * 极克制的静态环境背景：
 * - 仅在视口或主题变化时绘制一次稀疏节点纹理，无常驻 requestAnimationFrame 循环，零持续 CPU/GPU 占用
 * - 去掉网格与扫描线叠加，避免干扰正文与表格阅读
 */
export default function TechBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const draw = () => {
      let seed = 20261104;
      const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const dark = document.documentElement.dataset.theme !== 'light';
      const count = Math.max(18, Math.min(44, Math.round((width * height) / 42000)));
      const pts = Array.from({ length: count }, () => ({ x: rand() * width, y: rand() * height * 0.68, r: 0.8 + rand() * 0.9 }));
      ctx.lineWidth = 0.6;
      for (let i = 0; i < pts.length; i += 1) {
        for (let j = i + 1; j < pts.length; j += 1) {
          const dx = pts[i].x - pts[j].x, dy = pts[i].y - pts[j].y;
          const d2 = dx * dx + dy * dy;
          if (d2 > 22000) continue;
          const a = (1 - Math.sqrt(d2) / 150) * (dark ? 0.055 : 0.05);
          ctx.strokeStyle = dark ? `rgba(122, 152, 252, ${a.toFixed(3)})` : `rgba(54, 88, 238, ${a.toFixed(3)})`;
          ctx.beginPath(); ctx.moveTo(pts[i].x, pts[i].y); ctx.lineTo(pts[j].x, pts[j].y); ctx.stroke();
        }
      }
      for (const p of pts) {
        ctx.fillStyle = dark ? 'rgba(122, 152, 252, .14)' : 'rgba(54, 88, 238, .12)';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      }
    };

    draw();
    window.addEventListener('resize', draw);
    window.addEventListener('puhe-theme-change', draw);
    return () => {
      window.removeEventListener('resize', draw);
      window.removeEventListener('puhe-theme-change', draw);
    };
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div className="hero-glow absolute inset-x-0 top-0 h-[420px] opacity-80" />
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
}
