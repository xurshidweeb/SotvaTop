import React, { useState, useEffect } from 'react';
import { Sun, Moon } from 'lucide-react';

interface ThemeToggleProps {
  isDark: boolean;
  onToggle: () => void;
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({ isDark, onToggle }) => {
  const [isAnimating, setIsAnimating] = useState(false);
  // In Light mode: show Moon (action to switch to Dark)
  // In Dark mode: show Sun (action to switch to Light)
  const [displayedIcon, setDisplayedIcon] = useState<'sun' | 'moon'>(isDark ? 'sun' : 'moon');

  useEffect(() => {
    if (!isAnimating) {
      setDisplayedIcon(isDark ? 'sun' : 'moon');
    }
  }, [isDark, isAnimating]);

  const handleClick = () => {
    if (isAnimating) return;
    setIsAnimating(true);

    // Halfway through the 1.1s animation (~480ms), switch the icon smoothly to the new mode's icon
    setTimeout(() => {
      setDisplayedIcon(isDark ? 'moon' : 'sun');
      onToggle();
    }, 480);

    // End animation after 1100ms
    setTimeout(() => {
      setIsAnimating(false);
    }, 1100);
  };

  return (
    <button
      onClick={handleClick}
      disabled={isAnimating}
      title={isDark ? "Yorugʻ rejimga oʻtish (Quyosh)" : "Qorongʻu rejimga oʻtish (Oy)"}
      className={`relative w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center transition-all duration-300 shadow-sm border shrink-0 overflow-hidden active:scale-95 ${
        isDark
          ? 'bg-slate-800/80 hover:bg-slate-700/80 text-amber-400 border-slate-700/80 shadow-amber-500/10'
          : 'bg-white/95 hover:bg-slate-100 text-slate-700 border-amber-200/80 shadow-sm'
      }`}
    >
      {/* Glow highlight */}
      <span
        className={`absolute inset-0 rounded-full transition-opacity duration-500 pointer-events-none ${
          isDark ? 'bg-amber-400/10 opacity-100' : 'bg-slate-900/5 opacity-0'
        }`}
      />

      {/* Rotating container with ease-in-out curve */}
      <div
        className={`w-full h-full flex items-center justify-center ${
          isAnimating ? 'animate-themeSpin' : ''
        }`}
      >
        {displayedIcon === 'sun' ? (
          <Sun className="w-4 h-4 text-amber-400 transition-transform duration-300 drop-shadow-sm" />
        ) : (
          <Moon className="w-4 h-4 text-slate-700 dark:text-amber-300 transition-transform duration-300 drop-shadow-sm" />
        )}
      </div>
    </button>
  );
};
