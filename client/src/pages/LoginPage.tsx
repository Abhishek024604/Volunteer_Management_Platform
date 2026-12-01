import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function LoginPage({ initialMode = 'login' }: { initialMode?: 'login' | 'signup' }) {
  const { login, register } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const switchMode = (next: 'login' | 'signup') => {
    setMode(next);
    setError('');
  };

  const handleDemoLogin = async (demoEmail: string, demoPassword: string) => {
    setError('');
    setEmail(demoEmail);
    setPassword(demoPassword);
    setSubmitting(true);
    try {
      await login(demoEmail, demoPassword);
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo sign in failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (mode === 'signup') {
      if (password.length < 8) {
        setError('Password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register(name, email, password);
      }
      navigate('/');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : mode === 'login'
          ? 'Sign in failed'
          : 'Registration failed'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7F8] flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-[980px] bg-white rounded-3xl border border-[#E6ECEF] shadow-sm overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-5 brand-gradient text-white p-8 sm:p-10 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center text-white">
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 18V8a7 7 0 0 1 14 0v10" />
                  <path d="M9 18v-5a3 3 0 0 1 6 0v5" />
                </svg>
              </div>
              <div>
                <div className="font-semibold text-lg tracking-tight">Harbor</div>
                <div className="text-xs text-white/75">Volunteer Operations</div>
              </div>
            </div>

            <h1 className="mt-10 text-2xl font-semibold leading-snug tracking-tight">
              Live shift counts, zero double-bookings.
            </h1>
            <p className="mt-3 text-xs text-white/80 leading-relaxed">
              One shared workspace for coordinators and volunteers — replacing chat threads and spreadsheets with real-time staffing visibility.
            </p>
          </div>

          <div className="mt-8 rounded-2xl bg-white/10 border border-white/15 p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between text-white/90">
              <span className="font-semibold">Rule-enforced scheduling</span>
              <span className="px-2 py-0.5 rounded-full bg-white/15 text-white">Live</span>
            </div>
            <div className="rounded-xl bg-white text-[#111827] p-3 border-l-4 border-[#D99B26]">
              <div className="font-semibold">Derived fill states &amp; overlap locks</div>
              <div className="text-[#64748B] mt-0.5">Server + Postgres enforced across all programs</div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 p-8 sm:p-12 flex flex-col justify-center">
          <div className="max-w-sm w-full mx-auto space-y-6">
            <div className="inline-flex bg-[#F4F7F8] p-1 rounded-full border border-[#E6ECEF]">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`px-4 py-1.5 rounded-full text-xs font-medium transition-all ${
                  mode === 'login' ? 'bg-white text-[#0E5B64] shadow-xs' : 'text-[#64748B] hover:text-[#111827]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className={`px-4 py-1.5 rounded-full text-xs font-medium transition-all ${
                  mode === 'signup' ? 'bg-white text-[#0E5B64] shadow-xs' : 'text-[#64748B] hover:text-[#111827]'
                }`}
              >
                Create Account
              </button>
            </div>

            <div>
              <h2 className="text-xl font-semibold text-[#0E5B64]">
                {mode === 'login' ? 'Sign in to Harbor' : 'Create your volunteer account'}
              </h2>
              <p className="text-xs text-[#64748B] mt-1">
                {mode === 'login'
                  ? 'Enter your email and password to access your schedule'
                  : 'Register with your email and password to join volunteer programs'}
              </p>
            </div>

            {error && (
              <div className="rounded-xl px-3.5 py-2.5 bg-[#FDEEEE] border border-[#F5C2C0] text-[#991B1B] text-xs font-medium">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              {mode === 'signup' && (
                <div>
                  <label className="block font-medium text-[#334155] mb-1.5">Full name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Rivera"
                    autoComplete="name"
                    className="w-full px-4 py-2.5 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] focus:bg-white focus:border-[#0E5B64] focus:outline-none text-[#111827]"
                  />
                </div>
              )}

              <div>
                <label className="block font-medium text-[#334155] mb-1.5">Email address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.org"
                  autoComplete="email"
                  className="w-full px-4 py-2.5 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] focus:bg-white focus:border-[#0E5B64] focus:outline-none text-[#111827]"
                />
              </div>

              <div>
                <label className="block font-medium text-[#334155] mb-1.5">Password</label>
                <input
                  type="password"
                  required
                  minLength={mode === 'signup' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'At least 8 characters' : '••••••••••••'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  className="w-full px-4 py-2.5 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] focus:bg-white focus:border-[#0E5B64] focus:outline-none text-[#111827]"
                />
              </div>

              {mode === 'signup' && (
                <div>
                  <label className="block font-medium text-[#334155] mb-1.5">Confirm password</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    autoComplete="new-password"
                    className="w-full px-4 py-2.5 rounded-xl bg-[#F4F7F8] border border-[#E6ECEF] focus:bg-white focus:border-[#0E5B64] focus:outline-none text-[#111827]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-full bg-[#0D1117] hover:bg-[#1E293B] text-white font-medium text-xs transition-colors disabled:opacity-60"
              >
                {submitting
                  ? mode === 'login'
                    ? 'Signing in...'
                    : 'Creating account...'
                  : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
              </button>

              {mode === 'login' && (
                <div className="pt-2 space-y-2">
                  <div className="text-[12px] font-medium text-[#64748B]">
                    Or instant demo sign-in
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleDemoLogin('maya@harbor.org', 'coordinator123')}
                      className="text-left p-3 rounded-xl bg-[#F4F7F8] hover:bg-[#EDF7F7] border border-[#E6ECEF] hover:border-[#0E5B64]/40 transition-colors disabled:opacity-60"
                    >
                      <div className="text-xs font-semibold text-[#0E5B64]">
                        Sign in as Coordinator
                      </div>
                      <div className="text-xs text-[#64748B] truncate mt-0.5">maya@harbor.org</div>
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleDemoLogin('jordan@harbor.org', 'volunteer123')}
                      className="text-left p-3 rounded-xl bg-[#F4F7F8] hover:bg-[#EDF7F7] border border-[#E6ECEF] hover:border-[#0E5B64]/40 transition-colors disabled:opacity-60"
                    >
                      <div className="text-xs font-semibold text-[#0D1117]">
                        Sign in as Volunteer
                      </div>
                      <div className="text-xs text-[#64748B] truncate mt-0.5">jordan@harbor.org</div>
                    </button>
                  </div>
                </div>
              )}
            </form>

            <div className="pt-4 border-t border-[#F1F5F9] text-xs text-[#64748B] flex items-center justify-between">
              {mode === 'login' ? (
                <>
                  <span>New volunteer?</span>
                  <Link
                    to="/signup"
                    onClick={() => switchMode('signup')}
                    className="font-semibold text-[#0E5B64] hover:underline"
                  >
                    Create an account &rarr;
                  </Link>
                </>
              ) : (
                <>
                  <span>Already have an account?</span>
                  <Link
                    to="/login"
                    onClick={() => switchMode('login')}
                    className="font-semibold text-[#0E5B64] hover:underline"
                  >
                    Sign in &rarr;
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
