'use client';

/**
 * AnimatedBeam — 照搬 Magic UI 的几何算法（container/from/to 三 ref + ResizeObserver
 * 实测端点中心 + 贝塞尔曲线路径），用原生 SVG/CSS 实现，零新增依赖。
 * 扩展：active 单次对齐脉冲、broken 中点断开回弹、reduced-motion 退静态。
 */
import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

export interface AnimatedBeamProps {
  containerRef: RefObject<HTMLElement | null>;
  fromRef: RefObject<HTMLElement | null>;
  toRef: RefObject<HTMLElement | null>;
  curvature?: number;
  reverse?: boolean;
  duration?: number;
  delay?: number;
  pathColor?: string;
  pathWidth?: number;
  pathOpacity?: number;
  gradientStartColor?: string;
  gradientStopColor?: string;
  startXOffset?: number;
  startYOffset?: number;
  endXOffset?: number;
  endYOffset?: number;
  active?: boolean;
  broken?: boolean;
  /** active/broken 变化时递增，用于重放单次动画 */
  runId?: number;
}

export default function AnimatedBeam({
  containerRef,
  fromRef,
  toRef,
  curvature = 0,
  reverse = false,
  duration = 4,
  delay = 0,
  pathColor = 'rgba(148,178,255,.22)',
  pathWidth = 1,
  pathOpacity = 1,
  gradientStartColor = '#609aff',
  gradientStopColor = '#22d3ee',
  startXOffset = 0,
  startYOffset = 0,
  endXOffset = 0,
  endYOffset = 0,
  active = false,
  broken = false,
  runId = 0,
}: AnimatedBeamProps) {
  const [pathD, setPathD] = useState('');
  const [length, setLength] = useState(0);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const pathEl = useRef<SVGPathElement>(null);
  const id = useRef(`beam-${Math.random().toString(36).slice(2, 9)}`).current;

  useEffect(() => {
    const measure = () => {
      const container = containerRef.current;
      const from = fromRef.current;
      const to = toRef.current;
      if (!container || !from || !to) return;

      const cr = container.getBoundingClientRect();
      const a = from.getBoundingClientRect();
      const b = to.getBoundingClientRect();
      setSize({ width: cr.width, height: cr.height });

      const startX = a.left - cr.left + a.width / 2 + startXOffset;
      const startY = a.top - cr.top + a.height / 2 + startYOffset;
      const endX = b.left - cr.left + b.width / 2 + endXOffset;
      const endY = b.top - cr.top + b.height / 2 + endYOffset;

      const controlY = startY - curvature;
      const controlX = endX - curvature * 0.35;
      const d = `M ${startX},${startY} C ${startX},${controlY} ${controlX},${controlY} ${endX},${endY}`;
      setPathD(d);
    };

    measure();
    const ro = new ResizeObserver(measure);
    if (containerRef.current) ro.observe(containerRef.current);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [containerRef, fromRef, toRef, curvature, startXOffset, startYOffset, endXOffset, endYOffset]);

  useEffect(() => {
    if (pathEl.current) setLength(pathEl.current.getTotalLength());
  }, [pathD]);

  if (!pathD) return null;

  const gradId = `${id}-grad`;
  const glowId = `${id}-glow`;
  const animKey = `${runId}-${active ? 'a' : 'i'}-${broken ? 'b' : 'o'}`;
  const pulseClass = broken ? 'beam-pulse beam-pulse--broken' : active ? 'beam-pulse beam-pulse--once' : 'beam-pulse';

  return (
    <svg
      className="beam-svg"
      width={size.width}
      height={size.height}
      viewBox={`0 0 ${size.width} ${size.height}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor={gradientStartColor} />
          <stop offset="100%" stopColor={gradientStopColor} />
        </linearGradient>
        <filter id={glowId} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="3" result="blur" />
        </filter>
      </defs>

      {/* 静态细轨：始终克制可见 */}
      <path
        d={pathD}
        fill="none"
        stroke={pathColor}
        strokeOpacity={pathOpacity}
        strokeWidth={pathWidth}
      />

      {/* 对齐脉冲：细光芯 + 柔光双层 */}
      <g key={animKey} className={pulseClass} style={{ '--beam-len': length, '--beam-delay': `${delay}s`, '--beam-dur': `${duration}s` } as React.CSSProperties}>
        <path
          ref={pathEl}
          d={pathD}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={pathWidth + 7}
          strokeOpacity={0.42}
          strokeLinecap="round"
          filter={`url(#${glowId})`}
          transform={reverse ? 'rotate(180deg)' : undefined}
        />
        <path
          d={pathD}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={pathWidth + 1}
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}
