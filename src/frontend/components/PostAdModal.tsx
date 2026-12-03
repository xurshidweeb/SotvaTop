import React, { useState } from 'react';
import { X, Camera, Plus, Trash2, Send, Phone, CheckCircle, AlertCircle, Sparkles } from 'lucide-react';
import { CATEGORIES, UZBEK_REGIONS } from '../../shared/categories';
import { CreateAdInput, Category } from '../../shared/types';
import { findAdLinkViolation, isProhibitedTelegramHandle, PROHIBITED_LINK_ERROR_UZ } from '../../shared/linkFilter';

interface PostAdModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAdCreated: () => void;
  defaultTelegramUsername?: string;
  categories?: Category[];
}

export const PostAdModal: React.FC<PostAdModalProps> = ({
  isOpen,
  onClose,
  onAdCreated,
  defaultTelegramUsername = '',
  categories
}) => {
  if (!isOpen) return null;

  const allCategories = (categories && categories.length > 0) ? categories : CATEGORIES;
  const [categoryId, setCategoryId] = useState(allCategories[0]?.id || 'phones');
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState<number | ''>('');
  const [currency, setCurrency] = useState<'USD' | 'UZS'>('USD');
  const [isNegotiable, setIsNegotiable] = useState(true);
  const [region, setRegion] = useState(UZBEK_REGIONS[0]);
  const [description, setDescription] = useState('');
  const [phone, setPhone] = useState('+998');
  const [telegram, setTelegram] = useState(defaultTelegramUsername ? `@${defaultTelegramUsername.replace('@', '')}` : '');
  const [attributes, setAttributes] = useState<Record<string, any>>({});
  const [customInputFields, setCustomInputFields] = useState<Record<string, boolean>>({});
  
  // Image handling
  const [images, setImages] = useState<string[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedCategory = allCategories.find(c => c.id === categoryId) || allCategories[0];

  const handleAttributeChange = (fieldId: string, value: any) => {
    setAttributes(prev => ({ ...prev, [fieldId]: value }));
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if (images.length + files.length > 7) {
      setError("7 tadan koʻp rasm yuklab boʻlmaydi!");
      return;
    }

    setIsUploading(true);
    setError(null);

    const formData = new FormData();
    for (let i = 0; i < files.length; i++) {
      formData.append('images', files[i]);
    }

    try {
      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (data.success && data.urls) {
        setImages(prev => [...prev, ...data.urls]);
      } else {
        setError(data.error || "Rasm yuklashda xatolik yuz berdi");
      }
    } catch (err: any) {
      setError("Serverga ulanishda xatolik: " + err.message);
    } finally {
      setIsUploading(false);
    }
  };

  const removeImage = (indexToRemove: number) => {
    setImages(prev => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Validation
    if (!title.trim()) {
      setError("Iltimos, eʼlon sarlavhasini kiriting!");
      return;
    }

    if (price === '' || price <= 0) {
      setError("Iltimos, narxni toʻgʻri koʻrsating!");
      return;
    }

    const isJobs = selectedCategory.id === 'jobs';
    if (!isJobs && images.length < 1) {
      setError("⚠️ Ushbu boʻlimda kamida 1 ta rasm yuklash majburiy!");
      return;
    }

    if (images.length > 7) {
      setError("7 tadan koʻp rasm yuklab boʻlmaydi!");
      return;
    }

    if (!phone.trim() || phone.trim() === '+998') {
      setError("Telefon raqami kiritilishi majburiy!");
      return;
    }

    if (!telegram.trim()) {
      setError("Telegram foydalanuvchi nomi (@profil) kiritilishi majburiy!");
      return;
    }

    if (findAdLinkViolation({ title, description, attributes }) || isProhibitedTelegramHandle(telegram)) {
      setError(`🚫 ${PROHIBITED_LINK_ERROR_UZ}`);
      return;
    }

    setSubmitting(true);

    try {
      const payload: CreateAdInput = {
        title,
        categoryId: selectedCategory.id,
        categoryName: selectedCategory.name,
        price: Number(price),
        currency,
        isNegotiable,
        description,
        attributes,
        images,
        phone,
        telegram: telegram.startsWith('@') ? telegram.substring(1) : telegram,
        region,
        source: 'web'
      };

      const res = await fetch('/api/ads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (data.success) {
        onAdCreated();
        onClose();
      } else {
        setError(data.error || "Eʼlon yaratishda xatolik yuz berdi");
      }
    } catch (err: any) {
      setError("Xatolik: " + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 animate-fadeIn">
      <div className="relative bg-white w-full max-w-3xl rounded-3xl shadow-2xl overflow-hidden border border-amber-200/80 my-8">
        
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-6 border-b border-amber-100 bg-[#FAF8F2]">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-amber-500 text-white flex items-center justify-center shadow-md">
              <Camera className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                Yangi eʼlon berish
              </h2>
              <p className="text-xs text-slate-500">
                Eʼloningiz sayt va Telegram kanalimizga bir vaqtda chiqadi!
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-10 h-10 rounded-full bg-white hover:bg-slate-100 text-slate-500 flex items-center justify-center border border-slate-200 shadow-sm transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-8 max-h-[80vh] overflow-y-auto space-y-6">
          
          {error && (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-center gap-3">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* 1. Category Selection */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
              1. Toifani tanlang:
            </label>
            <select
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                setAttributes({});
                setCustomInputFields({});
              }}
              className="w-full px-4 py-3 rounded-2xl bg-[#FAF8F2] border border-amber-200 text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-teal-600 focus:outline-none"
            >
              {allCategories.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          {/* 2. Dynamic Category Attributes */}
          <div className="p-5 rounded-2xl bg-amber-50/50 border border-amber-200/60 space-y-4">
            <h4 className="text-xs font-bold text-teal-800 uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>2. {selectedCategory.name} xususiyatlari:</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {selectedCategory.fields.map(field => {
                const isCustomMode = !!field.allowCustom && !!customInputFields[field.id];
                const visibleOptions = (field.options || []).filter(
                  opt => !(field.allowCustom && opt.trim().toLowerCase() === 'boshqa')
                );
                return (
                  <div key={field.id} className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      {field.label} {field.required && <span className="text-rose-500">*</span>}
                    </label>

                    {field.type === 'select' ? (
                      <div className="space-y-2">
                        <select
                          value={isCustomMode ? '__custom__' : (attributes[field.id] || '')}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === '__custom__') {
                              setCustomInputFields(prev => ({ ...prev, [field.id]: true }));
                              handleAttributeChange(field.id, '');
                            } else {
                              setCustomInputFields(prev => ({ ...prev, [field.id]: false }));
                              handleAttributeChange(field.id, val);
                            }
                          }}
                          required={field.required && !isCustomMode}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-amber-200 text-sm text-slate-800 focus:ring-2 focus:ring-teal-600 focus:outline-none"
                        >
                          <option value="">Tanlang...</option>
                          {visibleOptions.map(opt => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                          {field.allowCustom && (
                            <option value="__custom__">✍️ Boshqa (qoʻlda kiritish)</option>
                          )}
                        </select>
                        {isCustomMode && (
                          <input
                            type="text"
                            value={attributes[field.id] || ''}
                            onChange={(e) => handleAttributeChange(field.id, e.target.value)}
                            placeholder={`${field.label} ni qoʻlda kiriting...`}
                            required={field.required}
                            className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-teal-400 text-sm text-slate-800 placeholder-slate-400 focus:ring-2 focus:ring-teal-600 focus:outline-none"
                          />
                        )}
                      </div>
                    ) : (
                      <input
                        type={field.type}
                        value={attributes[field.id] || ''}
                        onChange={(e) => handleAttributeChange(field.id, e.target.value)}
                        placeholder={field.placeholder}
                        required={field.required}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-amber-200 text-sm text-slate-800 placeholder-slate-400 focus:ring-2 focus:ring-teal-600 focus:outline-none"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 3. Photos (Min 1 required except 'jobs', Max 7) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                3. Fotosuratlar ({selectedCategory.id === 'jobs' ? "Ixtiyoriy, koʻpi bilan 7 ta" : "Kamida 1 ta majburiy, koʻpi bilan 7 ta"}):
              </label>
              <span className={`text-xs font-bold ${(selectedCategory.id === 'jobs' || images.length >= 1) ? 'text-teal-700' : 'text-amber-600'}`}>
                {images.length} / 7 ta yuklandi {selectedCategory.id !== 'jobs' && images.length < 1 && '(kamida 1 ta majburiy)'}
              </span>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 pt-1">
              {images.map((img, idx) => (
                <div key={idx} className="relative aspect-square rounded-2xl overflow-hidden border border-amber-200 group">
                  <img src={img} alt="uploaded" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => removeImage(idx)}
                    className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-rose-600 text-white flex items-center justify-center opacity-90 hover:opacity-100 shadow-md"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <div className="absolute bottom-1 left-1.5 bg-black/60 text-white text-[10px] font-bold px-1.5 py-0.5 rounded">
                    #{idx + 1}
                  </div>
                </div>
              ))}

              {images.length < 7 && (
                <label className="relative aspect-square rounded-2xl border-2 border-dashed border-amber-300 hover:border-teal-500 bg-amber-50/40 hover:bg-teal-50/30 flex flex-col items-center justify-center cursor-pointer transition-colors p-2 text-center group">
                  <Camera className="w-6 h-6 text-amber-500 group-hover:text-teal-600 transition-colors" />
                  <span className="text-[11px] font-semibold text-slate-600 mt-1">
                    {isUploading ? 'Yuklanmoqda...' : '+ Rasm qoʻshish'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleFileUpload}
                    disabled={isUploading}
                    className="hidden"
                  />
                </label>
              )}
            </div>
            <p className="text-[11px] text-slate-500 italic">
              * Video qabul qilinmaydi, faqat sifatli fotosuratlar yuklang.
            </p>
          </div>

          {/* 4. Common Details (Title, Price, Region, Description) */}
          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                4. Eʼlon sarlavhasi:
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Masalan: iPhone 15 Pro Max 256GB Natural Titanium yoki Chevrolet Gentra 2022"
                required
                className="w-full px-4 py-3 rounded-2xl bg-[#FAF8F2] border border-amber-200 text-sm text-slate-800 placeholder-slate-400 focus:ring-2 focus:ring-teal-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Price & Currency */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Narxi va Valyutasi:
                </label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    value={price}
                    onChange={(e) => setPrice(e.target.value === '' ? '' : Number(e.target.value))}
                    placeholder="Masalan: 950"
                    required
                    className="w-full px-4 py-3 rounded-2xl bg-[#FAF8F2] border border-amber-200 text-sm text-slate-800 focus:ring-2 focus:ring-teal-600 focus:outline-none"
                  />
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as any)}
                    className="px-3 py-3 rounded-2xl bg-[#FAF8F2] border border-amber-200 text-sm font-bold text-slate-800 focus:outline-none"
                  >
                    <option value="USD">$ (USD)</option>
                    <option value="UZS">soʻm (UZS)</option>
                  </select>
                </div>
              </div>

              {/* Region */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Hudud / Viloyat:
                </label>
                <select
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl bg-[#FAF8F2] border border-amber-200 text-sm text-slate-800 focus:ring-2 focus:ring-teal-600 focus:outline-none"
                >
                  {UZBEK_REGIONS.map(reg => (
                    <option key={reg} value={reg}>{reg}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Negotiable Checkbox */}
            <label className="flex items-center gap-2 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={isNegotiable}
                onChange={(e) => setIsNegotiable(e.target.checked)}
                className="w-4 h-4 rounded text-teal-600 focus:ring-teal-500"
              />
              <span className="text-xs font-semibold text-slate-700">
                Kelishiladi (Xaridor bilan savdolashish imkoniyati bor)
              </span>
            </label>

            {/* Description */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                Batafsil tavsif:
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                placeholder="Mahsulot holati, kafolati, yetkazib berish va boshqa barcha tafsilotlarni yozing..."
                className="w-full px-4 py-3 rounded-2xl bg-[#FAF8F2] border border-amber-200 text-sm text-slate-800 placeholder-slate-400 focus:ring-2 focus:ring-teal-600 focus:outline-none"
              />
            </div>
          </div>

          {/* 5. Contact Information (Mandatory) */}
          <div className="p-5 rounded-2xl bg-teal-50/70 border border-teal-200 space-y-3">
            <h4 className="text-xs font-bold text-teal-900 uppercase tracking-wider">
              5. Aloqa maʼlumotlari (Majburiy):
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 text-teal-600" />
                  <span>Telefon raqamingiz <span className="text-rose-500">*</span></span>
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+998901234567"
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-teal-200 text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-teal-600 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 flex items-center gap-1">
                  <Send className="w-3.5 h-3.5 text-teal-600" />
                  <span>Telegram profilingiz <span className="text-rose-500">*</span></span>
                </label>
                <input
                  type="text"
                  value={telegram}
                  onChange={(e) => setTelegram(e.target.value)}
                  placeholder="@foydalanuvchi"
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-teal-200 text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-teal-600 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Submit button */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={submitting || isUploading}
              className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-extrabold text-base shadow-xl shadow-amber-500/25 active:scale-[0.99] transition-all disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {submitting ? (
                <span>Eʼlon yuborilmoqda...</span>
              ) : (
                <>
                  <CheckCircle className="w-5 h-5" />
                  <span>Eʼlonni Tasdiqlash va Joylash</span>
                </>
              )}
            </button>
          </div>

        </form>

      </div>
    </div>
  );
};
