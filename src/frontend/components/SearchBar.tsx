import React from 'react';
import { Search, MapPin, ArrowUpDown } from 'lucide-react';
import { UZBEK_REGIONS } from '../../shared/categories';

interface SearchBarProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedRegion: string;
  onRegionChange: (r: string) => void;
  sortBy: string;
  onSortChange: (s: any) => void;
  totalCount: number;
}

export const SearchBar: React.FC<SearchBarProps> = ({
  searchQuery,
  onSearchChange,
  selectedRegion,
  onRegionChange,
  sortBy,
  onSortChange,
  totalCount
}) => {
  return (
    <div className="bg-white dark:bg-[#131F1F] rounded-3xl p-4 sm:p-5 shadow-sm border border-amber-200/60 dark:border-[#203333] mb-6 transition-colors duration-500">
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
        
        {/* Search Input */}
        <div className="sm:col-span-6 relative">
          <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Qidiruv: iPhone 15, Gentra, Kir yuvish mashinasi..."
            className="w-full pl-11 pr-4 py-3 rounded-2xl bg-[#FAF8F2] dark:bg-[#1A2C2C] border border-amber-200/80 dark:border-[#2A4040] text-sm text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white dark:focus:bg-[#131F1F] transition-all"
          />
        </div>

        {/* Region Select */}
        <div className="sm:col-span-3 relative">
          <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <select
            value={selectedRegion}
            onChange={(e) => onRegionChange(e.target.value)}
            className="w-full pl-10 pr-8 py-3 rounded-2xl bg-[#FAF8F2] dark:bg-[#1A2C2C] border border-amber-200/80 dark:border-[#2A4040] text-sm text-slate-700 dark:text-slate-200 font-medium appearance-none focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white dark:focus:bg-[#131F1F] transition-all"
          >
            <option value="all">Barcha viloyatlar</option>
            {UZBEK_REGIONS.map((reg) => (
              <option key={reg} value={reg}>{reg}</option>
            ))}
          </select>
        </div>

        {/* Sort Select */}
        <div className="sm:col-span-3 relative">
          <ArrowUpDown className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <select
            value={sortBy}
            onChange={(e) => onSortChange(e.target.value)}
            className="w-full pl-10 pr-8 py-3 rounded-2xl bg-[#FAF8F2] dark:bg-[#1A2C2C] border border-amber-200/80 dark:border-[#2A4040] text-sm text-slate-700 dark:text-slate-200 font-medium appearance-none focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white dark:focus:bg-[#131F1F] transition-all"
          >
            <option value="newest">Eng yangi eʼlonlar</option>
            <option value="price_asc">Narx: arzonroq</option>
            <option value="price_desc">Narx: qimmatroq</option>
            <option value="popular">Eng koʻp koʻrilgan</option>
          </select>
        </div>

      </div>

      <div className="mt-3 pt-3 border-t border-amber-100 dark:border-[#203333] flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-medium">
        <span>Topilgan eʼlonlar soni: <strong className="text-teal-800 dark:text-teal-300 font-bold">{totalCount} ta</strong></span>
        <span className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 px-2 py-0.5 rounded-full border border-amber-200/60 dark:border-amber-800/60">
          ⚡️ Eʼlonlar real-time yangilanadi
        </span>
      </div>
    </div>
  );
};
