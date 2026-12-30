import { motion } from 'framer-motion';
import { BRAND_ASSETS } from '../types/social';

export function SplashScreen() {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#F5F5F7] dark:bg-[#000000] px-6 transition-colors">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(420px 320px at 50% 42%, rgba(124, 58, 237, 0.14), transparent 72%)',
        }}
      />
      <motion.div
        initial={{ opacity: 0.9, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex flex-col items-center"
      >
        <div className="h-[88px] w-[88px] overflow-hidden rounded-[26px] border border-black/10 dark:border-white/15 shadow-[0_20px_50px_rgba(124,58,237,0.22)]">
          <img
            src={BRAND_ASSETS.brandMark}
            alt="My Social emblem"
            referrerPolicy="no-referrer"
            fetchPriority="high"
            className="h-full w-full object-cover"
          />
        </div>
        <h1 className="mt-6 text-[28px] font-bold tracking-tight text-[#111113] dark:text-[#F5F5F7]">
          My Social
        </h1>
        <p className="mt-1.5 text-sm font-medium text-[#6E6E73] dark:text-[#98989F]">
          Connect. Share. Belong.
        </p>
        <div className="mt-7 h-1 w-24 overflow-hidden rounded-full bg-black/8 dark:bg-white/12">
          <motion.div
            initial={{ x: '-100%' }}
            animate={{ x: '200%' }}
            transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut' }}
            className="h-full w-1/2 rounded-full accent-surface"
          />
        </div>
      </motion.div>
    </div>
  );
}
