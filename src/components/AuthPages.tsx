import React, { useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  KeyRound,
  Leaf,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from 'lucide-react';
import type { AuthScreen, Language, UserProfile } from '../types/index.ts';
import { getT } from '../i18n/translations.ts';
import { signInWithGoogle } from '../lib/firebase.ts';
import { apiFetch, setMemorySessionToken } from '../lib/api.ts';

interface AuthPagesProps {
  lang: Language;
  onLanguageChange: (lang: Language) => void;
  onAuthenticated: (user: UserProfile) => void;
}

export const AuthPages: React.FC<AuthPagesProps> = ({
  lang,
  onLanguageChange,
  onAuthenticated,
}) => {
  const t = getT(lang);
  const [screen, setScreen] = useState<AuthScreen>('login');
  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState('Campus Annapoorna Canteen');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setError(null);
    setInfoMessage(null);
    setLoading(true);
    try {
      setMemorySessionToken(null);
      await signInWithGoogle();
      const me = await apiFetch<{ user: UserProfile }>('/api/auth/me');
      onAuthenticated(me.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setLoading(true);

    try {
      if (screen === 'login') {
        const res = await apiFetch<{ token: string; user: UserProfile }>(
          '/api/auth/login',
          {
            method: 'POST',
            body: JSON.stringify({ email, password }),
          },
        );
        setMemorySessionToken(res.token);
        onAuthenticated(res.user);
      } else if (screen === 'register') {
        const res = await apiFetch<{ token: string; user: UserProfile }>(
          '/api/auth/register',
          {
            method: 'POST',
            body: JSON.stringify({ name, businessName, email, password }),
          },
        );
        setMemorySessionToken(res.token);
        onAuthenticated(res.user);
      } else {
        const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
        setInfoMessage(res.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F5] flex flex-col lg:flex-row">
      {/* Left Brand & Value Proposition Panel */}
      <div className="lg:w-5/12 bg-[#FAF6EC] border-b lg:border-b-0 lg:border-r border-stone-200 p-8 lg:p-12 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#15803D] text-white">
                <Leaf className="h-5 w-5" />
              </div>
              <span className="text-xl font-bold tracking-tight text-stone-900">
                {t.brand}
              </span>
            </div>

            <div className="inline-flex rounded-lg border border-stone-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => onLanguageChange('en')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  lang === 'en'
                    ? 'bg-[#15803D] text-white'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => onLanguageChange('ta')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  lang === 'ta'
                    ? 'bg-[#15803D] text-white'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                தமிழ்
              </button>
            </div>
          </div>

          <div className="mt-12 max-w-md">
            <h1 className="text-3xl font-bold tracking-tight text-stone-900 text-balance leading-tight">
              {t.tagline}
            </h1>
            <p className="mt-4 text-base leading-relaxed text-stone-600">
              {lang === 'ta'
                ? 'வரலாற்று விற்பனை, விற்றுத் தீர்ந்த நாட்கள் மற்றும் வளாக நிகழ்வுகளைக் கொண்டு ML மாதிரி தினசரி சரியான சமையல் அளவை பரிந்துரைக்கிறது.'
                : 'Trained on your canteen history, sold-out days, and campus events to recommend the exact quantity to cook every morning—cutting waste and boosting net profit.'}
            </p>
          </div>

          <div className="mt-10 space-y-4 max-w-md">
            {[
              {
                title:
                  lang === 'ta'
                    ? 'Ridge Regression தேவை கணிப்பு'
                    : 'Ridge Regression Demand Forecasting',
                desc:
                  lang === 'ta'
                    ? 'வாரம், தேர்வு, விடுமுறை மற்றும் நிகழ்வுகளின் அடிப்படையில் தேவை கணிப்பு + sold-out சரிசெய்தல்.'
                    : 'Predicts item demand across weekdays, exams, and campus events with sold-out uncensoring.',
              },
              {
                title:
                  lang === 'ta'
                    ? 'Newsvendor லாப & வீணாக்கல் சமநிலை'
                    : 'Profit-Optimal Prep Suggestions',
                desc:
                  lang === 'ta'
                    ? 'ஒவ்வொரு உணவின் லாப வரம்பு, வீணாகும் செலவு மற்றும் தட்டுப்பாடு அபராதத்தை சமநிலைப்படுத்துகிறது.'
                    : 'Balances margin, leftover spoilage cost, and stockout penalties to recommend exact cook quantities.',
              },
              {
                title:
                  lang === 'ta'
                    ? '3-கொள்கை ஒப்பீட்டு சிமுலேட்டர்'
                    : '3-Policy Strategy Simulator',
                desc:
                  lang === 'ta'
                    ? 'பாதுகாப்பான குறைந்த அளவு, ML உச்ச லாப அளவு மற்றும் அதிக இருப்பு கொள்கைகளை ஒப்பிடுங்கள்.'
                    : 'Compare Conservative, ML Profit-Optimal, and High-Buffer cooking plans with instant ₹ ROI.',
              },
            ].map((item) => (
              <div key={item.title} className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#15803D]" />
                <div>
                  <div className="text-sm font-semibold text-stone-900">
                    {item.title}
                  </div>
                  <div className="text-xs leading-relaxed text-stone-600">
                    {item.desc}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-stone-200/80 flex items-center gap-2 text-xs text-stone-500">
          <ShieldCheck className="h-4 w-4 text-[#15803D]" />
          <span>
            {lang === 'ta'
              ? 'PostgreSQL தரவுத்தளத்தில் பாதுகாப்பாக சேமிக்கப்பட்ட ML பயிற்சி பதிவுகள்'
              : 'Backed by PostgreSQL training logs with instant manager override tracking'}
          </span>
        </div>
      </div>

      {/* Right Authentication Card */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-8 shadow-xs">
          <div>
            <h2 className="text-2xl font-bold text-stone-900">
              {screen === 'login'
                ? t.auth.welcomeBack
                : screen === 'register'
                  ? t.auth.createAccount
                  : t.auth.forgotTitle}
            </h2>
            <p className="mt-1.5 text-sm text-stone-600">
              {screen === 'login'
                ? t.auth.signInSubtitle
                : screen === 'register'
                  ? t.auth.registerSubtitle
                  : t.auth.forgotSubtitle}
            </p>
          </div>

          {error && (
            <div className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {error}
            </div>
          )}

          {infoMessage && (
            <div className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              {infoMessage}
            </div>
          )}

          {screen !== 'forgot' && (
            <div className="mt-6">
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loading}
                className="flex w-full items-center justify-center gap-2.5 rounded-lg border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-800 transition-colors hover:bg-stone-50 disabled:opacity-50"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>{t.auth.googleBtn}</span>
              </button>

              <div className="relative my-6">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-stone-200" />
                </div>
                <div className="relative flex justify-center text-xs uppercase tracking-wider">
                  <span className="bg-white px-3 text-stone-400">
                    {t.auth.orDivider}
                  </span>
                </div>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {screen === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1.5">
                    {t.auth.nameLabel}
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Karthik Subramanian"
                      className="w-full rounded-lg border border-stone-300 bg-white pl-9 pr-3 py-2 text-sm text-stone-900 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1.5">
                    {t.auth.businessLabel}
                  </label>
                  <div className="relative">
                    <Building2 className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
                    <input
                      type="text"
                      required
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="Annapoorna Kitchen & Stores"
                      className="w-full rounded-lg border border-stone-300 bg-white pl-9 pr-3 py-2 text-sm text-stone-900 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1.5">
                {t.auth.emailLabel}
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="manager@annapoorna.in"
                  className="w-full rounded-lg border border-stone-300 bg-white pl-9 pr-3 py-2 text-sm text-stone-900 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
                />
              </div>
            </div>

            {screen !== 'forgot' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-stone-700">
                    {t.auth.passwordLabel}
                  </label>
                  {screen === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setInfoMessage(null);
                        setScreen('forgot');
                      }}
                      className="text-xs font-medium text-[#15803D] hover:underline"
                    >
                      {t.auth.forgotLink}
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-lg border border-stone-300 bg-white pl-9 pr-3 py-2 text-sm text-stone-900 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-[#15803D] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#166534] disabled:opacity-50"
            >
              {screen === 'forgot' && <KeyRound className="h-4 w-4" />}
              <span>
                {loading
                  ? t.common.loading
                  : screen === 'login'
                    ? t.auth.signInBtn
                    : screen === 'register'
                      ? t.auth.registerBtn
                      : t.auth.sendRecovery}
              </span>
              {!loading && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>

          <div className="mt-6 border-t border-stone-200 pt-5 text-center text-sm text-stone-600">
            {screen === 'login' ? (
              <span>
                {t.auth.noAccount}{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setInfoMessage(null);
                    setScreen('register');
                  }}
                  className="font-semibold text-[#15803D] hover:underline"
                >
                  {t.auth.registerBtn}
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setInfoMessage(null);
                  setScreen('login');
                }}
                className="font-semibold text-[#15803D] hover:underline"
              >
                {t.auth.backToLogin}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
