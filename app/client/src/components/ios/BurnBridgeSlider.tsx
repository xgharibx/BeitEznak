import { useRef, useState } from 'react';
import { motion, useMotionValue, useTransform } from 'framer-motion';
import { ChevronRight, Flame, ShieldOff } from 'lucide-react';

interface BurnBridgeSliderProps {
  disabled?: boolean;
  isBurned: boolean;
  burnLatencyMs?: number | null;
  burnReason?: string | null;
  loading?: boolean;
  onBurn: () => void;
}

export function BurnBridgeSlider({
  disabled = false,
  isBurned,
  burnLatencyMs,
  burnReason,
  loading = false,
  onBurn,
}: BurnBridgeSliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [triggered, setTriggered] = useState(false);
  const x = useMotionValue(0);
  const fillWidth = useTransform(x, [0, 240], ['0%', '100%']);
  const labelOpacity = useTransform(x, [0, 120], [1, 0.15]);

  if (isBurned) {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="rounded-2xl bg-[#FEF2F2] p-4 ring-1 ring-inset ring-[#D92D20]/20"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#D92D20] text-white shadow-ios-sm">
            <ShieldOff className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[#991B1B]">
                Bridge Severed Permanently
              </span>
              {typeof burnLatencyMs === 'number' && (
                <span className="rounded-full bg-[#D92D20]/10 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-[#B42318]">
                  Purged in {burnLatencyMs.toFixed(2)} ms
                </span>
              )}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#7F1D1D]/85">
              This broker&apos;s switchboard line is destroyed. If they attempt to redial, the carrier immediately plays &ldquo;Session Expired&rdquo; and disconnects.
            </p>
            {burnReason && (
              <p className="mt-1.5 text-[11px] font-medium text-[#991B1B]/75">
                Reason recorded: {burnReason}
              </p>
            )}
          </div>
        </div>
      </motion.div>
    );
  }

  const handleDragEnd = () => {
    const trackWidth = trackRef.current?.offsetWidth ?? 260;
    const maxDrag = Math.max(trackWidth - 56, 120);
    if (x.get() >= maxDrag * 0.72 && !disabled && !loading && !triggered) {
      setTriggered(true);
      onBurn();
    } else {
      x.set(0);
    }
  };

  return (
    <div className="space-y-2.5">
      <div
        ref={trackRef}
        className={`relative flex h-14 w-full items-center overflow-hidden rounded-full bg-[#FEE4E2]/80 p-1.5 ring-1 ring-inset ring-[#D92D20]/20 ${
          disabled || loading ? 'opacity-50 pointer-events-none' : ''
        }`}
      >
        <motion.div
          style={{ width: fillWidth }}
          className="pointer-events-none absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#D92D20]/25 to-[#D92D20]/45"
        />

        <motion.span
          style={{ opacity: labelOpacity }}
          className="pointer-events-none absolute inset-0 flex items-center justify-center pl-10 text-xs font-semibold tracking-tight text-[#B42318]"
        >
          {loading ? 'Destroying switchboard route...' : 'Slide to burn the bridge'}
        </motion.span>

        <motion.div
          drag="x"
          dragConstraints={trackRef}
          dragElastic={0.04}
          dragSnapToOrigin
          style={{ x }}
          onDragEnd={handleDragEnd}
          whileHover={{ scale: 1.04 }}
          whileTap={{ scale: 0.96 }}
          className="relative z-10 flex h-11 w-11 cursor-grab items-center justify-center rounded-full bg-[#D92D20] text-white shadow-ios-md active:cursor-grabbing"
          title="Drag right to permanently sever contact"
        >
          <Flame className="h-4 w-4" />
        </motion.div>

        <div className="pointer-events-none ml-auto mr-3 flex items-center text-[#D92D20]/45">
          <ChevronRight className="h-4 w-4" />
          <ChevronRight className="-ml-2 h-4 w-4" />
        </div>
      </div>

      <button
        type="button"
        disabled={disabled || loading}
        onClick={onBurn}
        className="w-full rounded-xl py-2 text-center text-xs font-medium text-[#B42318] transition-colors hover:bg-[#FEE4E2]/60 disabled:opacity-40"
      >
        Or tap here to sever contact immediately
      </button>
    </div>
  );
}
