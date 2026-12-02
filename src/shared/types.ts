export type Currency = 'USD' | 'UZS';

export interface FieldDefinition {
  id: string;
  label: string;
  type: 'text' | 'number' | 'select';
  options?: string[];
  allowCustom?: boolean;
  required: boolean;
  placeholder?: string;
  unit?: string;
  helpText?: string;
}

export interface Category {
  id: string;
  name: string;
  icon: string;
  description: string;
  defaultBanner: string; // Used when user doesn't upload a photo (e.g. Hodim kerak, Avto...)
  fields: FieldDefinition[];
}

export interface Ad {
  id: string;
  title: string;
  categoryId: string;
  categoryName: string;
  price: number;
  currency: Currency;
  isNegotiable: boolean;
  description: string;
  attributes: Record<string, string | number>;
  images: string[]; // Web / Mini App photo URLs
  telegramPhotoIds?: string[]; // Telegram file_id array for instant channel posting
  phone: string;
  telegram: string;
  region: string;
  views: number;
  status: 'active' | 'sold' | 'pending';
  source: 'bot' | 'web';
  channelPostId?: number;
  creatorUserId?: number;
  createdAt: string;
  updatedAt: string;
}

export type CreateAdInput = Omit<Ad, 'id' | 'views' | 'status' | 'createdAt' | 'updatedAt' | 'channelPostId'> & {
  telegramPhotoIds?: string[];
};

export interface RequiredChannel {
  id: string; // e.g. "@sotvatop" or "-1001234567890"
  title: string;
  inviteLink: string; // e.g. "https://t.me/sotvatop" or private join request link
  isJoinRequest: boolean; // zayavkali kanalmi yoki oddiy kanal
}

export interface BotSettings {
  monetizationMode: 'free' | 'channel_subscription' | 'paid' | 'smart_monetization';
  channelEnabled?: boolean; // Majburiy kanalga a'zo bo'lish rejimi yoniq/o'chiq
  adPrice: number; // e.g. 50 000 UZS (0 = bepul / o'chiq)
  requiredReferrals?: number; // e.g. 5 ta odam taklif qilish (0 = o'chiq)
  referralReward: number; // legacy compatibility
  cardNumber?: string; // e.g. "8600 1234 5678 9012"
  cardHolderName?: string; // e.g. "Alijon Valiyev"
  paymentDetails: string; // e.g. "8600 0000 0000 0000 (Click / Payme)"
  requiredChannels: RequiredChannel[];
  adminIds: number[];
  _v2FakeAdsCleared?: boolean;
  _v2WomenCategoriesAdded?: boolean;
  _v3MenCategoryAdded?: boolean;
  _v4ModesSettings?: boolean;
}

export interface UserProfile {
  userId: number;
  username?: string;
  firstName?: string;
  joinedAt: string;
  lastActiveAt?: string;
  isBlocked?: boolean;
  referredBy?: number;
  referrals: number[];
  adsPublishedCount: number;
  referralsUsedForAds: number;
}
