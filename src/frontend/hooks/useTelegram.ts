import { useEffect, useState } from 'react';

declare global {
  interface Window {
    Telegram?: {
      WebApp: any;
    };
  }
}

export function useTelegram() {
  const [isTelegram, setIsTelegram] = useState(false);
  const tg = typeof window !== 'undefined' ? window.Telegram?.WebApp : undefined;

  useEffect(() => {
    if (tg && tg.initData) {
      setIsTelegram(true);
      try {
        tg.ready();
        tg.expand();
      } catch (e) {
        console.warn('Telegram WebApp expand failed:', e);
      }
    }
  }, [tg]);

  const user = tg?.initDataUnsafe?.user;

  const hapticFeedback = (type: 'light' | 'medium' | 'heavy' | 'success' | 'error') => {
    if (!tg?.HapticFeedback) return;
    try {
      if (type === 'success' || type === 'error') {
        tg.HapticFeedback.notificationOccurred(type);
      } else {
        tg.HapticFeedback.impactOccurred(type);
      }
    } catch (e) {
      // ignore
    }
  };

  const close = () => {
    tg?.close();
  };

  return {
    tg,
    isTelegram,
    user,
    hapticFeedback,
    close
  };
}
