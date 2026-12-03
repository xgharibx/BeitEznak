import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  Briefcase,
  Compass,
  Lock,
  RefreshCw,
  Shield,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { api } from './api';
import type { HealthResponse, Market } from './types';
import { BuyerWorkspace } from './components/BuyerWorkspace';
import { BrokerWorkspace } from './components/BrokerWorkspace';
import { OpsAuditWorkspace } from './components/OpsAuditWorkspace';
import { PublicTrustWorkspace } from './components/PublicTrustWorkspace';

type WorkspaceKey = 'buyer' | 'broker' | 'trust' | 'ops';

const WORKSPACES: Array<{
  key: WorkspaceKey;
  label: string;
  mobileLabel: string;
  icon: typeof Shield;
}> = [
  { key: 'buyer', label: 'Buyer', mobileLabel: 'Buyer', icon: Shield },
  { key: 'broker', label: 'Advisor', mobileLabel: 'Advisor', icon: Briefcase },
  { key: 'trust', label: 'Trust', mobileLabel: 'Trust', icon: Compass },
  { key: 'ops', label: 'Vault Audit', mobileLabel: 'Vault', icon: Lock },
];

function BeitEznakCrest() {
  return (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-[#141517] text-white shadow-ios-sm">
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <path
          d="M4.5 11.2L12 5L19.5 11.2V18.2C19.5 18.9 18.9 19.5 18.2 19.5H5.8C5.1 19.5 4.5 18.9 4.5 18.2V11.2Z"
          stroke="#FAF8F4"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M9 13.5L11.2 15.7L15.4 11.5"
          stroke="#34D399"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

export function App() {
  const [workspace, setWorkspace] = useState<WorkspaceKey>('buyer');
  const [market, setMarket] = useState<Market>('cairo');
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(true);
  const [refreshSignal, setRefreshSignal] = useState(0);

  const checkHealth = useCallback(async () => {
    setCheckingHealth(true);
    try {
      const res = await api.getHealth();
      setHealth(res);
    } catch {
      setHealth(null);
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);

  const handleDataMutated = useCallback(() => {
    setRefreshSignal((n) => n + 1);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen flex-col text-[#141517]">
        {/* Floating Apple iOS Liquid Glass Header */}
        <header className="sticky top-0 z-40 px-4 pt-3 pb-2 sm:px-6 sm:pt-4">
          <div className="ios-glass mx-auto flex max-w-6xl items-center justify-between gap-3 rounded-full px-3 py-2 sm:px-4">
            {/* Brand Signature */}
            <button
              type="button"
              onClick={() => setWorkspace('buyer')}
              className="flex items-center gap-2.5 rounded-full pr-2 text-left transition-opacity hover:opacity-85"
            >
              <BeitEznakCrest />
              <div className="leading-tight">
                <div className="flex items-baseline gap-2">
                  <span className="font-editorial text-[19px] font-semibold tracking-tight text-[#141517]">
                    BeitEznak
                  </span>
                  <span
                    dir="rtl"
                    className="font-arabic hidden text-xs font-semibold text-[#0E8A5F] sm:inline"
                  >
                    بيت إذنك
                  </span>
                </div>
                <div className="hidden text-[11px] text-[#6E727A] lg:block">
                  Private Real Estate Sanctuary
                </div>
              </div>
            </button>

            {/* Center iOS Spring Segmented Control (Desktop) */}
            <nav
              aria-label="BeitEznak views"
              className="hidden items-center gap-1 rounded-full bg-[#141517]/[0.05] p-1 md:flex"
            >
              {WORKSPACES.map((item) => {
                const Icon = item.icon;
                const active = workspace === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setWorkspace(item.key)}
                    className={`relative inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                      active ? 'text-[#141517]' : 'text-[#62666E] hover:text-[#141517]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="activeWorkspacePill"
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        className="absolute inset-0 rounded-full bg-white shadow-ios-sm"
                      />
                    )}
                    <Icon className={`relative z-10 h-3.5 w-3.5 ${active ? 'text-[#0E8A5F]' : ''}`} />
                    <span className="relative z-10">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Right Controls: Cairo / Dubai Pill + Quiet Live Status */}
            <div className="flex items-center gap-2">
              <div
                role="group"
                aria-label="Select property city"
                className="relative inline-flex rounded-full bg-[#141517]/[0.05] p-1 text-xs"
              >
                {(['cairo', 'dubai'] as const).map((m) => {
                  const active = market === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMarket(m)}
                      className={`relative rounded-full px-3 py-1 font-semibold transition-colors ${
                        active ? 'text-[#141517]' : 'text-[#686C74] hover:text-[#141517]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="activeMarketPill"
                          transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                          className="absolute inset-0 rounded-full bg-white shadow-ios-sm"
                        />
                      )}
                      <span className="relative z-10 capitalize">{m}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => void checkHealth()}
                title={health?.ok ? 'Privacy Vault & API Connected' : 'Reconnect API'}
                className={`inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                  health?.ok
                    ? 'bg-[#0E8A5F]/10 text-[#0E8A5F] hover:bg-[#0E8A5F]/15'
                    : 'bg-[#D92D20]/10 text-[#D92D20] hover:bg-[#D92D20]/15'
                }`}
              >
                {checkingHealth ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : health?.ok ? (
                  <ShieldCheck className="h-4 w-4" />
                ) : (
                  <WifiOff className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Main Airy Viewport */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-4 pb-28 sm:px-6 sm:pt-6 md:pb-14">
          {!checkingHealth && !health?.ok && (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B] ring-1 ring-[#D92D20]/20">
              <span>Connection to the BeitEznak privacy server was interrupted.</span>
              <button
                type="button"
                onClick={() => void checkHealth()}
                className="rounded-full bg-[#D92D20] px-3.5 py-1.5 font-semibold text-white transition-opacity hover:opacity-90"
              >
                Reconnect
              </button>
            </div>
          )}

          <AnimatePresence mode="wait">
            <motion.div
              key={`${workspace}-${market}`}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              {workspace === 'buyer' && (
                <BuyerWorkspace market={market} onDataMutated={handleDataMutated} />
              )}
              {workspace === 'broker' && (
                <BrokerWorkspace market={market} onDataMutated={handleDataMutated} />
              )}
              {workspace === 'trust' && (
                <PublicTrustWorkspace market={market} refreshSignal={refreshSignal} />
              )}
              {workspace === 'ops' && (
                <OpsAuditWorkspace
                  market={market}
                  refreshSignal={refreshSignal}
                  onDataMutated={handleDataMutated}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        {/* Quiet Editorial Footer (Desktop) */}
        <footer className="hidden border-t border-black/[0.06] bg-white/45 md:block">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5 text-xs text-[#6E727A]">
            <div className="flex items-center gap-2.5">
              <span className="font-editorial text-sm font-semibold text-[#141517]">BeitEznak</span>
              <span dir="rtl" className="font-arabic font-medium text-[#0E8A5F]">بيت إذنك</span>
              <span>— Private-first property brokerage</span>
            </div>
            <div className="flex items-center gap-6">
              <span>Zero phone exposure</span>
              <span>Encrypted Privacy Vault</span>
              <span>Cairo &amp; Dubai</span>
            </div>
          </div>
        </footer>

        {/* Native iOS Floating Bottom Tab Dock (Mobile) */}
        <nav
          aria-label="Mobile navigation"
          className="fixed inset-x-4 bottom-4 z-40 md:hidden"
        >
          <div className="ios-glass mx-auto grid max-w-md grid-cols-4 gap-1 rounded-[26px] p-1.5">
            {WORKSPACES.map((item) => {
              const Icon = item.icon;
              const active = workspace === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setWorkspace(item.key)}
                  className={`relative flex flex-col items-center justify-center gap-1 rounded-[20px] py-2 text-[11px] font-semibold transition-colors ${
                    active ? 'text-[#141517]' : 'text-[#6D7179]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="mobileDockPill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-[20px] bg-white shadow-ios-sm"
                    />
                  )}
                  <Icon className={`relative z-10 h-4 w-4 ${active ? 'text-[#0E8A5F]' : ''}`} />
                  <span className="relative z-10">{item.mobileLabel}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </MotionConfig>
  );
}

export default App;
