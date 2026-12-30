import { FormEvent, useState } from 'react';
import { motion } from 'framer-motion';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Moon,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import { triggerHaptic } from '../lib/haptics';
import { useTheme } from '../lib/theme';
import { BRAND_ASSETS } from '../types/social';

interface AuthScreenProps {
  onEmailAuthProfileHint?: (hint: { displayName: string; username: string }) => void;
}

function mapAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: string }).code) : '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled yet in Firebase Console. Enable it under Authentication -> Sign-in method -> Email/Password, or continue with Google.';
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email or password did not match an existing account.';
    case 'auth/email-already-in-use':
      return 'An account already exists with this email. Switch to Sign in.';
    case 'auth/weak-password':
      return 'Choose a password with at least 6 characters.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in window was closed before finishing.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in popup. Allow popups for this site and try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts right now. Wait a moment and try again.';
    default:
      return err instanceof Error ? err.message : 'Unable to sign in right now.';
  }
}

export function AuthScreen({ onEmailAuthProfileHint }: AuthScreenProps) {
  const { resolved, toggleTheme } = useTheme();
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState<'google' | 'email' | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function handleGoogleSignIn() {
    triggerHaptic('light');
    setError('');
    setNotice('');
    setLoading('google');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setLoading(null);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    triggerHaptic('light');
    setError('');
    setNotice('');

    if (!email.trim()) {
      setError('Enter your email address.');
      return;
    }

    setLoading('email');
    try {
      if (mode === 'reset') {
        await sendPasswordResetEmail(auth, email.trim());
        setNotice('Password reset link sent. Check your inbox.');
        return;
      }

      if (mode === 'signup') {
        if (!displayName.trim()) {
          setError('Enter your name.');
          return;
        }
        if (password.length < 6) {
          setError('Choose a password with at least 6 characters.');
          return;
        }
        const cleanedHandle = username.trim() || displayName.trim().toLowerCase().replace(/\s+/g, '.');
        onEmailAuthProfileHint?.({ displayName: displayName.trim(), username: cleanedHandle });
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(cred.user, { displayName: displayName.trim() });
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // non-fatal
        }
        return;
      }

      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className="relative min-h-dvh w-full bg-[#F5F5F7] dark:bg-[#000000] text-[#111113] dark:text-[#F5F5F7] transition-colors">
      {/* Subtle theme switch */}
      <button
        type="button"
        onClick={() => {
          triggerHaptic('light');
          toggleTheme();
        }}
        aria-label={resolved === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        className="fixed right-5 top-5 z-20 flex h-10 w-10 items-center justify-center rounded-full ios-glass text-[#111113] dark:text-[#F5F5F7] transition-transform active:scale-95 cursor-pointer"
      >
        {resolved === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>

      <div className="mx-auto grid min-h-dvh w-full max-w-6xl items-stretch lg:grid-cols-12">
        {/* Desktop Apple-editorial showcase panel */}
        <div className="hidden lg:col-span-6 lg:flex lg:flex-col lg:justify-between lg:p-14">
          <div className="flex items-center gap-3.5">
            <img
              src={BRAND_ASSETS.brandMark}
              alt="My Social"
              referrerPolicy="no-referrer"
              className="h-11 w-11 rounded-[15px] border border-black/8 dark:border-white/15 object-cover shadow-md"
            />
            <span className="font-display text-xl font-bold tracking-tight text-[#111113] dark:text-white">
              My Social
            </span>
          </div>

          <div className="relative overflow-hidden rounded-[36px] border border-black/6 dark:border-white/10 shadow-[0_30px_80px_rgba(17,17,19,0.12)] dark:shadow-[0_30px_90px_rgba(0,0,0,0.6)]">
            <img
              src={BRAND_ASSETS.authBackdrop}
              alt="Frosted prism artwork"
              referrerPolicy="no-referrer"
              className="h-[420px] w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent p-10 flex flex-col justify-end">
              <h1 className="text-4xl font-bold leading-[1.08] tracking-tight text-white">
                Connect. Share. Belong.
              </h1>
              <p className="mt-3 max-w-sm text-sm leading-relaxed text-white/80">
                A serene space for photo moments, vertical reels, circular stories, and fluid conversations.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs font-medium text-[#6E6E73] dark:text-[#98989F]">
            <span>Posts &amp; Reels</span>
            <span aria-hidden="true">·</span>
            <span>Stories</span>
            <span aria-hidden="true">·</span>
            <span>Messages</span>
          </div>
        </div>

        {/* Auth Card */}
        <div className="flex flex-col items-center justify-center px-5 py-14 sm:px-10 lg:col-span-6 lg:px-14">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-[420px]"
          >
            {/* Mobile Brand Header */}
            <div className="mb-8 flex flex-col items-center text-center lg:hidden">
              <img
                src={BRAND_ASSETS.brandMark}
                alt="My Social"
                referrerPolicy="no-referrer"
                className="h-16 w-16 rounded-[20px] border border-black/8 dark:border-white/15 object-cover shadow-[0_14px_36px_rgba(124,58,237,0.22)]"
              />
              <h1 className="mt-4 text-2xl font-bold tracking-tight text-[#111113] dark:text-white">
                My Social
              </h1>
              <p className="mt-1 text-sm text-[#6E6E73] dark:text-[#98989F]">
                Connect. Share. Belong.
              </p>
            </div>

            <div className="rounded-[32px] ios-glass p-7 sm:p-9">
              <h2 className="text-[24px] font-bold tracking-tight text-[#111113] dark:text-white">
                {mode === 'login'
                  ? 'Sign in'
                  : mode === 'signup'
                    ? 'Create account'
                    : 'Reset password'}
              </h2>
              <p className="mt-1 text-sm text-[#6E6E73] dark:text-[#98989F]">
                {mode === 'login'
                  ? 'Welcome back to your circle.'
                  : mode === 'signup'
                    ? 'Set up your profile in seconds.'
                    : 'Enter your email for a reset link.'}
              </p>

              {/* iOS Segmented Control */}
              {mode !== 'reset' && (
                <div className="mt-6 grid grid-cols-2 rounded-2xl bg-black/[0.06] dark:bg-white/[0.08] p-1">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setMode('login');
                      setError('');
                      setNotice('');
                    }}
                    className={`min-h-[38px] rounded-xl text-[13px] font-semibold transition-all cursor-pointer ${
                      mode === 'login'
                        ? 'bg-white text-[#111113] shadow-sm dark:bg-[#2C2C32] dark:text-white'
                        : 'text-[#6E6E73] dark:text-[#98989F] hover:text-[#111113] dark:hover:text-white'
                    }`}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setMode('signup');
                      setError('');
                      setNotice('');
                    }}
                    className={`min-h-[38px] rounded-xl text-[13px] font-semibold transition-all cursor-pointer ${
                      mode === 'signup'
                        ? 'bg-white text-[#111113] shadow-sm dark:bg-[#2C2C32] dark:text-white'
                        : 'text-[#6E6E73] dark:text-[#98989F] hover:text-[#111113] dark:hover:text-white'
                    }`}
                  >
                    Sign up
                  </button>
                </div>
              )}

              {/* Google Sign-In */}
              {mode !== 'reset' && (
                <>
                  <button
                    type="button"
                    disabled={loading !== null}
                    onClick={handleGoogleSignIn}
                    className="mt-5 flex min-h-[50px] w-full items-center justify-center gap-3 rounded-2xl border border-black/10 dark:border-white/14 bg-white dark:bg-[#1C1C22] px-4 text-sm font-semibold text-[#111113] dark:text-white shadow-sm transition-all hover:bg-[#FAFAFC] dark:hover:bg-[#26262E] active:scale-[0.985] disabled:opacity-60 cursor-pointer"
                  >
                    {loading === 'google' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#EA4335"
                          d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.9 3.5 14.7 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12z"
                        />
                        <path
                          fill="#34A853"
                          d="M2.5 12c0 2 .7 3.9 2 5.4l3.2-2.5c-.7-1-1.2-2.1-1.2-2.9s.5-1.9 1.2-2.9L4.5 6.6C3.2 8.1 2.5 10 2.5 12z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M12 21.5c2.7 0 4.9-.9 6.5-2.4l-3.1-2.5c-.9.6-2 .9-3.4.9-2.6 0-4.8-1.8-5.6-4.2L3.2 15.8C4.8 19.2 8.1 21.5 12 21.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M21.1 12.3c0-.6-.1-1.2-.2-1.8H12v3.6h5.1c-.2 1.1-.9 2-1.8 2.6l3.1 2.5c1.8-1.7 2.7-4.2 2.7-6.9z"
                        />
                      </svg>
                    )}
                    Continue with Google
                  </button>

                  <div className="my-5 flex items-center gap-3 text-xs text-[#8E8E93]">
                    <div className="h-px flex-1 bg-black/8 dark:bg-white/10" />
                    <span>or email</span>
                    <div className="h-px flex-1 bg-black/8 dark:bg-white/10" />
                  </div>
                </>
              )}

              <form onSubmit={handleSubmit} className="space-y-3.5">
                {mode === 'signup' && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="relative">
                      <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E93]" />
                      <input
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Full name"
                        maxLength={50}
                        className="ios-input h-12 w-full rounded-2xl pl-10 pr-3 text-sm placeholder-[#8E8E93] outline-none"
                      />
                    </div>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) =>
                        setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''))
                      }
                      placeholder="@username"
                      maxLength={30}
                      className="ios-input h-12 w-full rounded-2xl px-4 text-sm placeholder-[#8E8E93] outline-none"
                    />
                  </div>
                )}

                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E93]" />
                  <input
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email address"
                    className="ios-input h-12 w-full rounded-2xl pl-10 pr-4 text-sm placeholder-[#8E8E93] outline-none"
                  />
                </div>

                {mode !== 'reset' && (
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E93]" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'signup' ? 'Password (6+ chars)' : 'Password'}
                      className="ios-input h-12 w-full rounded-2xl pl-10 pr-11 text-sm placeholder-[#8E8E93] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-[#8E8E93] hover:text-[#111113] dark:hover:text-white cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                )}

                {mode === 'login' && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setError('');
                        setNotice('');
                      }}
                      className="text-xs font-medium text-[#7C3AED] dark:text-[#A78BFA] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                )}

                {error && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-xs leading-relaxed text-rose-700 dark:text-rose-200"
                  >
                    {error}
                  </div>
                )}

                {notice && (
                  <div className="rounded-2xl border border-violet-500/25 bg-violet-500/10 px-4 py-3 text-xs leading-relaxed text-violet-700 dark:text-violet-200">
                    {notice}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading !== null}
                  className="mt-1 flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[#111113] dark:bg-white px-5 text-sm font-semibold text-white dark:text-[#000000] shadow-md transition-transform hover:opacity-92 active:scale-[0.985] disabled:opacity-60 cursor-pointer"
                >
                  {loading === 'email' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <>
                      <span>
                        {mode === 'login'
                          ? 'Continue'
                          : mode === 'signup'
                            ? 'Create account'
                            : 'Send reset link'}
                      </span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>

                {mode === 'reset' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError('');
                      setNotice('');
                    }}
                    className="w-full py-2 text-xs font-medium text-[#6E6E73] dark:text-[#98989F] hover:text-[#111113] dark:hover:text-white cursor-pointer"
                  >
                    Back to sign in
                  </button>
                )}
              </form>
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
