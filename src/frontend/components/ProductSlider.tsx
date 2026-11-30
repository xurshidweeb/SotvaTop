import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight, Sparkles, MapPin, Eye, Flame } from 'lucide-react';
import { Ad } from '../../shared/types';

interface ProductSliderProps {
  title?: string;
  subtitle?: string;
  ads: Ad[];
  onSelectAd: (ad: Ad) => void;
  gradient?: 'svt' | 'teal' | 'amber' | 'purple';
}

export const ProductSlider: React.FC<ProductSliderProps> = ({
  title = "Sizga yoqishi mumkin",
  subtitle = "«Sot va Top» tavsiya etgan eng sara eʼlonlar",
  ads,
  onSelectAd,
  gradient = 'svt'
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  if (!ads || ads.length === 0) return null;

  const scroll = (direction: 'left' | 'right') => {
    if (scrollContainerRef.current) {
      const scrollAmount = direction === 'left' ? -280 : 280;
      scrollContainerRef.current.scrollBy({ left: scrollAmount, behavior: 'smooth' });
    }
  };

  const gradientStyles = {
    svt: 'bg-gradient-to-br from-[#0B4A43] via-[#0E5C53] to-[#073630] dark:from-[#0B3530] dark:via-[#092D28] dark:to-[#051C19] border border-emerald-500/30 dark:border-emerald-500/20 shadow-md shadow-emerald-950/20',
    teal: 'bg-gradient-to-r from-teal-800 via-teal-900 to-emerald-900 dark:from-[#132A2A] dark:via-[#0F2222] dark:to-[#0A1717]',
    amber: 'bg-gradient-to-r from-amber-600 via-orange-600 to-amber-700 dark:from-[#331C0E] dark:via-[#26150B] dark:to-[#1A0E07]',
    purple: 'bg-gradient-to-br from-[#0B4A43] via-[#0E5C53] to-[#073630]'
  };

  return (
    <div className={`w-full rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 mb-6 text-white shadow-lg overflow-hidden relative ${gradientStyles[gradient]}`}>
      {/* Decorative background glow */}
      <div className="absolute -top-16 -right-16 w-44 h-44 bg-white/10 rounded-full blur-2xl pointer-events-none" />
      <div className="absolute -bottom-16 -left-16 w-44 h-44 bg-white/10 rounded-full blur-2xl pointer-events-none" />

      {/* Header */}
      <div className="relative z-10 flex items-center justify-between mb-3 sm:mb-4 px-0.5">
        <div className="flex items-center gap-2 sm:gap-2.5">
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center text-amber-300 shadow-sm">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base sm:text-xl font-black tracking-tight flex items-center gap-1.5 text-white">
              {title}
              <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400 text-slate-900 text-[10px] font-extrabold uppercase tracking-wide">
                <Flame className="w-3 h-3 fill-slate-900" /> TOP
              </span>
            </h2>
            <p className="text-[11px] sm:text-xs text-white/80 line-clamp-1 font-medium">
              {subtitle}
            </p>
          </div>
        </div>

        {/* Navigation arrows (desktop) */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => scroll('left')}
            className="hidden sm:flex w-8 h-8 rounded-full bg-white/15 hover:bg-white/30 backdrop-blur-md items-center justify-center text-white transition-all active:scale-95"
            aria-label="Oldingi"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={() => scroll('right')}
            className="hidden sm:flex w-8 h-8 rounded-full bg-white/15 hover:bg-white/30 backdrop-blur-md items-center justify-center text-white transition-all active:scale-95"
            aria-label="Keyingi"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Horizontal Carousel (Swipeable 2.5 cards on mobile) */}
      <div
        ref={scrollContainerRef}
        className="flex gap-2.5 sm:gap-3.5 overflow-x-auto pb-1 scrollbar-none snap-x snap-mandatory scroll-smooth relative z-10 -mx-1 px-1"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        {ads.map((ad, idx) => {
          const mainImg = ad.images && ad.images.length > 0 ? ad.images[0] : '/placeholder.jpg';
          const currencySign = ad.currency === 'USD' ? '$' : "so'm";
          const formattedPrice = Number(ad.price).toLocaleString('uz-UZ');

          return (
            <div
              key={ad.id}
              onClick={() => onSelectAd(ad)}
              className="w-[145px] sm:w-[175px] shrink-0 snap-start bg-white dark:bg-[#131F1F] text-slate-900 dark:text-slate-100 rounded-2xl overflow-hidden shadow-md hover:shadow-xl transition-all duration-300 cursor-pointer select-none border border-white/20 dark:border-[#2A4040] flex flex-col group active:scale-98"
            >
              {/* Product Image */}
              <div className="relative aspect-[1/1] w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                <img
                  src={mainImg}
                  alt={ad.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?w=400&q=80';
                  }}
                />

                {/* Badge top-left */}
                <div className="absolute top-2 left-2">
                  {idx % 2 === 0 ? (
                    <span className="bg-gradient-to-r from-amber-500 to-orange-500 text-white text-[9px] font-black px-1.5 py-0.5 rounded-md shadow-sm uppercase">
                      AKSIYA
                    </span>
                  ) : (
                    <span className="bg-gradient-to-r from-teal-600 to-emerald-600 text-white text-[9px] font-black px-1.5 py-0.5 rounded-md shadow-sm uppercase">
                      TAVSIYA
                    </span>
                  )}
                </div>

                {/* Views */}
                <div className="absolute bottom-1.5 right-1.5 bg-black/60 backdrop-blur-sm text-white text-[9px] font-medium px-1.5 py-0.5 rounded-full flex items-center gap-0.5">
                  <Eye className="w-2.5 h-2.5" />
                  <span>{ad.views}</span>
                </div>
              </div>

              {/* Info */}
              <div className="p-2 sm:p-2.5 flex-1 flex flex-col justify-between space-y-1">
                <div>
                  {/* Price */}
                  <div className="text-[13px] sm:text-[15px] font-black text-teal-900 dark:text-teal-200 leading-tight">
                    {formattedPrice} {currencySign}
                  </div>

                  {/* Title */}
                  <h4 className="text-[11px] sm:text-xs font-semibold text-slate-700 dark:text-slate-200 line-clamp-2 leading-snug mt-1 group-hover:text-teal-600 dark:group-hover:text-teal-400 transition-colors">
                    {ad.title}
                  </h4>
                </div>

                {/* Region & Category */}
                <div className="pt-1 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-[#1E3030]">
                  <span className="truncate max-w-[85px] flex items-center gap-0.5">
                    <MapPin className="w-2.5 h-2.5 text-teal-600 dark:text-teal-400 shrink-0" />
                    {ad.region.split(' ')[0]}
                  </span>
                  <span className="text-[9px] text-teal-700 dark:text-teal-300 font-bold">
                    {ad.categoryName.split(' ')[0]}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
