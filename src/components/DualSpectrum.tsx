'use client';

/**
 * 双谱对位雕塑 —— 恢复最初登录页的「两个旋转的圈」：
 * 1) 3D 环面结知识网络点阵（42 带 × 260 步 + 195 卫星点），缓慢自转、可拖拽旋转；
 * 2) 外侧供给环（蓝）与需求环（紫）两条倾斜轨道环持续反向旋转，带光点沿轨道巡行与彗尾弧光；
 * 3) 登录对齐（matching / aligned）时，两环倾角向中轴收束、点阵渐变为青色，形成对位高潮。
 */
import { useEffect, useRef } from 'react';

export type DualPhase = 'idle' | 'validating' | 'matching' | 'aligned' | 'success' | 'error';

interface Props {
  phase: DualPhase;
  focus?: 'supply' | 'demand' | null;
  runId?: number;
  className?: string;
}

type Point = { x: number; y: number; z: number; r: number; alpha: number };

export default function DualSpectrum({ phase, focus = null, runId = 0, className }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef({ phase, focus, runId });
  const viewRef = useRef({
    angle: 0.25, tilt: -0.24, zoom: 1, align: 0, flash: 0,
    orbitA: -0.38, orbitB: 0.38, phaseA: 0.6, phaseB: 3.4,
    drag: null as { x: number; y: number; a: number; b: number } | null,
  });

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

    const drawOrbitRing = (
      rot: number,
      phaseAngle: number,
      dir: 1 | -1,
      dark: boolean,
      align: number,
      tint: 'blue' | 'violet',
    ) => {
      const rx = 288, ry = 134;
      ctx.save();
      ctx.rotate(rot);

      // 轨道底环
      ctx.strokeStyle = tint === 'blue'
        ? (dark ? 'rgba(96, 162, 255, .34)' : 'rgba(65, 73, 193, .24)')
        : (dark ? 'rgba(167, 139, 250, .32)' : 'rgba(124, 77, 214, .22)');
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, tau);
      ctx.stroke();

      // 细密刻度点：让自转肉眼清晰可辨
      const ticks = 72;
      ctx.fillStyle = tint === 'blue'
        ? (dark ? 'rgba(143, 186, 255, .42)' : 'rgba(65, 73, 193, .32)')
        : (dark ? 'rgba(196, 174, 255, .40)' : 'rgba(124, 77, 214, .30)');
      for (let i = 0; i < ticks; i++) {
        const t = i / ticks * tau;
        ctx.fillRect(cos(t) * rx - .7, sin(t) * ry - .7, 1.4, 1.4);
      }

      // 彗尾弧光（沿椭圆参数角移动）
      const sweep = 1.25;
      const stepsArc = 28;
      const headColor = tint === 'blue'
        ? (dark ? '143, 196, 255' : '37, 99, 235')
        : (dark ? '206, 182, 255' : '124, 58, 237');
      const trailColor = tint === 'blue' ? '96, 162, 255' : '167, 122, 250';
      for (let s = 0; s < stepsArc; s++) {
        const p0 = phaseAngle - dir * (s / stepsArc) * sweep;
        const p1 = phaseAngle - dir * ((s + 1.4) / stepsArc) * sweep;
        const a = (1 - s / stepsArc);
        ctx.strokeStyle = `rgba(${s < 8 ? headColor : trailColor}, ${(a * a * 0.85).toFixed(3)})`;
        ctx.lineWidth = 0.8 + a * 1.6;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, p0, p1, dir < 0);
        ctx.stroke();
      }

      // 巡行光点（主星 + 伴星）
      const bead = (ang: number, r: number, halo: number) => {
        const x = cos(ang) * rx, y = sin(ang) * ry;
        ctx.fillStyle = `rgba(${headColor}, ${dark ? 0.14 : 0.12})`;
        ctx.beginPath(); ctx.arc(x, y, halo, 0, tau); ctx.fill();
        ctx.fillStyle = `rgba(${headColor}, .95)`;
        ctx.beginPath(); ctx.arc(x, y, r, 0, tau); ctx.fill();
      };
      bead(phaseAngle, 2.8 + align * 0.8, 8.5);
      bead(phaseAngle - dir * 2.4, 1.7, 4.5);
      ctx.restore();
    };

    const draw = (now: number) => {
      const { phase: ph, focus: fo } = stateRef.current;
      const dt = Math.min(70, now - last || 16);
      last = now;
      const aligningFast = ph === 'matching' || ph === 'aligned';
      if (!reduce && !view.drag) {
        view.angle += dt * (aligningFast ? 0.00022 : 0.000075);
        const ringSpeed = 1 - view.align * 0.65;
        view.orbitA -= dt * 0.000085 * ringSpeed;
        view.orbitB += dt * 0.000075 * ringSpeed;
        view.phaseA += dt * 0.00115 * ringSpeed;
        view.phaseB -= dt * 0.00098 * ringSpeed;
      }
      const targetAlign = ph === 'success' ? 1 : aligningFast ? 0.85 : ph === 'error' ? 0.15 : 0;
      view.align += (targetAlign - view.align) * 0.08;
      const targetZoom = ph === 'success' ? 1.06 : ph === 'aligned' ? 1.03 : 1;
      view.zoom += (targetZoom - view.zoom) * 0.08;
      view.flash *= 0.9;

      const size = Math.min(1550, Math.round(Math.min(c.clientWidth, c.clientHeight) * Math.min(devicePixelRatio, 2)));
      if (!size) return;
      if (c.width !== size || c.height !== size) c.width = c.height = size;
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

      // 中轴刻度基准
      ctx.save();
      ctx.strokeStyle = dark ? 'rgba(148,178,255,.14)' : 'rgba(40,58,130,.12)';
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

      // 两个旋转的圈：供给环（蓝）与需求环（紫），对齐时倾角向水平中轴收束
      const spread = 1 - view.align * 0.86;
      drawOrbitRing(-0.46 * spread + view.orbitA * 0.55, view.phaseA, 1, dark, view.align, 'blue');
      drawOrbitRing(0.46 * spread + view.orbitB * 0.55, view.phaseB, -1, dark, view.align, 'violet');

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
        ctx.globalAlpha = (pass ? .20 : .32) * (fo ? 1.18 : 1) * (1 + view.align * .28);
        ctx.stroke();
      }
      ctx.fillStyle = gradient;
      for (let i = 0; i < points.length; i++) {
        const p = points[i], { x, y, k } = projected[i], r = p.r * k;
        ctx.globalAlpha = Math.min(1, p.alpha * (k - .45) * 1.5 * (fo ? 1.12 : 1));
        if (i < satellites) ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
        else {
          ctx.beginPath(); ctx.arc(x, y, r, 0, tau); ctx.fill();
          if (r > 3) { ctx.globalAlpha = .12; ctx.beginPath(); ctx.arc(x, y, r * 1.9, 0, tau); ctx.fill(); }
        }
      }
      ctx.globalAlpha = 1;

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
      try { c.setPointerCapture(e.pointerId); } catch { /* ignore */ }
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

  return <canvas ref={canvasRef} className={className} aria-label="可拖动旋转的双谱双环知识网络" />;
}
