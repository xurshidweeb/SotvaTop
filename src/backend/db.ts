import fs from 'fs';
import path from 'path';
import { Ad, CreateAdInput, BotSettings, RequiredChannel, UserProfile, Category, FieldDefinition } from '../shared/types';
import { CATEGORIES } from '../shared/categories';
import { v4 as uuidv4 } from 'uuid';

export const DATA_DIR = process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || process.cwd();

try {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
} catch (err) {
  console.error('Failed to ensure DATA_DIR:', err);
}

function resolveDataFile(filename: string): string {
  const targetPath = path.join(DATA_DIR, filename);
  if (DATA_DIR !== process.cwd() && !fs.existsSync(targetPath)) {
    const seedPath = path.join(process.cwd(), filename);
    if (fs.existsSync(seedPath)) {
      try {
        fs.copyFileSync(seedPath, targetPath);
        console.log(`[Database] Boshlang'ich fayl ko'chirildi -> ${targetPath}`);
      } catch (err) {
        console.error(`[Database] Failed to seed ${filename} to ${DATA_DIR}:`, err);
      }
    }
  }
  return targetPath;
}

const DB_FILE = resolveDataFile('database.json');
const SETTINGS_FILE = resolveDataFile('settings.json');
const JOIN_REQUESTS_FILE = resolveDataFile('join_requests.json');
const USERS_FILE = resolveDataFile('users.json');
const CATEGORIES_FILE = resolveDataFile('categories.json');

export const INITIAL_ADS: Ad[] = [
  {
    id: 'ad-iphone-15-pro-max',
    title: 'iPhone 15 Pro Max Natural Titanium 256GB',
    categoryId: 'phones',
    categoryName: '📱 Telefonlar va Gadjetlar',
    price: 950,
    currency: 'USD',
    isNegotiable: true,
    description: 'Telefon holati ideal, qirilmagan yoki urilmagan. Usta koʻrmagan, ochilmagan. Barcha funksiyalari (FaceID, TrueTone) 100% ishlaydi. Birinchi qoʻl ishlatilgan. Karobka dokumentlari toʻliq, zaryadnik kabeli bor.',
    attributes: {
      brand: 'Apple iPhone',
      model: '15 Pro Max',
      batteryHealth: '89% (Original, zavod)',
      storage: '256 GB',
      condition: 'Ideal (Yangi kabi, qirilmagan)',
      boxDocs: 'Bor (Toʻliq komplekt)'
    },
    images: [
      'https://images.unsplash.com/photo-1695048133142-1a20484d2569?w=800&q=80',
      'https://images.unsplash.com/photo-1695048065053-48ee7452e850?w=800&q=80'
    ],
    phone: '+998901234567',
    telegram: 'alisher_apple',
    region: 'Toshkent shahri',
    views: 342,
    status: 'active',
    source: 'bot',
    createdAt: new Date(Date.now() - 3600000 * 3).toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'ad-samsung-s24-ultra',
    title: 'Samsung Galaxy S24 Ultra Titanium Gray 512GB',
    categoryId: 'phones',
    categoryName: '📱 Telefonlar va Gadjetlar',
    price: 890,
    currency: 'USD',
    isNegotiable: true,
    description: 'Galaxy S24 Ultra, AI xususiyatlari ishlaydi. 512GB katta xotira. Ekraniga qimmat plyonka tortilgan, qirilgan joyi umuman yoʻq. S-Pen qalami oʻz joyida. Karobka, original 45W zaryadnik qoʻshib beriladi.',
    attributes: {
      brand: 'Samsung',
      model: 'Galaxy S24 Ultra',
      batteryHealth: '96% (Zoʻr holatda)',
      storage: '512 GB',
      condition: 'Ideal (Yangi kabi, qirilmagan)',
      boxDocs: 'Bor (Toʻliq komplekt)'
    },
    images: [
      'https://images.unsplash.com/photo-1610945415295-d9bbf067e59c?w=800&q=80',
      'https://images.unsplash.com/photo-1580910051074-3eb694886505?w=800&q=80'
    ],
    phone: '+998912345678',
    telegram: 'sardor_mobile',
    region: 'Samarqand',
    views: 280,
    status: 'active',
    source: 'bot',
    createdAt: new Date(Date.now() - 3600000 * 6).toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'ad-chevrolet-gentra-2022',
    title: 'Chevrolet Gentra 3-pozitsiya Elegant Plus 2022',
    categoryId: 'cars',
    categoryName: '🚗 Avtomobillar va Transport',
    price: 12800,
    currency: 'USD',
    isNegotiable: true,
    description: 'Gentra 3-pozitsiya avtomat. Rangi oq. Yurgani 42 000 km halol. Kraskasi toza 100%, hech qayeriga petno tegilmagan. Moy va filtrlar vaqtida almashtirilgan. 4 ta yangi yumshoq balon, Magicar 908 pult, yaxshi chexol va 7D polik qilingan.',
    attributes: {
      brand: 'Chevrolet',
      model: 'Gentra Elegant Plus',
      year: 2022,
      mileage: '42 000 km',
      fuel: 'Benzin',
      transmission: 'Avtomat',
      paintCondition: 'Toza (Kraskasi yoʻq)'
    },
    images: [
      'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?w=800&q=80',
      'https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=800&q=80'
    ],
    phone: '+998939876543',
    telegram: 'jasur_avto',
    region: 'Toshkent shahri',
    views: 890,
    status: 'active',
    source: 'bot',
    createdAt: new Date(Date.now() - 3600000 * 12).toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'ad-byd-song-plus-ev',
    title: 'BYD Song Plus Champion Flagship 2023 (EV 605 km)',
    categoryId: 'cars',
    categoryName: '🚗 Avtomobillar va Transport',
    price: 26500,
    currency: 'USD',
    isNegotiable: true,
    description: 'Toʻliq elektr, bir quvvatlanishda 605 km yuradi. Panoramik tom, 360 daraja kamera, avtopilot, oʻrindiqlar isitish va ventilyatsiyasi bor. Kraska toza, yangi mashina. Uy uchun 7kW quvvatlagich stansiyasi sovgʻa!',
    attributes: {
      brand: 'BYD',
      model: 'Song Plus Champion EV',
      year: 2023,
      mileage: '14 000 km',
      fuel: 'Elektr (EV)',
      transmission: 'Avtomat',
      paintCondition: 'Toza (Kraskasi yoʻq)'
    },
    images: [
      'https://images.unsplash.com/photo-1563720223185-11003d516935?w=800&q=80'
    ],
    phone: '+998977778899',
    telegram: 'elshod_electro',
    region: 'Toshkent shahri',
    views: 520,
    status: 'active',
    source: 'bot',
    createdAt: new Date(Date.now() - 3600000 * 18).toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'ad-kitchen-furniture-mdf',
    title: 'Zamonaviy Oshxona Mebeli (MDF Akril) 3.2 metr',
    categoryId: 'furniture',
    categoryName: '🛋 Uy jihozlari va Mebellar',
    price: 7500000,
    currency: 'UZS',
    isNegotiable: true,
    description: 'Yangi oshxona garnituri. Oʻlchami 3.2 metr. Yuqori sifatli MDF akril qoplamali fasad. Blum mexanizmlari, dovodchiklari bilan yumshoq yopiladi. Toshkent boʻylab yetkazib berish va oʻrnatish bepul!',
    attributes: {
      furnitureType: 'Oshxona mebeli (Kuxonniy garnitur)',
      material: 'MDF Akril, Blum furnitura',
      dimensions: '3.20 metr',
      condition: 'Yangi (Buyurtma asosida / Doʻkondan)'
    },
    images: [
      'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?w=800&q=80'
    ],
    phone: '+998971112233',
    telegram: 'mebel_luxury_uz',
    region: 'Samarqand',
    views: 215,
    status: 'active',
    source: 'bot',
    createdAt: new Date(Date.now() - 3600000 * 24).toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'ad-lg-washing-machine',
    title: 'LG Inverter Direct Drive 7kg Kir Yuvish Mashinasi',
    categoryId: 'appliances',
    categoryName: '🧺 Maishiy texnika',
    price: 3600000,
    currency: 'UZS',
    isNegotiable: false,
    description: 'LG AI DD 7kg sigʻimli kir yuvish mashinasi. Inverter motor - ovozsiz va tejamkor ishlaydi. Bugʻda yuvish (Steam) rejimi bor. Holati aʼlo darajada, hech qanday nuqsoni yoʻq. Usta koʻrmagan.',
    attributes: {
      applianceType: 'Kir yuvish mashinasi',
      brand: 'LG',
      condition: 'Aʼlo darajada',
      warranty: 'Kafolati bor'
    },
    images: [
      'https://images.unsplash.com/photo-1626806787461-102c1bfaaea1?w=800&q=80'
    ],
    phone: '+998994445566',
    telegram: 'techno_baraka',
    region: 'Fargʻona',
    views: 180,
    status: 'active',
    source: 'bot',
    createdAt: new Date(Date.now() - 3600000 * 30).toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'ad-asus-rog-strix-laptop',
    title: 'ASUS ROG Strix G16 Gaming (i7-13650HX, RTX 4060, 16GB, 1TB SSD)',
    categoryId: 'computers',
    categoryName: '💻 Kompyuterlar va Noutbuklar',
    price: 1250,
    currency: 'USD',
    isNegotiable: true,
    description: 'Kuchli oʻyin va dasturlash / montaj uchun noutbuk. Ekran 165Hz FHD+. RTX 4060 8GB videokarta. Klaviatura RGB yoritgichli. Olinganiga 3 oy boʻldi, deyarli yangi, korpusida nuqta ham yoʻq. Quti va barcha hujjatlari bor.',
    attributes: {
      deviceType: 'Noutbuk',
      brand: 'ASUS ROG',
      processor: 'Intel Core i7-13650HX',
      ram: '16 GB',
      storage: '1 TB NVMe SSD',
      graphics: 'NVIDIA GeForce RTX 4060 8GB'
    },
    images: [
      'https://images.unsplash.com/photo-1603302576837-37561b2e2302?w=800&q=80'
    ],
    phone: '+998905556677',
    telegram: 'it_gamer_tashkent',
    region: 'Toshkent shahri',
    views: 430,
    status: 'active',
    source: 'bot',
    createdAt: new Date(Date.now() - 3600000 * 36).toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'ad-real-estate-apartment-yunusabad',
    title: 'Yunusobod 14-mavzeda 3 xonali Kvartira (Novostroyka 85 m²)',
    categoryId: 'realestate',
    categoryName: '🏠 Koʻchmas mulk',
    price: 88000,
    currency: 'USD',
    isNegotiable: true,
    description: 'Yunusobod 14-mavze, metrosi yaqin. 9 qavatli gʻishtli bino, 5-qavat. Yangi sifatli evroremont qilingan, hech kim yashamagan. Isitish tizimi (dvuxkonturniy kotyol), issiq pol. Hujjatlari joyida, notariusga tayyor.',
    attributes: {
      dealType: 'Sotiladi',
      propertyType: 'Yangi bino (Novostroyka)',
      rooms: '3 xona',
      area: '85 m²',
      floor: '5-qavat, 9 qavatli',
      renovation: 'Evroremont'
    },
    images: [
      'https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?w=800&q=80'
    ],
    phone: '+998933332211',
    telegram: 'rieltor_tashkent',
    region: 'Toshkent shahri',
    views: 610,
    status: 'active',
    source: 'bot',
    createdAt: new Date(Date.now() - 3600000 * 42).toISOString(),
    updatedAt: new Date().toISOString()
  }
];

const DEFAULT_SETTINGS: BotSettings = {
  monetizationMode: 'smart_monetization',
  channelEnabled: true,
  adPrice: 10000,
  requiredReferrals: 5,
  referralReward: 2000, // legacy compatibility
  cardNumber: '8600 0000 0000 0000',
  cardHolderName: 'Sot va Top Rasmiy',
  paymentDetails: '8600 0000 0000 0000 (Sot va Top hisobi)',
  requiredChannels: [
    {
      id: '-1004421191934',
      title: 'Sot va Top Rasmiy Kanal',
      inviteLink: 'https://t.me/sotvatop',
      isJoinRequest: false
    }
  ],
  adminIds: [6873538625] // Admin Telegram ID
};

const SEED_FAKE_AD_IDS = new Set<string>([
  'ad-1796023975399-e877fd96',
  'ad-phone-iphone15promax',
  'ad-phone-samsung-s24ultra',
  'ad-phone-iphone13-midnight',
  'ad-phone-xiaomi14',
  'ad-phone-applewatch-ultra2',
  'ad-car-chevrolet-gentra-2022',
  'ad-car-byd-song-plus',
  'ad-car-tracker2-redline',
  'ad-car-kia-k5-2023',
  'ad-car-onix-premier-turbo',
  'ad-comp-macbook-pro-m3',
  'ad-comp-asus-rog-strix-laptop',
  'ad-comp-macbook-air-m2',
  'ad-comp-gaming-pc-setup',
  'ad-appliance-lg-washing-machine',
  'ad-appliance-samsung-fridge',
  'ad-appliance-artel-smarttv55',
  'ad-appliance-midea-ac',
  'ad-furniture-kitchen-mdf',
  'ad-furniture-corner-sofa',
  'ad-furniture-bedroom-set',
  'ad-real-estate-apartment-yunusabad',
  'ad-real-estate-chilonzor-2room',
  'ad-real-estate-samarkand-yard',
  'ad-job-smm-specialist',
  'ad-job-frontend-developer',
  'ad-job-sales-consultant',
  'ad-service-home-renovation',
  'ad-service-cargo-transport',
  'ad-service-plumbing'
]);

class Database {
  private ads: Ad[] = [];
  private settings: BotSettings = DEFAULT_SETTINGS;
  private joinRequests: Record<string, string[]> = {}; // userId -> channelIds[]
  private users: Record<string, UserProfile> = {};
  private categories: Category[] = [];

  constructor() {
    this.load();
    this.loadSettings();
    this.loadJoinRequests();
    this.loadUsers();
    this.loadCategories();
    this.runOneTimeMigrations();
    this.backfillKnownUsersFromRecords();
  }

  private backfillKnownUsersFromRecords() {
    let added = 0;
    const ensureUser = (uid?: number, ts?: string) => {
      if (!uid || !Number.isFinite(uid) || uid <= 0) return;
      const key = String(uid);
      if (!this.users[key]) {
        const joinedAt = ts || new Date().toISOString();
        this.users[key] = {
          userId: uid,
          joinedAt,
          lastActiveAt: joinedAt,
          referrals: [],
          adsPublishedCount: 0,
          referralsUsedForAds: 0
        };
        added++;
      }
    };

    for (const ad of this.ads) {
      if (ad.creatorUserId) {
        ensureUser(Number(ad.creatorUserId), ad.createdAt);
      }
    }
    for (const uidStr of Object.keys(this.joinRequests)) {
      ensureUser(parseInt(uidStr, 10));
    }
    for (const u of Object.values(this.users)) {
      if (u.referredBy) ensureUser(u.referredBy, u.joinedAt);
      for (const refId of u.referrals || []) ensureUser(refId, u.joinedAt);
    }

    if (added > 0) {
      this.saveUsers();
      console.log(`[Database] Mavjud e'lon va so'rovlardan ${added} ta foydalanuvchi bazaga tiklandi.`);
    }
  }

  private runOneTimeMigrations() {
    let settingsChanged = false;

    if (!this.settings._v2FakeAdsCleared) {
      const before = this.ads.length;
      this.ads = this.ads.filter(ad => !SEED_FAKE_AD_IDS.has(ad.id));
      if (this.ads.length !== before) {
        this.save();
        console.log(`[Database] ${before - this.ads.length} ta soxta (namuna) e'lon tozalandi.`);
      }
      this.settings._v2FakeAdsCleared = true;
      settingsChanged = true;
    }

    if (!this.settings._v2WomenCategoriesAdded) {
      const newIds = ['beauty', 'women'];
      let catsChanged = false;
      for (const cid of newIds) {
        if (!this.categories.some(c => c.id === cid)) {
          const defCat = CATEGORIES.find(c => c.id === cid);
          if (defCat) {
            const otherIdx = this.categories.findIndex(c => c.id === 'other');
            if (otherIdx !== -1) {
              this.categories.splice(otherIdx, 0, defCat);
            } else {
              this.categories.push(defCat);
            }
            catsChanged = true;
          }
        }
      }
      if (catsChanged) {
        this.saveCategories();
        console.log('[Database] Ayollar va kosmetika kategoriyalari qo‘shildi.');
      }
      this.settings._v2WomenCategoriesAdded = true;
      settingsChanged = true;
    }

    if (!this.settings._v3MenCategoryAdded) {
      if (!this.categories.some(c => c.id === 'men')) {
        const defCat = CATEGORIES.find(c => c.id === 'men');
        if (defCat) {
          const otherIdx = this.categories.findIndex(c => c.id === 'other');
          if (otherIdx !== -1) {
            this.categories.splice(otherIdx, 0, defCat);
          } else {
            this.categories.push(defCat);
          }
          this.saveCategories();
          console.log('[Database] Erkaklar kiyimi kategoriyasi qo‘shildi.');
        }
      }
      this.settings._v3MenCategoryAdded = true;
      settingsChanged = true;
    }

    if (!this.settings._v4ModesSettings) {
      const legacyMode = this.settings.monetizationMode;
      if (this.settings.channelEnabled === undefined) {
        this.settings.channelEnabled = legacyMode !== 'free' && (this.settings.requiredChannels?.length || 0) > 0;
      }
      if (this.settings.requiredReferrals === undefined) {
        if (legacyMode === 'free' || legacyMode === 'channel_subscription') {
          this.settings.adPrice = 0;
          this.settings.requiredReferrals = 0;
        } else if (legacyMode === 'paid') {
          this.settings.requiredReferrals = 0;
        } else {
          const reward = this.settings.referralReward || 2000;
          const price = this.settings.adPrice || 10000;
          this.settings.requiredReferrals = Math.max(1, Math.ceil(price / reward));
        }
      }
      this.settings._v4ModesSettings = true;
      settingsChanged = true;
    }

    if (settingsChanged) {
      this.saveSettings();
    }
  }

  private loadCategories() {
    try {
      if (fs.existsSync(CATEGORIES_FILE)) {
        this.categories = JSON.parse(fs.readFileSync(CATEGORIES_FILE, 'utf-8'));
        if (!Array.isArray(this.categories) || this.categories.length === 0) {
          this.categories = CATEGORIES;
          this.saveCategories();
        }
      } else {
        this.categories = CATEGORIES;
        this.saveCategories();
      }
    } catch (err) {
      console.error('Failed to load categories:', err);
      this.categories = CATEGORIES;
    }
  }

  public saveCategories() {
    try {
      fs.writeFileSync(CATEGORIES_FILE, JSON.stringify(this.categories, null, 2), 'utf-8');
    } catch (err) {
      console.error('Failed to save categories:', err);
    }
  }

  public getCategories(): Category[] {
    return this.categories;
  }

  public getCategoryById(id: string): Category | undefined {
    return this.categories.find(c => c.id === id);
  }

  public addCategory(cat: Category) {
    this.categories.push(cat);
    this.saveCategories();
  }

  public updateCategory(id: string, updates: Partial<Category>) {
    const idx = this.categories.findIndex(c => c.id === id);
    if (idx !== -1) {
      this.categories[idx] = { ...this.categories[idx], ...updates };
      this.saveCategories();
    }
  }

  public deleteCategory(id: string) {
    this.categories = this.categories.filter(c => c.id !== id);
    this.saveCategories();
  }

  public addField(categoryId: string, field: FieldDefinition) {
    const cat = this.getCategoryById(categoryId);
    if (cat) {
      cat.fields = cat.fields || [];
      cat.fields.push(field);
      this.saveCategories();
    }
  }

  public updateField(categoryId: string, fieldId: string, updates: Partial<FieldDefinition>) {
    const cat = this.getCategoryById(categoryId);
    if (cat && cat.fields) {
      const idx = cat.fields.findIndex(f => f.id === fieldId);
      if (idx !== -1) {
        cat.fields[idx] = { ...cat.fields[idx], ...updates };
        this.saveCategories();
      }
    }
  }

  public deleteField(categoryId: string, fieldId: string) {
    const cat = this.getCategoryById(categoryId);
    if (cat && cat.fields) {
      cat.fields = cat.fields.filter(f => f.id !== fieldId);
      this.saveCategories();
    }
  }

  private loadUsers() {
    try {
      if (fs.existsSync(USERS_FILE)) {
        this.users = JSON.parse(fs.readFileSync(USERS_FILE, 'utf-8'));
      }
    } catch (err) {
      this.users = {};
    }
  }

  public saveUsers() {
    try {
      fs.writeFileSync(USERS_FILE, JSON.stringify(this.users, null, 2), 'utf-8');
    } catch (err) {
      console.error('Failed to save users:', err);
    }
  }

  public getUser(userId: number, username?: string, firstName?: string): UserProfile {
    const key = String(userId);
    const nowIso = new Date().toISOString();
    if (!this.users[key]) {
      this.users[key] = {
        userId,
        username,
        firstName,
        joinedAt: nowIso,
        lastActiveAt: nowIso,
        referrals: [],
        adsPublishedCount: 0,
        referralsUsedForAds: 0
      };
      this.saveUsers();
    } else {
      if (username) this.users[key].username = username;
      if (firstName) this.users[key].firstName = firstName;
    }
    return this.users[key];
  }

  public touchUser(userId: number, username?: string, firstName?: string): UserProfile {
    const key = String(userId);
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const existing = this.users[key];
    if (!existing) {
      this.users[key] = {
        userId,
        username,
        firstName,
        joinedAt: nowIso,
        lastActiveAt: nowIso,
        isBlocked: false,
        referrals: [],
        adsPublishedCount: 0,
        referralsUsedForAds: 0
      };
      this.saveUsers();
      return this.users[key];
    }

    let shouldSave = false;
    if (username && existing.username !== username) {
      existing.username = username;
      shouldSave = true;
    }
    if (firstName && existing.firstName !== firstName) {
      existing.firstName = firstName;
      shouldSave = true;
    }
    if (existing.isBlocked) {
      existing.isBlocked = false;
      shouldSave = true;
    }
    const prevTs = existing.lastActiveAt ? Date.parse(existing.lastActiveAt) : 0;
    if (!prevTs || now - prevTs > 60_000) {
      existing.lastActiveAt = nowIso;
      shouldSave = true;
    }
    if (shouldSave) {
      this.saveUsers();
    }
    return existing;
  }

  public markUserBlocked(userId: number, blocked = true) {
    const key = String(userId);
    if (this.users[key] && this.users[key].isBlocked !== blocked) {
      this.users[key].isBlocked = blocked;
      this.saveUsers();
    }
  }

  public getAllUsers(): UserProfile[] {
    return Object.values(this.users);
  }

  public getBotUserStats() {
    const users = Object.values(this.users);
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const weekMs = 7 * dayMs;

    const totalUsers = users.length;
    const blockedUsers = users.filter(u => u.isBlocked).length;
    const reachableUsers = totalUsers - blockedUsers;
    const activeLast24h = users.filter(u => {
      if (u.isBlocked) return false;
      const ts = Date.parse(u.lastActiveAt || u.joinedAt || '');
      return !isNaN(ts) && now - ts <= dayMs;
    }).length;
    const activeLast7d = users.filter(u => {
      if (u.isBlocked) return false;
      const ts = Date.parse(u.lastActiveAt || u.joinedAt || '');
      return !isNaN(ts) && now - ts <= weekMs;
    }).length;
    const todayNewUsers = users.filter(u => {
      const ts = Date.parse(u.joinedAt || '');
      return !isNaN(ts) && now - ts <= dayMs;
    }).length;

    const sellerIds = new Set<number>();
    for (const u of users) {
      if ((u.adsPublishedCount || 0) > 0) sellerIds.add(u.userId);
    }
    for (const ad of this.ads) {
      if (ad.creatorUserId) sellerIds.add(Number(ad.creatorUserId));
    }

    const activeAds = this.ads.filter(a => a.status === 'active' || !a.status);
    const pendingAds = this.ads.filter(a => a.status === 'pending');
    const soldAds = this.ads.filter(a => a.status === 'sold');

    return {
      totalUsers,
      reachableUsers,
      blockedUsers,
      activeLast24h,
      activeLast7d,
      todayNewUsers,
      totalSellers: sellerIds.size,
      totalAds: activeAds.length,
      pendingAds: pendingAds.length,
      soldAds: soldAds.length,
      totalViews: activeAds.reduce((acc, a) => acc + (a.views || 0), 0),
      categoriesCount: this.categories.length
    };
  }

  public registerUser(userId: number, username?: string, firstName?: string, referrerId?: number): {
    isNew: boolean;
    referrerAwarded: boolean;
    referrer?: UserProfile;
  } {
    const key = String(userId);
    if (this.users[key]) {
      if (username) this.users[key].username = username;
      if (firstName) this.users[key].firstName = firstName;
      return { isNew: false, referrerAwarded: false };
    }

    const newUser: UserProfile = {
      userId,
      username,
      firstName,
      joinedAt: new Date().toISOString(),
      referredBy: (referrerId && referrerId !== userId) ? referrerId : undefined,
      referrals: [],
      adsPublishedCount: 0,
      referralsUsedForAds: 0
    };

    let referrerAwarded = false;
    let referrerObj: UserProfile | undefined = undefined;

    if (referrerId && referrerId !== userId) {
      const refKey = String(referrerId);
      if (this.users[refKey]) {
        if (!this.users[refKey].referrals) this.users[refKey].referrals = [];
        if (!this.users[refKey].referrals.includes(userId)) {
          this.users[refKey].referrals.push(userId);
          referrerAwarded = true;
          referrerObj = this.users[refKey];
        }
      }
    }

    this.users[key] = newUser;
    this.saveUsers();

    return { isNew: true, referrerAwarded, referrer: referrerObj };
  }

  public recordAdPublished(userId: number) {
    const user = this.getUser(userId);
    user.adsPublishedCount = (user.adsPublishedCount || 0) + 1;
    this.saveUsers();
  }

  public useReferralsForAd(userId: number, count: number) {
    const user = this.getUser(userId);
    user.referralsUsedForAds = (user.referralsUsedForAds || 0) + count;
    this.saveUsers();
  }

  public getAvailableReferrals(userId: number): number {
    const user = this.getUser(userId);
    return Math.max(0, (user.referrals?.length || 0) - (user.referralsUsedForAds || 0));
  }

  public getUserAdsCount(userId: number): number {
    const user = this.getUser(userId);
    const inDbCount = this.ads.filter(a => 
      a.status === 'active' && 
      (a.creatorUserId === userId || String(a.creatorUserId) === String(userId))
    ).length;
    return Math.max(user.adsPublishedCount || 0, inDbCount);
  }

  private load() {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        this.ads = JSON.parse(raw);
        if (!Array.isArray(this.ads)) {
          this.ads = [];
          this.save();
        } else {
          let migrated = false;
          for (const ad of this.ads) {
            if (ad.telegramPhotoIds && ad.telegramPhotoIds.length > 0 && Array.isArray(ad.images)) {
              for (let i = 0; i < ad.images.length; i++) {
                if (typeof ad.images[i] === 'string' && ad.images[i].startsWith('/uploads/') && ad.telegramPhotoIds[i]) {
                  ad.images[i] = `/api/tg-photo/${ad.telegramPhotoIds[i]}`;
                  migrated = true;
                }
              }
            }
          }
          if (migrated) this.save();
        }
      } else {
        this.ads = [];
        this.save();
      }
    } catch (err) {
      console.error('Failed to load database, starting empty:', err);
      this.ads = [];
    }
  }

  public save() {
    try {
      fs.writeFileSync(DB_FILE, JSON.stringify(this.ads, null, 2), 'utf-8');
    } catch (err) {
      console.error('Failed to save database:', err);
    }
  }

  private loadSettings() {
    try {
      if (fs.existsSync(SETTINGS_FILE)) {
        this.settings = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8'));
      } else {
        this.settings = DEFAULT_SETTINGS;
        this.saveSettings();
      }
    } catch (err) {
      this.settings = DEFAULT_SETTINGS;
    }
  }

  public saveSettings() {
    try {
      fs.writeFileSync(SETTINGS_FILE, JSON.stringify(this.settings, null, 2), 'utf-8');
    } catch (err) {
      console.error('Failed to save settings:', err);
    }
  }

  private loadJoinRequests() {
    try {
      if (fs.existsSync(JOIN_REQUESTS_FILE)) {
        this.joinRequests = JSON.parse(fs.readFileSync(JOIN_REQUESTS_FILE, 'utf-8'));
      }
    } catch (err) {
      this.joinRequests = {};
    }
  }

  public saveJoinRequests() {
    try {
      fs.writeFileSync(JOIN_REQUESTS_FILE, JSON.stringify(this.joinRequests, null, 2), 'utf-8');
    } catch (err) {
      console.error('Failed to save join requests:', err);
    }
  }

  // Join request handlers (for zayavkali kanallar)
  public addJoinRequest(userId: number | string, chatId: number | string) {
    const uKey = String(userId);
    const cKey = String(chatId);
    if (!this.joinRequests[uKey]) {
      this.joinRequests[uKey] = [];
    }
    if (!this.joinRequests[uKey].includes(cKey)) {
      this.joinRequests[uKey].push(cKey);
      this.saveJoinRequests();
    }
  }

  public hasJoinRequest(userId: number | string, chatId: number | string): boolean {
    const uKey = String(userId);
    const cKey = String(chatId);
    return !!(this.joinRequests[uKey] && this.joinRequests[uKey].includes(cKey));
  }

  // Settings
  public getSettings(): BotSettings {
    return this.settings;
  }

  public getRequiredReferrals(): number {
    if (typeof this.settings.requiredReferrals === 'number') {
      return Math.max(0, this.settings.requiredReferrals);
    }
    const price = this.settings.adPrice || 0;
    const reward = this.settings.referralReward || 2000;
    return price > 0 ? Math.max(1, Math.ceil(price / reward)) : 0;
  }

  public isChannelRequired(): boolean {
    return this.settings.channelEnabled !== false && (this.settings.requiredChannels?.length || 0) > 0;
  }

  public updateSettings(partial: Partial<BotSettings>): BotSettings {
    this.settings = { ...this.settings, ...partial };

    // Sync legacy monetizationMode field for compatibility
    const hasPrice = (this.settings.adPrice || 0) > 0;
    const hasRefs = this.getRequiredReferrals() > 0;
    const hasChannel = this.isChannelRequired();
    if (hasPrice && !hasRefs) {
      this.settings.monetizationMode = 'paid';
    } else if (hasPrice || hasRefs) {
      this.settings.monetizationMode = 'smart_monetization';
    } else if (hasChannel) {
      this.settings.monetizationMode = 'channel_subscription';
    } else {
      this.settings.monetizationMode = 'free';
    }

    this.saveSettings();
    return this.settings;
  }

  public addRequiredChannel(channel: RequiredChannel) {
    this.settings.requiredChannels.push(channel);
    this.saveSettings();
  }

  public removeRequiredChannel(channelId: string) {
    this.settings.requiredChannels = this.settings.requiredChannels.filter(c => c.id !== channelId);
    this.saveSettings();
  }

  public getAllAds(filters?: {
    categoryId?: string;
    search?: string;
    region?: string;
    minPrice?: number;
    maxPrice?: number;
    sort?: 'newest' | 'price_asc' | 'price_desc' | 'popular';
  }): Ad[] {
    // Only return active ads to website and API (filter out sold, pending, and deleted)
    let result = this.ads.filter(ad => ad.status === 'active' || (!ad.status && ad.status !== 'sold' && ad.status !== 'pending'));

    if (filters?.categoryId && filters.categoryId !== 'all') {
      result = result.filter(ad => ad.categoryId === filters.categoryId);
    }

    if (filters?.region && filters.region !== 'all') {
      result = result.filter(ad => ad.region.toLowerCase().includes(filters.region!.toLowerCase()));
    }

    if (filters?.search && filters.search.trim()) {
      const q = filters.search.toLowerCase().trim();
      result = result.filter(ad =>
        ad.title.toLowerCase().includes(q) ||
        ad.description.toLowerCase().includes(q) ||
        Object.values(ad.attributes).some(v => String(v).toLowerCase().includes(q))
      );
    }

    if (filters?.minPrice !== undefined && !isNaN(filters.minPrice)) {
      result = result.filter(ad => ad.price >= filters.minPrice!);
    }

    if (filters?.maxPrice !== undefined && !isNaN(filters.maxPrice)) {
      result = result.filter(ad => ad.price <= filters.maxPrice!);
    }

    // Sort
    const sort = filters?.sort || 'newest';
    if (sort === 'newest') {
      result.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } else if (sort === 'price_asc') {
      result.sort((a, b) => a.price - b.price);
    } else if (sort === 'price_desc') {
      result.sort((a, b) => b.price - a.price);
    } else if (sort === 'popular') {
      result.sort((a, b) => b.views - a.views);
    }

    return result;
  }

  public getAdById(id: string): Ad | null {
    const ad = this.ads.find(a => a.id === id);
    if (ad) {
      ad.views += 1;
      this.save();
      return ad;
    }
    return null;
  }

  public getAdByChannelPostId(postId: number): Ad | null {
    return this.ads.find(a => a.channelPostId === postId) || null;
  }

  public findAdByLinkOrId(input: string): Ad | null {
    const raw = input.trim();
    if (!raw) return null;

    // 1. Direct ID match
    let ad = this.ads.find(a => a.id === raw || a.id.toLowerCase() === raw.toLowerCase());
    if (ad) return ad;

    // 2. Web URL path (/ad/<id>) or hash (#ad-<id>)
    const urlMatch = raw.match(/(?:#ad-|\/ad\/)([a-zA-Z0-9_-]+)/);
    if (urlMatch) {
      ad = this.ads.find(a => a.id === urlMatch[1]);
      if (ad) return ad;
    }

    // 3. Bot deep link: start=tel_<id> or start=ad_<id>
    const deepMatch = raw.match(/start=(?:tel|ad)_([a-zA-Z0-9_-]+)/);
    if (deepMatch) {
      ad = this.ads.find(a => a.id === deepMatch[1]);
      if (ad) return ad;
    }

    // 4. Channel post link: t.me/sotvatop/123 or t.me/c/1234567/123
    const tgPostMatch = raw.match(/t\.me\/(?:[a-zA-Z0-9_]+|c\/\d+)\/(\d+)/);
    if (tgPostMatch) {
      const postId = parseInt(tgPostMatch[1], 10);
      ad = this.ads.find(a => a.channelPostId === postId);
      if (ad) return ad;
    }

    // 5. Partial ID match
    ad = this.ads.find(a => a.id.includes(raw));
    return ad || null;
  }

  public updateAd(id: string, updates: Partial<Ad>): Ad | null {
    const ad = this.ads.find(a => a.id === id);
    if (!ad) return null;

    if (updates.title !== undefined) ad.title = updates.title;
    if (updates.price !== undefined) ad.price = updates.price;
    if (updates.currency !== undefined) ad.currency = updates.currency;
    if (updates.isNegotiable !== undefined) ad.isNegotiable = updates.isNegotiable;
    if (updates.description !== undefined) ad.description = updates.description;
    if (updates.region !== undefined) ad.region = updates.region;
    if (updates.phone !== undefined) ad.phone = updates.phone;
    if (updates.telegram !== undefined) ad.telegram = updates.telegram;
    if (updates.attributes !== undefined) ad.attributes = { ...ad.attributes, ...updates.attributes };
    if (updates.images && updates.images.length > 0) ad.images = updates.images;
    if (updates.telegramPhotoIds && updates.telegramPhotoIds.length > 0) ad.telegramPhotoIds = updates.telegramPhotoIds;

    ad.updatedAt = new Date().toISOString();
    this.save();
    return ad;
  }

  public createAd(input: CreateAdInput): Ad {
    // If no images provided, assign default category banner!
    let finalImages = input.images || [];
    if (finalImages.length === 0) {
      const cat = this.getCategoryById(input.categoryId) || CATEGORIES.find(c => c.id === input.categoryId);
      const banner = cat?.defaultBanner || 'https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?w=1000&q=80';
      finalImages = [banner];
    }

    if (!input.phone || !input.phone.trim()) {
      throw new Error("Telefon raqami kiritilishi majburiy!");
    }
    if (!input.telegram || !input.telegram.trim()) {
      throw new Error("Telegram foydalanuvchi nomi yoki lichkasi kiritilishi majburiy!");
    }

    const now = new Date().toISOString();
    const newAd: Ad = {
      ...input,
      images: finalImages,
      id: `ad-${Date.now()}-${uuidv4().substring(0, 8)}`,
      views: 0,
      status: 'active',
      createdAt: now,
      updatedAt: now
    };

    this.ads.unshift(newAd);
    this.save();
    return newAd;
  }

  public getUserAds(userId: number, username?: string): Ad[] {
    const cleanUser = username ? username.replace('@', '').toLowerCase() : '';
    return this.ads.filter(a => {
      const isCreator = a.creatorUserId && a.creatorUserId === userId;
      const isTgMatch = cleanUser && a.telegram && a.telegram.replace('@', '').toLowerCase() === cleanUser;
      return (isCreator || isTgMatch) && a.status === 'active';
    });
  }

  public getUserPendingAds(userId: number, username?: string): Ad[] {
    const cleanUser = username ? username.replace('@', '').toLowerCase() : '';
    return this.ads.filter(a => {
      const isCreator = a.creatorUserId && a.creatorUserId === userId;
      const isTgMatch = cleanUser && a.telegram && a.telegram.replace('@', '').toLowerCase() === cleanUser;
      return (isCreator || isTgMatch) && a.status === 'pending';
    });
  }

  public activatePendingAd(adId: string): Ad | null {
    const ad = this.ads.find(a => a.id === adId);
    if (ad && ad.status === 'pending') {
      ad.status = 'active';
      ad.updatedAt = new Date().toISOString();
      this.save();
      return ad;
    }
    return null;
  }

  public deleteAdPermanently(adId: string): boolean {
    const idx = this.ads.findIndex(a => a.id === adId);
    if (idx !== -1) {
      this.ads.splice(idx, 1);
      this.save();
      return true;
    }
    return false;
  }

  public deleteUserAd(adId: string): boolean {
    const ad = this.ads.find(a => a.id === adId);
    if (ad) {
      ad.status = 'sold';
      this.save();
      return true;
    }
    return false;
  }

  public updateChannelPostId(adId: string, channelPostId: number) {
    const ad = this.ads.find(a => a.id === adId);
    if (ad) {
      ad.channelPostId = channelPostId;
      this.save();
    }
  }

  public getStats() {
    const activeAds = this.ads.filter(a => a.status === 'active' || !a.status);
    const botStats = this.getBotUserStats();
    return {
      totalAds: activeAds.length,
      categoriesCount: this.categories.length,
      totalViews: activeAds.reduce((acc, a) => acc + (a.views || 0), 0),
      totalUsers: botStats.totalUsers,
      activeUsers: botStats.reachableUsers
    };
  }
}

export const db = new Database();
