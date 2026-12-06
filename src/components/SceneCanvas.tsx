import React, { useEffect, useRef, useState } from 'react';
import type { MapLevel } from '../types';

interface SceneCanvasProps {
  map: MapLevel;
  restoration: number; // 0..100
  className?: string;
  interactiveFog?: boolean;
  children?: React.ReactNode;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  hue: string;
}

export const SceneCanvas: React.FC<SceneCanvasProps> = ({
  map,
  restoration,
  className = '',
  interactiveFog = true,
  children,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [map.id]);

  // Procedural particle & atmospheric lighting overlay
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let width = 0;
    let height = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const theme = map.particleTheme;
    const count = prefersReduced ? 14 : theme === 'stars' || theme === 'cosmos' ? 68 : 42;

    const paletteMap: Record<string, string[]> = {
      sand: ['212,163,115', '244,225,193', '196,154,108'],
      wheat: ['238,200,120', '212,163,115', '255,238,195'],
      godrays: ['255,232,185', '212,163,115', '255,246,220'],
      stars: ['255,248,230', '200,220,255', '212,163,115'],
      oasis: ['210,235,190', '212,163,115', '170,220,200'],
      mist: ['230,240,242', '244,241,234', '212,163,115'],
      lanterns: ['255,195,120', '235,140,80', '255,228,175'],
      petals: ['168,188,120', '230,205,160', '244,241,234'],
      lighthouse: ['220,235,245', '255,238,190', '180,210,225'],
      twilight: ['225,232,245', '212,163,115', '195,210,230'],
      dustmotes: ['248,232,198', '212,163,115', '255,248,235'],
      cosmos: ['240,245,255', '212,163,115', '175,205,255'],
    };
    const colors = paletteMap[theme] || paletteMap.sand;

    const particles: Particle[] = Array.from({ length: count }, () => {
      const isSky = theme === 'stars' || theme === 'cosmos';
      const isRising = theme === 'lanterns' || theme === 'oasis';
      return {
        x: Math.random() * width,
        y: isSky ? Math.random() * height * 0.72 : Math.random() * height,
        vx: isSky
          ? 0.03
          : theme === 'sand'
            ? 0.45 + Math.random() * 0.7
            : theme === 'wheat' || theme === 'petals'
              ? 0.25 + Math.random() * 0.45
              : (Math.random() - 0.5) * 0.25,
        vy: isSky
          ? 0
          : isRising
            ? -(0.2 + Math.random() * 0.45)
            : theme === 'sand'
              ? (Math.random() - 0.5) * 0.18
              : (Math.random() - 0.3) * 0.25,
        size: isSky
          ? 0.8 + Math.random() * 1.9
          : theme === 'lanterns'
            ? 2 + Math.random() * 2.8
            : theme === 'petals'
              ? 2.2 + Math.random() * 2.6
              : 1.2 + Math.random() * 2.2,
        alpha: 0.2 + Math.random() * 0.65,
        phase: Math.random() * Math.PI * 2,
        hue: colors[Math.floor(Math.random() * colors.length)],
      };
    });

    let t = 0;

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      t += prefersReduced ? 0.002 : 0.016;

      // Tyndall volumetric god rays
      if (theme === 'godrays' || theme === 'dustmotes' || theme === 'wheat' || theme === 'sand') {
        const rayStrength = theme === 'godrays' ? 0.16 : 0.08;
        const glowBoost = 0.4 + (restoration / 100) * 0.6;
        for (let i = 0; i < 3; i++) {
          const xStart = width * (0.18 + i * 0.28) + Math.sin(t * 0.35 + i) * 18;
          const grad = ctx.createLinearGradient(xStart, 0, xStart + width * 0.18, height);
          grad.addColorStop(0, `rgba(255, 236, 194, ${rayStrength * glowBoost})`);
          grad.addColorStop(0.6, `rgba(212, 163, 115, ${rayStrength * 0.4 * glowBoost})`);
          grad.addColorStop(1, 'rgba(212, 163, 115, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(xStart, 0);
          ctx.lineTo(xStart + width * 0.11, 0);
          ctx.lineTo(xStart + width * 0.32, height);
          ctx.lineTo(xStart + width * 0.12, height);
          ctx.closePath();
          ctx.fill();
        }
      }

      // Sweeping ancient harbor lighthouse beam
      if (theme === 'lighthouse') {
        const originX = width * 0.22;
        const originY = height * 0.42;
        const angle = -0.18 + Math.sin(t * 0.55) * 0.36;
        const beamLen = width * 0.9;
        const spread = 0.11;
        const grad = ctx.createRadialGradient(originX, originY, 4, originX, originY, beamLen);
        grad.addColorStop(0, 'rgba(255, 240, 195, 0.42)');
        grad.addColorStop(0.35, 'rgba(255, 232, 175, 0.12)');
        grad.addColorStop(1, 'rgba(255, 232, 175, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(originX, originY);
        ctx.lineTo(originX + Math.cos(angle - spread) * beamLen, originY + Math.sin(angle - spread) * beamLen);
        ctx.lineTo(originX + Math.cos(angle + spread) * beamLen, originY + Math.sin(angle + spread) * beamLen);
        ctx.closePath();
        ctx.fill();

        // Warm beacon point
        ctx.fillStyle = 'rgba(255, 245, 210, 0.85)';
        ctx.beginPath();
        ctx.arc(originX, originY, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Lake dawn mist ribbons
      if (theme === 'mist') {
        for (let i = 0; i < 2; i++) {
          const yBand = height * (0.58 + i * 0.16);
          const xOffset = Math.sin(t * 0.25 + i * 2) * 40;
          const grad = ctx.createLinearGradient(0, yBand - 30, 0, yBand + 45);
          grad.addColorStop(0, 'rgba(244, 241, 234, 0)');
          grad.addColorStop(0.5, 'rgba(244, 241, 234, 0.09)');
          grad.addColorStop(1, 'rgba(244, 241, 234, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(xOffset - 40, yBand - 30, width + 80, 75);
        }
      }

      // Draw particles
      for (const p of particles) {
        if (!prefersReduced) {
          p.x += p.vx;
          p.y += p.vy + (theme === 'petals' ? Math.sin(t + p.phase) * 0.25 : 0);
          if (p.x > width + 10) p.x = -10;
          if (p.x < -10) p.x = width + 10;
          if (p.y > height + 10) p.y = -10;
          if (p.y < -10) p.y = height + 10;
        }
        const twinkle =
          theme === 'stars' || theme === 'cosmos' || theme === 'lanterns'
            ? 0.45 + 0.55 * Math.sin(t * 2.2 + p.phase)
            : 0.7 + 0.3 * Math.sin(t * 1.4 + p.phase);

        const a = p.alpha * twinkle * (0.35 + (restoration / 100) * 0.65);

        if (theme === 'petals') {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(t * 0.6 + p.phase);
          ctx.fillStyle = `rgba(${p.hue}, ${a.toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size * 1.6, p.size * 0.65, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          ctx.fillStyle = `rgba(${p.hue}, ${a.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Subtle rising campfire ember sparks on Canaan night
      if (theme === 'stars' && !prefersReduced) {
        const baseX = width * 0.5;
        const baseY = height * 0.88;
        const glow = ctx.createRadialGradient(baseX, baseY, 4, baseX, baseY, width * 0.16);
        glow.addColorStop(0, `rgba(235, 145, 70, ${0.18 + Math.sin(t * 4) * 0.04})`);
        glow.addColorStop(1, 'rgba(235, 145, 70, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, height * 0.55, width, height * 0.45);
      }

      if (!prefersReduced) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [map.particleTheme, restoration]);

  // Restoration dust/fog-of-war progression (0% = muted dusty ruins, 100% = full-color HD)
  const pct = Math.max(0, Math.min(100, restoration)) / 100;
  const fogGrayscale = interactiveFog ? (1 - pct) * 0.78 : 0;
  const fogSepia = interactiveFog ? (1 - pct) * 0.28 : 0;
  const fogBlur = interactiveFog ? (1 - pct) * 2.2 : 0;
  const fogBrightness = interactiveFog ? 0.68 + pct * 0.32 : 1;
  const dustOpacity = interactiveFog ? (1 - pct) * 0.42 : 0;

  return (
    <div
      className={`relative overflow-hidden select-none bg-[#1B263B] ${className}`}
      style={{ backgroundImage: map.fallbackGradient }}
    >
      {!imgError && (
        <img
          src={map.imageUrl}
          alt={`${map.title} — ${map.region}`}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover transition-[filter,transform] duration-700 ease-out"
          style={{
            filter: `${map.imageFilter} grayscale(${fogGrayscale.toFixed(2)}) sepia(${fogSepia.toFixed(2)}) brightness(${fogBrightness.toFixed(2)}) blur(${fogBlur.toFixed(1)}px)`,
            transform: `scale(${interactiveFog ? (1.03 - pct * 0.03).toFixed(3) : 1})`,
          }}
        />
      )}

      {/* Bespoke per-map atmospheric color tint */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{ background: map.tintOverlay }}
      />

      {/* Dust veil that lifts as the map is restored */}
      {dustOpacity > 0.01 && (
        <div
          className="pointer-events-none absolute inset-0 transition-opacity duration-700"
          style={{
            opacity: dustOpacity,
            background:
              'radial-gradient(circle at 50% 45%, rgba(210,196,174,0.18) 0%, rgba(13,27,42,0.72) 100%)',
          }}
        />
      )}

      {/* Procedural particle & light-beam Canvas layer */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
      />

      {/* Readability scrim for bottom captions */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#0D1B2A]/85 via-[#0D1B2A]/35 to-transparent" />

      {children}
    </div>
  );
};
