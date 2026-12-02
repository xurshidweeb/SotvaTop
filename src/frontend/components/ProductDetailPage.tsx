import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Phone,
  Send,
  MapPin,
  Eye,
  Calendar,
  Share2,
  Check,
  Copy,
  X,
  Sparkles
} from 'lucide-react';
import { Ad } from '../../shared/types';
import { AdCard } from './AdCard';
import { ProductSlider } from './ProductSlider';
import { getProductPageRecommendations } from '../utils/recommendations';

interface ProductDetailPageProps {
  ad: Ad;
  allAds: Ad[];
  onBack: () => void;
  onSelectAd: (ad: Ad) => void;
}

export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({
  ad,
  allAds,
  onBack,
  onSelectAd
}) => {
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [showPhoneModal, setShowPhoneModal] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Scroll to top on mount or ad change
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setActivePhotoIdx(0);
  }, [ad.id]);

  const currencySign = ad.currency === 'USD' ? '$' : "so'm";
  const formattedPrice = Number(ad.price).toLocaleString('uz-UZ');
  const cleanPhone = ad.phone.replace(/[\s\-\(\)]/g, '');
  const cleanTg = ad.telegram.replace('@', '').trim();
  const images = ad.images && ad.images.length > 0 ? ad.images : ['https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?w=1000&q=80'];

  // Check if current user is on mobile
  const isMobile = () => {
    if (typeof window === 'undefined') return false;
    return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || ('ontouchstart' in window && window.innerWidth < 768);
  };

  const handlePhoneClick = () => {
    if (isMobile()) {
      // Mobile: directly open phone dialer with number
      window.location.href = `tel:${cleanPhone}`;
    } else {
      // Desktop: show clean number modal with copy option
      setShowPhoneModal(true);
    }
  };

  const handleCopyPhone = () => {
    navigator.clipboard.writeText(ad.phone);
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 2000);
  };

  const handleShareLink = () => {
    if (typeof window !== 'undefined') {
      navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const prevPhoto = () => {
    setActivePhotoIdx(prev => (prev === 0 ? images.length - 1 : prev - 1));
  };

  const nextPhoto = () => {
    setActivePhotoIdx(prev => (prev === images.length - 1 ? 0 : prev + 1));
  };

  // Smart Recommendations: top related horizontal carousel + bottom masonry grid
  const { carouselAds, gridAds } = useMemo(
    () => getProductPageRecommendations(ad, allAds, 10, 16),
    [ad, allAds]
  );

  return (
    <div className="space-y-8 animate-fadeIn">
      {/* Top Back & Action Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl sm:rounded-2xl bg-white dark:bg-[#131F1F] hover:bg-amber-50 dark:hover:bg-[#1C2E2E] text-slate-700 dark:text-slate-200 font-semibold text-xs sm:text-sm border border-amber-200/80 dark:border-[#203333] shadow-sm transition-all active:scale-95"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
          <span>Barcha eʼlonlar</span>
        </button>

        <div className="flex items-center gap-2">
          {/* Category Pill */}
          <span className="hidden sm:inline-flex items-center text-xs font-bold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 px-3 py-1.5 rounded-full border border-teal-200/60 dark:border-teal-800/60">
            {ad.categoryName}
          </span>

          {/* Share Button */}
          <button
            onClick={handleShareLink}
            title="Eʼlon havolasidan nusxa olish"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-white dark:bg-[#131F1F] hover:bg-slate-50 dark:hover:bg-[#1A2C2C] text-slate-600 dark:text-slate-300 text-xs font-semibold border border-slate-200 dark:border-[#203333] shadow-sm transition-all active:scale-95"
          >
            {copiedLink ? (
              <>
                <Check className="w-4 h-4 text-emerald-500" />
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">Nusxa olindi!</span>
              </>
            ) : (
              <>
                <Share2 className="w-4 h-4" />
                <span className="hidden sm:inline">Ulashish</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Product Presentation Card */}
      <div className="bg-white dark:bg-[#131F1F] rounded-2xl sm:rounded-3xl p-3.5 sm:p-8 border border-amber-200/70 dark:border-[#203333] shadow-xl space-y-6 sm:space-y-8 transition-colors duration-500">
        
        {/* Top: Photos Gallery & Primary Summary Side-by-Side */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8 items-start">
          
          {/* Left Column: Photo Gallery (lg: 7 cols) */}
          <div className="lg:col-span-7 space-y-3">
            {/* Active Big Image */}
            <div className="relative aspect-[4/3] sm:aspect-[16/10] w-full rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 group shadow-md">
              <img
                src={images[activePhotoIdx]}
                alt={`${ad.title} - ${activePhotoIdx + 1}`}
                className="w-full h-full object-cover"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?w=1000&q=80';
                }}
              />

              {/* Prev / Next controls */}
              {images.length > 1 && (
                <>
                  <button
                    onClick={prevPhoto}
                    className="absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-black/60 hover:bg-black/90 text-white flex items-center justify-center backdrop-blur-sm transition-all active:scale-95"
                  >
                    <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" />
                  </button>
                  <button
                    onClick={nextPhoto}
                    className="absolute right-2.5 sm:right-3 top-1/2 -translate-y-1/2 w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-black/60 hover:bg-black/90 text-white flex items-center justify-center backdrop-blur-sm transition-all active:scale-95"
                  >
                    <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" />
                  </button>

                  <div className="absolute bottom-2.5 right-2.5 sm:bottom-3 sm:right-3 bg-black/70 backdrop-blur-md text-white text-[11px] sm:text-xs font-bold px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full">
                    {activePhotoIdx + 1} / {images.length}
                  </div>
                </>
              )}
            </div>

            {/* Thumbnail Strip */}
            {images.length > 1 && (
              <div className="flex gap-2 sm:gap-2.5 overflow-x-auto pb-1 sm:pb-2 scrollbar-thin">
                {images.map((img, idx) => (
                  <button
                    key={idx}
                    onClick={() => setActivePhotoIdx(idx)}
                    className={`relative w-16 h-13 sm:w-20 sm:h-16 rounded-xl overflow-hidden shrink-0 border-2 transition-all ${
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

          {/* Right Column: Title, Price, Meta & Contacts (lg: 5 cols) */}
          <div className="lg:col-span-5 flex flex-col justify-between space-y-4 sm:space-y-6">
            
            <div className="space-y-3 sm:space-y-4">
              {/* Category & Views */}
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <span className="text-teal-700 dark:text-teal-300 font-bold bg-teal-50 dark:bg-teal-950/60 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md border border-teal-200/60 dark:border-teal-800/60 text-[11px] sm:text-xs truncate max-w-[65%]">
                  {ad.categoryName}
                </span>
                <span className="flex items-center gap-1 shrink-0 text-[11px] sm:text-xs whitespace-nowrap">
                  <Eye className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span>{ad.views} koʻrildi</span>
                </span>
              </div>

              {/* Title */}
              <h1 className="text-lg sm:text-2xl lg:text-3xl font-bold text-slate-900 dark:text-slate-100 leading-snug tracking-tight">
                {ad.title}
              </h1>

              {/* Price */}
              <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-[#FAF8F2] dark:bg-[#1A2C2C] border border-amber-200/60 dark:border-[#203333] flex items-center justify-between gap-3 flex-wrap">
                <span className="text-xl sm:text-3xl font-black text-teal-800 dark:text-teal-300">
                  {formattedPrice} {currencySign}
                </span>
                {ad.isNegotiable && (
                  <span className="text-[10px] sm:text-xs font-bold text-amber-700 dark:text-amber-400 bg-amber-100 dark:bg-amber-950/70 px-2.5 py-0.5 rounded-full border border-amber-300/60 dark:border-amber-800/60 shrink-0">
                    Kelishiladi
                  </span>
                )}
              </div>

              {/* Region and Date Meta */}
              <div className="grid grid-cols-2 gap-2 sm:gap-3 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                <div className="flex items-center gap-1.5 sm:gap-2 p-2 sm:p-3 rounded-xl bg-slate-50 dark:bg-[#162424] border border-slate-200/60 dark:border-[#203333]">
                  <MapPin className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                  <span className="font-semibold truncate text-[11px] sm:text-sm">{ad.region}</span>
                </div>
                <div className="flex items-center gap-1.5 sm:gap-2 p-2 sm:p-3 rounded-xl bg-slate-50 dark:bg-[#162424] border border-slate-200/60 dark:border-[#203333]">
                  <Calendar className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 shrink-0" />
                  <span className="font-semibold truncate text-[11px] sm:text-sm">
                    {new Date(ad.createdAt).toLocaleDateString('uz-UZ')}
                  </span>
                </div>
              </div>
            </div>

            {/* SELLER CONTACT BOX (Pure Buttons: Telefon & Telegram) */}
            <div className="p-3.5 sm:p-6 rounded-2xl sm:rounded-3xl bg-gradient-to-br from-teal-50 via-amber-50/50 to-teal-50/30 dark:from-[#132626] dark:via-[#192E2E] dark:to-[#132626] border border-teal-200 dark:border-teal-800/60 space-y-3 sm:space-y-4 shadow-sm">
              <div className="flex items-center gap-2.5 sm:gap-3">
                <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-teal-700 text-white flex items-center justify-center font-bold text-sm sm:text-lg shadow-sm shrink-0">
                  {ad.phone.slice(-2)}
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 dark:text-slate-100 text-xs sm:text-base">
                    Sotuvchi bilan bogʻlanish
                  </h4>
                  <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                    Quyidagi tugmalar orqali toʻgʻridan-toʻgʻri bogʻlaning:
                  </p>
                </div>
              </div>

              {/* The Two Pure Buttons */}
              <div className="grid grid-cols-2 gap-2 sm:gap-3 pt-1">
                {/* 1. Phone Button */}
                <button
                  onClick={handlePhoneClick}
                  className="w-full flex items-center justify-center gap-1.5 sm:gap-2.5 py-2.5 sm:py-3.5 px-3 sm:px-5 rounded-xl sm:rounded-2xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs sm:text-base shadow-md shadow-teal-700/25 active:scale-95 transition-all"
                >
                  <Phone className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                  <span>Telefon</span>
                </button>

                {/* 2. Telegram Button */}
                <a
                  href={`https://t.me/${cleanTg}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full flex items-center justify-center gap-1.5 sm:gap-2.5 py-2.5 sm:py-3.5 px-3 sm:px-5 rounded-xl sm:rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-bold text-xs sm:text-base shadow-md shadow-amber-500/25 active:scale-95 transition-all"
                >
                  <Send className="w-4 h-4 sm:w-5 sm:h-5 text-white shrink-0" />
                  <span>Telegram</span>
                </a>
              </div>
            </div>

          </div>

        </div>

        {/* Middle Section: Attributes Table / Badges */}
        {ad.attributes && Object.keys(ad.attributes).length > 0 && (
          <div className="space-y-4 pt-4 border-t border-slate-100 dark:border-[#203333]">
            <h3 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
              Mahsulot xususiyatlari
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4">
              {Object.entries(ad.attributes).map(([key, val]) => (
                <div
                  key={key}
                  className="p-3.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#1A2C2C] border border-amber-200/50 dark:border-[#203333]"
                >
                  <span className="block text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                    {key}
                  </span>
                  <span className="block text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100 mt-0.5 truncate">
                    {String(val)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Description */}
        <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-[#203333]">
          <h3 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
            Batafsil maʼlumot
          </h3>
          <div className="p-5 sm:p-6 rounded-2xl bg-slate-50/80 dark:bg-[#1A2C2C] border border-slate-200/60 dark:border-[#203333] text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
            {ad.description || "Qoʻshimcha tavsif kiritilmagan."}
          </div>
        </div>

      </div>

      {/* RECOMMENDATIONS SECTION: Matching horizontal carousel ("huddi shu ko'rinishda") + Bottom masonry grid */}
      {carouselAds.length >= 2 && (
        <div className="pt-2">
          <ProductSlider
            title="Sizga yoqishi mumkin"
            subtitle={`«${ad.categoryName}» boʻlimidagi oʻxshash va yangi eʼlonlar`}
            ads={carouselAds}
            onSelectAd={onSelectAd}
            gradient="svt"
          />
        </div>
      )}

      {gridAds.length > 0 && (
        <div className="space-y-6 pt-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Sparkles className="w-3.5 h-3.5" />
              </div>
              <h2 className="text-sm sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
                Oʻxshash tavsiyalar
              </h2>
            </div>
            <span className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0 bg-slate-100 dark:bg-[#162424] px-2.5 py-0.5 rounded-full border border-slate-200/60 dark:border-[#203333]">
              {gridAds.length} ta tavsiya
            </span>
          </div>

          {/* 2-Column Mobile & Multi-Column Desktop Masonry for Recommendations */}
          <div className="columns-2 sm:columns-3 lg:columns-4 gap-2.5 sm:gap-4 [column-fill:_balance]">
            {gridAds.map(recAd => (
              <div key={recAd.id} className="break-inside-avoid mb-2.5 sm:mb-4 inline-block w-full">
                <AdCard
                  ad={recAd}
                  onOpenDetails={(selected) => {
                    onSelectAd(selected);
                  }}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Desktop Phone Number Reveal Modal */}
      {showPhoneModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="relative bg-white dark:bg-[#131F1F] w-full max-w-sm rounded-3xl p-6 border border-amber-200/80 dark:border-[#203333] shadow-2xl space-y-5 text-center">
            
            <button
              onClick={() => setShowPhoneModal(false)}
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center hover:bg-slate-200 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="w-14 h-14 rounded-2xl bg-teal-100 dark:bg-teal-950/80 text-teal-700 dark:text-teal-300 mx-auto flex items-center justify-center">
              <Phone className="w-7 h-7" />
            </div>

            <div className="space-y-1">
              <h3 className="text-lg font-black text-slate-900 dark:text-slate-100">
                Sotuvchi telefon raqami
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Quyidagi raqamga qoʻngʻiroq qiling yoki nusxa oling:
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#1A2C2C] border border-slate-200 dark:border-[#2A4040]">
              <span className="text-2xl font-black tracking-wide text-teal-800 dark:text-teal-300 select-all font-mono">
                {ad.phone}
              </span>
            </div>

            <div className="flex gap-2.5">
              <button
                onClick={handleCopyPhone}
                className="flex-1 flex items-center justify-center gap-1.5 py-3 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-sm shadow-md transition-all active:scale-95"
              >
                {copiedPhone ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Nusxa olindi!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Nusxa olish</span>
                  </>
                )}
              </button>

              <a
                href={`tel:${cleanPhone}`}
                className="flex items-center justify-center gap-1.5 py-3 px-4 rounded-2xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-sm shadow-md transition-all active:scale-95"
              >
                <Phone className="w-4 h-4" />
                <span>Qoʻngʻiroq</span>
              </a>
            </div>

          </div>
        </div>
      )}

    </div>
  );
};
