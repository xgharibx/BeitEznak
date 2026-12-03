import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Ghost,
  KeyRound,
  Lock,
  Phone,
  PhoneOff,
  Shield,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { api } from '../../api';
import type { AuthMeResponse, LicenseAuthority, Market } from '../../types';

export type AuthSheetTab = 'buyer' | 'broker' | 'developer' | 'ops';

interface AuthSheetProps {
  open: boolean;
  initialTab: AuthSheetTab;
  market: Market;
  demoMode: boolean;
  onClose: () => void;
  onAuthenticated: (auth: AuthMeResponse) => void;
}

const INPUT_CLASS =
  'mt-1.5 w-full rounded-2xl bg-[#F4F2ED] px-3.5 py-2.5 text-sm text-[#141517] ring-1 ring-inset ring-black/[0.06] placeholder:text-[#8B8F97] transition-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#141517]/20';

export function AuthSheet({
  open,
  initialTab,
  market,
  demoMode,
  onClose,
  onAuthenticated,
}: AuthSheetProps) {
  const [tab, setTab] = useState<AuthSheetTab>(initialTab);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Buyer method choice: Zero-Phone Ghost Pass (DEFAULT!) vs Vault Phone OTP
  const [buyerAuthMethod, setBuyerAuthMethod] = useState<'ghost' | 'phone'>('ghost');
  const [ghostModeAction, setGhostModeAction] = useState<'mint' | 'login'>('mint');
  const [ghostReferralCode, setGhostReferralCode] = useState('');
  const [ghostRecoveryInput, setGhostRecoveryInput] = useState('');
  const [mintedGhostResult, setMintedGhostResult] = useState<{
    auth: AuthMeResponse;
    recoveryKey: string;
  } | null>(null);
  const [copiedRecoveryKey, setCopiedRecoveryKey] = useState(false);

  // Buyer 2-step Phone OTP state
  const [buyerStep, setBuyerStep] = useState<'phone' | 'otp'>('phone');
  const [buyerMarket, setBuyerMarket] = useState<Market>(market);
  const [buyerPhone, setBuyerPhone] = useState(
    market === 'cairo'
      ? '+20 100 555 0199'
      : market === 'riyadh'
        ? '+966 50 555 0199'
        : '+971 50 555 0199',
  );
  const [quietStart, setQuietStart] = useState('22:00');
  const [quietEnd, setQuietEnd] = useState('09:00');
  const [otpCode, setOtpCode] = useState('');
  const [demoOtpHint, setDemoOtpHint] = useState<string | null>(null);

  // Broker Sign In / Apply state
  const [brokerMode, setBrokerMode] = useState<'login' | 'apply'>('login');
  const [brokerLicense, setBrokerLicense] = useState(
    market === 'cairo'
      ? 'GOEIC-2023-4102'
      : market === 'riyadh'
        ? 'FAL-1100482190'
        : 'RERA-48219',
  );
  const [brokerPasscode, setBrokerPasscode] = useState(demoMode ? 'BEITEZNAK-2026' : '');
  const [regName, setRegName] = useState('');
  const [regAgency, setRegAgency] = useState('');
  const [regMarket, setRegMarket] = useState<Market>(market);
  const [regAuthority, setRegAuthority] = useState<LicenseAuthority>(
    market === 'cairo' ? 'GOEIC' : market === 'riyadh' ? 'REGA_FAL' : 'DLD_RERA',
  );
  const [regLicense, setRegLicense] = useState(
    market === 'cairo'
      ? 'GOEIC-2026-8841'
      : market === 'riyadh'
        ? 'FAL-1100994210'
        : 'RERA-61924',
  );
  const [regDistricts, setRegDistricts] = useState(
    market === 'cairo'
      ? 'New Cairo, Fifth Settlement'
      : market === 'riyadh'
        ? 'Hittin, Diriyah, KAFD'
        : 'Dubai Hills, Dubai Marina',
  );

  // Developer Partner access code state
  const [devPartnerCode, setDevPartnerCode] = useState(
    market === 'cairo'
      ? 'SODIC-PARTNER-2026'
      : market === 'riyadh'
        ? 'ROSHN-PARTNER-2026'
        : 'EMAAR-PARTNER-2026',
  );

  // Ops Compliance Passkey state
  const [opsPasskey, setOpsPasskey] = useState('');

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setError(null);
    setMintedGhostResult(null);
    setCopiedRecoveryKey(false);
    setBuyerStep('phone');
    setOtpCode('');
    setDemoOtpHint(null);
    setBuyerMarket(market);
    setBuyerPhone(
      market === 'cairo'
        ? '+20 100 555 0199'
        : market === 'riyadh'
          ? '+966 50 555 0199'
          : '+971 50 555 0199',
    );
    setBrokerLicense(
      market === 'cairo'
        ? 'GOEIC-2023-4102'
        : market === 'riyadh'
          ? 'FAL-1100482190'
          : 'RERA-48219',
    );
    setRegMarket(market);
    setRegAuthority(
      market === 'cairo' ? 'GOEIC' : market === 'riyadh' ? 'REGA_FAL' : 'DLD_RERA',
    );
    setRegLicense(
      market === 'cairo'
        ? 'GOEIC-2026-8841'
        : market === 'riyadh'
          ? 'FAL-1100994210'
          : 'RERA-61924',
    );
    setRegDistricts(
      market === 'cairo'
        ? 'New Cairo, Fifth Settlement'
        : market === 'riyadh'
          ? 'Hittin, Diriyah, KAFD'
          : 'Dubai Hills, Dubai Marina',
    );
    setDevPartnerCode(
      market === 'cairo'
        ? 'SODIC-PARTNER-2026'
        : market === 'riyadh'
          ? 'ROSHN-PARTNER-2026'
          : 'EMAAR-PARTNER-2026',
    );
  }, [open, initialTab, market]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !mintedGhostResult) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, mintedGhostResult]);

  const handleMintGhostPass = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.ghostMintBuyer({
        market: buyerMarket,
        quietHours: { start: quietStart, end: quietEnd },
        ...(ghostReferralCode.trim() ? { referralCode: ghostReferralCode.trim() } : {}),
      });
      setMintedGhostResult({
        auth: res,
        recoveryKey: res.recoveryKey,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to mint Zero-Phone Ghost Pass.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyGhostKey = async () => {
    if (!mintedGhostResult) return;
    try {
      await navigator.clipboard.writeText(mintedGhostResult.recoveryKey);
      setCopiedRecoveryKey(true);
      setTimeout(() => setCopiedRecoveryKey(false), 2000);
    } catch {
      // Fallback: user can manually select the displayed monospace key
    }
  };

  const handleFinishGhostMint = () => {
    if (!mintedGhostResult) return;
    onAuthenticated(mintedGhostResult.auth);
    setMintedGhostResult(null);
    onClose();
  };

  const handleGhostLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ghostRecoveryInput.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.ghostLoginBuyer({ recoveryKey: ghostRecoveryInput.trim() });
      onAuthenticated(res);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid Ghost Recovery Key.');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!buyerPhone.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.requestBuyerOtp({
        phone: buyerPhone.trim(),
        market: buyerMarket,
      });
      setDemoOtpHint(res.demoOtpHint ?? null);
      if (res.demoOtpHint) {
        setOtpCode(res.demoOtpHint);
      }
      setBuyerStep('otp');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send verification code.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpCode.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.verifyBuyerOtp({
        phone: buyerPhone.trim(),
        market: buyerMarket,
        otp: otpCode.trim(),
        quietHours: { start: quietStart, end: quietEnd },
      });
      onAuthenticated(res);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDemoBuyer = async (targetMarket: Market, mode?: 'phone' | 'ghost') => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.demoBuyerLogin(targetMarket, mode);
      onAuthenticated(res);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo buyer sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleBrokerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!brokerLicense.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.brokerLogin({
        licenseNumber: brokerLicense.trim(),
        passcode: brokerPasscode.trim() || undefined,
      });
      onAuthenticated(res);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Advisor sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleBrokerRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regName.trim() || !regAgency.trim() || !regLicense.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const districts = regDistricts
        .split(',')
        .map((d) => d.trim())
        .filter(Boolean);
      await api.registerBroker({
        name: regName.trim(),
        agencyName: regAgency.trim(),
        market: regMarket,
        districts:
          districts.length > 0
            ? districts
            : [
                regMarket === 'cairo'
                  ? 'New Cairo'
                  : regMarket === 'riyadh'
                    ? 'Hittin'
                    : 'Dubai Hills',
              ],
        licenseAuthority: regAuthority,
        licenseNumber: regLicense.trim(),
      });
      const me = await api.getMe();
      onAuthenticated(me);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Advisor registration failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDemoBroker = async (targetMarket: Market) => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.demoBrokerLogin(targetMarket, 'elite');
      onAuthenticated(res);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo advisor sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeveloperLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!devPartnerCode.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.developerLogin({ partnerCode: devPartnerCode.trim() });
      onAuthenticated(res);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid developer access code.');
    } finally {
      setBusy(false);
    }
  };

  const handleDemoDeveloper = async (targetMarket: Market) => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.demoDeveloperLogin(targetMarket);
      onAuthenticated(res);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Developer demo sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpsLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!opsPasskey.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.opsLogin({ passkey: opsPasskey.trim() });
      onAuthenticated(res);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid compliance vault passkey.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-sheet-title"
        >
          {/* Frosted Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            onClick={() => {
              if (!mintedGhostResult) onClose();
            }}
            className="absolute inset-0 bg-[#141517]/38 backdrop-blur-md"
          />

          {/* Liquid Glass iOS Sheet */}
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            className="ios-card relative z-10 max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-[30px] p-6 shadow-ios-lg sm:p-7"
          >
            {/* ONE-TIME RECOVERY KEY REVEAL SCREEN AFTER ZERO-PHONE GHOST MINT */}
            {mintedGhostResult ? (
              <div className="space-y-5">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0E8A5F]/12 px-3 py-1 text-xs font-semibold text-[#0B6E4B]">
                  <PhoneOff className="h-3.5 w-3.5" />
                  Zero-Phone Ghost Pass Minted ({mintedGhostResult.auth.actorId})
                </div>

                <div>
                  <h2
                    id="auth-sheet-title"
                    className="font-editorial text-2xl font-medium tracking-tight text-[#141517]"
                  >
                    Save your Ghost Recovery Key.
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#686C74]">
                    Because you chose <strong>not to share a phone number or email</strong>, this
                    cryptographic key is the only way to sign back into your private pass on another
                    device. BeitEznak stores only its one-way hash.
                  </p>
                </div>

                <div className="rounded-[22px] bg-[#141517] p-5 text-white shadow-ios-md">
                  <div className="flex items-center justify-between text-[11px] text-white/60">
                    <span>ONE-TIME RECOVERY SECRET</span>
                    <span className="tabular-nums text-[#34D399]">
                      {mintedGhostResult.auth.actorId}
                    </span>
                  </div>
                  <div className="mt-3 select-all rounded-xl bg-white/[0.08] px-3.5 py-3 text-center font-mono text-base font-semibold tracking-wider text-[#FAF8F4]">
                    {mintedGhostResult.recoveryKey}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyGhostKey()}
                    className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-white/12 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
                  >
                    {copiedRecoveryKey ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#34D399]" />
                        Copied to Clipboard
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Recovery Key
                      </>
                    )}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleFinishGhostMint}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-[#0E8A5F] px-5 py-3.5 text-sm font-semibold text-white shadow-ios-sm transition-all hover:bg-[#0B734F]"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>I Saved My Key — Enter My Sanctuary</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <>
                {/* Header */}
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0E8A5F]/10 px-2.5 py-1 text-[11px] font-semibold text-[#0B6E4B]">
                      <Lock className="h-3 w-3" />
                      Role-Isolated Signed Session
                    </div>
                    <h2
                      id="auth-sheet-title"
                      className="mt-2.5 font-editorial text-2xl font-medium tracking-tight text-[#141517]"
                    >
                      {tab === 'buyer'
                        ? 'Private Buyer Access'
                        : tab === 'broker'
                          ? 'Licensed Advisor Portal'
                          : tab === 'developer'
                            ? 'Developer Intelligence Portal'
                            : 'Compliance & Vault Officer'}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#686C74]">
                      {tab === 'buyer'
                        ? 'Enter with ZERO phone number via Ghost Pass, or verify a Vault-sealed mobile number.'
                        : tab === 'broker'
                          ? 'Sign in with your verified GOEIC, DLD RERA, or REGA FAL license number.'
                          : tab === 'developer'
                            ? 'Real-time Zero-PII demand heatmaps & official primary inventory sync.'
                            : 'Restricted split-brain audit console for BeitEznak compliance officers.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close sign in sheet"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F4F2ED] text-[#686C74] transition-colors hover:bg-[#EAE7DF] hover:text-[#141517]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Primary Role Switcher (Buyer vs Advisor; Developer & Ops stay discreet) */}
                {tab === 'buyer' || tab === 'broker' ? (
                  <div
                    role="tablist"
                    aria-label="Choose account type"
                    className="mt-5 grid grid-cols-2 gap-1 rounded-full bg-[#141517]/[0.05] p-1 text-xs"
                  >
                    {(
                      [
                        { key: 'buyer', label: 'Private Buyer', icon: Shield },
                        { key: 'broker', label: 'Licensed Advisor', icon: Briefcase },
                      ] as const
                    ).map((item) => {
                      const Icon = item.icon;
                      const active = tab === item.key;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => {
                            setTab(item.key);
                            setError(null);
                          }}
                          className={`relative inline-flex items-center justify-center gap-1.5 rounded-full py-2 font-semibold transition-colors ${
                            active ? 'text-[#141517]' : 'text-[#686C74] hover:text-[#141517]'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="authRolePill"
                              transition={{ type: 'spring', stiffness: 430, damping: 34 }}
                              className="absolute inset-0 rounded-full bg-white shadow-ios-sm"
                            />
                          )}
                          <Icon
                            className={`relative z-10 h-3.5 w-3.5 ${active ? 'text-[#0E8A5F]' : ''}`}
                          />
                          <span className="relative z-10">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="mt-4">
                    <button
                      type="button"
                      onClick={() => {
                        setTab('buyer');
                        setError(null);
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#686C74] transition-colors hover:text-[#141517]"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      Back to Buyer &amp; Advisor Sign In
                    </button>
                  </div>
                )}

                {/* Error Alert */}
                <AnimatePresence>
                  {error && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      role="alert"
                      className="mt-4 rounded-2xl bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B] ring-1 ring-inset ring-[#D92D20]/20"
                    >
                      {error}
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* ================= TAB 1: PRIVATE BUYER ================= */}
                {tab === 'buyer' && (
                  <div className="mt-5 space-y-5">
                    {/* Choose Zero-Phone Ghost Pass vs Vault Phone OTP */}
                    <div
                      role="group"
                      aria-label="Choose buyer privacy authentication method"
                      className="grid grid-cols-2 gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setBuyerAuthMethod('ghost');
                          setError(null);
                        }}
                        className={`flex flex-col items-start rounded-2xl p-3 text-left transition-all ${
                          buyerAuthMethod === 'ghost'
                            ? 'bg-[#0E8A5F]/[0.09] text-[#0B6E4B] ring-2 ring-[#0E8A5F]/45'
                            : 'bg-[#F4F2ED] text-[#4E525A] ring-1 ring-inset ring-black/[0.06] hover:bg-[#ECEAE3]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold">
                          <PhoneOff className="h-3.5 w-3.5 text-[#0E8A5F]" />
                          <span>Zero-Phone Ghost</span>
                        </div>
                        <span className="mt-0.5 text-[11px] opacity-80">
                          No phone, email, or name
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setBuyerAuthMethod('phone');
                          setError(null);
                        }}
                        className={`flex flex-col items-start rounded-2xl p-3 text-left transition-all ${
                          buyerAuthMethod === 'phone'
                            ? 'bg-[#141517] text-white shadow-ios-sm'
                            : 'bg-[#F4F2ED] text-[#4E525A] ring-1 ring-inset ring-black/[0.06] hover:bg-[#ECEAE3]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold">
                          <Phone className="h-3.5 w-3.5" />
                          <span>Vault Phone OTP</span>
                        </div>
                        <span className="mt-0.5 text-[11px] opacity-80">
                          Adds PSTN masked line
                        </span>
                      </button>
                    </div>

                    {/* METHOD A: ZERO-PHONE GHOST PASS */}
                    {buyerAuthMethod === 'ghost' ? (
                      <div className="space-y-4">
                        <div className="inline-flex rounded-full bg-[#F4F2ED] p-1 text-xs ring-1 ring-inset ring-black/[0.05]">
                          <button
                            type="button"
                            onClick={() => {
                              setGhostModeAction('mint');
                              setError(null);
                            }}
                            className={`rounded-full px-3.5 py-1 font-semibold transition-all ${
                              ghostModeAction === 'mint'
                                ? 'bg-white text-[#141517] shadow-ios-sm'
                                : 'text-[#686C74] hover:text-[#141517]'
                            }`}
                          >
                            Mint New Ghost Pass
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setGhostModeAction('login');
                              setError(null);
                            }}
                            className={`rounded-full px-3.5 py-1 font-semibold transition-all ${
                              ghostModeAction === 'login'
                                ? 'bg-white text-[#141517] shadow-ios-sm'
                                : 'text-[#686C74] hover:text-[#141517]'
                            }`}
                          >
                            Sign In with Recovery Key
                          </button>
                        </div>

                        {ghostModeAction === 'mint' ? (
                          <form onSubmit={handleMintGhostPass} className="space-y-4">
                            <div className="rounded-2xl bg-[#0E8A5F]/[0.07] px-3.5 py-2.5 text-xs leading-relaxed text-[#0B6E4B] ring-1 ring-inset ring-[#0E8A5F]/18">
                              <strong>Strict Zero-Phone Guarantee:</strong> Enter immediately
                              without sharing any phone number. Chat &amp; voice calls run through
                              encrypted in-app WebRTC audio until you choose otherwise.
                            </div>

                            <div>
                              <span className="block text-xs font-medium text-[#4E525A]">
                                Property City
                              </span>
                              <div className="mt-1.5 grid grid-cols-3 gap-2">
                                {(['cairo', 'dubai', 'riyadh'] as const).map((m) => (
                                  <button
                                    key={m}
                                    type="button"
                                    onClick={() => setBuyerMarket(m)}
                                    className={`rounded-2xl px-3 py-2.5 text-xs font-semibold transition-all ${
                                      buyerMarket === m
                                        ? 'bg-[#141517] text-white shadow-ios-sm'
                                        : 'bg-[#F4F2ED] text-[#4E525A] ring-1 ring-inset ring-black/[0.06] hover:bg-[#ECEAE3]'
                                    }`}
                                  >
                                    {m === 'cairo'
                                      ? 'Cairo (EGP)'
                                      : m === 'riyadh'
                                        ? 'Riyadh (SAR)'
                                        : 'Dubai (AED)'}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div>
                              <label
                                htmlFor="ghost-referral-code"
                                className="block text-xs font-medium text-[#4E525A]"
                              >
                                Referral Code (Optional — unlocks +10 Trust &amp; Snagging Credit)
                              </label>
                              <input
                                id="ghost-referral-code"
                                type="text"
                                value={ghostReferralCode}
                                onChange={(e) => setGhostReferralCode(e.target.value.toUpperCase())}
                                placeholder="e.g. IZN-4821"
                                className={`${INPUT_CLASS} tabular-nums`}
                              />
                            </div>

                            <button
                              type="submit"
                              disabled={busy}
                              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#0E8A5F] px-5 py-3.5 text-sm font-semibold text-white shadow-ios-sm transition-all hover:bg-[#0B734F] active:scale-[0.99] disabled:opacity-50"
                            >
                              <Ghost className="h-4 w-4" />
                              <span>
                                {busy ? 'Minting Zero-Phone Pass…' : 'Mint Zero-Phone Ghost Pass'}
                              </span>
                              <ArrowRight className="h-4 w-4" />
                            </button>
                          </form>
                        ) : (
                          <form onSubmit={handleGhostLogin} className="space-y-4">
                            <div>
                              <label
                                htmlFor="ghost-recovery-input"
                                className="block text-xs font-medium text-[#4E525A]"
                              >
                                Ghost Recovery Secret Key
                              </label>
                              <input
                                id="ghost-recovery-input"
                                type="text"
                                required
                                value={ghostRecoveryInput}
                                onChange={(e) => setGhostRecoveryInput(e.target.value.toUpperCase())}
                                placeholder="BZN-XXXX-XXXX-XXXX-XXXX"
                                className={`${INPUT_CLASS} font-mono tracking-wide`}
                              />
                            </div>

                            {demoMode && (
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setGhostRecoveryInput('BZN-GHOST-CAIRO-2026')}
                                  className="inline-flex items-center gap-1.5 rounded-full bg-[#F4F2ED] px-3 py-1.5 text-[11px] font-semibold text-[#4E525A] ring-1 ring-inset ring-black/[0.06] transition-colors hover:bg-white hover:text-[#141517]"
                                >
                                  <KeyRound className="h-3 w-3 text-[#0E8A5F]" />
                                  Cairo Ghost Key
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setGhostRecoveryInput('BZN-GHOST-RIYADH-2026')}
                                  className="inline-flex items-center gap-1.5 rounded-full bg-[#F4F2ED] px-3 py-1.5 text-[11px] font-semibold text-[#4E525A] ring-1 ring-inset ring-black/[0.06] transition-colors hover:bg-white hover:text-[#141517]"
                                >
                                  <KeyRound className="h-3 w-3 text-[#B68938]" />
                                  Riyadh Ghost Key
                                </button>
                              </div>
                            )}

                            <button
                              type="submit"
                              disabled={busy || !ghostRecoveryInput.trim()}
                              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#141517] px-5 py-3 text-sm font-semibold text-white shadow-ios-sm transition-all hover:bg-[#24262B] active:scale-[0.99] disabled:opacity-50"
                            >
                              <KeyRound className="h-4 w-4 text-[#34D399]" />
                              <span>
                                {busy ? 'Verifying Key Hash…' : 'Unlock Zero-Phone Sanctuary'}
                              </span>
                            </button>
                          </form>
                        )}
                      </div>
                    ) : buyerStep === 'phone' ? (
                      /* METHOD B: VAULT-ENCRYPTED PHONE OTP */
                      <form onSubmit={handleRequestOtp} className="space-y-4">
                        <div>
                          <span className="block text-xs font-medium text-[#4E525A]">
                            Property City
                          </span>
                          <div className="mt-1.5 grid grid-cols-3 gap-2">
                            {(['cairo', 'dubai', 'riyadh'] as const).map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => {
                                  setBuyerMarket(m);
                                  setBuyerPhone(
                                    m === 'cairo'
                                      ? '+20 100 555 0199'
                                      : m === 'riyadh'
                                        ? '+966 50 555 0199'
                                        : '+971 50 555 0199',
                                  );
                                }}
                                className={`rounded-2xl px-3 py-2.5 text-xs font-semibold transition-all ${
                                  buyerMarket === m
                                    ? 'bg-[#141517] text-white shadow-ios-sm'
                                    : 'bg-[#F4F2ED] text-[#4E525A] ring-1 ring-inset ring-black/[0.06] hover:bg-[#ECEAE3]'
                                }`}
                              >
                                {m === 'cairo'
                                  ? 'Cairo (EGP)'
                                  : m === 'riyadh'
                                    ? 'Riyadh (SAR)'
                                    : 'Dubai (AED)'}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="auth-buyer-phone"
                            className="block text-xs font-medium text-[#4E525A]"
                          >
                            Mobile Number (Sealed in AES-256-GCM Vault)
                          </label>
                          <input
                            id="auth-buyer-phone"
                            type="tel"
                            required
                            value={buyerPhone}
                            onChange={(e) => setBuyerPhone(e.target.value)}
                            placeholder={
                              buyerMarket === 'cairo'
                                ? '+20 100 555 0199'
                                : buyerMarket === 'riyadh'
                                  ? '+966 50 555 0199'
                                  : '+971 50 555 0199'
                            }
                            className={`${INPUT_CLASS} tabular-nums`}
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label
                              htmlFor="auth-quiet-start"
                              className="block text-xs font-medium text-[#4E525A]"
                            >
                              Quiet Hours Start
                            </label>
                            <input
                              id="auth-quiet-start"
                              type="time"
                              value={quietStart}
                              onChange={(e) => setQuietStart(e.target.value)}
                              className={`${INPUT_CLASS} tabular-nums`}
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="auth-quiet-end"
                              className="block text-xs font-medium text-[#4E525A]"
                            >
                              Quiet Hours End
                            </label>
                            <input
                              id="auth-quiet-end"
                              type="time"
                              value={quietEnd}
                              onChange={(e) => setQuietEnd(e.target.value)}
                              className={`${INPUT_CLASS} tabular-nums`}
                            />
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={busy}
                          className="flex w-full items-center justify-center gap-2 rounded-full bg-[#141517] px-5 py-3 text-sm font-semibold text-white shadow-ios-sm transition-all hover:bg-[#24262B] active:scale-[0.99] disabled:opacity-50"
                        >
                          <span>{busy ? 'Sending Code…' : 'Send 6-Digit Verification Code'}</span>
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      </form>
                    ) : (
                      <form onSubmit={handleVerifyOtp} className="space-y-4">
                        <div className="rounded-2xl bg-[#F4F2ED] p-3.5 text-xs text-[#4E525A] ring-1 ring-inset ring-black/[0.05]">
                          <div className="flex items-center justify-between gap-2">
                            <span>
                              Verification code sent for{' '}
                              {buyerMarket === 'cairo'
                                ? 'Cairo'
                                : buyerMarket === 'riyadh'
                                  ? 'Riyadh'
                                  : 'Dubai'}{' '}
                              pass
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setBuyerStep('phone');
                                setError(null);
                              }}
                              className="font-semibold text-[#0E8A5F] hover:underline"
                            >
                              Change
                            </button>
                          </div>
                          {demoOtpHint && (
                            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#0E8A5F]/12 px-2.5 py-1 text-[11px] font-semibold text-[#0B6E4B]">
                              <Sparkles className="h-3 w-3" />
                              Demo verification code:{' '}
                              <span className="tabular-nums">{demoOtpHint}</span>
                            </div>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor="auth-buyer-otp"
                            className="block text-xs font-medium text-[#4E525A]"
                          >
                            Enter 6-Digit Code
                          </label>
                          <input
                            id="auth-buyer-otp"
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            required
                            autoFocus
                            value={otpCode}
                            onChange={(e) =>
                              setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                            }
                            placeholder="123456"
                            className={`${INPUT_CLASS} text-center text-lg font-semibold tracking-[0.32em] tabular-nums`}
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={busy || otpCode.length !== 6}
                          className="flex w-full items-center justify-center gap-2 rounded-full bg-[#0E8A5F] px-5 py-3 text-sm font-semibold text-white shadow-ios-sm transition-all hover:bg-[#0B734F] active:scale-[0.99] disabled:opacity-50"
                        >
                          <ShieldCheck className="h-4 w-4" />
                          <span>{busy ? 'Unlocking Sanctuary…' : 'Verify & Mint Private Pass'}</span>
                        </button>
                      </form>
                    )}

                    {demoMode && (
                      <div className="border-t border-black/[0.06] pt-4">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#686C74]">
                          Board Preview — Instant Verified Buyer Passes
                        </div>
                        <div className="mt-2.5 grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDemoBuyer('cairo', 'ghost')}
                            className="flex flex-col justify-between rounded-2xl bg-[#0E8A5F]/[0.08] px-3 py-2.5 text-left text-xs transition-all ring-1 ring-inset ring-[#0E8A5F]/22 hover:bg-[#0E8A5F]/[0.13] disabled:opacity-50"
                          >
                            <div className="font-semibold text-[#0B6E4B]">Cairo Ghost Pass</div>
                            <div className="mt-0.5 text-[11px] text-[#0B6E4B]/80 tabular-nums">
                              BUY-9052 • Zero-Phone
                            </div>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDemoBuyer('riyadh', 'ghost')}
                            className="flex flex-col justify-between rounded-2xl bg-[#0E8A5F]/[0.08] px-3 py-2.5 text-left text-xs transition-all ring-1 ring-inset ring-[#0E8A5F]/22 hover:bg-[#0E8A5F]/[0.13] disabled:opacity-50"
                          >
                            <div className="font-semibold text-[#0B6E4B]">Riyadh Ghost Gold</div>
                            <div className="mt-0.5 text-[11px] text-[#0B6E4B]/80 tabular-nums">
                              BUY-6310 • SAR
                            </div>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDemoBuyer('cairo', 'phone')}
                            className="flex flex-col justify-between rounded-2xl bg-[#F4F2ED] px-3 py-2.5 text-left text-xs transition-all ring-1 ring-inset ring-black/[0.06] hover:bg-white hover:shadow-ios-sm disabled:opacity-50"
                          >
                            <div className="font-semibold text-[#141517]">Cairo Gold</div>
                            <div className="mt-0.5 text-[11px] text-[#686C74] tabular-nums">
                              BUY-4821 • EGP
                            </div>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDemoBuyer('dubai', 'phone')}
                            className="flex flex-col justify-between rounded-2xl bg-[#F4F2ED] px-3 py-2.5 text-left text-xs transition-all ring-1 ring-inset ring-black/[0.06] hover:bg-white hover:shadow-ios-sm disabled:opacity-50"
                          >
                            <div className="font-semibold text-[#141517]">Dubai Silver</div>
                            <div className="mt-0.5 text-[11px] text-[#686C74] tabular-nums">
                              BUY-7104 • AED
                            </div>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* ================= TAB 2: LICENSED ADVISOR ================= */}
                {tab === 'broker' && (
                  <div className="mt-5 space-y-5">
                    <div className="inline-flex rounded-full bg-[#F4F2ED] p-1 text-xs ring-1 ring-inset ring-black/[0.05]">
                      <button
                        type="button"
                        onClick={() => {
                          setBrokerMode('login');
                          setError(null);
                        }}
                        className={`rounded-full px-3.5 py-1 font-semibold transition-all ${
                          brokerMode === 'login'
                            ? 'bg-white text-[#141517] shadow-ios-sm'
                            : 'text-[#686C74] hover:text-[#141517]'
                        }`}
                      >
                        Sign In with License
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBrokerMode('apply');
                          setError(null);
                        }}
                        className={`rounded-full px-3.5 py-1 font-semibold transition-all ${
                          brokerMode === 'apply'
                            ? 'bg-white text-[#141517] shadow-ios-sm'
                            : 'text-[#686C74] hover:text-[#141517]'
                        }`}
                      >
                        Apply with New License
                      </button>
                    </div>

                    {brokerMode === 'login' ? (
                      <form onSubmit={handleBrokerLogin} className="space-y-4">
                        <div>
                          <label
                            htmlFor="auth-broker-license"
                            className="block text-xs font-medium text-[#4E525A]"
                          >
                            Verified License Number (GOEIC / DLD RERA / REGA FAL)
                          </label>
                          <input
                            id="auth-broker-license"
                            type="text"
                            required
                            value={brokerLicense}
                            onChange={(e) => setBrokerLicense(e.target.value)}
                            placeholder="GOEIC-2023-4102 or RERA-48219"
                            className={`${INPUT_CLASS} tabular-nums`}
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="auth-broker-passcode"
                            className="block text-xs font-medium text-[#4E525A]"
                          >
                            Advisor Portal Passcode {demoMode ? '(Optional in Demo Mode)' : ''}
                          </label>
                          <input
                            id="auth-broker-passcode"
                            type="password"
                            value={brokerPasscode}
                            onChange={(e) => setBrokerPasscode(e.target.value)}
                            placeholder={demoMode ? 'BEITEZNAK-2026' : 'Enter advisor passcode'}
                            className={INPUT_CLASS}
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={busy}
                          className="flex w-full items-center justify-center gap-2 rounded-full bg-[#141517] px-5 py-3 text-sm font-semibold text-white shadow-ios-sm transition-all hover:bg-[#24262B] active:scale-[0.99] disabled:opacity-50"
                        >
                          <BadgeCheck className="h-4 w-4 text-[#34D399]" />
                          <span>{busy ? 'Verifying License…' : 'Enter Advisor Studio'}</span>
                        </button>
                      </form>
                    ) : (
                      <form onSubmit={handleBrokerRegister} className="space-y-3.5">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div>
                            <label
                              htmlFor="reg-broker-name"
                              className="block text-xs font-medium text-[#4E525A]"
                            >
                              Full Name
                            </label>
                            <input
                              id="reg-broker-name"
                              required
                              value={regName}
                              onChange={(e) => setRegName(e.target.value)}
                              placeholder={regMarket === 'cairo' ? 'Omar Mansour' : 'Sara Al-Hashimi'}
                              className={INPUT_CLASS}
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="reg-broker-agency"
                              className="block text-xs font-medium text-[#4E525A]"
                            >
                              Brokerage Agency
                            </label>
                            <input
                              id="reg-broker-agency"
                              required
                              value={regAgency}
                              onChange={(e) => setRegAgency(e.target.value)}
                              placeholder={
                                regMarket === 'cairo' ? 'Nile Crest Advisory' : 'Emirates Prime'
                              }
                              className={INPUT_CLASS}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                          <div>
                            <label
                              htmlFor="reg-broker-market"
                              className="block text-xs font-medium text-[#4E525A]"
                            >
                              Market
                            </label>
                            <select
                              id="reg-broker-market"
                              value={regMarket}
                              onChange={(e) => {
                                const next = e.target.value as Market;
                                setRegMarket(next);
                                setRegAuthority(
                                  next === 'cairo'
                                    ? 'GOEIC'
                                    : next === 'riyadh'
                                      ? 'REGA_FAL'
                                      : 'DLD_RERA',
                                );
                                setRegLicense(
                                  next === 'cairo'
                                    ? 'GOEIC-2026-8841'
                                    : next === 'riyadh'
                                      ? 'FAL-1100994210'
                                      : 'RERA-61924',
                                );
                                setRegDistricts(
                                  next === 'cairo'
                                    ? 'New Cairo, Fifth Settlement'
                                    : next === 'riyadh'
                                      ? 'Hittin, Diriyah, KAFD'
                                      : 'Dubai Hills, Dubai Marina',
                                );
                              }}
                              className={INPUT_CLASS}
                            >
                              <option value="cairo">Cairo</option>
                              <option value="dubai">Dubai</option>
                              <option value="riyadh">Riyadh</option>
                            </select>
                          </div>
                          <div>
                            <label
                              htmlFor="reg-broker-auth"
                              className="block text-xs font-medium text-[#4E525A]"
                            >
                              Authority
                            </label>
                            <select
                              id="reg-broker-auth"
                              value={regAuthority}
                              onChange={(e) => setRegAuthority(e.target.value as LicenseAuthority)}
                              className={INPUT_CLASS}
                            >
                              <option value="GOEIC">GOEIC</option>
                              <option value="DLD_RERA">DLD RERA</option>
                              <option value="REGA_FAL">REGA FAL</option>
                            </select>
                          </div>
                          <div>
                            <label
                              htmlFor="reg-broker-lic"
                              className="block text-xs font-medium text-[#4E525A]"
                            >
                              License #
                            </label>
                            <input
                              id="reg-broker-lic"
                              required
                              value={regLicense}
                              onChange={(e) => setRegLicense(e.target.value)}
                              className={`${INPUT_CLASS} tabular-nums`}
                            />
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="reg-broker-districts"
                            className="block text-xs font-medium text-[#4E525A]"
                          >
                            Districts Covered (comma-separated)
                          </label>
                          <input
                            id="reg-broker-districts"
                            value={regDistricts}
                            onChange={(e) => setRegDistricts(e.target.value)}
                            className={INPUT_CLASS}
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={busy}
                          className="flex w-full items-center justify-center gap-2 rounded-full bg-[#0E8A5F] px-5 py-3 text-sm font-semibold text-white shadow-ios-sm transition-all hover:bg-[#0B734F] active:scale-[0.99] disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          <span>{busy ? 'Verifying Credentials…' : 'Verify License & Enter Studio'}</span>
                        </button>
                      </form>
                    )}

                    {demoMode && (
                      <div className="border-t border-black/[0.06] pt-4">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#686C74]">
                          Board Preview — Instant Licensed Advisor
                        </div>
                        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDemoBroker('cairo')}
                            className="flex flex-col justify-between rounded-2xl bg-[#F4F2ED] px-3 py-2.5 text-left text-xs transition-all ring-1 ring-inset ring-black/[0.06] hover:bg-white hover:shadow-ios-sm disabled:opacity-50"
                          >
                            <div className="font-semibold text-[#141517]">Karim El-Shenawy</div>
                            <div className="mt-0.5 text-[11px] text-[#686C74] tabular-nums">
                              GOEIC • Cairo
                            </div>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDemoBroker('dubai')}
                            className="flex flex-col justify-between rounded-2xl bg-[#F4F2ED] px-3 py-2.5 text-left text-xs transition-all ring-1 ring-inset ring-black/[0.06] hover:bg-white hover:shadow-ios-sm disabled:opacity-50"
                          >
                            <div className="font-semibold text-[#141517]">Layla Al-Maktoum</div>
                            <div className="mt-0.5 text-[11px] text-[#686C74] tabular-nums">
                              RERA • Dubai
                            </div>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDemoBroker('riyadh')}
                            className="flex flex-col justify-between rounded-2xl bg-[#F4F2ED] px-3 py-2.5 text-left text-xs transition-all ring-1 ring-inset ring-black/[0.06] hover:bg-white hover:shadow-ios-sm disabled:opacity-50"
                          >
                            <div className="font-semibold text-[#141517]">Sultan Al-Harbi</div>
                            <div className="mt-0.5 text-[11px] text-[#686C74] tabular-nums">
                              REGA FAL • Riyadh
                            </div>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* ================= TAB 3: DEVELOPER INTELLIGENCE PARTNER ================= */}
                {tab === 'developer' && (
                  <div className="mt-5 space-y-5">
                    <form onSubmit={handleDeveloperLogin} className="space-y-4">
                      <div>
                        <label
                          htmlFor="auth-dev-code"
                          className="block text-xs font-medium text-[#4E525A]"
                        >
                          Developer Partner Access Code
                        </label>
                        <input
                          id="auth-dev-code"
                          type="text"
                          required
                          autoFocus
                          value={devPartnerCode}
                          onChange={(e) => setDevPartnerCode(e.target.value.toUpperCase())}
                          placeholder="EMAAR-PARTNER-2026 or SODIC-PARTNER-2026"
                          className={`${INPUT_CLASS} font-mono tracking-wide`}
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={busy || !devPartnerCode.trim()}
                        className="flex w-full items-center justify-center gap-2 rounded-full bg-[#141517] px-5 py-3 text-sm font-semibold text-white shadow-ios-sm transition-all hover:bg-[#24262B] active:scale-[0.99] disabled:opacity-50"
                      >
                        <Building2 className="h-4 w-4 text-[#34D399]" />
                        <span>{busy ? 'Authenticating…' : 'Open Demand Intelligence Portal'}</span>
                      </button>
                    </form>

                    {demoMode && (
                      <div className="border-t border-black/[0.06] pt-4">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#686C74]">
                          Board Preview — Institutional Developer Partners
                        </div>
                        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDemoDeveloper('cairo')}
                            className="rounded-2xl bg-[#F4F2ED] px-3 py-2.5 text-left text-xs ring-1 ring-inset ring-black/[0.06] transition-all hover:bg-white hover:shadow-ios-sm"
                          >
                            <div className="font-semibold text-[#141517]">SODIC &amp; Emaar</div>
                            <div className="text-[11px] text-[#686C74]">Cairo Heatmap</div>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDemoDeveloper('dubai')}
                            className="rounded-2xl bg-[#F4F2ED] px-3 py-2.5 text-left text-xs ring-1 ring-inset ring-black/[0.06] transition-all hover:bg-white hover:shadow-ios-sm"
                          >
                            <div className="font-semibold text-[#141517]">Emaar UAE</div>
                            <div className="text-[11px] text-[#686C74]">Dubai Heatmap</div>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDemoDeveloper('riyadh')}
                            className="rounded-2xl bg-[#F4F2ED] px-3 py-2.5 text-left text-xs ring-1 ring-inset ring-black/[0.06] transition-all hover:bg-white hover:shadow-ios-sm"
                          >
                            <div className="font-semibold text-[#141517]">ROSHN &amp; Diriyah</div>
                            <div className="text-[11px] text-[#686C74]">Riyadh KSA</div>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* ================= TAB 4: COMPLIANCE OPS VAULT ================= */}
                {tab === 'ops' && (
                  <form onSubmit={handleOpsLogin} className="mt-5 space-y-4">
                    <div>
                      <label
                        htmlFor="auth-ops-passkey"
                        className="block text-xs font-medium text-[#4E525A]"
                      >
                        Compliance Vault Passkey
                      </label>
                      <input
                        id="auth-ops-passkey"
                        type="password"
                        required
                        autoFocus
                        value={opsPasskey}
                        onChange={(e) => setOpsPasskey(e.target.value)}
                        placeholder="Enter officer passkey"
                        className={INPUT_CLASS}
                      />
                    </div>

                    {demoMode && (
                      <button
                        type="button"
                        onClick={() => setOpsPasskey('BEITEZNAK-OPS')}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#F4F2ED] px-3 py-1.5 text-[11px] font-semibold text-[#4E525A] ring-1 ring-inset ring-black/[0.06] transition-colors hover:bg-white hover:text-[#141517]"
                      >
                        <KeyRound className="h-3 w-3 text-[#0E8A5F]" />
                        Use Board Demo Passkey (BEITEZNAK-OPS)
                      </button>
                    )}

                    <button
                      type="submit"
                      disabled={busy || !opsPasskey.trim()}
                      className="flex w-full items-center justify-center gap-2 rounded-full bg-[#141517] px-5 py-3 text-sm font-semibold text-white shadow-ios-sm transition-all hover:bg-[#24262B] active:scale-[0.99] disabled:opacity-50"
                    >
                      <Lock className="h-4 w-4 text-[#34D399]" />
                      <span>{busy ? 'Authenticating…' : 'Unlock Vault Audit Console'}</span>
                    </button>
                  </form>
                )}

                {/* Discreet Partner & Compliance Footer Links */}
                {(tab === 'buyer' || tab === 'broker') && (
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.05] pt-4 text-[11px] text-[#686C74]">
                    <button
                      type="button"
                      onClick={() => {
                        setTab('developer');
                        setError(null);
                      }}
                      className="inline-flex items-center gap-1 font-medium text-[#4E525A] transition-colors hover:text-[#141517]"
                    >
                      <Building2 className="h-3 w-3" />
                      Developer Partner Portal
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTab('ops');
                        setError(null);
                      }}
                      className="inline-flex items-center gap-1 font-medium text-[#4E525A] transition-colors hover:text-[#141517]"
                    >
                      <Lock className="h-3 w-3" />
                      Compliance Officer Portal
                    </button>
                  </div>
                )}
              </>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
