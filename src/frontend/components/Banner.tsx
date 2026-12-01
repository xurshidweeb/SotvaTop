import React from 'react';
import { Send, Smartphone, Sparkles, ShieldCheck, Layers, ArrowUpRight, Eye } from 'lucide-react';

interface BannerProps {
  stats?: { totalAds: number; categoriesCount: number; totalViews: number };
  myAdsUrl?: string;
}

export const Banner: React.FC<BannerProps> = ({
  stats,
  myAdsUrl = 'https://t.me/sotvatopbot?start=myads'
}) => {
  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-teal-800 via-teal-700 to-emerald-900 text-white shadow-xl mb-8 p-6 sm:p-10 border border-teal-600/30">
      {/* Decorative background glows */}
      <div className="absolute -right-20 -top-20 w-80 h-80 rounded-full bg-amber-400/20 blur-3xl pointer-events-none" />
      <div className="absolute right-1/3 -bottom-20 w-60 h-60 rounded-full bg-teal-400/20 blur-3xl pointer-events-none" />

      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left Column: Headlines */}
        <div className="lg:col-span-8 space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-400/20 border border-amber-300/30 text-amber-300 font-semibold text-xs uppercase tracking-wider backdrop-blur-sm">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Kanal va Sayt bitta tizimda</span>
          </div>

          <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-tight">
            Narsangiz bormi? <span className="text-amber-400 underline decoration-amber-400/40 underline-offset-4">Soting!</span><br />
            Kerakli narsani shu yerdan <span className="text-teal-200">Toping!</span>
          </h1>

          <p className="text-teal-50 text-sm sm:text-base max-w-2xl leading-relaxed font-normal opacity-95">
            Avtomobillar, telefonlar, maishiy texnika va uy jihozlari.
            Eʼloningiz <b>Telegram kanalimiz</b> hamda rasmiy saytimizga chiqadi!
          </p>

          {/* Action buttons: Faol e'lonlarim & Telegram Kanal */}
          <div className="flex flex-wrap gap-3 pt-2">
            <a
              href={myAdsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-6 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-teal-950 font-bold text-sm sm:text-base shadow-lg shadow-amber-500/30 hover:shadow-amber-500/40 active:scale-95 transition-all flex items-center gap-2"
            >
              <Eye className="w-5 h-5" />
              <span>Faol eʼlonlarim</span>
              <ArrowUpRight className="w-4 h-4 ml-0.5" />
            </a>

            <a
              href="https://t.me/sotvatop"
              target="_blank"
              rel="noopener noreferrer"
              className="px-5 py-3 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-semibold text-sm sm:text-base backdrop-blur-md border border-white/20 transition-all flex items-center gap-2"
            >
              <Send className="w-4 h-4 text-amber-300" />
              <span>Telegram Kanalga aʼzo boʻlish</span>
            </a>
          </div>

          {/* Highlights checklist */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-teal-600/40">
            <div className="flex items-center gap-2 text-xs sm:text-sm text-teal-100">
              <Eye className="w-4 h-4 text-amber-300 shrink-0" />
              <span>Koʻrishlar soni statistikasi</span>
            </div>
            <div className="flex items-center gap-2 text-xs sm:text-sm text-teal-100">
              <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
              <span>Toʻgʻridan-toʻgʻri Tel & Telegram</span>
            </div>
            <div className="flex items-center gap-2 text-xs sm:text-sm text-teal-100">
              <Layers className="w-4 h-4 text-amber-300 shrink-0" />
              <span>Har bir toifaning aniq xususiyati</span>
            </div>
          </div>
        </div>

        {/* Right Column: Mini App preview card */}
        <div className="lg:col-span-4 hidden lg:flex justify-end">
          <div className="bg-white/10 backdrop-blur-xl p-5 rounded-3xl border border-white/20 shadow-2xl max-w-xs w-full text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-amber-400 text-teal-900 mx-auto flex items-center justify-center shadow-lg">
              <Smartphone className="w-8 h-8" />
            </div>
            <div>
              <h3 className="font-bold text-lg text-white">Telegram Mini App</h3>
              <p className="text-xs text-teal-100 mt-1">
                Telegramdan chiqmasdan turib eʼlonlarni koʻring va qidiring!
              </p>
            </div>
            <div className="p-3 rounded-xl bg-teal-900/60 text-left space-y-1 text-xs">
              <div className="flex justify-between text-teal-200">
                <span>Jami eʼlonlar:</span>
                <span className="font-bold text-white">{stats?.totalAds ?? 0} ta</span>
              </div>
              <div className="flex justify-between text-teal-200">
                <span>Boʻlimlar soni:</span>
                <span className="font-bold text-white">{stats?.categoriesCount || 10} ta</span>
              </div>
              <div className="flex justify-between text-teal-200">
                <span>Koʻrishlar soni:</span>
                <span className="font-bold text-amber-300">{stats?.totalViews || '1,600+'}</span>
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};

