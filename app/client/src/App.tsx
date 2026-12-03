import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  Briefcase,
  Building2,
  Compass,
  Lock,
  LogOut,
  RefreshCw,
  Shield,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { api } from './api';
import type {
  AuthMeResponse,
  Broker,
  BuyerProfile,
  DeveloperPartnerProfile,
  HealthResponse,
  Market,
} from './types';
import { BuyerWorkspace } from './components/BuyerWorkspace';
import { BrokerWorkspace } from './components/BrokerWorkspace';
import { DeveloperWorkspace } from './components/DeveloperWorkspace';
import { OpsAuditWorkspace } from './components/OpsAuditWorkspace';
import { PublicTrustWorkspace } from './components/PublicTrustWorkspace';
import { LandingView } from './components/LandingView';
import { AuthSheet, type AuthSheetTab } from './components/ios/AuthSheet';

type RoleSubView = 'primary' | 'trust';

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

const DEFAULT_PUBLIC_AUTH: AuthMeResponse = {
  authenticated: false,
  role: 'public',
  actorId: null,
  profile: null,
  demoMode: true,
};

export function App() {
  const [auth, setAuth] = useState<AuthMeResponse>(DEFAULT_PUBLIC_AUTH);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [subView, setSubView] = useState<RoleSubView>('primary');
  const [market, setMarket] = useState<Market>('cairo');
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(true);
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);

  // Auth Sheet state
  const [authSheetOpen, setAuthSheetOpen] = useState(false);
  const [authSheetTab, setAuthSheetTab] = useState<AuthSheetTab>('buyer');

  const openAuthSheet = useCallback((tab: AuthSheetTab) => {
    setAuthSheetTab(tab);
    setAuthSheetOpen(true);
  }, []);

  const syncMarketFromAuth = useCallback((nextAuth: AuthMeResponse) => {
    if (nextAuth.role === 'buyer' && nextAuth.profile) {
      const buyer = nextAuth.profile as BuyerProfile;
      if (buyer.market === 'cairo' || buyer.market === 'dubai' || buyer.market === 'riyadh') {
        setMarket(buyer.market);
      }
    } else if (nextAuth.role === 'broker' && nextAuth.profile) {
      const broker = nextAuth.profile as Broker;
      if (broker.market === 'cairo' || broker.market === 'dubai' || broker.market === 'riyadh') {
        setMarket(broker.market);
      }
    } else if (nextAuth.role === 'developer' && nextAuth.profile) {
      const dev = nextAuth.profile as DeveloperPartnerProfile;
      if (dev.market === 'cairo' || dev.market === 'dubai' || dev.market === 'riyadh') {
        setMarket(dev.market);
      }
    }
  }, []);

  const checkHealthAndSession = useCallback(async () => {
    setCheckingHealth(true);
    setCheckingAuth(true);
    try {
      const [healthRes, meRes] = await Promise.all([
        api.getHealth().catch(() => null),
        api.getMe().catch(() => DEFAULT_PUBLIC_AUTH),
      ]);
      setHealth(healthRes);
      setAuth(meRes);
      syncMarketFromAuth(meRes);
    } finally {
      setCheckingHealth(false);
      setCheckingAuth(false);
    }
  }, [syncMarketFromAuth]);

  useEffect(() => {
    void checkHealthAndSession();
  }, [checkHealthAndSession]);

  const handleAuthenticated = useCallback(
    (nextAuth: AuthMeResponse) => {
      setAuth(nextAuth);
      syncMarketFromAuth(nextAuth);
      setSubView('primary');
      setRefreshSignal((n) => n + 1);
    },
    [syncMarketFromAuth],
  );

  const handleLogout = useCallback(async () => {
    setLoggingOut(true);
    try {
      await api.logout();
    } catch {
      // Clear client state even if network hiccups
    } finally {
      setAuth((prev) => ({
        ...DEFAULT_PUBLIC_AUTH,
        demoMode: prev.demoMode,
      }));
      setSubView('primary');
      setLoggingOut(false);
      setRefreshSignal((n) => n + 1);
    }
  }, []);

  const handleDataMutated = useCallback(() => {
    setRefreshSignal((n) => n + 1);
  }, []);

  const primaryRoleMeta =
    auth.role === 'buyer'
      ? {
          label: 'My Sanctuary',
          mobileLabel: 'Sanctuary',
          icon: Shield,
          badgeText: auth.actorId ?? 'Buyer',
          badgeTone: 'bg-[#0E8A5F]/10 text-[#0B6E4B] ring-[#0E8A5F]/20',
        }
      : auth.role === 'broker'
        ? {
            label: 'Advisor Studio',
            mobileLabel: 'Studio',
            icon: Briefcase,
            badgeText: (auth.profile as Broker | null)?.name ?? auth.actorId ?? 'Advisor',
            badgeTone: 'bg-[#B68938]/12 text-[#8A631D] ring-[#B68938]/25',
          }
        : auth.role === 'developer'
          ? {
              label: 'Demand Intelligence',
              mobileLabel: 'Demand',
              icon: Building2,
              badgeText: (auth.profile as DeveloperPartnerProfile | null)?.name.split('—')[0]?.trim() || 'Developer',
              badgeTone: 'bg-[#0E8A5F]/10 text-[#0B6E4B] ring-[#0E8A5F]/20',
            }
          : auth.role === 'ops'
            ? {
                label: 'Vault Audit',
                mobileLabel: 'Vault',
                icon: Lock,
                badgeText: 'Compliance Ops',
                badgeTone: 'bg-[#141517] text-white ring-[#141517]',
              }
            : null;

  const roleNavItems = primaryRoleMeta
    ? [
        {
          key: 'primary' as const,
          label: primaryRoleMeta.label,
          mobileLabel: primaryRoleMeta.mobileLabel,
          icon: primaryRoleMeta.icon,
        },
        {
          key: 'trust' as const,
          label: 'Public Trust',
          mobileLabel: 'Trust',
          icon: Compass,
        },
      ]
    : [];

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen flex-col text-[#141517]">
        {/* Floating Apple iOS Liquid Glass Header — Strictly Role-Scoped */}
        <header className="sticky top-0 z-40 px-4 pt-3 pb-2 sm:px-6 sm:pt-4">
          <div className="ios-glass mx-auto flex max-w-6xl items-center justify-between gap-3 rounded-full px-3 py-2 sm:px-4">
            {/* Brand Signature */}
            <button
              type="button"
              onClick={() => setSubView('primary')}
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
                  {auth.authenticated && primaryRoleMeta
                    ? primaryRoleMeta.label
                    : 'Private Real Estate Sanctuary'}
                </div>
              </div>
            </button>

            {/* Center: Strictly Role-Scoped Segmented Nav (Authenticated) OR Market Toggle (Public) */}
            {auth.authenticated ? (
              <nav
                aria-label="Workspace navigation"
                className="hidden items-center gap-1 rounded-full bg-[#141517]/[0.05] p-1 md:flex"
              >
                {roleNavItems.map((item) => {
                  const Icon = item.icon;
                  const active = subView === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setSubView(item.key)}
                      className={`relative inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                        active ? 'text-[#141517]' : 'text-[#62666E] hover:text-[#141517]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="activeRoleSubViewPill"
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
            ) : (
              <div
                role="group"
                aria-label="Select property city"
                className="hidden rounded-full bg-[#141517]/[0.05] p-1 text-xs md:inline-flex"
              >
                {(['cairo', 'dubai', 'riyadh'] as const).map((m) => {
                  const active = market === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMarket(m)}
                      className={`relative rounded-full px-3.5 py-1.5 font-semibold transition-colors ${
                        active ? 'text-[#141517]' : 'text-[#686C74] hover:text-[#141517]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="publicMarketPill"
                          transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                          className="absolute inset-0 rounded-full bg-white shadow-ios-sm"
                        />
                      )}
                      <span className="relative z-10 capitalize">{m}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Right Controls */}
            <div className="flex items-center gap-2">
              {/* Show Cairo/Dubai toggle for Ops (who audits both cities) */}
              {auth.role === 'ops' && (
                <div
                  role="group"
                  aria-label="Filter city"
                  className="hidden rounded-full bg-[#141517]/[0.05] p-1 text-xs sm:inline-flex"
                >
                  {(['cairo', 'dubai', 'riyadh'] as const).map((m) => {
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
                            layoutId="opsMarketPill"
                            transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                            className="absolute inset-0 rounded-full bg-white shadow-ios-sm"
                          />
                        )}
                        <span className="relative z-10 capitalize">{m}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {auth.authenticated && primaryRoleMeta ? (
                <>
                  <span
                    className={`hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold tabular-nums ring-1 ring-inset sm:inline-flex ${primaryRoleMeta.badgeTone}`}
                  >
                    <primaryRoleMeta.icon className="h-3.5 w-3.5" />
                    <span className="max-w-[140px] truncate">{primaryRoleMeta.badgeText}</span>
                  </span>
                  <button
                    type="button"
                    disabled={loggingOut}
                    onClick={() => void handleLogout()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#141517]/[0.06] px-3.5 py-1.5 text-xs font-semibold text-[#141517] transition-colors hover:bg-[#141517]/[0.11] disabled:opacity-50"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => openAuthSheet('broker')}
                    className="hidden rounded-full px-3.5 py-1.5 text-xs font-semibold text-[#4E525A] transition-colors hover:bg-black/[0.05] hover:text-[#141517] sm:inline-flex"
                  >
                    Advisor Portal
                  </button>
                  <button
                    type="button"
                    onClick={() => openAuthSheet('buyer')}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#141517] px-4 py-2 text-xs font-semibold text-white shadow-ios-sm transition-all hover:bg-[#23252A] active:scale-[0.98]"
                  >
                    <Shield className="h-3.5 w-3.5 text-[#34D399]" />
                    <span>Sign In</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => void checkHealthAndSession()}
                title={health?.ok ? 'Privacy Vault & API Connected' : 'Reconnect API'}
                aria-label="Check server connection"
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
                onClick={() => void checkHealthAndSession()}
                className="rounded-full bg-[#D92D20] px-3.5 py-1.5 font-semibold text-white transition-opacity hover:opacity-90"
              >
                Reconnect
              </button>
            </div>
          )}

          {checkingAuth ? (
            <div className="flex min-h-[420px] items-center justify-center">
              <div className="ios-card flex items-center gap-3 rounded-full px-5 py-3 text-xs font-medium text-[#686C74]">
                <RefreshCw className="h-4 w-4 animate-spin text-[#0E8A5F]" />
                <span>Verifying encrypted session…</span>
              </div>
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={`${auth.role}-${auth.actorId ?? 'public'}-${subView}-${market}`}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              >
                {!auth.authenticated && (
                  <LandingView
                    market={market}
                    refreshSignal={refreshSignal}
                    onSelectMarket={setMarket}
                    onOpenAuth={openAuthSheet}
                  />
                )}

                {auth.authenticated && auth.role === 'buyer' && subView === 'primary' && auth.actorId && (
                  <BuyerWorkspace
                    authenticatedBuyerId={auth.actorId}
                    market={market}
                    onDataMutated={handleDataMutated}
                  />
                )}

                {auth.authenticated && auth.role === 'broker' && subView === 'primary' && auth.actorId && (
                  <BrokerWorkspace
                    authenticatedBrokerId={auth.actorId}
                    market={market}
                    onDataMutated={handleDataMutated}
                  />
                )}

                {auth.authenticated &&
                  auth.role === 'developer' &&
                  subView === 'primary' &&
                  auth.profile && (
                    <DeveloperWorkspace
                      partner={auth.profile as DeveloperPartnerProfile}
                      market={market}
                      onDataMutated={handleDataMutated}
                    />
                  )}

                {auth.authenticated && auth.role === 'ops' && subView === 'primary' && (
                  <OpsAuditWorkspace
                    market={market}
                    refreshSignal={refreshSignal}
                    onDataMutated={handleDataMutated}
                  />
                )}

                {auth.authenticated && subView === 'trust' && (
                  <PublicTrustWorkspace market={market} refreshSignal={refreshSignal} />
                )}
              </motion.div>
            </AnimatePresence>
          )}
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
              {!auth.authenticated && (
                <>
                  <button
                    type="button"
                    onClick={() => openAuthSheet('developer')}
                    className="font-medium text-[#4E525A] transition-colors hover:text-[#141517]"
                  >
                    Developer Portal
                  </button>
                  <button
                    type="button"
                    onClick={() => openAuthSheet('ops')}
                    className="font-medium text-[#4E525A] transition-colors hover:text-[#141517]"
                  >
                    Compliance Portal
                  </button>
                </>
              )}
            </div>
          </div>
        </footer>

        {/* Native iOS Floating Bottom Dock (Mobile — Strictly Role-Scoped) */}
        <nav
          aria-label="Mobile navigation"
          className="fixed inset-x-4 bottom-4 z-40 md:hidden"
        >
          {auth.authenticated ? (
            <div className="ios-glass mx-auto grid max-w-sm grid-cols-3 gap-1 rounded-[26px] p-1.5">
              {roleNavItems.map((item) => {
                const Icon = item.icon;
                const active = subView === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setSubView(item.key)}
                    className={`relative flex flex-col items-center justify-center gap-1 rounded-[20px] py-2 text-[11px] font-semibold transition-colors ${
                      active ? 'text-[#141517]' : 'text-[#6D7179]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="mobileRoleDockPill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-[20px] bg-white shadow-ios-sm"
                      />
                    )}
                    <Icon className={`relative z-10 h-4 w-4 ${active ? 'text-[#0E8A5F]' : ''}`} />
                    <span className="relative z-10">{item.mobileLabel}</span>
                  </button>
                );
              })}
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => void handleLogout()}
                className="flex flex-col items-center justify-center gap-1 rounded-[20px] py-2 text-[11px] font-semibold text-[#6D7179] transition-colors hover:text-[#141517]"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign Out</span>
              </button>
            </div>
          ) : (
            <div className="ios-glass mx-auto grid max-w-sm grid-cols-2 gap-2 rounded-[26px] p-2">
              <button
                type="button"
                onClick={() => openAuthSheet('buyer')}
                className="flex items-center justify-center gap-1.5 rounded-[20px] bg-[#141517] py-2.5 text-xs font-semibold text-white shadow-ios-sm"
              >
                <Shield className="h-3.5 w-3.5 text-[#34D399]" />
                <span>Private Buyer</span>
              </button>
              <button
                type="button"
                onClick={() => openAuthSheet('broker')}
                className="flex items-center justify-center gap-1.5 rounded-[20px] bg-white py-2.5 text-xs font-semibold text-[#141517] shadow-ios-sm"
              >
                <Briefcase className="h-3.5 w-3.5 text-[#B68938]" />
                <span>Advisor Portal</span>
              </button>
            </div>
          )}
        </nav>

        {/* Liquid-Glass iOS Sign-In & Onboarding Sheet */}
        <AuthSheet
          open={authSheetOpen}
          initialTab={authSheetTab}
          market={market}
          demoMode={auth.demoMode}
          onClose={() => setAuthSheetOpen(false)}
          onAuthenticated={handleAuthenticated}
        />
      </div>
    </MotionConfig>
  );
}

export default App;
