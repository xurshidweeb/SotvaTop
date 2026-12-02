import React, { useState, useEffect, useMemo } from 'react';
import { Navbar } from './components/Navbar';
import { Banner } from './components/Banner';
import { CategoryNav } from './components/CategoryNav';
import { SearchBar } from './components/SearchBar';
import { AdCard } from './components/AdCard';
import { ProductSlider } from './components/ProductSlider';
import { ProductDetailPage } from './components/ProductDetailPage';
import { useTelegram } from './hooks/useTelegram';
import { Ad, Category } from '../shared/types';
import { Loader2, PlusCircle, Send, ShoppingBag } from 'lucide-react';
import {
  getHomeCarouselAds,
  getSmartHomeFeedAds,
  recordAdInteraction,
  recordCategoryInterest,
  rememberShownSliderIds
} from './utils/recommendations';

export const App: React.FC = () => {
  const { isTelegram, user, hapticFeedback } = useTelegram();

  // Dark mode state with localStorage persistence
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('sotvatop_theme');
      if (saved) return saved === 'dark';
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  });

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('sotvatop_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('sotvatop_theme', 'light');
    }
  }, [isDark]);

  const toggleTheme = () => {
    hapticFeedback('medium');
    setIsDark(prev => !prev);
  };

  const [ads, setAds] = useState<Ad[]>([]);
  const [allCatalogAds, setAllCatalogAds] = useState<Ad[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const catMatch = window.location.pathname.match(/^\/category\/([^/]+)/);
      if (catMatch) return decodeURIComponent(catMatch[1]);
    }
    return 'all';
  });
  const [searchQuery, setSearchQuery] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search).get('q');
      if (q) return q;
    }
    return '';
  });
  const [selectedRegion, setSelectedRegion] = useState('all');
  const [sortBy, setSortBy] = useState('newest');
  
  // Active product page state
  const [activeAd, setActiveAd] = useState<Ad | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  
  // Stats
  const [stats, setStats] = useState<{ totalAds: number; categoriesCount: number; totalViews: number }>({
    totalAds: 0,
    categoriesCount: 0,
    totalViews: 0
  });

  const navigatePath = (nextPath: string) => {
    if (typeof window === 'undefined') return;
    try {
      if (window.location.pathname + window.location.hash !== nextPath) {
        window.history.pushState(null, '', nextPath);
      }
    } catch {
      // Fallback for restricted environments
    }
  };

  const fetchCategories = async () => {
    try {
      const res = await fetch('/api/categories');
      const data = await res.json();
      if (data.success && data.data) {
        setCategories(data.data);
      }
    } catch (err) {
      // ignore
    }
  };

  const fetchAds = async () => {
    try {
      setLoading(true);
      const isDefaultFeed = selectedCategory === 'all' && !searchQuery.trim() && selectedRegion === 'all';
      const params = new URLSearchParams();
      if (selectedCategory && selectedCategory !== 'all') params.append('category', selectedCategory);
      if (searchQuery.trim()) params.append('search', searchQuery.trim());
      if (selectedRegion && selectedRegion !== 'all') params.append('region', selectedRegion);
      if (sortBy) params.append('sort', sortBy);

      const res = await fetch(`/api/ads?${params.toString()}`);
      const data = await res.json();
      if (data.success && data.data) {
        setAds(data.data);
        if (isDefaultFeed) {
          setAllCatalogAds(data.data);
        }
      }
    } catch (err) {
      console.error("E'lonlarni yuklashda xatolik:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetch('/api/ads')
      .then(res => res.json())
      .then(d => {
        if (d.success && d.data) setAllCatalogAds(d.data);
      })
      .catch(() => {});
  }, []);

  const fetchStats = async () => {
    try {
      const res = await fetch('/api/stats');
      const data = await res.json();
      if (data.success && data.data) {
        setStats(data.data);
      }
    } catch (err) {
      // ignore
    }
  };

  useEffect(() => {
    fetchAds();
    fetchStats();
    fetchCategories();
  }, [selectedCategory, searchQuery, selectedRegion, sortBy]);

  const homeCarouselAds = useMemo(() => getHomeCarouselAds(ads, 10), [ads]);
  const feedAds = useMemo(
    () => getSmartHomeFeedAds(ads, sortBy, searchQuery.trim().length > 0),
    [ads, sortBy, searchQuery]
  );

  useEffect(() => {
    if (homeCarouselAds.length > 0) {
      rememberShownSliderIds(homeCarouselAds.map(a => a.id));
    }
  }, [homeCarouselAds]);

  // Dynamic page <title> sync for browser tabs and SEO signals
  useEffect(() => {
    if (activeAd) {
      const curr = activeAd.currency === 'USD' ? '$' : 'soʻm';
      document.title = `${activeAd.title} — ${Number(activeAd.price).toLocaleString('uz-UZ')} ${curr} (${activeAd.region}) | Sot va Top`;
      return;
    }
    if (selectedCategory !== 'all') {
      const cat = categories.find(c => c.id === selectedCategory);
      if (cat) {
        document.title = `${cat.name} — Sot va Top`;
        return;
      }
    }
    document.title = "Sot va Top — Oʻzbekistondagi eʼlonlar va onlayn savdo platformasi";
  }, [activeAd, selectedCategory, categories]);

  // Unified URL router: supports clean /ad/:id, /category/:id AND legacy #ad-:id
  useEffect(() => {
    const syncRoute = () => {
      const pathMatch = window.location.pathname.match(/^\/ad\/([^/]+)/);
      const hashMatch = window.location.hash.match(/^#ad-(.+)$/);
      const adId = pathMatch ? decodeURIComponent(pathMatch[1]) : (hashMatch ? decodeURIComponent(hashMatch[1]) : null);

      if (adId) {
        if (activeAd?.id === adId) return;
        const found = allCatalogAds.find(a => a.id === adId) || ads.find(a => a.id === adId);
        if (found) {
          setActiveAd(found);
          recordAdInteraction(found);
        } else {
          fetch(`/api/ads/${encodeURIComponent(adId)}`)
            .then(res => res.json())
            .then(d => {
              if (d.success && d.data) {
                setActiveAd(d.data);
                recordAdInteraction(d.data);
              }
            })
            .catch(() => {});
        }
        return;
      }

      setActiveAd(null);
      const catMatch = window.location.pathname.match(/^\/category\/([^/]+)/);
      if (catMatch) {
        const nextCat = decodeURIComponent(catMatch[1]);
        setSelectedCategory(prev => (prev === nextCat ? prev : nextCat));
      } else if (window.location.pathname === '/') {
        setSelectedCategory(prev => (prev === 'all' ? prev : 'all'));
      }
    };

    syncRoute();
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, [ads, allCatalogAds]);

  const handleOpenAdDetail = (ad: Ad) => {
    hapticFeedback('light');
    recordAdInteraction(ad);
    setActiveAd(ad);
    navigatePath(`/ad/${encodeURIComponent(ad.id)}`);

    // Register view on server
    fetch(`/api/ads/${ad.id}`)
      .then(res => res.json())
      .then(d => {
        if (d.success && d.data) {
          // Update view count in state
          setAds(prev => prev.map(item => item.id === ad.id ? { ...item, views: d.data.views } : item));
          setAllCatalogAds(prev => prev.map(item => item.id === ad.id ? { ...item, views: d.data.views } : item));
        }
      })
      .catch(() => {});
  };

  const handleBackToCatalog = () => {
    hapticFeedback('light');
    setActiveAd(null);
    navigatePath(selectedCategory && selectedCategory !== 'all' ? `/category/${encodeURIComponent(selectedCategory)}` : '/');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F2] dark:bg-[#0B1313] text-slate-800 dark:text-slate-100 transition-colors duration-500 selection:bg-amber-200">
      
      {/* Top Navbar */}
      <Navbar
        channelUrl="https://t.me/sotvatop"
        instagramUrl="https://instagram.com/sotvatop"
        botUrl="https://t.me/sotvatopbot?start=sotish"
        isDark={isDark}
        onToggleTheme={toggleTheme}
      />

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        
        {/* CONDITIONAL VIEW: Full Product Page OR Catalog Grid */}
        {activeAd ? (
          /* Dedicated Product Detail Page */
          <ProductDetailPage
            ad={activeAd}
            allAds={allCatalogAds.length > 0 ? allCatalogAds : ads}
            onBack={handleBackToCatalog}
            onSelectAd={handleOpenAdDetail}
          />
        ) : (
          /* Catalog View */
          <>
            {/* Banner with SOT VA TOP branding */}
            <Banner
              stats={stats}
              myAdsUrl="https://t.me/sotvatopbot?start=myads"
            />

            {/* Categories Bar */}
            <CategoryNav
              selectedCategory={selectedCategory}
              onSelectCategory={(id) => {
                hapticFeedback('light');
                recordCategoryInterest(id);
                setSelectedCategory(id);
                navigatePath(id === 'all' ? '/' : `/category/${encodeURIComponent(id)}`);
              }}
              categories={categories}
            />

            {/* Search, Region and Sort Bar */}
            <SearchBar
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              selectedRegion={selectedRegion}
              onRegionChange={setSelectedRegion}
              sortBy={sortBy}
              onSortChange={setSortBy}
              totalCount={ads.length}
            />

            {/* Uzum-style Horizontal Featured Slider ("Sizga yoqishi mumkin") */}
            {!loading && homeCarouselAds.length > 3 && (
              <ProductSlider
                title="Sizga yoqishi mumkin"
                subtitle="«Sot va Top» ga joylangan eng yangi eʼlonlar"
                ads={homeCarouselAds}
                onSelectAd={handleOpenAdDetail}
                gradient="svt"
              />
            )}

            {/* Section Header for Main Catalog */}
            {!loading && ads.length > 0 && (
              <div className="flex items-center justify-between mb-3 px-1">
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <span>🛍 Barcha eʼlonlar</span>
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">({ads.length})</span>
                </h3>
              </div>
            )}

            {/* Ads Masonry Columns Layout: exactly 2 snug columns on mobile, 3 on tablet, 4-5 on desktop */}
            {loading ? (
              <div className="py-20 flex flex-col items-center justify-center space-y-3">
                <Loader2 className="w-10 h-10 text-teal-600 dark:text-teal-400 animate-spin" />
                <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">
                  Eʼlonlar yuklanmoqda...
                </p>
              </div>
            ) : ads.length === 0 ? (
              <div className="bg-white dark:bg-[#131F1F] rounded-3xl p-10 sm:p-16 text-center border border-amber-200/60 dark:border-[#203333] max-w-md mx-auto my-8 space-y-4 shadow-sm transition-colors duration-500">
                <div className="w-16 h-16 rounded-2xl bg-amber-100 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 mx-auto flex items-center justify-center">
                  <ShoppingBag className="w-8 h-8" />
                </div>
                <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">
                  Hech qanday eʼlon topilmadi
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  Ushbu qidiruv boʻyicha hozircha eʼlonlar yoʻq. Botingiz orqali birinchi boʻlib eʼlon joylashingiz mumkin!
                </p>
                <a
                  href="https://t.me/sotvatopbot?start=sotish"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-sm shadow-md transition-all"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Bot orqali eʼlon berish</span>
                </a>
              </div>
            ) : (
              <div className="columns-2 sm:columns-3 md:columns-4 lg:columns-4 xl:columns-5 gap-2.5 sm:gap-4 [column-fill:_balance]">
                {feedAds.map((ad) => (
                  <div key={ad.id} className="break-inside-avoid mb-2.5 sm:mb-4 inline-block w-full">
                    <AdCard
                      ad={ad}
                      onOpenDetails={handleOpenAdDetail}
                    />
                  </div>
                ))}
              </div>
            )}
          </>
        )}

      </main>

      {/* Footer */}
      <footer className="mt-12 bg-white dark:bg-[#131F1F] border-t border-amber-200/70 dark:border-[#203333] py-6 px-4 sm:px-6 lg:px-8 transition-colors duration-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full overflow-hidden shrink-0 bg-[#108A70]">
              <img src="/logo.jpg" alt="Logo" className="w-full h-full object-cover" />
            </div>
            <div className="text-left">
              <p className="font-bold text-teal-900 dark:text-teal-200 text-xs sm:text-sm">
                «Sot va Top» Platformasi
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Telegram kanal & Bot • Veb platforma
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-4 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <a
              href="https://t.me/sotvatop"
              target="_blank"
              rel="noopener noreferrer"
              className="text-teal-600 dark:text-teal-400 hover:underline flex items-center gap-1 font-semibold"
            >
              <Send className="w-3 h-3" />
              <span>Telegram Kanalimiz</span>
            </a>
            <span>•</span>
            <span>© 2026 Barcha huquqlar himoyalangan</span>
          </div>
        </div>
      </footer>

    </div>
  );
};
