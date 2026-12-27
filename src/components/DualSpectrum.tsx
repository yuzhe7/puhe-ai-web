'use client';

/**
 * 双谱对位雕塑 — 复用首页 Sculpture 的环面结点阵与投影语言，
 * 叠加供给侧 / 需求侧双轨道与中轴刻度，让登录动作「对齐」成为唯一高潮。
 */
import { useEffect, useRef } from 'react';

export type LoginPhase = 'idle' | 'validating' | 'matching' | 'aligned' | 'success' | 'error';

interface Props {
  phase: LoginPhase;
  focus: 'supply' | 'demand' | null;
  runId: number;
}

type Point = { x: number; y: number; z: number; r: number; alpha: number };

export default function DualSpectrum({ phase, focus, runId }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef({ phase, focus, runId });
  const viewRef = useRef({ angle: 0.25, tilt: -0.24, zoom: 1, align: 0, flash: 0, drag: null as { x: number; y: number; a: number; b: number } | null });

  useEffect(() => {
    const prev = stateRef.current;
    stateRef.current = { phase, focus, runId };
    if (phase === 'error' && prev.phase !== 'error') viewRef.current.flash = 1;
    if (runId !== prev.runId) viewRef.current.flash = 0;
  }, [phase, focus, runId]);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const tau = Math.PI * 2, sin = Math.sin, cos = Math.cos;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let seed = 324;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

    function center(t: number) {
      const r = 152 + 61 * cos(3 * t);
      return [r * cos(2 * t), r * sin(2 * t), 92 * sin(3 * t)];
    }
    const points: Point[] = [];
    const connections: number[][] = [];
    const bands = 42, steps = 260;
    for (let i = 0; i < steps; i++) {
      const t = i / steps * tau, [x, y, z] = center(t), [a, b, d] = center(t + .001);
      const len = Math.hypot(a - x, b - y, d - z), u = (a - x) / len, v = (b - y) / len, w = (d - z) / len, h = Math.hypot(u, v);
      for (let j = 0; j < bands; j++) {
        const p = tau * j / bands + t * 2.5, rr = 32 + 9 * sin(3 * t + .7) + random() * 3;
        const m = rr * cos(p), n = rr * sin(p), k = points.length;
        points.push({ x: x + (-v * m - u * w * n) / h, y: y + (u * m - v * w * n) / h, z: z + h * n, r: j % 6 === 0 ? 1.32 : .84, alpha: .94 });
        if (j % 2 === 0) connections.push([k, (k + bands) % (steps * bands)]);
        if (i % 4 === 0) connections.push([k, i * bands + (j + 1) % bands]);
      }
    }
    const satellites = points.length;
    for (let i = 0; i < 195; i++) {
      const a = random() * tau, r = 165 + random() * 136, z = (random() - .5) * 375;
      points.push({ x: r * cos(a), y: r * sin(a), z, r: i % 11 ? random() * 1.9 + .4 : 4 + random() * 4, alpha: .5 + random() * .45 });
    }
    for (let i = satellites; i < points.length; i++) {
      const a = points[i];
      for (let j = i + 1; j < points.length; j++) {
        const b = points[j];
        if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 115) connections.push([i, j]);
      }
    }
    const projected = points.map(() => ({ x: 0, y: 0, k: 1 }));
    const view = viewRef.current;
    let last = 0, visible = true, dirty = true, raf = 0;

    const draw = (now: number) => {
      const { phase: ph, focus: fo } = stateRef.current;
      const dt = Math.min(70, now - last || 16);
      last = now;
      if (!reduce && !view.drag) view.angle += dt * (ph === 'matching' || ph === 'aligned' ? .00022 : .000075);
      const targetAlign = ph === 'success' ? 1 : ph === 'aligned' || ph === 'matching' ? .72 : ph === 'error' ? .15 : 0;
      view.align += (targetAlign - view.align) * .08;
      const targetZoom = ph === 'success' ? 1.06 : ph === 'aligned' ? 1.03 : 1;
      view.zoom += (targetZoom - view.zoom) * .08;
      view.flash *= .9;

      const size = Math.min(1550, Math.round(Math.min(c.clientWidth, c.clientHeight) * Math.min(devicePixelRatio, 2)));
      if (!size) return;
      if (c.width !== size) c.width = c.height = size;
      ctx.setTransform(size / 690, 0, 0, size / 690, size / 2, size / 2);
      ctx.clearRect(-345, -345, 690, 690);

      const dark = document.documentElement.dataset.theme !== 'light';
      const l = cos(view.angle), m = sin(view.angle), s = sin(view.tilt), t = cos(view.tilt);
      const scale = view.zoom * (dark ? 1 : .96);

      points.forEach((p, i) => {
        const z = p.z * l + p.x * m, k = 920 / (1020 - (z * t + p.y * s)) * scale;
        const x = (p.x * l - p.z * m) * k, y = (p.y * t - z * s) * k;
        const v = projected[i];
        v.x = x * .94 + y * .34;
        v.y = y * .94 - x * .34;
        v.k = k;
      });

      // 中轴刻度在雕塑之后，作为静态对位基准
      ctx.save();
      ctx.strokeStyle = dark ? 'rgba(148,178,255,.13)' : 'rgba(40,58,130,.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, -292);
      ctx.lineTo(0, 292);
      ctx.stroke();
      for (let i = -7; i <= 7; i++) {
        const y = i * 36;
        ctx.beginPath();
        ctx.moveTo(i % 2 ? -3 : -7, y);
        ctx.lineTo(i % 2 ? 3 : 7, y);
        ctx.stroke();
      }
      ctx.restore();

      // 双谱轨道环：供给环与需求环，对齐时倾角向中轴收束
      const tiltOffset = (1 - view.align) * .42;
      const drawOrbit = (rot: number, color: string) => {
        ctx.save();
        ctx.rotate(rot);
        ctx.strokeStyle = color;
        ctx.lineWidth = .9;
        ctx.beginPath();
        ctx.ellipse(0, 0, 286, 132, 0, 0, tau);
        ctx.stroke();
        ctx.restore();
      };
      drawOrbit(-.38 - tiltOffset, dark ? 'rgba(96,154,255,.19)' : 'rgba(65,73,193,.15)');
      drawOrbit(.38 + tiltOffset, dark ? 'rgba(167,122,250,.17)' : 'rgba(124,77,214,.14)');

      const gradient = ctx.createLinearGradient(-205, -140, 235, 110);
      const isAligned = ph === 'aligned' || ph === 'success';
      if (isAligned && dark) {
        gradient.addColorStop(0, '#22d3ee');
        gradient.addColorStop(.42, '#4ea9ff');
        gradient.addColorStop(.8, '#8b7cff');
        gradient.addColorStop(1, '#a67afa');
      } else {
        gradient.addColorStop(0, dark ? '#349eea' : '#2b6fd6');
        gradient.addColorStop(.42, dark ? '#3845de' : '#3a48c4');
        gradient.addColorStop(.8, '#7346ed');
        gradient.addColorStop(1, '#a67afa');
      }

      ctx.strokeStyle = gradient;
      ctx.lineWidth = .8;
      for (let pass = 0; pass < 2; pass++) {
        ctx.beginPath();
        for (const [a, b] of connections) {
          if ((a >= satellites) !== !!pass) continue;
          ctx.moveTo(projected[a].x, projected[a].y);
          ctx.lineTo(projected[b].x, projected[b].y);
        }
        ctx.globalAlpha = (pass ? .20 : .34) * (fo ? 1.18 : 1) * (1 + view.align * .28);
        ctx.stroke();
      }
      ctx.fillStyle = gradient;
      for (let i = 0; i < points.length; i++) {
        const p = points[i], { x, y, k } = projected[i], r = p.r * k;
        ctx.globalAlpha = Math.min(1, p.alpha * (k - .45) * 1.55 * (fo ? 1.12 : 1));
        if (i < satellites) ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
        else {
          ctx.beginPath(); ctx.arc(x, y, r, 0, tau); ctx.fill();
          if (r > 3) { ctx.globalAlpha = .12; ctx.beginPath(); ctx.arc(x, y, r * 1.9, 0, tau); ctx.fill(); }
        }
      }
      ctx.globalAlpha = 1;

      // 失败：中轴一瞬淡红断点，不抖屏
      if (view.flash > .02) {
        ctx.strokeStyle = dark ? `rgba(248,113,113,${(view.flash * .75).toFixed(3)})` : `rgba(205,60,60,${(view.flash * .75).toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-12, 0);
        ctx.lineTo(12, 0);
        ctx.stroke();
      }
    };

    const loop = (now: number) => {
      if (visible && (dirty || (!reduce && now - last > 42))) {
        dirty = false;
        draw(now);
      }
      raf = requestAnimationFrame(loop);
    };

    const start = (e: PointerEvent) => {
      if (e.button !== 0 || !e.isPrimary) return;
      c.setPointerCapture(e.pointerId);
      view.drag = { x: e.clientX, y: e.clientY, a: view.angle, b: view.tilt };
    };
    const move = (e: PointerEvent) => {
      if (!view.drag || !e.isPrimary) return;
      view.angle = view.drag.a + (e.clientX - view.drag.x) / 120;
      view.tilt = Math.max(-.8, Math.min(.8, view.drag.b + (e.clientY - view.drag.y) / 120));
      dirty = true;
    };
    const end = () => { view.drag = null; };

    const obs = new IntersectionObserver(entries => { visible = entries[0].isIntersecting; });
    const ro = new ResizeObserver(() => { dirty = true; });
    obs.observe(c); ro.observe(c);
    c.addEventListener('pointerdown', start);
    c.addEventListener('pointermove', move);
    c.addEventListener('lostpointercapture', end);
    c.addEventListener('pointerup', end);
    const redraw = () => { dirty = true; };
    window.addEventListener('puhe-theme-change', redraw);
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      obs.disconnect(); ro.disconnect();
      c.removeEventListener('pointerdown', start); c.removeEventListener('pointermove', move);
      c.removeEventListener('lostpointercapture', end); c.removeEventListener('pointerup', end);
      window.removeEventListener('puhe-theme-change', redraw);
    };
  }, []);

  return <canvas ref={canvasRef} className="gate-canvas" aria-label="可拖动旋转的双谱知识网络雕塑" />;
}
