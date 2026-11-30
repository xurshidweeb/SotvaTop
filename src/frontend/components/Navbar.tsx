import React from 'react';
import { PlusCircle, Send } from 'lucide-react';
import { ThemeToggle } from './ThemeToggle';

interface NavbarProps {
  channelUrl?: string;
  instagramUrl?: string;
  botUrl?: string;
  isDark: boolean;
  onToggleTheme: () => void;
}

const InstagramIcon: React.FC<{ className?: string }> = ({ className = "w-4 h-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
    <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
  </svg>
);

export const Navbar: React.FC<NavbarProps> = ({
  channelUrl = 'https://t.me/sotvatop',
  instagramUrl = 'https://instagram.com/sotvatop',
  botUrl = 'https://t.me/sotvatopbot?start=sotish',
  isDark,
  onToggleTheme
}) => {
  return (
    <header className="sticky top-0 z-30 bg-[#FAF8F2]/95 dark:bg-[#0B1313]/95 backdrop-blur-md border-b border-amber-200/50 dark:border-[#203333] shadow-sm transition-colors duration-500">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 sm:h-20 gap-2">
          
          {/* Logo & Brand */}
          <a href="/" className="flex items-center gap-2.5 sm:gap-3 group shrink-0">
            {/* Circular filled Logo */}
            <div className="relative w-10 h-10 sm:w-12 sm:h-12 rounded-full overflow-hidden shadow-sm group-hover:scale-105 transition-transform bg-[#108A70] flex items-center justify-center shrink-0">
              <img
                src="/logo.jpg"
                alt="Sot va Top Logo"
                className="w-full h-full object-cover"
              />
            </div>

            {/* Mobile Brand (< sm): SvT */}
            <div className="sm:hidden flex items-baseline">
              <span className="text-xl font-black tracking-tight text-teal-800 dark:text-teal-300">
                S<span className="text-amber-500">v</span>T
              </span>
            </div>

            {/* Desktop Brand (>= sm): Sot va Top */}
            <div className="hidden sm:block">
              <div className="flex items-center gap-2">
                <span className="text-xl sm:text-2xl font-extrabold tracking-tight text-teal-800 dark:text-teal-200">
                  Sot <span className="text-amber-500 font-black">va</span> Top
                </span>
                {/* RASMIY badge: only visible when there is enough space on large screens */}
                <span className="hidden lg:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-100 dark:bg-teal-900/60 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-700/60">
                  RASMIY
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium line-clamp-1">
                Oʻzbekistondagi zamonaviy eʼlonlar platformasi
              </p>
            </div>
          </a>

          {/* Right Actions: Theme Toggle, Socials & Post Ad */}
          <div className="flex items-center gap-1.5 sm:gap-2.5">
            
            {/* Dark / Light Mode Animated Sun/Moon Button */}
            <ThemeToggle isDark={isDark} onToggle={onToggleTheme} />

            {/* Telegram Button:
                Mobile: circular (w-8 h-8 rounded-full)
                Desktop: compact button (px-2.5 py-1.5 text-xs) visibly smaller than E'lon berish
            */}
            <a
              href={channelUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Telegram kanalimiz"
              className="w-8 h-8 sm:w-auto sm:h-auto sm:px-3 sm:py-1.5 rounded-full sm:rounded-xl bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/60 dark:hover:bg-teal-900/60 text-teal-700 dark:text-teal-300 font-semibold text-xs border border-teal-200/80 dark:border-teal-800/60 transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 shrink-0"
            >
              <Send className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
              <span className="hidden sm:inline">Telegram</span>
            </a>

            {/* Instagram Button:
                Mobile: circular (w-8 h-8 rounded-full)
                Desktop: compact button (px-2.5 py-1.5 text-xs) visibly smaller than E'lon berish
            */}
            <a
              href={instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Instagram sahifamiz"
              className="w-8 h-8 sm:w-auto sm:h-auto sm:px-3 sm:py-1.5 rounded-full sm:rounded-xl bg-pink-50 hover:bg-pink-100 dark:bg-pink-950/60 dark:hover:bg-pink-900/60 text-pink-700 dark:text-pink-300 font-semibold text-xs border border-pink-200/70 dark:border-pink-800/60 transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 shrink-0"
            >
              <InstagramIcon className="w-3.5 h-3.5 text-pink-600 dark:text-pink-400 shrink-0" />
              <span className="hidden sm:inline">Instagram</span>
            </a>

            {/* Main Primary CTA: "Eʼlon berish" (Larger, prominent) */}
            <a
              href={botUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 sm:px-5 py-2 sm:py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-bold text-xs sm:text-sm shadow-md shadow-amber-500/25 hover:shadow-lg hover:shadow-amber-500/35 active:scale-95 transition-all shrink-0"
            >
              <PlusCircle className="w-4 h-4 shrink-0" />
              <span>Eʼlon berish</span>
            </a>

          </div>

        </div>
      </div>
    </header>
  );
};
