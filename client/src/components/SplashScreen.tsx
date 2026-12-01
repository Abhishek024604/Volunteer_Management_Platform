import { useEffect, useState } from 'react';

interface SplashScreenProps {
  ready: boolean;
}

export function SplashScreen({ ready }: SplashScreenProps) {
  const [minElapsed, setMinElapsed] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setMinElapsed(true), 1450);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!ready || !minElapsed || exiting) return;
    setExiting(true);
    const t = window.setTimeout(() => setHidden(true), 420);
    return () => window.clearTimeout(t);
  }, [ready, minElapsed, exiting]);

  if (hidden) return null;

  return (
    <div
      className={`fixed inset-0 z-[100] brand-gradient flex flex-col items-center justify-center px-6 text-white select-none transition-opacity duration-400 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      aria-label="Loading Harbor"
    >
      {/* Subtle ambient glow */}
      <div
        className="absolute w-[420px] h-[420px] rounded-full pointer-events-none"
        style={{
          background: 'radial-gradient(circle, rgba(126,224,232,0.16) 0%, rgba(126,224,232,0) 70%)',
        }}
      />

      <div className="relative flex flex-col items-center text-center">
        {/* Animated Logo Badge */}
        <div className="animate-harbor-logo w-20 h-20 rounded-3xl bg-white/12 border border-white/20 backdrop-blur-sm flex items-center justify-center shadow-lg">
          <svg
            className="w-10 h-10 text-white"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path className="animate-harbor-arch" d="M5 18V8a7 7 0 0 1 14 0v10" />
            <path className="animate-harbor-arch" d="M9 18v-5a3 3 0 0 1 6 0v5" />
          </svg>
        </div>

        {/* App Name & Tagline */}
        <h1 className="animate-harbor-title mt-6 text-3xl sm:text-4xl font-semibold tracking-tight text-white">
          Harbor
        </h1>
        <p className="animate-harbor-sub mt-1.5 text-xs sm:text-sm tracking-wide text-white/75">
          Volunteer Operations
        </p>

        {/* Sleek Loading Bar */}
        <div className="animate-harbor-sub mt-8 flex flex-col items-center gap-2.5">
          <div className="w-44 h-1 rounded-full bg-white/15 overflow-hidden">
            <div className="h-full w-20 rounded-full bg-gradient-to-r from-white/40 via-white to-[#9AEBF2] animate-harbor-bar" />
          </div>
          <span className="text-xs text-white/65 tracking-wide">Loading workspace...</span>
        </div>
      </div>
    </div>
  );
}
