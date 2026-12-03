import { Bot, InlineKeyboard } from 'grammy';
import { Ad } from '../shared/types';
import { CATEGORIES } from '../shared/categories';
import { stripProhibitedLinks } from '../shared/linkFilter';
import { db } from './db';

export class ChannelPublisher {
  private bot: Bot | null = null;
  private channelUsernameOrId: string = '';

  constructor(bot: Bot | null, channelId?: string) {
    this.bot = bot;
    this.channelUsernameOrId = channelId || process.env.TELEGRAM_CHANNEL_ID || '';
  }

  public setBot(bot: Bot) {
    this.bot = bot;
  }

  public setChannel(channelId: string) {
    this.channelUsernameOrId = channelId;
  }

  /**
   * Format ad text for Telegram channel post
   * Only product-specific hashtags (NO #SOTILADI)
   */
  public formatAdCaption(ad: Ad, miniAppUrl?: string): string {
    const currencySign = ad.currency === 'USD' ? '$' : "so'm";
    const formattedPrice = Number(ad.price).toLocaleString('uz-UZ');
    const negotiable = ad.isNegotiable ? " (Kelishiladi)" : "";
    const hashtags = buildProductHashtags(ad);

    const cleanTitle = stripProhibitedLinks(ad.title) || ad.title;
    const cleanDesc = ad.description ? stripProhibitedLinks(ad.description) : '';

    let lines = [
      `🛍 <b>${hashtags}</b>`,
      ``,
      `✨ <b>${escapeHtml(cleanTitle)}</b>`,
      ``,
      `💰 <b>Narxi:</b> ${formattedPrice} ${currencySign}${negotiable}`,
      `📍 <b>Hudud:</b> ${escapeHtml(ad.region)}`,
      ``,
      `📋 <b>ASOSIY XUSUSIYATLAR:</b>`
    ];

    if (ad.attributes) {
      for (const [key, value] of Object.entries(ad.attributes)) {
        if (value) {
          const cleanVal = stripProhibitedLinks(String(value));
          if (cleanVal) {
            lines.push(`• <b>${escapeHtml(formatKeyLabel(key, ad.categoryId))}:</b> ${escapeHtml(cleanVal)}`);
          }
        }
      }
    }

    if (cleanDesc && cleanDesc.trim()) {
      lines.push(``);
      lines.push(`📝 <b>Tavsif:</b>\n${escapeHtml(cleanDesc)}`);
    }

    lines.push(``);
    lines.push(`📞 <b>Bogʻlanish (Tel):</b> <code>${escapeHtml(ad.phone)}</code>`);
    lines.push(`✈️ <b>Telegram:</b> @${escapeHtml(ad.telegram.replace('@', ''))}`);
    lines.push(``);
    lines.push(`🔹 <i>«Sot va Top» — Oʻzbekistondagi eng qulay savdo platformasi!</i>`);

    return lines.join('\n');
  }

  private buildPostKeyboard(ad: Ad, miniAppUrl?: string): InlineKeyboard {
    const botUsername = 'sotvatopbot';
    const tgUrl = buildTelegramUrl(ad.telegram);
    const keyboard = new InlineKeyboard();
    if (tgUrl) {
      keyboard.url(`💬 Telegram Lichka`, tgUrl);
    }
    keyboard.url(`📞 Telefon kontakt`, `https://t.me/${botUsername}?start=tel_${ad.id}`);

    if (miniAppUrl && miniAppUrl.startsWith('https://')) {
      const cleanUrl = miniAppUrl.replace(/\/+$/, '');
      const targetUrl = (cleanUrl.includes('/ad/') || cleanUrl.includes('#ad-'))
        ? cleanUrl
        : `${cleanUrl}/ad/${ad.id}`;
      keyboard.row().url(`🛍 Mini Appda koʻrish`, targetUrl);
    }
    return keyboard;
  }

  /**
   * Publish an announcement to the designated Telegram Channel.
   * Sends ONE single primary photo with caption & inline contact buttons directly attached.
   */
  public async publishToChannel(ad: Ad, miniAppUrl?: string): Promise<number | undefined> {
    const targetChannel = this.channelUsernameOrId || process.env.TELEGRAM_CHANNEL_ID;
    if (!this.bot || !targetChannel) {
      console.log(`[ChannelPublisher] Kanal sozlanmagan yoki bot mavjud emas. E'lon simulyatsiya qilindi.`);
      return undefined;
    }

    const caption = this.formatAdCaption(ad, miniAppUrl);
    const keyboard = this.buildPostKeyboard(ad, miniAppUrl);

    // Determine photo sources
    const tgPhotoIds = ad.telegramPhotoIds || [];
    const webImages = ad.images || [];

    // Fallback banner if absolutely no image
    const cat = db.getCategoryById(ad.categoryId) || CATEGORIES.find(c => c.id === ad.categoryId);
    const defaultBanner = cat?.defaultBanner || 'https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?w=1000&q=80';

    // 1. If we have native Telegram photo ID (fastest, most reliable)
    if (tgPhotoIds.length > 0) {
      try {
        const photoMsg = await this.bot.api.sendPhoto(targetChannel, tgPhotoIds[0], {
          caption: caption,
          parse_mode: 'HTML',
          reply_markup: keyboard
        });
        return photoMsg.message_id;
      } catch (err: any) {
        console.warn(`[ChannelPublisher] sendPhoto with tgPhotoId failed, trying web image:`, err?.message || err);
      }
    }

    // 2. If we have web image URLs
    let targetImageUrl = webImages.length > 0 ? webImages[0] : defaultBanner;
    if (targetImageUrl.startsWith('/')) {
      const origin = (miniAppUrl && miniAppUrl.startsWith('https://'))
        ? new URL(miniAppUrl).origin
        : 'https://www.sotvatop.uz';
      targetImageUrl = `${origin}${targetImageUrl}`;
    }
    try {
      const photoMsg = await this.bot.api.sendPhoto(targetChannel, targetImageUrl, {
        caption: caption,
        parse_mode: 'HTML',
        reply_markup: keyboard
      });
      return photoMsg.message_id;
    } catch (err: any) {
      console.warn(`[ChannelPublisher] sendPhoto with web URL failed, trying fallback banner:`, err?.message || err);
      
      try {
        const fallbackMsg = await this.bot.api.sendPhoto(targetChannel, defaultBanner, {
          caption: caption,
          parse_mode: 'HTML',
          reply_markup: keyboard
        });
        return fallbackMsg.message_id;
      } catch (fErr: any) {
        console.error(`[ChannelPublisher] All photo methods failed, falling back to text:`, fErr);
        const textMsg = await this.bot.api.sendMessage(targetChannel, caption, {
          parse_mode: 'HTML',
          reply_markup: keyboard
        });
        return textMsg.message_id;
      }
    }
  }

  /**
   * Update existing channel post when ad is edited
   */
  public async updateChannelPost(ad: Ad, miniAppUrl?: string): Promise<boolean> {
    const targetChannel = this.channelUsernameOrId || process.env.TELEGRAM_CHANNEL_ID;
    if (!this.bot || !targetChannel || !ad.channelPostId) {
      return false;
    }

    try {
      const caption = this.formatAdCaption(ad, miniAppUrl);
      const keyboard = this.buildPostKeyboard(ad, miniAppUrl);

      await this.bot.api.editMessageCaption(targetChannel, ad.channelPostId, {
        caption,
        parse_mode: 'HTML',
        reply_markup: keyboard
      });
      return true;
    } catch (err: any) {
      console.warn(`[ChannelPublisher] updateChannelPost xatolik:`, err.message);
      return false;
    }
  }

  /**
   * Mark channel post as sold when ad is marked sold or deleted
   */
  public async markChannelPostAsSold(ad: Ad): Promise<boolean> {
    const targetChannel = this.channelUsernameOrId || process.env.TELEGRAM_CHANNEL_ID;
    if (!this.bot || !targetChannel || !ad.channelPostId) {
      return false;
    }

    try {
      const soldCaption = `❌ <b>SOTILDI / ARXIVLANGAN</b>\n\n` +
        `<s>${escapeHtml(ad.title)}</s>\n\n` +
        `<i>Ushbu mahsulot sotilgani sababli eʼlon faol emas.</i>`;

      await this.bot.api.editMessageCaption(targetChannel, ad.channelPostId, {
        caption: soldCaption,
        parse_mode: 'HTML',
        reply_markup: new InlineKeyboard()
      });
      return true;
    } catch (err: any) {
      console.warn(`[ChannelPublisher] markChannelPostAsSold xatolik:`, err.message);
      return false;
    }
  }

  /**
   * Completely delete post from Telegram channel
   */
  public async deleteChannelPost(postId: number): Promise<boolean> {
    const targetChannel = this.channelUsernameOrId || process.env.TELEGRAM_CHANNEL_ID;
    if (!this.bot || !targetChannel || !postId) {
      return false;
    }

    try {
      await this.bot.api.deleteMessage(targetChannel, postId);
      return true;
    } catch (err: any) {
      console.warn(`[ChannelPublisher] deleteChannelPost xatolik:`, err.message);
      return false;
    }
  }
}

function buildProductHashtags(ad: Ad): string {
  const tags: string[] = [];
  const clean = (s: string) => s.replace(/[^a-zA-Z0-9а-яА-ЯoʻgʻOʻGʻ]/g, '').trim();

  // Category tags
  const categoryTagMap: Record<string, string[]> = {
    phones: ['Telefonlar', 'Gadjetlar'],
    cars: ['Avtomobillar'],
    computers: ['Kompyuterlar', 'Noutbuk'],
    appliances: ['MaishiyTexnika'],
    furniture: ['Mebellar'],
    realestate: ['KochmasMulk'],
    jobs: ['Ish', 'Vakansiya'],
    services: ['Xizmatlar'],
    beauty: ['Kosmetika', 'Gozallik'],
    women: ['AyollarKiyimi', 'Moda'],
    men: ['ErkaklarKiyimi', 'Moda']
  };

  const catTags = categoryTagMap[ad.categoryId] || ['Bozor'];
  catTags.forEach(t => tags.push(`#${t}`));

  // Brand tag (if exists and meaningful)
  if (ad.attributes?.brand && typeof ad.attributes.brand === 'string') {
    const b = clean(ad.attributes.brand.split('/')[0]);
    if (b && b !== 'Boshqa') tags.push(`#${b}`);
  }

  // Model tag (if exists and short)
  if (ad.attributes?.model && typeof ad.attributes.model === 'string') {
    const m = clean(ad.attributes.model);
    if (m && m.length <= 15) tags.push(`#${m}`);
  }

  // Region tag
  if (ad.region) {
    const r = clean(ad.region.split(' ')[0]);
    if (r) tags.push(`#${r}`);
  }

  return tags.join(' ');
}

function escapeHtml(text: string): string {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildTelegramUrl(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^https?:\/\/t\.me\/[a-zA-Z0-9_+]{3,}$/.test(trimmed)) {
    return trimmed;
  }
  const clean = trimmed.replace(/^@/, '').replace(/\s+/g, '');
  if (/^[a-zA-Z0-9_]{3,32}$/.test(clean)) {
    return `https://t.me/${clean}`;
  }
  const phoneDigits = clean.replace(/[^\d+]/g, '');
  if (/^\+?\d{9,15}$/.test(phoneDigits)) {
    return `https://t.me/${phoneDigits.startsWith('+') ? phoneDigits : '+' + phoneDigits}`;
  }
  return null;
}

export function formatKeyLabel(key: string, categoryId?: string): string {
  if (categoryId) {
    const cat = db.getCategoryById(categoryId);
    const field = cat?.fields?.find(f => f.id === key);
    if (field?.label) return field.label;
  }
  const map: Record<string, string> = {
    brand: 'Marka',
    model: 'Model',
    batteryHealth: 'Batareya (Yomkost)',
    storage: 'Xotira',
    condition: 'Holati',
    boxDocs: 'Karobka-hujjat',
    year: 'Yili',
    mileage: 'Probeg',
    fuel: 'Yoqilgʻi',
    transmission: 'Uzatmalar qutisi',
    paintCondition: 'Kraska holati',
    applianceType: 'Texnika turi',
    warranty: 'Kafolat',
    furnitureType: 'Jihoz turi',
    material: 'Material',
    dimensions: 'Oʻlchami',
    deviceType: 'Qurilma turi',
    processor: 'Protsessor',
    ram: 'RAM',
    graphics: 'Videokarta',
    jobType: 'Eʼlon turi',
    profession: 'Kasb',
    salary: 'Maosh',
    workSchedule: 'Tartib',
    requirements: 'Talablar',
    dealType: 'Bitim',
    propertyType: 'Mulk turi',
    rooms: 'Xonalar',
    area: 'Maydon',
    floor: 'Qavat',
    renovation: 'Remont',
    productType: 'Mahsulot turi',
    origin: 'Sifati / Ishlab chiqarish',
    clothingType: 'Kiyim turi',
    size: 'Oʻlchami',
    season: 'Mavsum'
  };
  return map[key] || key;
}
