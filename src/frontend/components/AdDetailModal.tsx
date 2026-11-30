import React, { useState } from 'react';
import { X, Phone, Send, MapPin, Eye, Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { Ad } from '../../shared/types';

interface AdDetailModalProps {
  ad: Ad | null;
  onClose: () => void;
}

export const AdDetailModal: React.FC<AdDetailModalProps> = ({ ad, onClose }) => {
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);

  if (!ad) return null;

  const currencySign = ad.currency === 'USD' ? '$' : "so'm";
  const formattedPrice = Number(ad.price).toLocaleString('uz-UZ');
  const cleanPhone = ad.phone.replace(/[\s\-\(\)]/g, '');
  const cleanTg = ad.telegram.replace('@', '').trim();
  const images = ad.images && ad.images.length > 0 ? ad.images : ['/placeholder.jpg'];

  const prevPhoto = () => {
    setActivePhotoIdx((prev) => (prev === 0 ? images.length - 1 : prev - 1));
  };

  const nextPhoto = () => {
    setActivePhotoIdx((prev) => (prev === images.length - 1 ? 0 : prev + 1));
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 animate-fadeIn">
      <div className="relative bg-white dark:bg-[#131F1F] w-full max-w-4xl rounded-3xl shadow-2xl overflow-hidden border border-amber-200/80 dark:border-[#203333] my-8 transition-colors duration-500">
        
        {/* Top bar with close button */}
        <div className="flex items-center justify-between p-4 sm:p-6 border-b border-slate-100 dark:border-[#203333] bg-[#FAF8F2] dark:bg-[#0B1313]">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-teal-800 dark:text-teal-300 bg-teal-100 dark:bg-teal-950/60 px-3 py-1 rounded-full border border-teal-200/60 dark:border-teal-800/60">
              {ad.categoryName}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1">
              <Eye className="w-3.5 h-3.5" />
              <span>{ad.views} koʻrildi</span>
            </span>
          </div>

          <button
            onClick={onClose}
            className="w-10 h-10 rounded-full bg-white dark:bg-[#1A2C2C] hover:bg-slate-100 dark:hover:bg-[#253D3D] text-slate-500 dark:text-slate-300 flex items-center justify-center transition-colors border border-slate-200 dark:border-[#203333] shadow-sm"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-8 max-h-[80vh] overflow-y-auto space-y-8">
          
          {/* Photos Gallery */}
          <div className="space-y-3">
            {/* Main Active Photo */}
            <div className="relative aspect-[16/10] sm:aspect-[16/9] w-full rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 group shadow-md">
              <img
                src={images[activePhotoIdx]}
                alt={`${ad.title} - ${activePhotoIdx + 1}`}
                className="w-full h-full object-cover"
              />

              {/* Prev / Next controls */}
              {images.length > 1 && (
                <>
                  <button
                    onClick={prevPhoto}
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/60 hover:bg-black/90 text-white flex items-center justify-center backdrop-blur-sm transition-all"
                  >
                    <ChevronLeft className="w-6 h-6" />
                  </button>
                  <button
                    onClick={nextPhoto}
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/60 hover:bg-black/90 text-white flex items-center justify-center backdrop-blur-sm transition-all"
                  >
                    <ChevronRight className="w-6 h-6" />
                  </button>
                  <div className="absolute bottom-3 right-3 bg-black/70 backdrop-blur-md text-white text-xs font-bold px-3 py-1 rounded-full">
                    {activePhotoIdx + 1} / {images.length}
                  </div>
                </>
              )}
            </div>

            {/* Thumbnail Strip */}
            {images.length > 1 && (
              <div className="flex gap-2.5 overflow-x-auto pb-2">
                {images.map((img, idx) => (
                  <button
                    key={idx}
                    onClick={() => setActivePhotoIdx(idx)}
                    className={`relative w-20 h-16 rounded-xl overflow-hidden shrink-0 border-2 transition-all ${
                      activePhotoIdx === idx
                        ? 'border-amber-500 scale-105 shadow-md'
                        : 'border-transparent opacity-60 hover:opacity-100'
                    }`}
                  >
                    <img src={img} alt="thumb" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Title and Price */}
          <div className="border-b border-slate-100 dark:border-[#203333] pb-6 space-y-3">
            <h1 className="text-xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100 leading-tight">
              {ad.title}
            </h1>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-baseline gap-2">
                <span className="text-2xl sm:text-4xl font-black text-teal-800 dark:text-teal-300">
                  {formattedPrice} {currencySign}
                </span>
                {ad.isNegotiable && (
                  <span className="text-xs sm:text-sm font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 px-3 py-1 rounded-full border border-amber-200 dark:border-amber-800/60">
                    Kelishiladi
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3 text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium">
                <span className="flex items-center gap-1">
                  <MapPin className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                  <span>{ad.region}</span>
                </span>
                <span>•</span>
                <span className="flex items-center gap-1">
                  <Calendar className="w-4 h-4 text-slate-400" />
                  <span>{new Date(ad.createdAt).toLocaleDateString('uz-UZ')}</span>
                </span>
              </div>
            </div>
          </div>

          {/* Attributes Grid */}
          {ad.attributes && Object.keys(ad.attributes).length > 0 && (
            <div className="space-y-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Mahsulot xususiyatlari:</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {Object.entries(ad.attributes).map(([key, val]) => (
                  <div key={key} className="p-3.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#1A2C2C] border border-amber-200/50 dark:border-[#203333]">
                    <span className="block text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                      {key}
                    </span>
                    <span className="block text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100 mt-0.5">
                      {String(val)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Description */}
          <div className="space-y-3">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Batafsil tavsif:</h3>
            <div className="p-5 rounded-2xl bg-slate-50 dark:bg-[#1A2C2C] border border-slate-200/60 dark:border-[#203333] text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
              {ad.description || "Tavsif kiritilmagan."}
            </div>
          </div>

          {/* Seller Contact Box */}
          <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-r from-teal-50 to-amber-50/60 dark:from-teal-950/40 dark:to-amber-950/20 border border-teal-200 dark:border-teal-800/60 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-teal-700 text-white flex items-center justify-center font-bold text-xl shadow-md">
                {ad.phone.slice(-2)}
              </div>
              <div>
                <h4 className="font-extrabold text-slate-900 dark:text-slate-100 text-base">Sotuvchi bilan bogʻlanish</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Telefon qiling yoki toʻgʻridan-toʻgʻri Telegram lichkasiga yozing:
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              {/* Call button */}
              <a
                href={`tel:${cleanPhone}`}
                className="flex items-center justify-center gap-2.5 py-3.5 px-6 rounded-2xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-sm sm:text-base shadow-lg shadow-teal-700/25 active:scale-95 transition-all"
              >
                <Phone className="w-5 h-5" />
                <span>Qoʻngʻiroq: {ad.phone}</span>
              </a>

              {/* Telegram Lichka button */}
              <a
                href={`https://t.me/${cleanTg}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2.5 py-3.5 px-6 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-bold text-sm sm:text-base shadow-lg shadow-amber-500/25 active:scale-95 transition-all"
              >
                <Send className="w-5 h-5 text-white" />
                <span>Telegram: @{cleanTg}</span>
              </a>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
};
