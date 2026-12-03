import { useCallback, useEffect, useState } from 'react';
import {
  Briefcase,
  Globe,
  RefreshCw,
  Shield,
  ShieldCheck,
  TerminalSquare,
  WifiOff,
} from 'lucide-react';
import { api } from './api';
import type { HealthResponse, Market } from './types';
import { BuyerWorkspace } from './components/BuyerWorkspace';
import { BrokerWorkspace } from './components/BrokerWorkspace';
import { OpsAuditWorkspace } from './components/OpsAuditWorkspace';
import { PublicTrustWorkspace } from './components/PublicTrustWorkspace';

type WorkspaceKey = 'buyer' | 'broker' | 'ops' | 'trust';

const WORKSPACES: Array<{
  key: WorkspaceKey;
  label: string;
  shortLabel: string;
  icon: typeof Shield;
}> = [
  { key: 'buyer', label: 'Buyer Shielded App', shortLabel: 'Buyer App', icon: Shield },
  { key: 'broker', label: 'Broker Console', shortLabel: 'Broker', icon: Briefcase },
  { key: 'ops', label: 'Ops & Split-Brain Audit', shortLabel: 'Ops Audit', icon: TerminalSquare },
  { key: 'trust', label: 'Public Trust Portal', shortLabel: 'Trust Portal', icon: Globe },
];

function BeitEznakMonogram() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="0.75" y="0.75" width="26.5" height="26.5" rx="6.25" fill="#11161C" stroke="#283442" strokeWidth="1.5" />
      <path
        d="M7 13.5L14 7.5L21 13.5V19.5C21 20.05 20.55 20.5 20 20.5H8C7.45 20.5 7 20.05 7 19.5V13.5Z"
        stroke="#F2EFE9"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M11 15.2L13.1 17.3L17.2 13.2" stroke="#18A874" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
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
    <div className="min-h-screen bg-[#0B0E11] text-[#F2EFE9] flex flex-col">
      {/* Top Architectural Header */}
      <header className="sticky top-0 z-40 border-b border-[#1E2732] bg-[#0B0E11]/95 backdrop-blur-sm">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          {/* Primary Row: Brand, Market Switcher, Backend Health */}
          <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div className="flex items-center gap-3">
              <BeitEznakMonogram />
              <div className="flex items-baseline gap-2.5">
                <span className="font-serif text-xl font-medium tracking-wide text-[#F2EFE9]">
                  BeitEznak
                </span>
                <span className="text-sm font-medium text-[#18A874]" dir="rtl">
                  بيت إذنك
                </span>
                <span className="hidden text-xs text-[#7F8B9B] md:inline">
                  Private-First Real Estate Brokerage OS
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Cairo / Dubai Live Market Switcher */}
              <div
                role="group"
                aria-label="Active property market"
                className="inline-flex rounded-lg border border-[#242E3B] bg-[#11161C] p-0.5 text-xs"
              >
                <button
                  type="button"
                  onClick={() => setMarket('cairo')}
                  className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                    market === 'cairo'
                      ? 'bg-[#1D2632] text-[#F2EFE9]'
                      : 'text-[#8A95A5] hover:text-[#D5DDE8]'
                  }`}
                >
                  Cairo <span className="ml-1 font-mono text-[11px] text-[#18A874]">EGP</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMarket('dubai')}
                  className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                    market === 'dubai'
                      ? 'bg-[#1D2632] text-[#F2EFE9]'
                      : 'text-[#8A95A5] hover:text-[#D5DDE8]'
                  }`}
                >
                  Dubai <span className="ml-1 font-mono text-[11px] text-[#D4AF6A]">AED</span>
                </button>
              </div>

              {/* Live Backend Connection Pill */}
              <button
                type="button"
                onClick={() => void checkHealth()}
                title="Re-check BeitEznak backend connection"
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  health?.ok
                    ? 'border-[#1B4A3B] bg-[#0D261F]/80 text-[#9FE4C8] hover:bg-[#113329]'
                    : 'border-[#5C1F25] bg-[#2B1215]/90 text-[#FFAEB1] hover:bg-[#3A171B]'
                }`}
              >
                {checkingHealth ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : health?.ok ? (
                  <ShieldCheck className="h-3.5 w-3.5 text-[#18A874]" />
                ) : (
                  <WifiOff className="h-3.5 w-3.5 text-[#E5484D]" />
                )}
                <span className="hidden sm:inline">
                  {checkingHealth
                    ? 'Checking API...'
                    : health?.ok
                      ? health.splitBrainActive
                        ? 'Split-Brain API Live'
                        : 'API Connected'
                      : 'API Offline'}
                </span>
                <span className="sm:hidden">{health?.ok ? 'API Live' : 'Offline'}</span>
              </button>
            </div>
          </div>

          {/* Secondary Row: 4 Seamless Workspace Tabs */}
          <nav
            aria-label="BeitEznak workspaces"
            className="-mb-px flex items-center gap-1 overflow-x-auto pb-0"
          >
            {WORKSPACES.map((item) => {
              const Icon = item.icon;
              const isActive = workspace === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setWorkspace(item.key)}
                  className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'border-[#18A874] text-[#F2EFE9]'
                      : 'border-transparent text-[#8A95A5] hover:border-[#2C3746] hover:text-[#D5DDE8]'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 ${isActive ? 'text-[#18A874]' : 'text-[#697483]'}`}
                  />
                  <span className="hidden sm:inline">{item.label}</span>
                  <span className="sm:hidden">{item.shortLabel}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Workspace Canvas */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {!checkingHealth && !health?.ok && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#5C1F25] bg-[#221013] px-4 py-3 text-xs text-[#F7B0B3]">
            <span>
              Backend server at <code className="font-mono text-[#F2EFE9]">http://localhost:4000</code> is unreachable. Start the server with{' '}
              <code className="font-mono text-[#F2EFE9]">npm run dev:server</code> inside <code className="font-mono text-[#F2EFE9]">app/</code>.
            </span>
            <button
              type="button"
              onClick={() => void checkHealth()}
              className="rounded-md border border-[#7A242B] bg-[#36161B] px-3 py-1 font-medium text-[#FFD0D2] hover:bg-[#481E24]"
            >
              Retry Connection
            </button>
          </div>
        )}

        {workspace === 'buyer' && (
          <BuyerWorkspace market={market} onDataMutated={handleDataMutated} />
        )}
        {workspace === 'broker' && (
          <BrokerWorkspace market={market} onDataMutated={handleDataMutated} />
        )}
        {workspace === 'ops' && (
          <OpsAuditWorkspace
            market={market}
            refreshSignal={refreshSignal}
            onDataMutated={handleDataMutated}
          />
        )}
        {workspace === 'trust' && (
          <PublicTrustWorkspace market={market} refreshSignal={refreshSignal} />
        )}
      </main>

      {/* Architectural Footer */}
      <footer className="border-t border-[#1A222C] bg-[#0A0D10]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 text-xs text-[#697483] sm:px-6">
          <div className="flex items-center gap-3">
            <span className="font-serif text-sm text-[#B8C2CF]">BeitEznak</span>
            <span className="text-xs text-[#18A874]" dir="rtl">بيت إذنك</span>
            <span>Phase-1 MVP</span>
          </div>
          <div className="flex flex-wrap items-center gap-5 font-mono text-[11px]">
            <span>Core DB: Zero PII</span>
            <span>Privacy Vault: AES-256-GCM</span>
            <span>Markets: Cairo (EGP) / Dubai (AED)</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
