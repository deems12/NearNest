import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Mail,
  Lock,
  User,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
} from 'lucide-react';
import Logo from '../components/Logo';
import { useAuth } from '../hooks/useAuth';
import { SPRINGS } from '../components/MotionPrimitives';

function passwordStrength(pw) {
  if (!pw) return { score: 0, label: '', color: '#E5E7EB' };
  let score = 0;
  if (pw.length >= 6) score++;
  if (pw.length >= 10) score++;
  if (/[A-Z]/.test(pw) && /[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  const meta = [
    { label: 'Too short', color: '#EF4444' },
    { label: 'Weak', color: '#F97316' },
    { label: 'Fair', color: '#F59E0B' },
    { label: 'Good', color: '#14B8A6' },
    { label: 'Strong', color: '#22C55E' },
  ][score];
  return { score, ...meta };
}

export default function AuthPage() {
  const {
    registerEmail,
    loginEmail,
    loginGoogle,
    resetPassword,
    continueAsGuest,
    firebaseConfigured,
  } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'forgot'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);

  const strength = passwordStrength(password);

  const switchMode = (next) => {
    setMode(next);
    setError(null);
    setMessage(null);
  };

  const formatAuthError = (err, fallback) => {
    const code = err?.code || '';
    if (code === 'auth/unauthorized-domain') {
      return `This domain (${window.location.hostname}) is not authorized in Firebase Auth. Add it under Firebase Console → Authentication → Settings → Authorized domains.`;
    }
    if (code === 'auth/operation-not-allowed') {
      return 'Google Sign-In is disabled in Firebase Console. Enable it under Authentication → Sign-in method → Google.';
    }
    if (code === 'auth/internal-error') {
      return 'Google Sign-In returned an internal error. Verify in Firebase Console (nearnest-b9b7f) that Google provider is enabled with a support email, and that this domain is in Authorized domains. Also check browser popup/ad-blocker extensions.';
    }
    if (code === 'auth/popup-closed-by-user') {
      return 'Sign-in popup was closed before completing.';
    }
    return err?.message || fallback;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        await loginEmail(email, password);
        navigate('/dashboard');
      } else if (mode === 'register') {
        await registerEmail(name, email, password);
        navigate('/dashboard');
      } else if (mode === 'forgot') {
        await resetPassword(email);
        setMessage('Password reset email sent. Please check your inbox.');
      }
    } catch (err) {
      setError(formatAuthError(err, 'Authentication error.'));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setBusy(true);
    try {
      const user = await loginGoogle();
      if (user) navigate('/dashboard');
    } catch (err) {
      setError(formatAuthError(err, 'Google sign-in failed.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={SPRINGS.soft}
        className="nn-card w-full max-w-md rounded-[28px] p-7 sm:p-8"
      >
        <div className="mb-6 flex justify-center">
          <Logo />
        </div>

        {/* Sliding layoutId mode tabs */}
        <div className="mb-5 grid grid-cols-2 rounded-full border border-black/[0.06] bg-[#EEEEEA] p-1 dark:border-white/[0.08] dark:bg-[#0F0F12]">
          {[
            { id: 'login', label: 'Sign In' },
            { id: 'register', label: 'Register' },
          ].map((t) => (
            <button
              type="button"
              key={t.id}
              onClick={() => switchMode(t.id)}
              className={`relative rounded-full py-1.5 text-xs font-semibold transition-colors ${
                mode === t.id
                  ? 'text-[#141416] dark:text-[#F4F4F5]'
                  : 'text-[#5C5C58] dark:text-[#9095A2]'
              }`}
            >
              {mode === t.id && (
                <motion.span
                  layoutId="auth-mode-pill"
                  transition={SPRINGS.settle}
                  className="absolute inset-0 rounded-full bg-white shadow-sm dark:bg-[#1C1C20]"
                />
              )}
              <span className="relative z-10">{t.label}</span>
            </button>
          ))}
        </div>

        <h1 className="text-center font-display text-xl font-extrabold text-[#141416] dark:text-[#F4F4F5]">
          {mode === 'login' && 'Welcome back'}
          {mode === 'register' && 'Create your account'}
          {mode === 'forgot' && 'Reset your password'}
        </h1>
        <p className="mt-1 text-center text-xs text-[#5C5C58] dark:text-[#9095A2]">
          Save favourites, post reviews, and sync across web &amp; mobile.
        </p>

        {!firebaseConfigured && (
          <div className="mt-4 flex items-start gap-2 rounded-[14px] border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Firebase keys are not set in <code>web/.env</code> yet. Continue as guest to explore OpenStreetMap places right away.
            </span>
          </div>
        )}

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-[14px] bg-red-50 p-3 text-xs text-red-700 dark:bg-red-500/15 dark:text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {message && (
          <div className="mt-4 flex items-start gap-2 rounded-[14px] bg-emerald-50 p-3 text-xs text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{message}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-3.5">
          {mode === 'register' && (
            <div className="relative">
              <User className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8B8B87]" />
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full name"
                className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] py-2.5 pl-10 pr-4 text-sm outline-none transition focus:border-[#2563EB] focus:bg-white dark:border-white/[0.1] dark:bg-[#1C1C20] dark:focus:bg-[#101014]"
              />
            </div>
          )}

          <div className="relative">
            <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8B8B87]" />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email address"
              className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] py-2.5 pl-10 pr-4 text-sm outline-none transition focus:border-[#2563EB] focus:bg-white dark:border-white/[0.1] dark:bg-[#1C1C20] dark:focus:bg-[#101014]"
            />
          </div>

          {mode !== 'forgot' && (
            <div>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8B8B87]" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password (min 6 characters)"
                  className="w-full rounded-[12px] border border-black/[0.1] bg-[#F7F7F5] py-2.5 pl-10 pr-10 text-sm outline-none transition focus:border-[#2563EB] focus:bg-white dark:border-white/[0.1] dark:bg-[#1C1C20] dark:focus:bg-[#101014]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8B8B87] hover:text-[#141416] dark:hover:text-white"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>

              {mode === 'register' && password.length > 0 && (
                <div className="mt-2 space-y-1">
                  <div className="grid grid-cols-4 gap-1">
                    {[1, 2, 3, 4].map((seg) => (
                      <div
                        key={seg}
                        className="h-1 rounded-full transition-colors"
                        style={{
                          backgroundColor: seg <= strength.score ? strength.color : 'rgba(148,163,184,0.25)',
                        }}
                      />
                    ))}
                  </div>
                  <p className="text-[11px] font-medium" style={{ color: strength.color }}>
                    {strength.label}
                  </p>
                </div>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-[#2563EB] py-3 text-sm font-semibold text-white transition hover:bg-[#1D4ED8] disabled:opacity-60"
          >
            {busy ? (
              'Please wait...'
            ) : (
              <>
                {mode === 'login' && 'Sign In'}
                {mode === 'register' && 'Create Account'}
                {mode === 'forgot' && 'Send Reset Link'}
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>

        <div className="my-5 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wider text-[#8B8B87]">
          <div className="h-px flex-1 bg-black/[0.08] dark:bg-white/[0.1]" />
          or
          <div className="h-px flex-1 bg-black/[0.08] dark:bg-white/[0.1]" />
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleGoogle}
            disabled={busy}
            className="flex w-full items-center justify-center gap-2.5 rounded-full border border-black/[0.12] bg-white py-2.5 text-sm font-semibold text-[#141416] shadow-sm transition hover:bg-[#F7F7F5] disabled:opacity-60 dark:border-white/[0.14] dark:bg-[#1C1C20] dark:text-[#F4F4F5] dark:hover:bg-white/[0.08]"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
            </svg>
            Continue with Google
          </button>

          <button
            type="button"
            onClick={() => {
              continueAsGuest();
              navigate('/explore');
            }}
            className="w-full rounded-full bg-[#14B8A6]/12 py-2.5 text-sm font-semibold text-[#0D9488] transition hover:bg-[#14B8A6]/20 dark:text-teal-300"
          >
            Browse as Guest
          </button>
        </div>

        <div className="mt-6 flex items-center justify-between text-xs font-medium text-[#5C5C58] dark:text-[#9095A2]">
          {mode === 'login' ? (
            <>
              <button type="button" onClick={() => switchMode('forgot')} className="hover:text-[#2563EB]">
                Forgot password?
              </button>
              <button type="button" onClick={() => switchMode('register')} className="font-semibold text-[#2563EB] hover:underline">
                Create account
              </button>
            </>
          ) : (
            <button type="button" onClick={() => switchMode('login')} className="mx-auto font-semibold text-[#2563EB] hover:underline">
              Back to Sign In
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
