import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { PhoneOff, ShieldCheck, ShieldOff, X } from 'lucide-react';

export interface CallSheetState {
  open: boolean;
  connected: boolean;
  title: string;
  subtitle: string;
  proxyDid: string;
  whisper?: string;
  errorMessage?: string;
  errorCode?: string;
  latencyMs?: number;
}

interface MaskedCallSheetProps {
  call: CallSheetState | null;
  onClose: () => void;
}

const WAVE_DELAYS = [0, 0.14, 0.28, 0.08, 0.22, 0.36, 0.12];

export function MaskedCallSheet({ call, onClose }: MaskedCallSheetProps) {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!call?.open || !call.connected) {
      setSeconds(0);
      return;
    }
    const timer = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [call?.open, call?.connected]);

  const mins = String(Math.floor(seconds / 60)).padStart(2, '0');
  const secs = String(seconds % 60).padStart(2, '0');

  return (
    <AnimatePresence>
      {call?.open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#141517]/40 p-4 backdrop-blur-md sm:items-center"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 36, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm overflow-hidden rounded-[32px] bg-[#16181D]/95 p-7 text-center text-[#F9F8F5] shadow-ios-lg ring-1 ring-white/15 backdrop-blur-2xl"
          >
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                aria-label="Dismiss call sheet"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/70 transition-colors hover:bg-white/20 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mx-auto mt-1 flex h-20 w-20 items-center justify-center rounded-full ring-1 ring-white/15 bg-gradient-to-b from-white/15 to-white/5">
              {call.connected ? (
                <ShieldCheck className="h-9 w-9 text-[#34D399]" />
              ) : (
                <ShieldOff className="h-9 w-9 text-[#F87171]" />
              )}
            </div>

            <div className="mt-5">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold ${
                  call.connected
                    ? 'bg-[#10B981]/20 text-[#6EE7B7]'
                    : 'bg-[#EF4444]/20 text-[#FCA5A5]'
                }`}
              >
                {call.connected
                  ? `Masked Relay Active · ${mins}:${secs}`
                  : call.errorCode === 'BRIDGE_BURNED'
                    ? 'Carrier Intercept · HTTP 410 Gone'
                    : 'Call Blocked'}
              </span>
              <h3 className="mt-3 text-xl font-semibold tracking-tight">{call.title}</h3>
              <p className="mt-1 text-xs text-white/60">{call.subtitle}</p>
            </div>

            {call.connected ? (
              <>
                {/* Live acoustic voice waveform */}
                <div className="my-6 flex h-10 items-center justify-center gap-1.5" aria-hidden="true">
                  {WAVE_DELAYS.map((delay, idx) => (
                    <span
                      key={idx}
                      style={{ animationDelay: `${delay}s` }}
                      className="wave-bar h-9 w-1.5 rounded-full bg-gradient-to-t from-[#0E8A5F] to-[#6EE7B7]"
                    />
                  ))}
                </div>

                <div className="rounded-2xl bg-white/[0.07] p-3.5 text-left text-xs ring-1 ring-white/10">
                  <div className="flex items-center justify-between">
                    <span className="text-white/55">Bridge Number</span>
                    <span className="font-medium tabular-nums text-white">{call.proxyDid}</span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between">
                    <span className="text-white/55">Real Number</span>
                    <span className="font-medium text-[#6EE7B7]">Hidden by Vault</span>
                  </div>
                  {call.whisper && (
                    <p className="mt-2.5 border-t border-white/10 pt-2 text-[11px] leading-relaxed text-white/75">
                      Whisper: {call.whisper}
                    </p>
                  )}
                </div>
              </>
            ) : (
              <div className="my-6 rounded-2xl bg-[#EF4444]/15 p-4 text-xs leading-relaxed text-[#FECACA] ring-1 ring-[#EF4444]/30">
                {call.errorMessage ?? 'This masked switchboard route is no longer active.'}
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="mt-6 inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#D92D20] text-white shadow-ios-md transition-transform hover:scale-105 active:scale-95"
              aria-label="End call"
            >
              <PhoneOff className="h-6 w-6" />
            </button>
            <div className="mt-2 text-[11px] text-white/45">
              {call.connected ? 'End Masked Call' : 'Dismiss'}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
