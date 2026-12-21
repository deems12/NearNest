import { useRef, useState } from 'react';
import { motion, AnimatePresence, useMotionValue, useSpring } from 'framer-motion';
import { Heart, Check, Share2 } from 'lucide-react';

/** Exact D3 Motion spring presets (stiffness / damping). */
export const SPRINGS = {
  follow: { type: 'spring', stiffness: 900, damping: 50, mass: 0.8 },
  settle: { type: 'spring', stiffness: 280, damping: 22, mass: 0.9 },
  soft: { type: 'spring', stiffness: 260, damping: 24, mass: 1 },
  lead: { type: 'spring', stiffness: 620, damping: 36, mass: 0.8 },
  trail: { type: 'spring', stiffness: 190, damping: 19, mass: 1 },
  pop: { type: 'spring', stiffness: 520, damping: 16, mass: 0.7 },
};

/**
 * MagneticButton — tracks pointer offset inside button bounds with
 * spring-follow outer lift and subtle inner parallax depth.
 */
export function MagneticButton({
  children,
  className = '',
  innerClassName = '',
  onClick,
  type = 'button',
  disabled = false,
  strength = 0.28,
  title,
}) {
  const ref = useRef(null);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const ix = useMotionValue(0);
  const iy = useMotionValue(0);

  const sx = useSpring(mx, SPRINGS.follow);
  const sy = useSpring(my, SPRINGS.follow);
  const six = useSpring(ix, SPRINGS.follow);
  const siy = useSpring(iy, SPRINGS.follow);

  const handleMove = (e) => {
    if (disabled || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    mx.set(dx * strength);
    my.set(dy * strength);
    ix.set(dx * (strength * 0.45));
    iy.set(dy * (strength * 0.45));
  };

  const handleLeave = () => {
    mx.set(0);
    my.set(0);
    ix.set(0);
    iy.set(0);
  };

  return (
    <motion.button
      ref={ref}
      type={type}
      disabled={disabled}
      title={title}
      onClick={onClick}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      whileTap={disabled ? undefined : { scale: 0.96 }}
      style={{ x: sx, y: sy }}
      className={className}
    >
      <motion.span
        style={{ x: six, y: siy }}
        className={`inline-flex items-center justify-center gap-2 ${innerClassName}`}
      >
        {children}
      </motion.span>
    </motion.button>
  );
}

/**
 * LikeBurstButton — tactile heart toggle with spring-pop scale and
 * 6 radial bursting particles on save.
 */
export function LikeBurstButton({ active, onClick, label, className = '', size = 'md' }) {
  const [burstId, setBurstId] = useState(0);

  const handleClick = (e) => {
    e.stopPropagation();
    if (!active) setBurstId((b) => b + 1);
    onClick?.(e);
  };

  const angles = [0, 60, 120, 180, 240, 300];
  const dim = size === 'sm' ? 'h-8 w-8' : 'px-4 py-2.5';

  return (
    <motion.button
      type="button"
      onClick={handleClick}
      whileTap={{ scale: 0.88 }}
      transition={SPRINGS.pop}
      title={active ? 'Remove from favourites' : 'Save to favourites'}
      aria-pressed={active}
      className={`relative inline-flex items-center justify-center gap-2 overflow-visible rounded-full border transition-colors ${dim} ${
        active
          ? 'border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-400'
          : 'border-black/10 bg-white text-[#5C5C58] hover:border-rose-200 hover:text-rose-500 dark:border-white/10 dark:bg-[#1C1C20] dark:text-[#9095A2] dark:hover:text-rose-400'
      } ${className}`}
    >
      <AnimatePresence>
        {burstId > 0 && active && (
          <span key={burstId} className="pointer-events-none absolute inset-0 flex items-center justify-center">
            {angles.map((deg) => {
              const rad = (deg * Math.PI) / 180;
              return (
                <motion.span
                  key={deg}
                  initial={{ x: 0, y: 0, scale: 1, opacity: 1 }}
                  animate={{
                    x: Math.cos(rad) * 18,
                    y: Math.sin(rad) * 18,
                    scale: 0,
                    opacity: 0,
                  }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute h-1.5 w-1.5 rounded-full bg-rose-500"
                />
              );
            })}
          </span>
        )}
      </AnimatePresence>

      <motion.span
        animate={{ scale: active ? [1, 0.78, 1.28, 1] : 1 }}
        transition={{ duration: 0.36 }}
        className="inline-flex items-center"
      >
        <Heart className="h-4 w-4" fill={active ? 'currentColor' : 'none'} />
      </motion.span>
      {label && <span className="text-sm font-semibold">{label}</span>}
    </motion.button>
  );
}

/**
 * CopyMorphButton — crossfades Share icon -> drawn Checkmark + "Copied" pill.
 */
export function CopyMorphButton({ onCopy, label = 'Share', copiedLabel = 'Copied', className = '' }) {
  const [copied, setCopied] = useState(false);

  const handleClick = async (e) => {
    e.stopPropagation();
    await onCopy?.();
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <motion.button
      type="button"
      onClick={handleClick}
      whileTap={{ scale: 0.95 }}
      transition={SPRINGS.soft}
      className={`inline-flex items-center justify-center gap-2 rounded-full border px-4 py-2.5 text-sm font-semibold transition-colors ${
        copied
          ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300'
          : 'border-black/10 bg-white text-[#141416] hover:bg-black/[0.03] dark:border-white/10 dark:bg-[#1C1C20] dark:text-[#F4F4F5] dark:hover:bg-white/[0.06]'
      } ${className}`}
    >
      <AnimatePresence mode="wait" initial={false}>
        {copied ? (
          <motion.span
            key="copied"
            initial={{ opacity: 0, scale: 0.85, filter: 'blur(3px)' }}
            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, scale: 0.85, filter: 'blur(3px)' }}
            transition={{ duration: 0.16 }}
            className="inline-flex items-center gap-1.5"
          >
            <Check className="h-4 w-4" strokeWidth={2.6} />
            {copiedLabel}
          </motion.span>
        ) : (
          <motion.span
            key="share"
            initial={{ opacity: 0, scale: 0.85, filter: 'blur(3px)' }}
            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, scale: 0.85, filter: 'blur(3px)' }}
            transition={{ duration: 0.16 }}
            className="inline-flex items-center gap-1.5"
          >
            <Share2 className="h-4 w-4" />
            {label}
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  );
}

/**
 * LivePulseDot — calm telemetry pulse indicating live OpenStreetMap / GPS sync.
 */
export function LivePulseDot({ color = '#14B8A6' }) {
  return (
    <span className="relative inline-flex h-2.5 w-2.5 shrink-0 items-center justify-center">
      <span
        className="nn-radar-ring absolute inline-flex h-full w-full rounded-full opacity-60"
        style={{ backgroundColor: color }}
      />
      <span className="relative inline-flex h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
    </span>
  );
}

/**
 * ShimmerPlaceCard — concentric skeleton matching PlaceCard geometry.
 */
export function ShimmerPlaceCard() {
  return (
    <div className="nn-card rounded-[20px] p-4">
      <div className="flex items-start gap-3">
        <div className="nn-shimmer h-11 w-11 shrink-0 rounded-[12px]" />
        <div className="flex-1 space-y-2 pt-0.5">
          <div className="nn-shimmer h-3.5 w-3/4 rounded-full" />
          <div className="nn-shimmer h-2.5 w-1/2 rounded-full" />
        </div>
        <div className="nn-shimmer h-8 w-8 rounded-full" />
      </div>
      <div className="mt-4 space-y-2">
        <div className="nn-shimmer h-2.5 w-5/6 rounded-full" />
        <div className="nn-shimmer h-2.5 w-2/3 rounded-full" />
      </div>
      <div className="mt-4 flex items-center justify-between border-t border-black/5 pt-3 dark:border-white/5">
        <div className="nn-shimmer h-5 w-16 rounded-full" />
        <div className="flex gap-2">
          <div className="nn-shimmer h-6 w-14 rounded-lg" />
          <div className="nn-shimmer h-6 w-14 rounded-lg" />
        </div>
      </div>
    </div>
  );
}
