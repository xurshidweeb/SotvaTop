import React from 'react';
import { 
  Smartphone, 
  Car, 
  Refrigerator, 
  Armchair, 
  Laptop, 
  Briefcase, 
  Home, 
  Package, 
  LayoutGrid,
  Sparkles,
  ShoppingBag,
  Shirt
} from 'lucide-react';
import { CATEGORIES } from '../../shared/categories';
import { Category } from '../../shared/types';

interface CategoryNavProps {
  selectedCategory: string;
  onSelectCategory: (id: string) => void;
  categories?: Category[];
}

const iconMap: Record<string, any> = {
  Smartphone,
  Car,
  Refrigerator,
  Armchair,
  Laptop,
  Briefcase,
  Home,
  Package,
  Sparkles,
  ShoppingBag,
  Shirt
};

export const CategoryNav: React.FC<CategoryNavProps> = ({ selectedCategory, onSelectCategory, categories }) => {
  const list = (categories && categories.length > 0) ? categories : CATEGORIES;

  return (
    <div className="mb-6">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-base sm:text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <LayoutGrid className="w-5 h-5 text-amber-500" />
          <span>Kategoriyalar</span>
        </h2>
        <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
          Oʻzingizga kerakli boʻlimni tanlang
        </span>
      </div>

      {/* Horizontal scrollable category list */}
      <div className="flex gap-2.5 overflow-x-auto pb-2 scrollbar-none -mx-4 px-4 sm:mx-0 sm:px-0">
        {/* "Hammasi" option */}
        <button
          onClick={() => onSelectCategory('all')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-semibold shrink-0 transition-all border ${
            selectedCategory === 'all'
              ? 'bg-teal-700 dark:bg-teal-600 text-white border-teal-700 dark:border-teal-600 shadow-md shadow-teal-700/20'
              : 'bg-white dark:bg-[#131F1F] hover:bg-amber-50 dark:hover:bg-[#1B2A2A] text-slate-700 dark:text-slate-200 border-amber-200/70 dark:border-[#203333] shadow-sm'
          }`}
        >
          <LayoutGrid className="w-4 h-4" />
          <span>Barcha eʼlonlar</span>
        </button>

        {list.map((cat) => {
          const IconComponent = iconMap[cat.icon] || Package;
          const isSelected = selectedCategory === cat.id;

          return (
            <button
              key={cat.id}
              onClick={() => onSelectCategory(cat.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-semibold shrink-0 transition-all border ${
                isSelected
                  ? 'bg-teal-700 dark:bg-teal-600 text-white border-teal-700 dark:border-teal-600 shadow-md shadow-teal-700/20 scale-[1.02]'
                  : 'bg-white dark:bg-[#131F1F] hover:bg-amber-50 dark:hover:bg-[#1B2A2A] text-slate-700 dark:text-slate-200 border-amber-200/70 dark:border-[#203333] shadow-sm'
              }`}
            >
              <IconComponent className={`w-4 h-4 ${isSelected ? 'text-amber-300' : 'text-teal-600 dark:text-teal-400'}`} />
              <span>{cat.name.replace(/^[^\s]+\s/, '')}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
