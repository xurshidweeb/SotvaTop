import React from 'react';
import { Camera, Eye, MapPin } from 'lucide-react';
import { Ad } from '../../shared/types';

interface AdCardProps {
  ad: Ad;
  onOpenDetails: (ad: Ad) => void;
}

export const AdCard: React.FC<AdCardProps> = ({ ad, onOpenDetails }) => {
  const currencySign = ad.currency === 'USD' ? '$' : "so'm";
  const formattedPrice = Number(ad.price).toLocaleString('uz-UZ');
  const mainImage = ad.images && ad.images.length > 0 ? ad.images[0] : '/placeholder.jpg';

  // Extract highlight badges based on category attributes
  const highlightBadges: string[] = [];
  if (ad.attributes) {
    if (ad.attributes.batteryHealth) highlightBadges.push(`🔋 Yomkost: ${ad.attributes.batteryHealth}`);
    if (ad.attributes.storage) highlightBadges.push(`💾 ${ad.attributes.storage}`);
    if (ad.attributes.year) highlightBadges.push(`📅 ${ad.attributes.year}-yil`);
    if (ad.attributes.mileage) highlightBadges.push(`🛣 ${ad.attributes.mileage}`);
    if (ad.attributes.fuel) highlightBadges.push(`⛽️ ${ad.attributes.fuel}`);
    if (ad.attributes.condition) highlightBadges.push(`✨ ${ad.attributes.condition}`);
    if (ad.attributes.profession) highlightBadges.push(`💼 ${ad.attributes.profession}`);
    if (ad.attributes.salary) highlightBadges.push(`💵 ${ad.attributes.salary}`);
    if (ad.attributes.workSchedule) highlightBadges.push(`⏰ ${ad.attributes.workSchedule}`);
    if (ad.attributes.rooms) highlightBadges.push(`🚪 ${ad.attributes.rooms}`);
    if (ad.attributes.area) highlightBadges.push(`📐 ${ad.attributes.area}`);
    if (ad.attributes.deviceType) highlightBadges.push(`💻 ${ad.attributes.deviceType}`);
  }

  return (
    <div
      onClick={() => onOpenDetails(ad)}
      className="group block w-full bg-white dark:bg-[#131F1F] rounded-2xl overflow-hidden border border-slate-200/80 dark:border-[#203333] shadow-sm hover:shadow-md dark:hover:shadow-teal-950/30 hover:border-amber-300 dark:hover:border-teal-700/70 transition-all duration-300 cursor-pointer select-none active:scale-98 flex flex-col justify-between"
    >
      {/* Image Container */}
      <div className="relative aspect-[1/1] w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
        <img
          src={mainImage}
          alt={ad.title}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          onError={(e) => {
            (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?w=600&q=80';
          }}
        />

        {/* Photos Count Badge */}
        {ad.images && ad.images.length > 1 && (
          <div className="absolute top-2 left-2 bg-black/60 backdrop-blur-md text-white text-[9px] sm:text-[10px] font-semibold px-1.5 sm:px-2 py-0.5 rounded-md flex items-center gap-1 shadow-sm">
            <Camera className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-amber-300" />
            <span>{ad.images.length}</span>
          </div>
        )}

        {/* Region Badge */}
        <div className="absolute bottom-2 left-2 bg-white/95 dark:bg-slate-900/90 backdrop-blur-md text-slate-700 dark:text-slate-200 text-[9px] sm:text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded-md flex items-center gap-0.5 shadow-sm">
          <MapPin className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-teal-600 dark:text-teal-400 shrink-0" />
          <span className="truncate max-w-[80px] sm:max-w-[120px]">{ad.region.split(' ')[0]}</span>
        </div>

        {/* Views counter */}
        <div className="absolute bottom-2 right-2 bg-black/55 backdrop-blur-md text-white text-[9px] sm:text-[10px] font-medium px-1.5 py-0.5 rounded-full flex items-center gap-0.5">
          <Eye className="w-2.5 h-2.5" />
          <span>{ad.views}</span>
        </div>
      </div>

      {/* Info Container - compact Uzum Market style */}
      <div className="p-2.5 sm:p-3.5 space-y-1 sm:space-y-1.5 flex-1 flex flex-col justify-between">
        <div className="space-y-1">
          {/* Price & Negotiable */}
          <div className="flex items-baseline gap-1.5 flex-wrap">
            <span className="text-sm sm:text-lg font-black text-teal-900 dark:text-teal-200 leading-tight">
              {formattedPrice} {currencySign}
            </span>
            {ad.isNegotiable && (
              <span className="text-[9px] sm:text-[10px] font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 px-1.5 py-0.2 rounded border border-amber-200/60 dark:border-amber-800/60">
                Kelishiladi
              </span>
            )}
          </div>

          {/* Title (2 lines clamp) */}
          <h3 className="font-semibold text-slate-800 dark:text-slate-100 text-xs sm:text-sm leading-snug group-hover:text-teal-700 dark:group-hover:text-teal-300 transition-colors line-clamp-2">
            {ad.title}
          </h3>

          {/* Highlights Chips (compact) */}
          {highlightBadges.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {highlightBadges.slice(0, 2).map((badge, idx) => (
                <span
                  key={idx}
                  className="text-[9px] sm:text-[10px] font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-[#1A2C2C] border border-slate-200/60 dark:border-[#2A4040] px-1.5 py-0.5 rounded"
                >
                  {badge}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Category Tag */}
        <div className="pt-1 border-t border-slate-100 dark:border-[#1E3030] flex items-center justify-between text-[10px] text-slate-400">
          <span className="truncate font-medium text-teal-700 dark:text-teal-400">
            {ad.categoryName.replace(/^[^\s]+\s/, '')}
          </span>
          <span className="text-[9px] text-amber-500 font-bold">
            Batafsil &gt;
          </span>
        </div>
      </div>
    </div>
  );
};
