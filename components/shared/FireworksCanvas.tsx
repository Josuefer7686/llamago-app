'use client';

import { useEffect, useRef } from 'react';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  alpha: number;
  decay: number;
  color: string;
  size: number;
  trailX: number;
  trailY: number;
}

const FESTIVE_PALETTES = [
  ['#FFEB12', '#FFF59D', '#F59E0B'],
  ['#FF4D8D', '#FB7185', '#FFEB12'],
  ['#38BDF8', '#7DD3FC', '#E0F2FE'],
  ['#34D399', '#6EE7B7', '#FFEB12'],
  ['#A78BFA', '#F472B6', '#FDE047'],
  ['#FB923C', '#FDBA74', '#FEF08A'],
];

/**
 * Fuegos artificiales multicolores en Canvas 2D (60fps, sin re-renders de React).
 * Respeta prefers-reduced-motion y pausa cuando la pestaña no está visible.
 */
export function FireworksCanvas({
  density = 'map',
  oneShot = false,
  className = '',
}: {
  density?: 'map' | 'card' | 'subtle';
  oneShot?: boolean;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const particles: Particle[] = [];

    const spawnBurst = (cx?: number, cy?: number) => {
      const palette = FESTIVE_PALETTES[Math.floor(Math.random() * FESTIVE_PALETTES.length)];
      const x = cx ?? width * (0.14 + Math.random() * 0.72);
      const y =
        cy ??
        (density === 'map'
          ? height * (0.12 + Math.random() * 0.36)
          : height * (0.18 + Math.random() * 0.62));
      const count = density === 'subtle' ? 12 : density === 'map' ? 20 : 16;
      const baseSpeed = density === 'subtle' ? 0.9 : density === 'map' ? 1.4 : 1.1;

      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.16;
        const speed = baseSpeed * (0.45 + Math.random() * 1.15);
        particles.push({
          x,
          y,
          trailX: x,
          trailY: y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          alpha: 1,
          decay: 0.013 + Math.random() * 0.011,
          color: palette[i % palette.length],
          size: density === 'map' ? 1.5 + Math.random() * 1.3 : 1.2 + Math.random() * 1.1,
        });
      }
    };

    if (reduceMotion) {
      spawnBurst(width * 0.28, height * 0.34);
      spawnBurst(width * 0.74, height * 0.46);
      for (let step = 0; step < 12; step++) {
        for (const p of particles) {
          p.x += p.vx * 1.5;
          p.y += p.vy * 1.5;
        }
      }
      for (const p of particles) {
        ctx.globalAlpha = 0.65;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      return () => ro.disconnect();
    }

    spawnBurst(width * 0.28, height * 0.26);
    if (density !== 'subtle' || oneShot) {
      spawnBurst(width * 0.72, height * 0.34);
    }

    let rafId = 0;
    let lastSpawn = performance.now();
    const spawnInterval = density === 'subtle' ? 2400 : density === 'map' ? 1350 : 1500;

    const tick = (now: number) => {
      if (document.hidden) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.fillRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'lighter';

      if (!oneShot && now - lastSpawn > spawnInterval) {
        lastSpawn = now;
        spawnBurst();
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.trailX = p.x;
        p.trailY = p.y;
        p.vx *= 0.965;
        p.vy = p.vy * 0.965 + 0.028;
        p.x += p.vx;
        p.y += p.vy;
        p.alpha -= p.decay;

        if (p.alpha <= 0.02) {
          particles.splice(i, 1);
          continue;
        }

        ctx.globalAlpha = Math.max(0, p.alpha * 0.65);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size * 0.85;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.trailX, p.trailY);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();

        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }

      if (oneShot && particles.length === 0) {
        ctx.clearRect(0, 0, width, height);
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [density, oneShot]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}
    />
  );
}
