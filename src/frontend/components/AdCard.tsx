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
      className="group block w-full bg-white dark:bg-[#131F1F] rounded-3xl overflow-hidden border border-amber-200/70 dark:border-[#203333] shadow-sm hover:shadow-lg dark:hover:shadow-teal-950/30 hover:border-amber-300/90 dark:hover:border-teal-700/70 transition-all duration-300 cursor-pointer select-none"
    >
      {/* Image Container */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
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
          <div className="absolute top-3 left-3 bg-black/60 backdrop-blur-md text-white text-[11px] font-semibold px-2.5 py-1 rounded-full flex items-center gap-1.5 shadow-sm">
            <Camera className="w-3 h-3 text-amber-300" />
            <span>{ad.images.length} ta rasm</span>
          </div>
        )}

        {/* Region Badge */}
        <div className="absolute bottom-3 left-3 bg-white/95 dark:bg-slate-900/90 backdrop-blur-md text-slate-700 dark:text-slate-200 text-[11px] font-bold px-2.5 py-1 rounded-full flex items-center gap-1 shadow-sm">
          <MapPin className="w-3 h-3 text-teal-600 dark:text-teal-400" />
          <span className="truncate max-w-[130px]">{ad.region}</span>
        </div>

        {/* Views counter */}
        <div className="absolute bottom-3 right-3 bg-black/55 backdrop-blur-md text-white text-[11px] font-medium px-2 py-0.5 rounded-full flex items-center gap-1">
          <Eye className="w-3 h-3" />
          <span>{ad.views}</span>
        </div>
      </div>

      {/* Info Container - natural height, no extra bottom spacing */}
      <div className="p-4 sm:p-5 space-y-2">
        {/* Category Tag */}
        <span className="inline-block text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 px-2 py-0.5 rounded-md border border-teal-200/60 dark:border-teal-800/60">
          {ad.categoryName.replace(/^[^\s]+\s/, '')}
        </span>

        {/* Title */}
        <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm sm:text-base leading-snug group-hover:text-teal-700 dark:group-hover:text-teal-300 transition-colors line-clamp-2">
          {ad.title}
        </h3>

        {/* Highlights Chips (natural height) */}
        {highlightBadges.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {highlightBadges.slice(0, 3).map((badge, idx) => (
              <span
                key={idx}
                className="text-[10px] sm:text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-amber-50/80 dark:bg-[#1A2C2C] border border-amber-200/50 dark:border-[#2A4040] px-2 py-0.5 rounded-md"
              >
                {badge}
              </span>
            ))}
          </div>
        )}

        {/* Price & Negotiable */}
        <div className="pt-1.5 flex items-baseline gap-2 flex-wrap">
          <span className="text-base sm:text-xl font-extrabold text-teal-900 dark:text-teal-200">
            {formattedPrice} {currencySign}
          </span>
          {ad.isNegotiable && (
            <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 px-2 py-0.5 rounded-full border border-amber-200/60 dark:border-amber-800/60">
              Kelishiladi
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
