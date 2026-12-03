import { Bot, Keyboard, InlineKeyboard, Context, session, SessionFlavor } from 'grammy';
import { CATEGORIES, UZBEK_REGIONS } from '../shared/categories';
import { db } from './db';
import { ChannelPublisher, formatKeyLabel, buildTelegramUrl } from './channelPublisher';
import { Ad, RequiredChannel } from '../shared/types';
import { containsProhibitedLinks, isProhibitedTelegramHandle, PROHIBITED_LINK_ERROR_UZ } from '../shared/linkFilter';

interface SearchQueryState {
  categoryId?: string;
  filterFieldId?: string;
  brand?: string;
  region?: string;
  sort?: 'newest' | 'price_asc' | 'price_desc';
  maxPrice?: number;
  keyword?: string;
}

const pendingAdminCustomRejections = new Map<number, { adId: string; targetUserId: number }>();

interface SessionData {
  step: string;
  categoryId?: string;
  currentFieldIndex?: number;
  attributes: Record<string, string | number>;
  title?: string;
  price?: number;
  currency?: 'USD' | 'UZS';
  isNegotiable?: boolean;
  description?: string;
  region?: string;
  images: string[];
  telegramPhotoIds: string[];
  phone?: string;
  telegram?: string;
  adminAction?: string;
  tempCardNumber?: string;
  tempCardHolder?: string;
  tempFieldLabel?: string;
  searchQuery?: SearchQueryState;
  paymentAdId?: string;
  editAdId?: string;
  editDraft?: Partial<Ad>;
  broadcastDraft?: { fromChatId: number; messageId: number };
}

const ADMIN_PAYMENT_CHANNEL_ID = process.env.TELEGRAM_PAYMENT_CHANNEL_ID || '-1004305708892';
const MAX_AD_PHOTOS = 7;

export type MyContext = Context & SessionFlavor<SessionData>;

export function initBot(token: string, channelPublisher: ChannelPublisher, webAppUrl?: string): Bot<MyContext> {
  const bot = new Bot<MyContext>(token);

  // Global error handler
  bot.catch((err) => {
    console.error(`[Telegram Bot Error]`, err.error || err);
  });

  // Serialize updates per user so concurrent Telegram media groups (albums) cannot race session photo counts
  const userUpdateQueues = new Map<number, Promise<void>>();
  const warnedPhotoLimitGroups = new Set<string>();
  function shouldSendPhotoLimitWarning(userId: number | undefined, mediaGroupId: string | undefined, scope: string): boolean {
    if (!mediaGroupId) return true;
    const key = `${userId || 0}:${scope}:${mediaGroupId}`;
    if (warnedPhotoLimitGroups.has(key)) return false;
    if (warnedPhotoLimitGroups.size > 500) warnedPhotoLimitGroups.clear();
    warnedPhotoLimitGroups.add(key);
    return true;
  }

  bot.use(async (ctx, next) => {
    const uid = ctx.from?.id;
    if (!uid) return next();
    const prev = userUpdateQueues.get(uid) || Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>(resolve => {
      release = resolve;
    });
    const queued = prev.then(() => gate);
    userUpdateQueues.set(uid, queued);
    try {
      await prev;
      await next();
      if (ctx.from && !ctx.from.is_bot) {
        db.touchUser(ctx.from.id, ctx.from.username, ctx.from.first_name);
      }
    } finally {
      release();
      if (userUpdateQueues.get(uid) === queued) {
        userUpdateQueues.delete(uid);
      }
    }
  });

  // Track join requests (Zayavkali kanallar uchun)
  bot.on('chat_join_request', async (ctx) => {
    try {
      const user = ctx.chatJoinRequest.from;
      const chat = ctx.chatJoinRequest.chat;
      db.addJoinRequest(user.id, chat.id);
      console.log(`[JoinRequest] Foydalanuvchi ${user.id} (${user.first_name}) kanalga zayavka tashladi: ${chat.id}`);
    } catch (e) {
      console.error("Join request handling error:", e);
    }
  });

  bot.use(session({
    initial: (): SessionData => ({
      step: 'idle',
      attributes: {},
      images: [],
      telegramPhotoIds: [],
      searchQuery: {}
    })
  }));

  // Configure Telegram Bot Commands: only /start (removed unwanted /sotish, /elonlar, /qoidalar)
  bot.api.setMyCommands([
    { command: 'start', description: 'Botni ishga tushirish va bosh menyu' }
  ]).catch((e) => console.log("[Bot] setMyCommands:", e.message));

  // Reset Telegram Menu Button to default (Mini App olib tashlandi, standart menyu tiklandi)
  bot.api.setChatMenuButton({
    menu_button: { type: 'default' }
  }).catch((e) => console.log("[Bot] setChatMenuButton:", e.message));

  function getPublicBaseUrl(url?: string): string {
    const candidate = (url && url.startsWith('https://'))
      ? url
      : (webAppUrl && webAppUrl.startsWith('https://'))
        ? webAppUrl
        : 'https://www.sotvatop.uz';
    return candidate.replace(/\/$/, '');
  }

  function isAdminUser(userId?: number): boolean {
    if (!userId) return false;
    const settings = db.getSettings();
    return !!(settings.adminIds && (settings.adminIds.includes(userId) || settings.adminIds.map(String).includes(String(userId))));
  }

  async function requireAdmin(ctx: MyContext): Promise<boolean> {
    if (isAdminUser(ctx.from?.id)) return true;
    if (ctx.callbackQuery) {
      await ctx.answerCallbackQuery({ text: "❌ Faqat admin uchun ruxsat berilgan!", show_alert: true });
    } else {
      await ctx.reply("❌ Kechirasiz, siz admin emassiz.");
    }
    return false;
  }

  async function rejectIfProhibitedLink(ctx: MyContext, text: string): Promise<boolean> {
    const entities = ctx.message?.entities as Array<{ type?: string; url?: string }> | undefined;
    if (containsProhibitedLinks(text, entities)) {
      await ctx.reply(
        `🚫 <b>${PROHIBITED_LINK_ERROR_UZ}</b>\n\n` +
        `<i>Iltimos, havola (https://, t.me/...), sayt manzili va @kanal/@bot nomlarini qoʻshmasdan qaytadan yozib yuboring:</i>`,
        { parse_mode: 'HTML' }
      );
      return true;
    }
    return false;
  }

  function resetSessionFlow(ctx: MyContext) {
    ctx.session.step = 'idle';
    ctx.session.adminAction = undefined;
    ctx.session.tempCardNumber = undefined;
    ctx.session.tempCardHolder = undefined;
    ctx.session.tempFieldLabel = undefined;
    ctx.session.paymentAdId = undefined;
    ctx.session.editAdId = undefined;
    ctx.session.editDraft = undefined;
    ctx.session.broadcastDraft = undefined;
    ctx.session.attributes = {};
    ctx.session.images = [];
    ctx.session.telegramPhotoIds = [];
  }

  // Helper: Build main inline menu keyboard (always shown above/inside chat messages, no bottom reply keyboard)
  function getMainInlineKeyboard(url?: string): InlineKeyboard {
    const appUrl = getPublicBaseUrl(url);
    return new InlineKeyboard()
      .webApp('🛍 Bozor / Mini Appni ochish', appUrl)
      .row()
      .text('➕ Eʼlon berish (Sotish)', 'start_sell')
      .row()
      .text('🔎 Qidirish va Topish', 'start_search')
      .text('📋 Eʼlonlarim', 'my_ads_menu');
  }

  // Helper: Check user subscription to required channels
  async function checkUserSubscriptions(userId: number, ctx: MyContext): Promise<{ passed: boolean; unjoined: RequiredChannel[] }> {
    const settings = db.getSettings();
    if (settings.channelEnabled === false || !settings.requiredChannels || settings.requiredChannels.length === 0) {
      return { passed: true, unjoined: [] };
    }

    if (settings.adminIds && (settings.adminIds.includes(userId) || settings.adminIds.map(String).includes(String(userId)))) {
      return { passed: true, unjoined: [] };
    }

    const unjoined: RequiredChannel[] = [];

    for (const chan of settings.requiredChannels) {
      let isSubscribed = false;

      // 1. Join request check
      if (chan.isJoinRequest && db.hasJoinRequest(userId, chan.id)) {
        isSubscribed = true;
      }

      // 2. Chat member check
      if (!isSubscribed) {
        try {
          const member = await ctx.api.getChatMember(chan.id, userId);
          if (['creator', 'administrator', 'member', 'restricted'].includes(member.status)) {
            isSubscribed = true;
          }
        } catch (e: any) {
          if (chan.isJoinRequest && db.hasJoinRequest(userId, chan.id)) {
            isSubscribed = true;
          } else {
            console.warn(`[SubCheck] getChatMember xatolik (${chan.id}):`, e.message);
          }
        }
      }

      if (!isSubscribed) {
        unjoined.push(chan);
      }
    }

    return {
      passed: unjoined.length === 0,
      unjoined
    };
  }

  // Helper: Show rich welcome message (removes any old bottom reply keyboard and shows top inline menu)
  async function showWelcomeMessage(ctx: MyContext, webAppUrl?: string) {
    const userName = ctx.from?.first_name || 'Foydalanuvchi';
    const welcomeText = `Assalomu alaykum, <b>${escapeHtml(userName)}</b>! 🌟\n\n` +
      `<b>«Sot va Top»</b> rasmiy savdo botiga xush kelibsiz!\n\n` +
      `Bu yerda siz har qanday tovaringizni sotishingiz, kerakli narsani qulay filtrlar bilan topishingiz hamda doʻstlaringizni taklif qilib bepul eʼlon berishingiz mumkin.\n\n` +
      `👇 <i>Quyidagi tugmalardan kerakli boʻlimni tanlang:</i>`;

    await ctx.reply(welcomeText, {
      parse_mode: 'HTML',
      reply_markup: { remove_keyboard: true }
    });

    await ctx.reply(`⚡️ <b>Asosiy menyu:</b>`, {
      parse_mode: 'HTML',
      reply_markup: getMainInlineKeyboard(webAppUrl)
    });

    // Foydalanuvchining shaxsiy chatidagi menyu tugmasini standart holatga qaytarish
    if (ctx.chat?.id) {
      ctx.api.setChatMenuButton({
        chat_id: ctx.chat.id,
        menu_button: { type: 'default' }
      }).catch((e) => console.log("[Bot] Chat menu button reset:", e.message));
    }
  }

  // Security guard for all admin_* and rej_* callbacks
  bot.use(async (ctx, next) => {
    const cbData = ctx.callbackQuery?.data;
    if (cbData && (cbData.startsWith('admin_') || cbData.startsWith('rej_'))) {
      if (!(await requireAdmin(ctx))) return;
    }
    await next();
  });

  // Capture any broadcast message (text, photo, video, forward, etc.) while admin is in broadcast input state
  bot.use(async (ctx, next) => {
    if (
      ctx.message &&
      ctx.chat &&
      ctx.session.adminAction === 'wait_broadcast_content' &&
      isAdminUser(ctx.from?.id)
    ) {
      const msgText = ctx.message.text?.trim();
      if (msgText === '/start' || msgText === '/admin') {
        await next();
        return;
      }

      ctx.session.broadcastDraft = {
        fromChatId: ctx.chat.id,
        messageId: ctx.message.message_id
      };
      ctx.session.adminAction = 'confirm_broadcast';

      const stats = db.getBotUserStats();
      try {
        await ctx.api.copyMessage(ctx.chat.id, ctx.chat.id, ctx.message.message_id);
      } catch (e: any) {
        console.warn('[Broadcast Preview]', e?.message || e);
      }

      const kb = new InlineKeyboard()
        .text(`✅ Ha, hammaga yuborish (${stats.reachableUsers} ta)`, 'admin_broadcast_send').row()
        .text('✏️ Boshqa xabar kiritish', 'admin_broadcast_prompt').row()
        .text('❌ Bekor qilish', 'admin_back');

      await ctx.reply(
        `📣 <b>XABAR TAYYOR! HAMMAGA YUBORILISINMI?</b>\n\n` +
        `• Qabul qiluvchi faol foydalanuvchilar: <b>${stats.reachableUsers} ta</b>\n` +
        `• Jami bazadagilar: <b>${stats.totalUsers} ta</b>\n\n` +
        `<i>Yuqoridagi koʻrinish barcha faol bot foydalanuvchilariga yuboriladi.</i>`,
        { parse_mode: 'HTML', reply_markup: kb }
      );
      return;
    }
    await next();
  });

  // /start command & deep-link routing
  bot.command('start', async (ctx) => {
    resetSessionFlow(ctx);
    const userId = ctx.from?.id;
    const username = ctx.from?.username;
    const firstName = ctx.from?.first_name;
    const startPayload = ctx.match?.trim();

    // 1. Referral deep link: /start ref_USERID
    let referrerId: number | undefined = undefined;
    if (startPayload && startPayload.startsWith('ref_')) {
      const rawRef = parseInt(startPayload.replace('ref_', ''), 10);
      if (!isNaN(rawRef) && rawRef !== userId) {
        referrerId = rawRef;
      }
    }

    if (userId) {
      const regResult = db.registerUser(userId, username, firstName, referrerId);
      if (regResult.isNew && regResult.referrerAwarded && regResult.referrer) {
        const refId = regResult.referrer.userId;
        const availRefs = db.getAvailableReferrals(refId);
        const refName = escapeHtml(firstName || 'Foydalanuvchi');
        const requiredRefs = db.getRequiredReferrals();
        const refProgressLine = requiredRefs > 0
          ? `✨ Eʼlon uchun mavjud: <b>${availRefs} / ${requiredRefs} ta doʻst</b> ${availRefs < requiredRefs ? `(yana ${requiredRefs - availRefs} ta qoldi)` : '(✅ Bepul eʼlon olishingiz mumkin!)'}`
          : `✨ Eʼlon uchun mavjud doʻstlar: <b>${availRefs} ta</b>`;
        try {
          await ctx.api.sendMessage(
            refId,
            `🎉 <b>Yangi doʻstingiz qoʻshildi!</b>\n\n` +
            `👤 <b>${refName}</b> sizning taklif havolangiz orqali botga kirdi.\n\n` +
            `👥 Sizning jami taklif qilgan doʻstlaringiz: <b>${regResult.referrer.referrals.length} ta</b>\n` +
            refProgressLine,
            { parse_mode: 'HTML' }
          );
        } catch (e: any) {
          console.warn(`[Referral Notification] Referrerga xabar yuborilmadi (${refId}):`, e.message);
        }
      }
    }

    // 2. Contact phone view deep link
    if (startPayload && startPayload.startsWith('tel_')) {
      const adId = startPayload.replace('tel_', '');
      const ad = db.getAdById(adId);
      if (ad) {
        const text = `📞 <b>«${escapeHtml(ad.title)}»</b> sotuvchisining telefon raqami:\n\n` +
          `📱 <code>${escapeHtml(ad.phone)}</code>\n\n` +
          `<i>Qoʻngʻiroq qilish uchun yuqoridagi raqam ustiga bosing (avtomatik nusxalanadi) yoki Telegramdan yozing.</i>`;

        const kb = new InlineKeyboard();
        const tgUrl = buildTelegramUrl(ad.telegram);
        if (tgUrl) {
          kb.url('💬 Telegramdan yozish', tgUrl);
        }

        await ctx.reply(text, {
          parse_mode: 'HTML',
          reply_markup: tgUrl ? kb : undefined
        });
        return;
      } else {
        await ctx.reply("❌ Kechirasiz, ushbu eʼlon topilmadi yoki oʻchirilgan.");
        return;
      }
    }

    // 3. Deep links
    if (startPayload === 'sotish' || startPayload === 'sell') {
      await startSellFlow(ctx);
      return;
    }
    if (startPayload === 'myads' || startPayload === 'elonlarim') {
      await handleMyAdsMenu(ctx);
      return;
    }
    if (startPayload === 'search' || startPayload === 'qidirish') {
      await startSearch(ctx);
      return;
    }
    if (startPayload === 'referral' || startPayload === 'dostlar') {
      await handleReferral(ctx);
      return;
    }

    // 4. Mandatory Channel Subscription Gate on Start
    if (userId) {
      const subCheck = await checkUserSubscriptions(userId, ctx);
      if (!subCheck.passed) {
        const kb = new InlineKeyboard();
        subCheck.unjoined.forEach((chan, i) => {
          const label = chan.isJoinRequest
            ? `🔒 ${i + 1}-Kanalga aʼzo boʻlish (Zayavka)`
            : `📢 ${i + 1}-Kanalga aʼzo boʻlish`;
          kb.url(label, chan.inviteLink).row();
        });
        kb.text('🔄 Aʼzo boʻldim, tekshirish', 'check_sub_welcome');

        await ctx.reply(
          `👋 Assalomu alaykum, <b>${escapeHtml(firstName || 'Foydalanuvchi')}</b>!\n\n` +
          `<b>«Sot va Top»</b> botidan toʻliq foydalanish va savdo qilish uchun rasmiy kanalimizga obuna boʻling (yoki zayavka yuboring):\n\n` +
          `<i>Obuna boʻlgach yoki zayavka yuborgach, pastdagi <b>«🔄 Aʼzo boʻldim, tekshirish»</b> tugmasini bosing!</i>`,
          { parse_mode: 'HTML', reply_markup: kb }
        );
        return;
      }
    }

    // 5. Default welcome
    await showWelcomeMessage(ctx, webAppUrl);
  });

  bot.callbackQuery('check_sub_welcome', async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;
    await ctx.answerCallbackQuery();

    const subCheck = await checkUserSubscriptions(userId, ctx);
    if (!subCheck.passed) {
      await ctx.reply("❌ Siz hali barcha majburiy kanallarga aʼzo boʻlmadingiz (yoki zayavka yubormadingiz). Iltimos, aʼzo boʻlib qayta tekshiring!");
      return;
    }

    await ctx.reply("✅ Obuna tasdiqlandi! Xush kelibsiz!");
    await showWelcomeMessage(ctx, webAppUrl);
  });

  // /admin handler
  bot.command('admin', async (ctx) => {
    if (!isAdminUser(ctx.from?.id)) {
      await ctx.reply("❌ Kechirasiz, siz admin emassiz.");
      return;
    }
    await showAdminMenu(ctx);
  });

  function describeActiveMode(adPrice: number, reqRefs: number, channelOn: boolean, chanCount: number): string {
    let base = '🆓 Mutlaqo bepul (cheklovsiz)';
    if (adPrice > 0 && reqRefs > 0) {
      base = `💳 Pul (${adPrice.toLocaleString('uz-UZ')} soʻm) YOKI 👥 Taklif (${reqRefs} ta odam)`;
    } else if (adPrice > 0) {
      base = `💰 Faqat pullik (${adPrice.toLocaleString('uz-UZ')} soʻm)`;
    } else if (reqRefs > 0) {
      base = `👥 Faqat odam taklif qilish (${reqRefs} ta odam)`;
    }
    if (channelOn && chanCount > 0) {
      return `${base} + 📢 Majburiy kanal (${chanCount} ta)`;
    }
    return base;
  }

  async function showAdminMenu(ctx: MyContext) {
    resetSessionFlow(ctx);
    const settings = db.getSettings();
    const adPrice = settings.adPrice || 0;
    const reqRefs = db.getRequiredReferrals();
    const channelOn = settings.channelEnabled !== false;
    const chanCount = settings.requiredChannels.length;
    const catCount = db.getCategories().length;
    const stats = db.getBotUserStats();

    let text = `👑 <b>«Sot va Top» ADMIN PANELI</b>\n\n`;
    text += `👥 <b>Bot foydalanuvchilari:</b> <b>${stats.totalUsers} ta</b> (Faol: <b>${stats.reachableUsers} ta</b> | 24s: <b>${stats.activeLast24h} ta</b>)\n`;
    text += `📦 <b>Eʼlonlar:</b> <b>${stats.totalAds} ta faol</b> (Koʻrishlar: <b>${stats.totalViews}</b>)\n\n`;
    text += `⚙️ <b>Hozirgi sozlamalar:</b>\n`;
    text += `• Rejim: <b>${describeActiveMode(adPrice, reqRefs, channelOn, chanCount)}</b>\n`;
    text += `• Majburiy kanal: <b>${channelOn ? '✅ Yoniq' : '❌ Oʻchiq'}</b> (${chanCount} ta kanal)\n`;
    text += `• Eʼlon narxi (Pul): <b>${adPrice > 0 ? adPrice.toLocaleString('uz-UZ') + ' soʻm' : 'Bepul (Oʻchiq)'}</b>\n`;
    text += `• Odam taklif qilish: <b>${reqRefs > 0 ? reqRefs + ' ta odam' : 'Oʻchiq'}</b>\n`;
    text += `• Karta: <b>${escapeHtml(settings.cardNumber || settings.paymentDetails || 'Kiritilmagan')}</b> (${escapeHtml(settings.cardHolderName || '')})\n`;
    text += `• Kategoriyalar soni: <b>${catCount} ta</b>\n`;

    const kb = new InlineKeyboard()
      .text(`📊 Statistika (${stats.totalUsers})`, 'admin_stats')
      .text(`📣 Xabar yuborish`, 'admin_broadcast_prompt').row()
      .text(`⚙️ Rejimlar`, 'admin_modes').row()
      .text(`💳 Karta sozlamalari`, 'admin_payment_settings').row()
      .text(`🗂 Kategoriyalar boshqaruvi (${catCount})`, 'admin_manage_categories').row()
      .text(`📢 Majburiy kanal (${chanCount})`, 'admin_channels_menu').row()
      .text(`🗑 Eʼlonni oʻchirish (Moderatsiya)`, 'admin_delete_ad_prompt');

    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
  }

  async function showModesMenu(ctx: MyContext) {
    ctx.session.adminAction = undefined;
    const settings = db.getSettings();
    const adPrice = settings.adPrice || 0;
    const reqRefs = db.getRequiredReferrals();
    const channelOn = settings.channelEnabled !== false;
    const chanCount = settings.requiredChannels.length;

    let text = `⚙️ <b>REJIMLAR BOSHQARUVI</b>\n\n`;
    text += `• 📢 <b>Majburiy kanal:</b> ${channelOn ? `✅ Yoniq (${chanCount} ta kanal)` : '❌ Oʻchiq'}\n`;
    text += `• 💰 <b>Pul (Pullik eʼlon):</b> ${adPrice > 0 ? `✅ Yoniq — <b>${adPrice.toLocaleString('uz-UZ')} soʻm</b>` : '❌ Oʻchiq (Bepul)'}\n`;
    text += `• 👥 <b>Taklif qilish:</b> ${reqRefs > 0 ? `✅ Yoniq — <b>${reqRefs} ta odam</b>` : '❌ Oʻchiq'}\n\n`;
    text += `📌 <b>Hozirgi tartib:</b> <b>${describeActiveMode(adPrice, reqRefs, channelOn, chanCount)}</b>\n`;
    text += `<i>Bepul limit hech kimda yoʻq — barcha eʼlonlarga amal qiladi. Hammasini oʻchirsangiz, bot oʻzi bepul ishlaydi.</i>`;

    const kb = new InlineKeyboard()
      .text(
        channelOn ? '📢 Majburiy kanal: ✅ Yoniq (Oʻchirish)' : '📢 Majburiy kanal: ❌ Oʻchiq (Yoqish)',
        'admin_mode_toggle_channel'
      ).row()
      .text(
        adPrice > 0 ? `💰 Pul: ${adPrice.toLocaleString('uz-UZ')} soʻm` : '💰 Pul: ❌ Oʻchiq (Bepul)',
        'admin_mode_price_menu'
      ).row()
      .text(
        reqRefs > 0 ? `👥 Taklif qilish: ${reqRefs} ta odam` : '👥 Taklif qilish: ❌ Oʻchiq',
        'admin_mode_ref_menu'
      ).row()
      .text('⬅️ Bosh admin panel', 'admin_back');

    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
  }

  async function showChannelsMenu(ctx: MyContext) {
    ctx.session.adminAction = undefined;
    const settings = db.getSettings();
    const channelOn = settings.channelEnabled !== false;
    let text = `📢 <b>MAJBURIY KANALLAR BOSHQARUVI</b>\n`;
    text += `Holat: <b>${channelOn ? '✅ Yoniq' : '❌ Oʻchiq'}</b>\n\n`;

    const kb = new InlineKeyboard();
    if (settings.requiredChannels.length === 0) {
      text += `<i>Hozircha majburiy kanal qoʻshilmagan.</i>`;
    } else {
      settings.requiredChannels.forEach((c, idx) => {
        text += `${idx + 1}. <b>${escapeHtml(c.title)}</b> (${c.id})\n   Turi: ${c.isJoinRequest ? '🔒 Zayavkali' : '🌐 Ochiq'}\n   Havola: ${c.inviteLink}\n\n`;
        kb.text(`❌ Oʻchirish: ${c.title.slice(0, 18)}`, `admin_del_chan_${idx}`).row();
      });
    }

    kb.text('➕ Yangi kanal qoʻshish', 'admin_add_channel').row();
    kb.text('⬅️ Bosh admin panel', 'admin_back');

    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
  }

  async function showStatsMenu(ctx: MyContext) {
    const s = db.getBotUserStats();
    const text =
      `📊 <b>«Sot va Top» STATISTIKASI</b>\n\n` +
      `👥 <b>Bot foydalanuvchilari:</b>\n` +
      `• Jami foydalanuvchilar: <b>${s.totalUsers} ta</b>\n` +
      `• Faol (xabar yetib boradigan): <b>${s.reachableUsers} ta</b>\n` +
      `• Oxirgi 24 soatda faol: <b>${s.activeLast24h} ta</b>\n` +
      `• Oxirgi 7 kunda faol: <b>${s.activeLast7d} ta</b>\n` +
      `• Bugun qoʻshilganlar: <b>${s.todayNewUsers} ta</b>\n` +
      `• Botni bloklaganlar: <b>${s.blockedUsers} ta</b>\n` +
      `• Eʼlon joylagan sotuvchilar: <b>${s.totalSellers} ta</b>\n\n` +
      `📦 <b>Eʼlonlar va koʻrishlar:</b>\n` +
      `• Faol eʼlonlar: <b>${s.totalAds} ta</b>\n` +
      `• Kutilayotgan eʼlonlar: <b>${s.pendingAds} ta</b>\n` +
      `• Sotilgan eʼlonlar: <b>${s.soldAds} ta</b>\n` +
      `• Jami koʻrishlar: <b>${s.totalViews}</b>\n` +
      `• Toifalar soni: <b>${s.categoriesCount} ta</b>\n\n` +
      `<i>Izoh: Har safar botga kirgan yoki tugma bosgan foydalanuvchi avtomatik hisobga olinadi.</i>`;

    const kb = new InlineKeyboard()
      .text('🔄 Yangilash', 'admin_stats')
      .text('📣 Xabar yuborish', 'admin_broadcast_prompt').row()
      .text('⬅️ Bosh admin panel', 'admin_back');

    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
  }

  bot.callbackQuery('admin_stats', async (ctx) => {
    await ctx.answerCallbackQuery();
    await showStatsMenu(ctx);
  });

  let isBroadcastRunning = false;

  bot.callbackQuery('admin_broadcast_prompt', async (ctx) => {
    await ctx.answerCallbackQuery();
    if (isBroadcastRunning) {
      await ctx.reply("⏳ Hozir avvalgi ommaviy xabar yuborilmoqda. Tugashini kuting.");
      return;
    }
    const stats = db.getBotUserStats();
    ctx.session.broadcastDraft = undefined;
    ctx.session.adminAction = 'wait_broadcast_content';

    const kb = new InlineKeyboard().text('⬅️ Bekor qilish', 'admin_back');
    await ctx.reply(
      `📣 <b>FOYDALANUVCHILARGA XABAR YUBORISH</b>\n\n` +
      `Hozirgi faol (xabar yetib boradigan) foydalanuvchilar: <b>${stats.reachableUsers} ta</b> (jami ${stats.totalUsers} ta)\n\n` +
      `Yubormoqchi boʻlgan xabaringizni shu yerga tashlang:\n` +
      `<i>(Matn, rasm+matn, video yoki tayyor post yuborishingiz mumkin)</i>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  bot.callbackQuery('admin_broadcast_send', async (ctx) => {
    if (isBroadcastRunning) {
      await ctx.answerCallbackQuery({ text: "⏳ Xabar yuborilmoqda...", show_alert: true });
      return;
    }
    const draft = ctx.session.broadcastDraft;
    if (!draft) {
      await ctx.answerCallbackQuery({ text: "⚠️ Yuboriladigan xabar topilmadi." });
      await showAdminMenu(ctx);
      return;
    }

    ctx.session.broadcastDraft = undefined;
    ctx.session.adminAction = undefined;
    isBroadcastRunning = true;
    await ctx.answerCallbackQuery({ text: "🚀 Xabar yuborish boshlandi!" });

    try {
      const targets = db.getAllUsers().filter(u => !u.isBlocked);
      if (targets.length === 0) {
        await ctx.reply("⚠️ Hozircha bazada xabar yuborish uchun faol foydalanuvchi topilmadi.");
        return;
      }

      await ctx.reply(
        `🚀 <b>Xabar yuborish boshlandi...</b>\nJami qabul qiluvchilar: <b>${targets.length} ta</b>`,
        { parse_mode: 'HTML' }
      );

      let sentCount = 0;
      let blockedCount = 0;
      let failedCount = 0;
      const throttleMs = token.includes('FAKE') ? 0 : 35;

      for (const user of targets) {
        try {
          await ctx.api.copyMessage(user.userId, draft.fromChatId, draft.messageId);
          sentCount++;
        } catch (err: any) {
          const msg = String(err?.description || err?.message || '').toLowerCase();
          const retryAfter = err?.parameters?.retry_after;
          if (err?.error_code === 429 && retryAfter) {
            await new Promise(resolve => setTimeout(resolve, (Number(retryAfter) + 1) * 1000));
            try {
              await ctx.api.copyMessage(user.userId, draft.fromChatId, draft.messageId);
              sentCount++;
            } catch (retryErr: any) {
              const rMsg = String(retryErr?.description || retryErr?.message || '').toLowerCase();
              if (rMsg.includes('blocked') || rMsg.includes('deactivated') || rMsg.includes('chat not found') || retryErr?.error_code === 403) {
                db.markUserBlocked(user.userId, true);
                blockedCount++;
              } else {
                failedCount++;
              }
            }
          } else if (
            err?.error_code === 403 ||
            msg.includes('blocked') ||
            msg.includes('deactivated') ||
            msg.includes('chat not found')
          ) {
            db.markUserBlocked(user.userId, true);
            blockedCount++;
          } else {
            failedCount++;
          }
        }
        if (throttleMs > 0) {
          await new Promise(resolve => setTimeout(resolve, throttleMs));
        }
      }

      const kb = new InlineKeyboard()
        .text('📊 Statistika', 'admin_stats')
        .text('⬅️ Bosh admin panel', 'admin_back');

      await ctx.reply(
        `✅ <b>XABAR YUBORISH YAKUNLANDI!</b>\n\n` +
        `• 📨 Muvaffaqiyatli yuborildi: <b>${sentCount} ta</b>\n` +
        `• 🚫 Botni bloklagan/oʻchirilgan: <b>${blockedCount} ta</b>\n` +
        `• ❌ Yetib bormadi (boshqa xatolik): <b>${failedCount} ta</b>`,
        { parse_mode: 'HTML', reply_markup: kb }
      );
    } finally {
      isBroadcastRunning = false;
    }
  });

  // Admin Card Settings Sub-menu
  bot.callbackQuery('admin_payment_settings', async (ctx) => {
    await ctx.answerCallbackQuery();
    const settings = db.getSettings();

    let text = `💳 <b>KARTA SOZLAMALARI</b>\n\n`;
    text += `• 💳 <b>Karta raqami:</b> <code>${escapeHtml(settings.cardNumber || settings.paymentDetails || 'Kiritilmagan')}</code>\n`;
    text += `• 👤 <b>Karta egasi:</b> <b>${escapeHtml(settings.cardHolderName || 'Kiritilmagan')}</b>\n`;
    text += `• 📸 <b>Cheklar tushadigan kanal ID:</b> <code>${ADMIN_PAYMENT_CHANNEL_ID}</code>\n\n`;
    text += `<i>Foydalanuvchilar pul toʻlab eʼlon joylamoqchi boʻlganida aynan shu karta va ism koʻrsatiladi hamda toʻlov cheki soʻraladi.</i>`;

    const kb = new InlineKeyboard()
      .text('💳 Kartani oʻzgartirish', 'admin_change_card').row()
      .text('⬅️ Bosh admin panel', 'admin_back');

    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
  });

  // Admin Change Card Flow (Step 1: Ask card number)
  bot.callbackQuery('admin_change_card', async (ctx) => {
    await ctx.answerCallbackQuery();
    ctx.session.adminAction = 'wait_card_number';
    ctx.session.tempCardNumber = undefined;
    ctx.session.tempCardHolder = undefined;

    const kb = new InlineKeyboard().text('⬅️ Bekor qilish', 'admin_payment_settings');
    await ctx.reply(
      `💳 <b>KARTA RAQAMINI KIRITING:</b>\n\n` +
      `Foydalanuvchilar toʻlov qilishi kerak boʻlgan karta raqamini yozing (Uzcard yoki Humo):\n\n` +
      `<i>Namuna:</i> <code>8600 1234 5678 9012</code> yoki <code>9860123456789012</code>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  // Admin Confirm Save Card
  bot.callbackQuery('admin_confirm_save_card', async (ctx) => {
    await ctx.answerCallbackQuery();
    const cardNumber = ctx.session.tempCardNumber;
    const cardHolder = ctx.session.tempCardHolder;

    if (!cardNumber || !cardHolder) {
      await ctx.reply("❌ Xatolik yuz berdi yoki maʼlumotlar toʻliq emas. Qaytadan urinib koʻring.");
      await showAdminMenu(ctx);
      return;
    }

    db.updateSettings({
      cardNumber,
      cardHolderName: cardHolder,
      paymentDetails: `${cardNumber} (${cardHolder})`
    });

    ctx.session.tempCardNumber = undefined;
    ctx.session.tempCardHolder = undefined;

    await ctx.reply(
      `🎉 <b>YANGI TOʻLOV KARTASI MUVAFFAQIYATLI SAQLANDI!</b>\n\n` +
      `• 💳 <b>Karta:</b> <code>${cardNumber}</code>\n` +
      `• 👤 <b>Egasi:</b> <b>${escapeHtml(cardHolder)}</b>\n\n` +
      `Endi eʼlon berayotgan foydalanuvchilar toʻgʻridan-toʻgʻri shu kartaga toʻlov qilib, chekni yuborishadi.`,
      { parse_mode: 'HTML' }
    );
    await showAdminMenu(ctx);
  });

  // Admin Delete Ad Prompt (Continuous deletion mode until exit)
  bot.callbackQuery('admin_delete_ad_prompt', async (ctx) => {
    await ctx.answerCallbackQuery();
    ctx.session.adminAction = 'wait_ad_delete_link';

    const kb = new InlineKeyboard()
      .text('🚪 Chiqish', 'admin_back');

    await ctx.reply(
      `🗑 <b>EʼLONNI OʻCHIRISH REJIMI</b>\n\n` +
      `Oʻchirmoqchi boʻlgan eʼlonning saytdagi <b>ulashish havolasini</b> (linkini), Telegram kanaldagi post havolasini yoki <b>ID raqamini</b> yuboring:\n\n` +
      `<i>Namuna:</i>\n` +
      `• Sayt havolasi: <code>${getPublicBaseUrl()}/#ad-id</code>\n` +
      `• Telegram kanal havolasi: <code>https://t.me/sotvatop/123</code>\n` +
      `• yoki shunchaki ID: <code>ad-123...</code>\n\n` +
      `<i>(Bitta eʼlonni oʻchirganingizdan keyin boshqasini ham ketma-ket linkini tashlab oʻchirishingiz mumkin. Tugatgach «🚪 Chiqish» tugmasini bosing.)</i>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  bot.callbackQuery('admin_delete_ad_cancel_one', async (ctx) => {
    await ctx.answerCallbackQuery({ text: "Bekor qilindi" });
    ctx.session.adminAction = 'wait_ad_delete_link';
    await ctx.reply(
      `👌 Oʻchirish bekor qilindi.\n\n🗑 Boshqa eʼlon oʻchirmoqchi boʻlsangiz linkini (yoki ID sini) tashlang, yoki tugatish uchun «🚪 Chiqish» tugmasini bosing:`,
      { parse_mode: 'HTML', reply_markup: new InlineKeyboard().text('🚪 Chiqish', 'admin_back') }
    );
  });

  // Admin confirms permanent wipe (stays in wait_ad_delete_link mode for next ad!)
  bot.callbackQuery(/^admin_wipe_(.+)$/, async (ctx) => {
    const adId = ctx.match[1];
    await ctx.answerCallbackQuery({ text: "Oʻchirilmoqda..." });

    const ad = db.getAdById(adId);
    if (!ad) {
      ctx.session.adminAction = 'wait_ad_delete_link';
      await ctx.reply(
        `❌ Eʼlon topilmadi yoki allaqachon oʻchirilgan.\n\n🗑 Boshqa eʼlon linkini tashlashingiz mumkin:`,
        { reply_markup: new InlineKeyboard().text('🚪 Chiqish', 'admin_back') }
      );
      return;
    }

    // 1. Delete from Telegram channel if posted
    let channelDeleted = false;
    if (ad.channelPostId) {
      channelDeleted = await channelPublisher.deleteChannelPost(ad.channelPostId);
    }

    // 2. Permanently delete from database (and website API)
    db.deleteAdPermanently(ad.id);

    // 3. Notify author if available
    if (ad.creatorUserId) {
      try {
        await ctx.api.sendMessage(
          ad.creatorUserId,
          `⚠️ <b>DIQQAT! EʼLONINGIZ OʻCHIRILDI:</b>\n\n` +
          `Siz joylagan «<b>${escapeHtml(ad.title)}</b>» nomli eʼlon jamoat xavfsizligi, qonunchilik yoki xizmat qoidalariga zid deb topilgani sababli admin tomonidan <b>sayt va Telegram kanalidan butunlay oʻchirildi</b>.`,
          { parse_mode: 'HTML' }
        );
      } catch (e: any) {
        console.warn(`User ${ad.creatorUserId} could not be notified:`, e.message);
      }
    }

    ctx.session.adminAction = 'wait_ad_delete_link';
    await ctx.reply(
      `✅ <b>EʼLON BUTUNLAY YOʻQ QILINDI!</b>\n\n` +
      `• 🌐 <b>Saytdan:</b> Muvaffaqiyatli oʻchirildi (boshqa koʻrinmaydi)\n` +
      `• 📢 <b>Telegram kanaldan:</b> ${channelDeleted ? 'Post butunlay oʻchirildi' : 'Kanalda mavjud emas edi'}\n` +
      `• ⚠️ <b>Muallif:</b> Ogohlantirish xabari yuborildi\n\n` +
      `🗑 <b>Yana eʼlon oʻchirmoqchi boʻlsangiz, keyingi eʼlon linkini (yoki ID sini) shu yerga tashlang.</b>\n` +
      `<i>Tugatgan boʻlsangiz pastdagi «🚪 Chiqish» tugmasini bosing:</i>`,
      { parse_mode: 'HTML', reply_markup: new InlineKeyboard().text('🚪 Chiqish', 'admin_back') }
    );
  });

  // ==========================================
  // Admin: Rejimlar (Channel, Pul, Taklif)
  // ==========================================

  bot.callbackQuery('admin_modes', async (ctx) => {
    await ctx.answerCallbackQuery();
    await showModesMenu(ctx);
  });

  bot.callbackQuery('admin_mode_toggle_channel', async (ctx) => {
    const settings = db.getSettings();
    const nextState = settings.channelEnabled === false;
    db.updateSettings({ channelEnabled: nextState });
    await ctx.answerCallbackQuery({ text: nextState ? "Majburiy kanal yoqildi ✅" : "Majburiy kanal oʻchirildi ❌" });
    await showModesMenu(ctx);
  });

  bot.callbackQuery('admin_mode_price_menu', async (ctx) => {
    await ctx.answerCallbackQuery();
    const adPrice = db.getSettings().adPrice || 0;
    if (adPrice > 0) {
      const kb = new InlineKeyboard()
        .text('✏️ Summani tahrirlash', 'admin_change_price').row()
        .text('🆓 Bepul qilish (Oʻchirish)', 'admin_price_set_free').row()
        .text('⬅️ Rejimlarga qaytish', 'admin_modes');
      await ctx.reply(
        `💰 <b>PUL (PULLIK EʼLON) REJIMI</b>\n\n` +
        `Hozirgi eʼlon narxi: <b>${adPrice.toLocaleString('uz-UZ')} soʻm</b>\n\n` +
        `Summani oʻzgartirishingiz yoki bepul qilib oʻchirib qoʻyishingiz mumkin:`,
        { parse_mode: 'HTML', reply_markup: kb }
      );
    } else {
      ctx.session.adminAction = 'wait_price';
      const kb = new InlineKeyboard().text('⬅️ Rejimlarga qaytish', 'admin_modes');
      await ctx.reply(
        `💰 <b>Pul rejimi hozir bepul (oʻchiq).</b>\n\n` +
        `Pullik qilish uchun xohlagan summangizni soʻmda raqam bilan kiriting (masalan: <code>15000</code> yoki <code>50000</code>):`,
        { parse_mode: 'HTML', reply_markup: kb }
      );
    }
  });

  bot.callbackQuery('admin_price_set_free', async (ctx) => {
    db.updateSettings({ adPrice: 0 });
    await ctx.answerCallbackQuery({ text: "Pul rejimi bepul qilindi ✅" });
    await ctx.reply(`🆓 <b>Pul rejimi oʻchirildi (Bepul qilindi).</b>`, { parse_mode: 'HTML' });
    await showModesMenu(ctx);
  });

  bot.callbackQuery('admin_change_price', async (ctx) => {
    await ctx.answerCallbackQuery();
    ctx.session.adminAction = 'wait_price';
    const current = db.getSettings().adPrice || 0;
    const kb = new InlineKeyboard().text('⬅️ Bekor qilish', 'admin_modes');
    await ctx.reply(
      `💰 <b>Xohlagan eʼlon narxini soʻmda kiriting:</b>\n\n` +
      `Masalan: <code>15000</code>, <code>30000</code> yoki bepul qilish uchun <code>0</code>\n` +
      `<i>(Hozirgi narx: ${current > 0 ? current.toLocaleString('uz-UZ') + ' soʻm' : 'Bepul'})</i>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  bot.callbackQuery('admin_mode_ref_menu', async (ctx) => {
    await ctx.answerCallbackQuery();
    const reqRefs = db.getRequiredReferrals();
    if (reqRefs > 0) {
      const kb = new InlineKeyboard()
        .text('✏️ Odam sonini tahrirlash', 'admin_change_ref_count').row()
        .text('❌ Oʻchirish (0 qilish)', 'admin_ref_set_off').row()
        .text('⬅️ Rejimlarga qaytish', 'admin_modes');
      await ctx.reply(
        `👥 <b>TAKLIF QILISH (REFERAL) REJIMI</b>\n\n` +
        `Hozirgi talab: <b>${reqRefs} ta odam</b> taklif qilish\n\n` +
        `Nechta odam taklif qilishini oʻzgartirishingiz yoki ushbu rejimni oʻchirib qoʻyishingiz mumkin:`,
        { parse_mode: 'HTML', reply_markup: kb }
      );
    } else {
      ctx.session.adminAction = 'wait_ref_count';
      const kb = new InlineKeyboard().text('⬅️ Rejimlarga qaytish', 'admin_modes');
      await ctx.reply(
        `👥 <b>Taklif qilish rejimi hozir oʻchiq.</b>\n\n` +
        `Foydalanuvchi eʼlon joylashi uchun nechta odam taklif qilishi kerakligini qoʻlda raqam bilan kiriting (masalan: <code>3</code> yoki <code>5</code>):`,
        { parse_mode: 'HTML', reply_markup: kb }
      );
    }
  });

  bot.callbackQuery('admin_ref_set_off', async (ctx) => {
    db.updateSettings({ requiredReferrals: 0 });
    await ctx.answerCallbackQuery({ text: "Taklif qilish rejimi oʻchirildi ✅" });
    await ctx.reply(`❌ <b>Taklif qilish rejimi oʻchirildi.</b>`, { parse_mode: 'HTML' });
    await showModesMenu(ctx);
  });

  bot.callbackQuery('admin_change_ref_count', async (ctx) => {
    await ctx.answerCallbackQuery();
    ctx.session.adminAction = 'wait_ref_count';
    const current = db.getRequiredReferrals();
    const kb = new InlineKeyboard().text('⬅️ Bekor qilish', 'admin_modes');
    await ctx.reply(
      `👥 <b>Nechta odam taklif qilishini qoʻlda kiriting:</b>\n\n` +
      `Masalan: <code>3</code>, <code>5</code> yoki oʻchirish uchun <code>0</code>\n` +
      `<i>(Hozirgi qiymat: ${current > 0 ? current + ' ta odam' : 'Oʻchiq'})</i>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  // ==========================================
  // Admin: Majburiy kanal (ro'yxat + qo'shish + o'chirish)
  // ==========================================

  bot.callbackQuery('admin_channels_menu', async (ctx) => {
    await ctx.answerCallbackQuery();
    await showChannelsMenu(ctx);
  });

  bot.callbackQuery(/^admin_del_chan_(\d+)$/, async (ctx) => {
    const idx = parseInt(ctx.match[1]);
    const settings = db.getSettings();
    const chan = settings.requiredChannels[idx];
    if (chan) {
      db.removeRequiredChannel(chan.id);
      await ctx.answerCallbackQuery({ text: `Oʻchirildi: ${chan.title}` });
    } else {
      await ctx.answerCallbackQuery();
    }
    await showChannelsMenu(ctx);
  });

  bot.callbackQuery('admin_add_channel', async (ctx) => {
    await ctx.answerCallbackQuery();
    ctx.session.adminAction = 'wait_channel_info';
    await ctx.reply(
      `➕ <b>Yangi majburiy kanal qoʻshish:</b>\n\n` +
      `Quyidagi formatda bitta xabarda yozing:\n` +
      `<code>Kanal_ID; Kanal_Nomi; Havolasi; zayavka_yoki_oddiy</code>\n\n` +
      `Masalan:\n` +
      `<code>-1004421191934; Sot va Top Kanal; https://t.me/sotvatop; oddiy</code>\n` +
      `yoki zayavkali kanal boʻlsa:\n` +
      `<code>-100123456789; Maxfiy Kanal; https://t.me/+AbCdEf; zayavka</code>`,
      { parse_mode: 'HTML', reply_markup: new InlineKeyboard().text('⬅️ Bekor qilish', 'admin_channels_menu') }
    );
  });

  // ==========================================
  // Admin: Category & Fields Management
  // ==========================================

  function generateCategoryId(name: string): string {
    const latin = name
      .toLowerCase()
      .replace(/ʻ|ʼ|'|`/g, '')
      .replace(/[^a-z0-9\s-]/g, ' ')
      .trim()
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 14)
      .replace(/-+$/, '');
    let id = latin || `cat-${Date.now().toString(36).slice(-6)}`;
    if (db.getCategoryById(id)) {
      id = `${id.slice(0, 10)}-${Date.now().toString(36).slice(-4)}`;
    }
    return id;
  }

  async function sendCategoriesListMenu(ctx: MyContext) {
    const categories = db.getCategories();
    let text = `🗂 <b>KATEGORIYALAR VA XUSUSIYATLAR BOSHQARUVI</b>\n\n`;
    text += `Jami toifalar soni: <b>${categories.length} ta</b>\n\n`;
    text += `Toifani tahrirlash, uning ichki xususiyatlarini (markasi, modeli, xotirasi va h.k.) oʻzgartirish yoki yangi parametr qoʻshish uchun kerakli toifani bosing:`;

    const kb = new InlineKeyboard();
    categories.forEach((cat, idx) => {
      kb.text(cat.name, `admin_cat_view:${cat.id}`);
      if (idx % 2 === 1) kb.row();
    });
    if (categories.length % 2 !== 0) kb.row();

    kb.text(`➕ Yangi toifa qoʻshish`, 'admin_add_cat_prompt').row();
    kb.text(`⬅️ Bosh admin panel`, 'admin_back');

    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
  }

  async function sendCategoryDetailMenu(ctx: MyContext, catId: string) {
    const cat = db.getCategoryById(catId);
    if (!cat) {
      await ctx.reply("❌ Toifa topilmadi.");
      return;
    }

    const fields = cat.fields || [];
    let text = `🗂 <b>TOIFA: ${escapeHtml(cat.name)}</b>\n\n`;
    text += `• ID: <code>${cat.id}</code>\n`;
    text += `• Xususiyatlar (ichki parametrlar): <b>${fields.length} ta</b>\n\n`;

    if (fields.length > 0) {
      text += `📋 <b>Ichki xususiyatlari:</b>\n`;
      fields.forEach((f, idx) => {
        const typeStr = f.type === 'select' ? `🔘 Tanlov (${f.options?.length || 0} ta variant)` : f.type === 'number' ? '🔢 Raqam' : '✍️ Matn';
        text += `${idx + 1}. <b>${escapeHtml(f.label)}</b> (${typeStr})${f.required ? ' [majburiy]' : ''}\n`;
      });
      text += `\n`;
    } else {
      text += `<i>Ushbu toifada hozircha maxsus xususiyatlar yoʻq (foydalanuvchi standart nom, narx, tavsif kiritadi).</i>\n\n`;
    }

    const kb = new InlineKeyboard()
      .text('✏️ Toifa nomini tahrirlash', `admin_edit_cat:${catId}`).row()
      .text(`⚙️ Xususiyatlarni boshqarish (${fields.length})`, `admin_cat_fields:${catId}`).row()
      .text('➕ Yangi xususiyat qoʻshish', `admin_add_field:${catId}`).row()
      .text('🗑 Ushbu toifani oʻchirish', `admin_del_cat_ask:${catId}`).row()
      .text('⬅️ Barcha toifalar', 'admin_manage_categories');

    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
  }

  async function sendCategoryFieldsMenu(ctx: MyContext, catId: string) {
    const cat = db.getCategoryById(catId);
    if (!cat) {
      await ctx.reply("❌ Toifa topilmadi.");
      return;
    }

    const fields = cat.fields || [];
    let text = `⚙️ <b>«${escapeHtml(cat.name)}» — XUSUSIYATLARNI BOSHQARISH</b>\n\n`;
    const kb = new InlineKeyboard();
    if (fields.length > 0) {
      text += `Tahrirlash yoki oʻchirish uchun xususiyat ustiga bosing:\n\n`;
      fields.forEach((field) => {
        const typeIcon = field.type === 'select' ? '🔘' : field.type === 'number' ? '🔢' : '✍️';
        kb.text(`${typeIcon} ${field.label}`, `admin_view_field:${catId}:${field.id}`).row();
      });
    } else {
      text += `<i>Hozircha xususiyatlar mavjud emas.</i>\n\n`;
    }

    kb.text('➕ Yangi xususiyat qoʻshish', `admin_add_field:${catId}`).row();
    kb.text('⬅️ Toifaga qaytish', `admin_cat_view:${catId}`);

    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
  }

  async function sendFieldDetailMenu(ctx: MyContext, catId: string, fieldId: string) {
    const cat = db.getCategoryById(catId);
    const field = cat?.fields?.find(f => f.id === fieldId);
    if (!cat || !field) {
      await ctx.reply("❌ Xususiyat topilmadi.");
      return;
    }

    const typeStr = field.type === 'select' ? '🔘 Tanlov roʻyxati' : field.type === 'number' ? '🔢 Raqam' : '✍️ Matn';
    let text = `⚙️ <b>XUSUSIYAT: ${escapeHtml(field.label)}</b>\n\n`;
    text += `• Toifa: <b>${escapeHtml(cat.name)}</b>\n`;
    text += `• Turi: <b>${typeStr}</b>\n`;
    text += `• Majburiyligi: <b>${field.required ? 'Majburiy 🔴' : 'Ixtiyoriy (oʻtkazib yuborish mumkin) 🟢'}</b>\n`;
    if (field.type === 'select') {
      text += `• Qoʻlda yozish («Boshqa»): <b>${field.allowCustom ? '✅ Yoniq (roʻyxatdan tashqari yozish mumkin)' : '❌ Oʻchiq (faqat roʻyxatdan tanlanadi)'}</b>\n`;
    }
    text += `\n`;

    if (field.type === 'select' && field.options) {
      text += `<b>Mavjud variantlar (${field.options.length} ta):</b>\n`;
      field.options.forEach((opt, idx) => {
        text += `  ${idx + 1}. <code>${escapeHtml(opt)}</code>\n`;
      });
      text += `\n`;
    }

    const kb = new InlineKeyboard()
      .text('✏️ Nomini oʻzgartirish', `admin_edit_flabel:${catId}:${fieldId}`).row()
      .text(field.required ? '🟢 Ixtiyoriy qilish' : '🔴 Majburiy qilish', `admin_toggle_freq:${catId}:${fieldId}`).row();

    if (field.type === 'select') {
      kb.text(
        field.allowCustom ? '✍️ Qoʻlda yozish (Boshqa): ✅ Yoniq' : '✍️ Qoʻlda yozish (Boshqa): ❌ Oʻchiq',
        `admin_toggle_fcustom:${catId}:${fieldId}`
      ).row();
      kb.text('➕ Yangi variant qoʻshish', `admin_add_fopt:${catId}:${fieldId}`)
        .text('🗑 Variantni oʻchirish', `admin_del_fopt_menu:${catId}:${fieldId}`).row();
    }

    kb.text('🗑 Ushbu xususiyatni oʻchirish', `admin_del_field_ask:${catId}:${fieldId}`).row()
      .text('⬅️ Xususiyatlar roʻyxati', `admin_cat_fields:${catId}`);

    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
  }

  // 1. List Categories
  bot.callbackQuery('admin_manage_categories', async (ctx) => {
    await ctx.answerCallbackQuery();
    ctx.session.adminAction = undefined;
    await sendCategoriesListMenu(ctx);
  });

  // 2. Add Category Prompt
  bot.callbackQuery('admin_add_cat_prompt', async (ctx) => {
    await ctx.answerCallbackQuery();
    ctx.session.adminAction = 'wait_new_cat_name';

    const kb = new InlineKeyboard().text('⬅️ Bekor qilish', 'admin_manage_categories');
    await ctx.reply(
      `➕ <b>YANGI TOIFA QOʻSHISH:</b>\n\n` +
      `Toifa nomini emoji bilan birga yozing:\n\n` +
      `<i>Namuna:</i> <code>🎮 Oʻyinlar va Konsollar</code> yoki <code>📚 Kitoblar va Darsliklar</code>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  // 3. View Category Details
  bot.callbackQuery(/^admin_cat_view:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    ctx.session.adminAction = undefined;
    await sendCategoryDetailMenu(ctx, ctx.match[1]);
  });

  // 4. Rename Category Prompt
  bot.callbackQuery(/^admin_edit_cat:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    const cat = db.getCategoryById(catId);
    if (!cat) return;

    ctx.session.adminAction = `wait_edit_cat_name:${catId}`;
    const kb = new InlineKeyboard().text('⬅️ Bekor qilish', `admin_cat_view:${catId}`);
    await ctx.reply(
      `✏️ <b>«${escapeHtml(cat.name)}» toifasining yangi nomini kiriting:</b>\n\n` +
      `<i>Namuna:</i> <code>📱 Smartfonlar va Gadjetlar</code>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  // 5. Delete Category Ask & Confirm
  bot.callbackQuery(/^admin_del_cat_ask:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    const cat = db.getCategoryById(catId);
    if (!cat) return;

    const kb = new InlineKeyboard()
      .text('🗑 Ha, oʻchirilsin!', `admin_del_cat_confirm:${catId}`).row()
      .text('❌ Bekor qilish', `admin_cat_view:${catId}`);

    await ctx.reply(
      `⚠️ <b>DIQQAT! «${escapeHtml(cat.name)}» toifasini butunlay oʻchirmoqchimisiz?</b>\n\n` +
      `Ushbu toifani oʻchirsangiz, foydalanuvchilar unda yangi eʼlon bera olmaydi.`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  bot.callbackQuery(/^admin_del_cat_confirm:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    const cat = db.getCategoryById(catId);
    const catName = cat ? cat.name : catId;
    db.deleteCategory(catId);

    await ctx.reply(`✅ <b>«${escapeHtml(catName)}» toifasi oʻchirildi.</b>`, { parse_mode: 'HTML' });
    await sendCategoriesListMenu(ctx);
  });

  // 6. Manage Fields of Category
  bot.callbackQuery(/^admin_cat_fields:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    ctx.session.adminAction = undefined;
    await sendCategoryFieldsMenu(ctx, ctx.match[1]);
  });

  // 7. Add Field Step 1: Prompt Label
  bot.callbackQuery(/^admin_add_field:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    const cat = db.getCategoryById(catId);
    if (!cat) return;

    ctx.session.adminAction = `wait_new_field_label:${catId}`;
    const kb = new InlineKeyboard().text('⬅️ Bekor qilish', `admin_cat_fields:${catId}`);
    await ctx.reply(
      `➕ <b>«${escapeHtml(cat.name)}» UCHUN YANGI XUSUSIYAT QOʻSHISH:</b>\n\n` +
      `Xususiyat (maydon) nomini yozing:\n\n` +
      `<i>Namuna:</i>\n` +
      `• <code>Markasi / Ishlab chiqaruvchi</code>\n` +
      `• <code>Xotirasi</code>\n` +
      `• <code>Rangi</code>\n` +
      `• <code>Ishlab chiqarilgan yili</code>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  // 8. Select Field Type Callbacks
  bot.callbackQuery(/^admin_set_field_type:([^:]+):(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    const fieldType = ctx.match[2] as 'select' | 'text' | 'number';
    const cat = db.getCategoryById(catId);
    const label = ctx.session.tempFieldLabel || 'Yangi xususiyat';

    if (!cat) return;

    if (fieldType === 'select') {
      ctx.session.adminAction = `wait_new_field_options:${catId}`;
      const kb = new InlineKeyboard().text('⬅️ Bekor qilish', `admin_cat_fields:${catId}`);
      await ctx.reply(
        `🔘 <b>«${escapeHtml(label)}» UCHUN TANLOV VARIANTLARINI KIRITING:</b>\n\n` +
        `Foydalanuvchilar tanlashi mumkin boʻlgan variantlarni vergul (,) yoki har birini yangi qatordan yozib yuboring:\n\n` +
        `<i>Namuna:</i>\n` +
        `<code>Apple iPhone, Samsung, Xiaomi, Honor, Boshqa</code>\n\n` +
        `yoki:\n<code>64 GB\n128 GB\n256 GB\n512 GB</code>`,
        { parse_mode: 'HTML', reply_markup: kb }
      );
      return;
    }

    const fieldId = 'f_' + Date.now().toString(36);
    db.addField(catId, {
      id: fieldId,
      label,
      type: fieldType,
      required: false
    });
    ctx.session.tempFieldLabel = undefined;
    ctx.session.adminAction = undefined;

    await ctx.reply(`✅ <b>«${escapeHtml(label)}» (${fieldType === 'number' ? 'Raqam' : 'Matn'}) xususiyati qoʻshildi!</b>`, { parse_mode: 'HTML' });
    await sendCategoryFieldsMenu(ctx, catId);
  });

  // 9. View / Manage Specific Field
  bot.callbackQuery(/^admin_view_field:([^:]+):([^:]+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    ctx.session.adminAction = undefined;
    await sendFieldDetailMenu(ctx, ctx.match[1], ctx.match[2]);
  });

  // 10. Toggle Field Required
  bot.callbackQuery(/^admin_toggle_freq:([^:]+):([^:]+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    const fieldId = ctx.match[2];
    const cat = db.getCategoryById(catId);
    const field = cat?.fields?.find(f => f.id === fieldId);

    if (cat && field) {
      db.updateField(catId, fieldId, { required: !field.required });
      await ctx.reply(`✅ Xususiyat holati oʻzgartirildi: <b>${!field.required ? 'Majburiy 🔴' : 'Ixtiyoriy 🟢'}</b>`, { parse_mode: 'HTML' });
      await sendFieldDetailMenu(ctx, catId, fieldId);
    }
  });

  // 10b. Toggle Field Allow Custom ("Boshqa" manual input for select fields)
  bot.callbackQuery(/^admin_toggle_fcustom:([^:]+):([^:]+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    const fieldId = ctx.match[2];
    const cat = db.getCategoryById(catId);
    const field = cat?.fields?.find(f => f.id === fieldId);

    if (cat && field && field.type === 'select') {
      const nextAllowCustom = !field.allowCustom;
      db.updateField(catId, fieldId, { allowCustom: nextAllowCustom });
      await ctx.reply(
        nextAllowCustom
          ? `✅ <b>Qoʻlda yozish («Boshqa») yoqildi!</b>\nEndi foydalanuvchilar «✍️ Boshqa» tugmasi orqali roʻyxatdan tashqari oʻzi qiymat kirita oladi.`
          : `❌ <b>Qoʻlda yozish («Boshqa») oʻchirildi.</b>\nEndi foydalanuvchilar faqat roʻyxatdagi variantlardan birini tanlay oladi.`,
        { parse_mode: 'HTML' }
      );
      await sendFieldDetailMenu(ctx, catId, fieldId);
    }
  });

  // 11. Rename Field Prompt
  bot.callbackQuery(/^admin_edit_flabel:([^:]+):([^:]+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    const fieldId = ctx.match[2];
    const cat = db.getCategoryById(catId);
    const field = cat?.fields?.find(f => f.id === fieldId);
    if (!cat || !field) return;

    ctx.session.adminAction = `wait_edit_field_label:${catId}:${fieldId}`;
    const kb = new InlineKeyboard().text('⬅️ Bekor qilish', `admin_view_field:${catId}:${fieldId}`);
    await ctx.reply(
      `✏️ <b>«${escapeHtml(field.label)}» xususiyatining yangi nomini yozing:</b>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  // 12. Add Option to Field Prompt
  bot.callbackQuery(/^admin_add_fopt:([^:]+):([^:]+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    const fieldId = ctx.match[2];
    const cat = db.getCategoryById(catId);
    const field = cat?.fields?.find(f => f.id === fieldId);
    if (!cat || !field) return;

    ctx.session.adminAction = `wait_add_option:${catId}:${fieldId}`;
    const kb = new InlineKeyboard().text('⬅️ Bekor qilish', `admin_view_field:${catId}:${fieldId}`);
    await ctx.reply(
      `➕ <b>«${escapeHtml(field.label)}» UCHUN YANGI VARIANT(LAR) QOʻSHISH:</b>\n\n` +
      `Yangi variantni (yoki bir nechta variantni vergul bilan ajratib) yozing:\n\n` +
      `<i>Namuna:</i> <code>Realme, Vivo, Infinix</code>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  // 13. Delete Option Menu
  bot.callbackQuery(/^admin_del_fopt_menu:([^:]+):([^:]+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    const fieldId = ctx.match[2];
    const cat = db.getCategoryById(catId);
    const field = cat?.fields?.find(f => f.id === fieldId);
    if (!cat || !field || !field.options || field.options.length === 0) {
      await ctx.reply("❌ Oʻchirish uchun variantlar yoʻq.");
      return;
    }

    let text = `🗑 <b>Qaysi variantni oʻchirmoqchisiz?</b>\nOʻchirish uchun ustiga bosing:\n`;
    const kb = new InlineKeyboard();
    field.options.forEach((opt, idx) => {
      kb.text(`❌ ${opt}`, `admin_del_opt:${catId}:${fieldId}:${idx}`);
      if (idx % 2 === 1) kb.row();
    });
    if (field.options.length % 2 !== 0) kb.row();
    kb.text('⬅️ Orqaga', `admin_view_field:${catId}:${fieldId}`);

    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
  });

  // 14. Delete Option Execution
  bot.callbackQuery(/^admin_del_opt:([^:]+):([^:]+):(\d+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    const fieldId = ctx.match[2];
    const optIdx = parseInt(ctx.match[3], 10);
    const cat = db.getCategoryById(catId);
    const field = cat?.fields?.find(f => f.id === fieldId);

    if (cat && field && field.options && field.options[optIdx] !== undefined) {
      const removedName = field.options[optIdx];
      const newOpts = field.options.filter((_, i) => i !== optIdx);
      db.updateField(catId, fieldId, { options: newOpts });
      await ctx.reply(`✅ <b>«${escapeHtml(removedName)}» varianti oʻchirildi.</b>`, { parse_mode: 'HTML' });
      await sendFieldDetailMenu(ctx, catId, fieldId);
    }
  });

  // 15. Delete Field Ask & Confirm
  bot.callbackQuery(/^admin_del_field_ask:([^:]+):([^:]+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    const fieldId = ctx.match[2];
    const cat = db.getCategoryById(catId);
    const field = cat?.fields?.find(f => f.id === fieldId);
    if (!cat || !field) return;

    const kb = new InlineKeyboard()
      .text('🗑 Ha, oʻchirilsin!', `admin_del_field_confirm:${catId}:${fieldId}`).row()
      .text('❌ Bekor qilish', `admin_view_field:${catId}:${fieldId}`);

    await ctx.reply(
      `⚠️ <b>DIQQAT! «${escapeHtml(field.label)}» xususiyatini butunlay oʻchirmoqchimisiz?</b>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  bot.callbackQuery(/^admin_del_field_confirm:([^:]+):([^:]+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    const fieldId = ctx.match[2];
    const cat = db.getCategoryById(catId);
    const field = cat?.fields?.find(f => f.id === fieldId);
    const label = field ? field.label : fieldId;

    db.deleteField(catId, fieldId);
    await ctx.reply(`✅ <b>«${escapeHtml(label)}» xususiyati oʻchirildi.</b>`, { parse_mode: 'HTML' });
    await sendCategoryFieldsMenu(ctx, catId);
  });

  bot.callbackQuery('admin_back', async (ctx) => {
    await ctx.answerCallbackQuery();
    resetSessionFlow(ctx);
    await showAdminMenu(ctx);
  });

  // Bot info & rules
  const handleRules = async (ctx: MyContext) => {
    const text = `ℹ️ <b>«Sot va Top» — Oʻzbekistondagi zamonaviy eʼlonlar ekotizimi!</b>\n\n` +
      `📌 <b>Imkoniyatlar:</b>\n` +
      `1. <b>Sotish:</b> Mahsulot toifasini tanlang va maʼlumotlarni kiriting. Eʼlon tasdiqlangach kanal va saytga bir zumda chiqadi.\n` +
      `2. <b>Qidirish:</b> «🔎 Qidirish» tugmasi orqali toifa, marka, hudud va narx boʻyicha aniq filtrlab qidiring.\n` +
      `3. <b>Rasm yuklash:</b> Rasm yuklash ixtiyoriy, kelgan rasmlar avtomatik sifatli saqlanadi.\n` +
      `4. <b>Bogʻlanish:</b> Xaridorlar siz bilan Telegram yoki toʻgʻridan-toʻgʻri telefon orqali bogʻlanishadi.\n\n` +
      `📞 Yordam va savollar uchun: @sotvatop`;

    await ctx.reply(text, { parse_mode: 'HTML' });
  };

  bot.command(['qoidalar', 'help'], handleRules);

  // Referral system
  const handleReferral = async (ctx: MyContext) => {
    resetSessionFlow(ctx);
    const userId = ctx.from?.id;
    if (!userId) return;

    const user = db.getUser(userId, ctx.from?.username, ctx.from?.first_name);
    const availableRefs = db.getAvailableReferrals(userId);
    const totalInvited = user.referrals?.length || 0;
    const requiredRefs = db.getRequiredReferrals();
    const botInfo = await ctx.api.getMe();
    const refLink = `https://t.me/${botInfo.username}?start=ref_${userId}`;

    const shareText = encodeURIComponent(
      `Assalomu alaykum! Oʻzbekistondagi eng qulay «Sot va Top» savdo botiga kiring va eʼloningizni joylang:\n${refLink}`
    );

    const headerLine = requiredRefs > 0
      ? `Quyidagi shaxsiy taklif havolangiz orqali <b>${requiredRefs} ta doʻstingizni</b> botga taklif qiling va eʼloningizni joylashtiring!`
      : `Hozircha doʻst taklif qilish sharti oʻchirilgan. Shunga qaramay shaxsiy havolangiz orqali doʻstlaringizni taklif qilishingiz mumkin:`;

    const refStatsLines = requiredRefs > 0
      ? `• Jami taklif qilgan doʻstlaringiz: <b>${totalInvited} ta</b>\n` +
        `• Eʼlon uchun mavjud doʻstlaringiz: <b>${availableRefs} ta</b> (1 ta eʼlon = ${requiredRefs} ta doʻst)\n` +
        `• Eʼlon joylash uchun qolgani: <b>${Math.max(0, requiredRefs - availableRefs)} ta doʻst</b>\n\n`
      : `• Jami taklif qilgan doʻstlaringiz: <b>${totalInvited} ta</b>\n` +
        `• Foydalanilmagan doʻstlaringiz: <b>${availableRefs} ta</b>\n\n`;

    const text = `👥 <b>TAKLIF QILINGANLAR VA HISOBINGIZ</b>\n\n` +
      `${headerLine}\n\n` +
      `📊 <b>Sizning koʻrsatkichlaringiz:</b>\n` +
      refStatsLines +
      `🔗 <b>Sizning shaxsiy taklif havolangiz:</b>\n` +
      `<code>${refLink}</code>\n\n` +
      `<i>Ushbu havolani nusxalab doʻstlaringizga yoki guruhlarga yuboring:</i>`;

    const kb = new InlineKeyboard()
      .url('🚀 Doʻstlarga ulashish', `https://t.me/share/url?url=${refLink}&text=${shareText}`).row()
      .text('➕ Eʼlon berish (Sotish)', 'start_sell');

    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
  };

  bot.hears(['👥 Takliflarim', 'Takliflarim', '👥 Taklif qilinganlar', 'Taklif qilinganlar', '👥 Doʻstlarni taklif qilish', 'Doʻstlarni taklif qilish', 'Referal'], handleReferral);
  bot.command(['referral', 'ref', 'dostlar', 'taklif', 'takliflarim'], handleReferral);
  bot.callbackQuery('show_referral', async (ctx) => {
    await ctx.answerCallbackQuery();
    await handleReferral(ctx);
  });

  // Pending Ads System (Kutilayotgan e'lonlarim)
  const showPendingAds = async (ctx: MyContext) => {
    resetSessionFlow(ctx);
    const userId = ctx.from?.id;
    if (!userId) return;
    const username = ctx.from?.username;

    const pendingAds = db.getUserPendingAds(userId, username);
    if (pendingAds.length === 0) {
      await ctx.reply(
        `⏳ <b>Sizda hozircha kutilayotgan eʼlonlar mavjud emas.</b>\n\n` +
        `Eʼlon berish uchun «🛍 Sotish» tugmasini bosing. Chiqarilgan eʼlonlaringiz «🟢 Faol eʼlonlarim» boʻlimida joylashgan.`,
        { parse_mode: 'HTML' }
      );
      return;
    }

    const settings = db.getSettings();
    const adPrice = settings.adPrice || 0;
    const availableRefs = db.getAvailableReferrals(userId);
    const requiredRefs = db.getRequiredReferrals();

    await ctx.reply(
      `⏳ <b>Kutilayotgan eʼlonlaringiz (${pendingAds.length} ta):</b>\n\n` +
      `Ushbu eʼlonlar saqlangan. Eʼlonni chiqarish uchun mavjud usulni tanlang:`,
      { parse_mode: 'HTML' }
    );

    for (const ad of pendingAds) {
      const priceText = `${ad.price.toLocaleString('uz-UZ')} ${ad.currency === 'USD' ? '$' : "so'm"}`;
      const refInfoLine = requiredRefs > 0
        ? `👥 Taklif qilingan doʻstlar: <b>${availableRefs} / ${requiredRefs} ta</b>\n`
        : '';

      const text = `📦 <b>${escapeHtml(ad.title)}</b>\n` +
        `💰 Mahsulot narxi: ${priceText} ${ad.isNegotiable ? '(Kelishiladi)' : ''}\n` +
        `📍 Hudud: ${ad.region}\n` +
        refInfoLine +
        `Holati: <i>Chiqarish kutilmoqda</i>`;

      const kb = new InlineKeyboard();
      if (adPrice <= 0 && requiredRefs <= 0) {
        kb.text(`🚀 Eʼlonni bepul joylash`, `activate_pen_${ad.id}`).row();
      } else {
        if (requiredRefs > 0) {
          if (availableRefs >= requiredRefs) {
            kb.text(`🚀 Eʼlonni joylash (${requiredRefs} ta doʻst bilan)`, `activate_pen_${ad.id}`).row();
          } else {
            kb.text(`👥 Odam taklif qilish (${availableRefs}/${requiredRefs})`, 'show_referral').row();
          }
        }
        if (adPrice > 0) {
          kb.text(`💳 Pul toʻlash (${adPrice.toLocaleString('uz-UZ')} soʻm)`, `start_pay_${ad.id}`).row();
        }
      }
      kb.text(`🗑 Eʼlonni oʻchirish`, `del_pen_${ad.id}`);

      await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
    }
  };

  bot.hears(['⏳ Kutilayotgan eʼlonlarim', 'Kutilayotgan eʼlonlarim', 'Kutilayotgan eʼlonlar'], showPendingAds);
  bot.command(['pending', 'kutilayotgan', 'kutilayotganelonlarim'], showPendingAds);
  bot.callbackQuery('show_pending_ads', async (ctx) => {
    await ctx.answerCallbackQuery();
    await showPendingAds(ctx);
  });

  // Activate pending ad for free using referrals (or free if modes are off)
  bot.callbackQuery(/^activate_pen_(.+)$/, async (ctx) => {
    const adId = ctx.match[1];
    const userId = ctx.from?.id;
    if (!userId) return;
    await ctx.answerCallbackQuery();

    const targetAd = db.getAdById(adId);
    if (!targetAd || targetAd.status !== 'pending') {
      await ctx.reply("❌ Eʼlon topilmadi yoki allaqachon chiqarilgan.");
      return;
    }

    const settings = db.getSettings();
    const adPrice = settings.adPrice || 0;
    const availableRefs = db.getAvailableReferrals(userId);
    const requiredRefs = db.getRequiredReferrals();

    if (adPrice <= 0 && requiredRefs <= 0) {
      const activated = db.activatePendingAd(adId);
      if (activated) {
        db.recordAdPublished(userId);
        const postId = await channelPublisher.publishToChannel(activated, webAppUrl);
        if (postId) db.updateChannelPostId(activated.id, postId);
        await ctx.reply(
          `🎉 <b>TABRIKLAYMIZ!</b>\n\n` +
          `«${escapeHtml(activated.title)}» eʼloningiz bepul chiqarildi va «Sot va Top» kanali hamda saytiga joylandi! 🚀`,
          { parse_mode: 'HTML', reply_markup: getMainInlineKeyboard(webAppUrl) }
        );
      }
      return;
    }

    if (requiredRefs <= 0) {
      await ctx.reply(`⚠️ Hozircha odam taklif qilish rejimi oʻchirilgan. Eʼlonni chiqarish uchun toʻlov qiling.`);
      return;
    }

    if (availableRefs < requiredRefs) {
      await ctx.reply(`⚠️ Eʼlonni chiqarish uchun hali taklif qilingan odamlar soni yetarli emas (${availableRefs}/${requiredRefs} ta).`);
      return;
    }

    const activated = db.activatePendingAd(adId);
    if (activated) {
      db.useReferralsForAd(userId, requiredRefs);
      db.recordAdPublished(userId);
      const postId = await channelPublisher.publishToChannel(activated, webAppUrl);
      if (postId) {
        db.updateChannelPostId(activated.id, postId);
      }
      await ctx.reply(
        `🎉 <b>TABRIKLAYMIZ!</b>\n\n` +
        `«${escapeHtml(activated.title)}» eʼloningiz <b>${requiredRefs} ta doʻst taklifi hisobidan</b> chiqarildi va «Sot va Top» kanali hamda saytiga joylandi! 🚀`,
        { parse_mode: 'HTML', reply_markup: getMainInlineKeyboard(webAppUrl) }
      );
    } else {
      await ctx.reply("❌ Eʼlon topilmadi yoki allaqachon chiqarilgan.");
    }
  });

  // Start payment receipt upload flow
  bot.callbackQuery(/^start_pay_(.+)$/, async (ctx) => {
    const adId = ctx.match[1];
    const ad = db.getAdById(adId);
    if (!ad) {
      await ctx.answerCallbackQuery({ text: "E'lon topilmadi" });
      return;
    }
    await ctx.answerCallbackQuery();

    const settings = db.getSettings();
    ctx.session.step = 'wait_payment_receipt';
    ctx.session.paymentAdId = adId;

    const kb = new InlineKeyboard()
      .text("❌ Bekor qilish", 'cancel_pay_receipt');

    const cardNum = settings.cardNumber || settings.paymentDetails;
    const cardHolder = settings.cardHolderName ? `\n👤 <b>Karta egasi:</b> <b>${escapeHtml(settings.cardHolderName)}</b>` : '';

    await ctx.reply(
      `💳 <b>«${escapeHtml(ad.title)}» EʼLONI UCHUN TOʻLOV:</b>\n\n` +
      `📦 <b>Mahsulot:</b> ${escapeHtml(ad.title)}\n` +
      `💵 <b>Toʻlov summasi:</b> <b>${settings.adPrice.toLocaleString('uz-UZ')} soʻm</b>\n\n` +
      `💳 <b>Karta raqami:</b> <code>${escapeHtml(cardNum)}</code>` +
      `${cardHolder}\n\n` +
      `📸 <b>Toʻlovni amalga oshirib, chek skrinshotini (rasmini) shu yerga yuboring:</b>\n` +
      `<i>(Chek adminga tekshirish uchun yuboriladi va tasdiqlangach eʼloningiz darhol kanal hamda saytga chiqadi)</i>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  bot.callbackQuery('cancel_pay_receipt', async (ctx) => {
    ctx.session.step = 'idle';
    ctx.session.paymentAdId = undefined;
    await ctx.answerCallbackQuery({ text: "Bekor qilindi" });
    await ctx.reply("Bekor qilindi. Bosh menyudasiz.", { reply_markup: getMainInlineKeyboard(webAppUrl) });
  });

  // Admin approves payment receipt from admin channel
  bot.callbackQuery(/^admin_pay_ok[:_]([^:_]+)[:_](\d+)$/, async (ctx) => {
    const adId = ctx.match[1];
    const targetUserId = parseInt(ctx.match[2], 10);
    const adminName = ctx.from?.first_name || 'Admin';
    const adminUser = ctx.from?.username ? `@${ctx.from.username}` : adminName;

    await ctx.answerCallbackQuery({ text: "To'lov tasdiqlanmoqda..." });

    const activated = db.activatePendingAd(adId);
    if (!activated) {
      await ctx.reply("⚠️ Ushbu eʼlon topilmadi yoki allaqachon tasdiqlangan.");
      return;
    }

    db.recordAdPublished(targetUserId);

    // Publish to main channel & website!
    const postId = await channelPublisher.publishToChannel(activated, webAppUrl);
    if (postId) {
      db.updateChannelPostId(activated.id, postId);
    }

    // Update message caption in admin channel
    try {
      const oldCaption = ctx.callbackQuery.message?.caption || '';
      const updatedCaption = `${oldCaption}\n\n✅ <b>TASDIQLANDI</b> (Admin: ${adminUser} tomonidan tasdiqlandi va kanal hamda saytga chiqarildi!)`;
      await ctx.editMessageCaption({
        caption: updatedCaption,
        parse_mode: 'HTML'
      });
    } catch (e: any) {
      console.warn("Could not edit admin caption:", e.message);
    }

    // Send celebratory notification to user!
    try {
      await ctx.api.sendMessage(
        targetUserId,
        `🎉 <b>TABRIKLAYMIZ! EʼLONINGIZ CHIQARILDI!</b>\n\n` +
        `Sizning «<b>${escapeHtml(activated.title)}</b>» eʼloningiz boʻyicha toʻlovingiz admin tomonidan tasdiqlandi va eʼlon «Sot va Top» kanali hamda saytiga muvaffaqiyatli joylashtirildi! 🚀\n\n` +
        `Xaridorlar siz bilan telefon yoki Telegram orqali bogʻlanishadi.`,
        {
          parse_mode: 'HTML',
          reply_markup: getMainInlineKeyboard(webAppUrl)
        }
      );
    } catch (e: any) {
      console.warn(`User ${targetUserId} could not be notified:`, e.message);
    }
  });

  // Admin rejects payment receipt -> choose reason
  bot.callbackQuery(/^admin_pay_rej[:_]([^:_]+)[:_](\d+)$/, async (ctx) => {
    const adId = ctx.match[1];
    const targetUserId = ctx.match[2];
    await ctx.answerCallbackQuery();

    const kb = new InlineKeyboard()
      .text("💳 Pul tushmadi / Chek soxta", `rej_rsn:${adId}:${targetUserId}:norec`).row()
      .text("📉 Toʻlov summasi toʻliq emas", `rej_rsn:${adId}:${targetUserId}:nofull`).row()
      .text("✍️ Boshqa sabab yozish", `rej_custom:${adId}:${targetUserId}`);

    await ctx.reply(
      `❓ <b>Toʻlovni bekor qilish sababini tanlang:</b>\n` +
      `<i>Tanlangan sabab foydalanuvchiga yuboriladi.</i>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  // Rejection reason preset chosen
  bot.callbackQuery(/^rej_rsn[:_]([^:_]+)[:_](\d+)[:_](.+)$/, async (ctx) => {
    const adId = ctx.match[1];
    const targetUserId = parseInt(ctx.match[2], 10);
    const reasonCode = ctx.match[3];
    const adminName = ctx.from?.first_name || 'Admin';
    const adminUser = ctx.from?.username ? `@${ctx.from.username}` : adminName;

    await ctx.answerCallbackQuery();

    let reasonText = "To'lov chekida xatolik bor.";
    if (reasonCode === 'norec' || reasonCode === 'not_received') reasonText = "Kartaga pul kelib tushmadi yoki chek soxta.";
    if (reasonCode === 'nofull' || reasonCode === 'not_full') reasonText = "To'lov summasi to'liq emas.";

    const ad = db.getAdById(adId);
    const adTitle = ad ? ad.title : 'Mahsulot';

    // Notify user with reason
    try {
      await ctx.api.sendMessage(
        targetUserId,
        `❌ <b>Kechirasiz, «${escapeHtml(adTitle)}» eʼloningiz uchun yuborilgan toʻlov cheki admin tomonidan bekor qilindi.</b>\n\n` +
        `📝 <b>Sababi:</b> <i>${escapeHtml(reasonText)}</i>\n\n` +
        `Iltimos, «📋 Eʼlonlarim» boʻlimiga kirib toʻgʻri toʻlov chekini qayta yuboring yoki @sotvatop admini bilan bogʻlaning.`,
        { parse_mode: 'HTML', reply_markup: getMainInlineKeyboard(webAppUrl) }
      );
    } catch (e: any) {
      console.warn(`User ${targetUserId} could not be notified:`, e.message);
    }

    await ctx.reply(
      `❌ <b>Toʻlov cheki bekor qilindi (Admin: ${adminUser}).</b>\n` +
      `Foydalanuvchiga sababi yuborildi: <i>${escapeHtml(reasonText)}</i>`,
      { parse_mode: 'HTML' }
    );
  });

  // Rejection custom reason prompt (works from both Admin Channel and DM)
  bot.callbackQuery(/^rej_custom[:_]([^:_]+)[:_](\d+)$/, async (ctx) => {
    const adId = ctx.match[1];
    const targetUserId = parseInt(ctx.match[2], 10);
    const adminUserId = ctx.from?.id;

    if (adminUserId) {
      pendingAdminCustomRejections.set(adminUserId, { adId, targetUserId });
    }

    const ad = db.getAdById(adId);
    const adTitle = ad ? ad.title : adId;

    const promptText =
      `✍️ <b>«${escapeHtml(adTitle)}» uchun bekor qilish sababini shu yerga yozing:</b>\n` +
      `<i>Siz yozgan izoh toʻgʻridan-toʻgʻri foydalanuvchiga (ID: ${targetUserId}) xabar qilib yuboriladi:</i>`;

    if (ctx.chat?.type === 'channel' && adminUserId) {
      await ctx.answerCallbackQuery({ text: "Sababni botning shaxsiy chatiga (lichkaga) yozing!", show_alert: true });
      try {
        await ctx.api.sendMessage(adminUserId, promptText, { parse_mode: 'HTML' });
      } catch (e: any) {
        console.warn("Could not DM admin for custom rejection:", e.message);
      }
    } else {
      await ctx.answerCallbackQuery();
      await ctx.reply(promptText, { parse_mode: 'HTML' });
    }
  });

  bot.callbackQuery(/^del_pen_(.+)$/, async (ctx) => {
    const adId = ctx.match[1];
    await ctx.answerCallbackQuery();
    db.deleteAdPermanently(adId);
    await ctx.reply("🗑 Kutilayotgan eʼlon oʻchirildi.");
  });

  // ==========================================
  // 🔎 SMART SEARCH & FILTER SYSTEM
  // ==========================================
  const startSearch = async (ctx: MyContext) => {
    resetSessionFlow(ctx);
    const userId = ctx.from?.id;

    if (userId && !isAdminUser(userId)) {
      const subCheck = await checkUserSubscriptions(userId, ctx);
      if (!subCheck.passed) {
        const kb = new InlineKeyboard();
        subCheck.unjoined.forEach((chan, i) => {
          const label = chan.isJoinRequest
            ? `🔒 ${i + 1}-Kanalga aʼzo boʻlish (Zayavka)`
            : `📢 ${i + 1}-Kanalga aʼzo boʻlish`;
          kb.url(label, chan.inviteLink).row();
        });
        kb.text('🔄 Aʼzo boʻldim, tekshirish', 'check_sub_and_start_search');

        await ctx.reply(
          `⚠️ <b>Qidiruv tizimidan foydalanish uchun kanalimizga aʼzo boʻling!</b>\n\n` +
          `Quyidagi homiy kanalimizga obuna boʻling (yoki zayavka yuboring), soʻng tekshirish tugmasini bosing:`,
          { parse_mode: 'HTML', reply_markup: kb }
        );
        return;
      }
    }

    ctx.session.step = 'idle';
    ctx.session.searchQuery = {};

    const kb = new InlineKeyboard();
    const categories = db.getCategories();
    categories.forEach((cat, idx) => {
      kb.text(cat.name, `srch_cat_${cat.id}`);
      if (idx % 2 === 1) kb.row();
    });
    if (categories.length % 2 !== 0) kb.row();
    kb.text('🔤 Kalit soʻz yozib qidirish', 'srch_mode_keyword').row();
    kb.text('🌟 Barcha eʼlonlar (Cheklovsiz)', 'srch_cat_all');

    await ctx.reply(
      `🔎 <b>«SOT VA TOP» — Qidiruv va Filtrlar</b>\n\n` +
      `Sizga qanday mahsulot yoki xizmat kerak? Quyidagi toifalardan birini tanlang yoki soʻz yozib qidiring:`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  };

  bot.hears(['🔎 Qidirish', 'Qidirish', '🔎 Qidirish va Topish', '🔍 Qidirish', '🔍 Barcha eʼlonlar', 'Barcha eʼlonlar'], startSearch);
  bot.hears(['🛍 Bozor', 'Bozor', '/bozor', '/app'], async (ctx) => {
    const currentUrl = getPublicBaseUrl();
    const kb = new InlineKeyboard().webApp('🛍 Bozorni ochish', currentUrl);
    await ctx.reply("🛍 <b>«Sot va Top» internet bozorini ochish:</b>\n\nQuyidagi tugma orqali ilovani toʻliq ekranda ochishingiz mumkin:", {
      parse_mode: 'HTML',
      reply_markup: kb
    });
  });
  bot.command(['qidirish', 'search', 'topish', 'izlash', 'elonlar'], startSearch);
  bot.callbackQuery('start_search', async (ctx) => {
    await ctx.answerCallbackQuery();
    await startSearch(ctx);
  });
  bot.callbackQuery('srch_restart', async (ctx) => {
    await ctx.answerCallbackQuery();
    await startSearch(ctx);
  });

  // Step 1: Category selected
  bot.callbackQuery(/^srch_cat_(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    ctx.session.searchQuery = { categoryId: catId };

    if (catId === 'all') {
      await askSearchRegion(ctx);
      return;
    }

    const cat = db.getCategoryById(catId) || CATEGORIES.find(c => c.id === catId);
    const firstSelectField = cat?.fields?.find(f => f.type === 'select' && f.options && f.options.length > 0);
    if (firstSelectField && firstSelectField.options) {
      ctx.session.searchQuery.filterFieldId = firstSelectField.id;
      const kb = new InlineKeyboard();
      const visibleOptions = firstSelectField.options.slice(0, 8);
      visibleOptions.forEach((opt, idx) => {
        kb.text(opt, `srch_brd_idx_${idx}`);
        if (idx % 2 === 1) kb.row();
      });
      if (visibleOptions.length % 2 !== 0) kb.row();
      kb.text('🌟 Barchasi', 'srch_brd_all');

      await ctx.reply(`🔍 <b>${escapeHtml(firstSelectField.label)} boʻyicha tanlang:</b>`, {
        parse_mode: 'HTML',
        reply_markup: kb
      });
      return;
    }

    // For other categories, jump straight to region
    await askSearchRegion(ctx);
  });

  // Step 2: Brand / Sub-type selected
  bot.callbackQuery(/^srch_brd_idx_(\d+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const idx = parseInt(ctx.match[1], 10);
    ctx.session.searchQuery = ctx.session.searchQuery || {};
    const { categoryId, filterFieldId } = ctx.session.searchQuery;
    const cat = categoryId ? (db.getCategoryById(categoryId) || CATEGORIES.find(c => c.id === categoryId)) : undefined;
    const field = filterFieldId
      ? cat?.fields?.find(f => f.id === filterFieldId)
      : cat?.fields?.find(f => f.type === 'select' && f.options && f.options.length > 0);
    const optValue = field?.options?.[idx];
    if (optValue) {
      ctx.session.searchQuery.brand = optValue;
    }
    await askSearchRegion(ctx);
  });

  bot.callbackQuery(/^srch_brd_(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const brand = ctx.match[1];
    ctx.session.searchQuery = ctx.session.searchQuery || {};
    if (brand !== 'all') {
      ctx.session.searchQuery.brand = brand;
    }
    await askSearchRegion(ctx);
  });

  // Step 3: Ask Region
  async function askSearchRegion(ctx: MyContext) {
    const kb = new InlineKeyboard();
    const majorRegions = [
      'Toshkent shahri', 'Samarqand',
      'Fargʻona', 'Andijon',
      'Namangan', 'Buxoro'
    ];

    for (let i = 0; i < majorRegions.length; i += 2) {
      kb.text(majorRegions[i], `srch_reg_${majorRegions[i]}`);
      if (majorRegions[i + 1]) {
        kb.text(majorRegions[i + 1], `srch_reg_${majorRegions[i + 1]}`);
      }
      kb.row();
    }
    kb.text('🇺🇿 Barcha hududlar', 'srch_reg_all');

    await ctx.reply(`📍 <b>Qaysi hududdan qidirmoqchisiz?</b>`, {
      parse_mode: 'HTML',
      reply_markup: kb
    });
  }

  // Step 4: Region selected -> Ask Price filter
  bot.callbackQuery(/^srch_reg_(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const reg = ctx.match[1];
    ctx.session.searchQuery = ctx.session.searchQuery || {};
    if (reg !== 'all') {
      ctx.session.searchQuery.region = reg;
    }
    await askSearchPrice(ctx);
  });

  async function askSearchPrice(ctx: MyContext) {
    const kb = new InlineKeyboard()
      .text('🔹 Barcha narxlar (Cheklovsiz)', 'srch_prc_all').row()
      .text('📉 Arzonroqdan boshlab', 'srch_prc_asc')
      .text('📈 Qimmatroqdan boshlab', 'srch_prc_desc').row()
      .text('⌨️ Maksimal byudjet kiritish', 'srch_prc_custom');

    await ctx.reply(`💰 <b>Narx boʻyicha qanday saralansin?</b>`, {
      parse_mode: 'HTML',
      reply_markup: kb
    });
  }

  // Step 5: Price selected -> Execute Search
  bot.callbackQuery(/^srch_prc_(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const prc = ctx.match[1];
    ctx.session.searchQuery = ctx.session.searchQuery || {};

    if (prc === 'asc') ctx.session.searchQuery.sort = 'price_asc';
    else if (prc === 'desc') ctx.session.searchQuery.sort = 'price_desc';
    else if (prc === 'all') ctx.session.searchQuery.sort = 'newest';
    else if (prc === 'custom') {
      ctx.session.step = 'search_enter_max_price';
      await ctx.reply(`⌨️ <b>Maksimal narxni raqam bilan yozing:</b>\n(Masalan: <code>1000</code> yoki <code>15000000</code>):`, { parse_mode: 'HTML' });
      return;
    }

    await executeSearch(ctx);
  });

  // Keyword search mode
  bot.callbackQuery('srch_mode_keyword', async (ctx) => {
    await ctx.answerCallbackQuery();
    ctx.session.step = 'search_enter_keyword';
    await ctx.reply(
      `🔤 <b>Qidirmoqchi boʻlgan mahsulot yoki kalit soʻzni yozing:</b>\n` +
      `(Masalan: <i>iPhone 15</i>, <i>Gentra</i>, <i>Kvartira</i> yoki <i>Muzlatgich</i>):`,
      { parse_mode: 'HTML' }
    );
  });

  // Execute Search query & present results
  async function executeSearch(ctx: MyContext) {
    const { categoryId, brand, region, sort, maxPrice, keyword } = ctx.session.searchQuery || {};

    let ads = db.getAllAds({
      categoryId: categoryId && categoryId !== 'all' ? categoryId : undefined,
      search: keyword || undefined,
      region: region && region !== 'all' ? region : undefined,
      maxPrice: maxPrice || undefined,
      sort: sort || 'newest'
    });

    // Dynamic attribute filter (works for brand, dealType, jobType, deviceType, and custom fields)
    if (brand && brand !== 'all') {
      const q = brand.toLowerCase();
      ads = ads.filter(a => {
        const attrMatch = Object.values(a.attributes || {}).some(v => String(v).toLowerCase().includes(q));
        const titleMatch = a.title.toLowerCase().includes(q);
        return attrMatch || titleMatch;
      });
    }

    if (ads.length === 0) {
      const kb = new InlineKeyboard()
        .text('🔄 Qayta qidirish', 'srch_restart')
        .text('🛍 Yangi eʼlon berish', 'start_sell');

      await ctx.reply(
        `😔 <b>Kechirasiz, tanlangan filtrlar boʻyicha hozircha eʼlon topilmadi.</b>\n\n` +
        `Filtrlarni oʻzgartirib qayta qidirishingiz yoki birinchi boʻlib eʼlon berishingiz mumkin:`,
        { parse_mode: 'HTML', reply_markup: kb }
      );
      return;
    }

    const catName = db.getCategoryById(categoryId || '')?.name || CATEGORIES.find(c => c.id === categoryId)?.name || 'Barcha toifalar';
    let filterSummary = `🎯 <b>Topilgan eʼlonlar: ${ads.length} ta</b>\n`;
    filterSummary += `<i>Filtr: ${escapeHtml(catName)}${brand ? ` • ${escapeHtml(brand)}` : ''}${region ? ` • ${escapeHtml(region)}` : ''}${maxPrice ? ` • ${maxPrice.toLocaleString('uz-UZ')} gacha` : ''}</i>`;

    await ctx.reply(filterSummary, { parse_mode: 'HTML' });

    const baseUrl = getPublicBaseUrl();

    // Show top 5 ads cleanly
    const adsToShow = ads.slice(0, 5);
    for (const ad of adsToShow) {
      const price = `${Number(ad.price).toLocaleString('uz-UZ')} ${ad.currency === 'USD' ? '$' : "so'm"}`;
      let text = `🛍 <b>${escapeHtml(ad.title)}</b>\n`;
      text += `💰 <b>Narxi:</b> ${price}${ad.isNegotiable ? ' (Kelishiladi)' : ''}\n`;
      text += `📍 <b>Hudud:</b> ${escapeHtml(ad.region)}\n`;

      if (ad.attributes) {
        for (const [k, v] of Object.entries(ad.attributes).slice(0, 4)) {
          if (v) {
            text += `• <b>${escapeHtml(formatKeyLabel(k, ad.categoryId))}:</b> ${escapeHtml(String(v))}\n`;
          }
        }
      }

      text += `👁 <b>Koʻrishlar soni:</b> ${ad.views} marta\n`;
      text += `📞 <b>Tel:</b> <code>${escapeHtml(ad.phone)}</code>\n`;
      text += `✈️ <b>Telegram:</b> @${escapeHtml(ad.telegram.replace('@', ''))}`;

      const kb = new InlineKeyboard();
      const tgUrl = buildTelegramUrl(ad.telegram);
      if (tgUrl) {
        kb.url('💬 Telegram', tgUrl);
      }
      kb.url('📞 Telefon kontakt', `https://t.me/sotvatopbot?start=tel_${ad.id}`);

      let photoSent = false;
      const photoToSend = (ad.telegramPhotoIds && ad.telegramPhotoIds.length > 0)
        ? ad.telegramPhotoIds[0]
        : (ad.images && ad.images.length > 0 && !ad.images[0].includes('api.telegram.org'))
          ? (ad.images[0].startsWith('/') ? `${baseUrl}${ad.images[0]}` : ad.images[0])
          : null;

      if (photoToSend) {
        try {
          await ctx.replyWithPhoto(photoToSend, {
            caption: text,
            parse_mode: 'HTML',
            reply_markup: kb
          });
          photoSent = true;
        } catch (_) {
          photoSent = false;
        }
      }

      if (!photoSent) {
        await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
      }
    }

    // Bottom action bar
    const bottomKb = new InlineKeyboard();
    if (ads.length > 5) {
      bottomKb.webApp(`🌐 Saytda barchasini koʻrish (${ads.length} ta)`, baseUrl).row();
    }
    bottomKb.text('🔄 Yangi qidiruv', 'srch_restart');

    await ctx.reply(`Qidiruv yakunlandi:`, { reply_markup: bottomKb });
  }

  // User Ads Unified Menu (E'lonlarim)
  const handleMyAdsMenu = async (ctx: MyContext) => {
    resetSessionFlow(ctx);
    const userId = ctx.from?.id;
    if (!userId) return;
    const username = ctx.from?.username;

    const activeAds = db.getUserAds(userId, username);
    const pendingAds = db.getUserPendingAds(userId, username);

    const text = `📋 <b>SIZNING EʼLONLARINGIZ BOSHQARUVI</b>\n\n` +
      `Quyidagi boʻlimlardan birini tanlang:\n\n` +
      `🟢 <b>Faol eʼlonlaringiz:</b> ${activeAds.length} ta (Kanal va saytda faol turgan eʼlonlar)\n` +
      `⏳ <b>Kutilayotgan eʼlonlaringiz:</b> ${pendingAds.length} ta (Doʻstlar toʻplanishi yoki toʻlov kutilmoqda)`;

    const kb = new InlineKeyboard()
      .text(`🟢 Faol eʼlonlar (${activeAds.length})`, 'view_active_ads')
      .text(`⏳ Kutilayotgan (${pendingAds.length})`, 'view_pending_ads').row()
      .text('➕ Yangi eʼlon berish', 'start_sell');

    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
  };

  bot.hears(['📋 Eʼlonlarim', 'Eʼlonlarim', 'E\'lonlarim', '📋 Mening eʼlonlarim', 'Faol eʼlonlarim', 'Kutilayotgan eʼlonlarim'], handleMyAdsMenu);
  bot.command(['elonlarim', 'myads', 'faolelonlarim', 'kutilayotgan'], handleMyAdsMenu);
  bot.callbackQuery('my_ads_menu', async (ctx) => {
    await ctx.answerCallbackQuery();
    await handleMyAdsMenu(ctx);
  });
  bot.callbackQuery('view_active_ads', async (ctx) => {
    await ctx.answerCallbackQuery();
    await showUserAds(ctx);
  });
  bot.callbackQuery('view_pending_ads', async (ctx) => {
    await ctx.answerCallbackQuery();
    await showPendingAds(ctx);
  });

  // View User's Active Ads with views count
  const showUserAds = async (ctx: MyContext) => {
    const userId = ctx.from?.id;
    if (!userId) return;
    const username = ctx.from?.username;

    const userAds = db.getUserAds(userId, username);
    if (userAds.length === 0) {
      const kb = new InlineKeyboard()
        .text('➕ Yangi eʼlon berish', 'start_sell');
      await ctx.reply(
        `📭 <b>Sizda hozircha faol eʼlonlar mavjud emas.</b>\n\n` +
        `Yangi mahsulotingizni sotish uchun quyidagi tugmani bosing:`,
        { parse_mode: 'HTML', reply_markup: kb }
      );
      return;
    }

    await ctx.reply(`📋 <b>Sizning faol eʼlonlaringiz (${userAds.length} ta):</b>\n<i>Quyida har bir eʼloningiz va uni nechta xaridor koʻrgani koʻrsatilgan:</i>`, { parse_mode: 'HTML' });

    for (const ad of userAds) {
      const price = `${Number(ad.price).toLocaleString('uz-UZ')} ${ad.currency === 'USD' ? '$' : "so'm"}`;
      const text = `🛍 <b>${escapeHtml(ad.title)}</b>\n\n` +
        `💰 <b>Narxi:</b> ${price}\n` +
        `📍 <b>Hudud:</b> ${ad.region}\n` +
        `👁 <b>Koʻrishlar soni:</b> <b>${ad.views} marta koʻrildi</b> 🔥\n` +
        `📅 <b>Sana:</b> ${new Date(ad.createdAt).toLocaleDateString('uz-UZ')}\n` +
        `Holati: <b>Faol ✅</b>`;

      const kb = new InlineKeyboard()
        .text(`✏️ Tahrirlash`, `edit_ad_${ad.id}`)
        .text(`🗑 Sotildi (Oʻchirish)`, `sold_ad_${ad.id}`);

      let photoSent = false;
      const baseUrl = getPublicBaseUrl();
      const photoToSend = (ad.telegramPhotoIds && ad.telegramPhotoIds.length > 0)
        ? ad.telegramPhotoIds[0]
        : (ad.images && ad.images.length > 0 && !ad.images[0].includes('api.telegram.org'))
          ? (ad.images[0].startsWith('/') ? `${baseUrl}${ad.images[0]}` : ad.images[0])
          : null;

      if (photoToSend) {
        try {
          await ctx.replyWithPhoto(photoToSend, { caption: text, parse_mode: 'HTML', reply_markup: kb });
          photoSent = true;
        } catch (_) {
          photoSent = false;
        }
      }

      if (!photoSent) {
        await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
      }
    }
  };

  bot.callbackQuery(/^sold_ad_(.+)$/, async (ctx) => {
    const adId = ctx.match[1];
    const ad = db.getAdById(adId);
    if (ad) {
      db.deleteUserAd(adId);
      if (ad.channelPostId) {
        channelPublisher.markChannelPostAsSold(ad).catch(() => {});
      }
      await ctx.answerCallbackQuery({ text: "E'lon 'Sotildi' deb belgilandi va saytdan olindi!" });
      await ctx.reply(`✅ <b>«${escapeHtml(ad.title)}»</b> eʼloningiz muvaffaqiyatli 'Sotildi' deb belgilandi va faol eʼlonlar hamda saytdan olindi.`, { parse_mode: 'HTML' });
    } else {
      await ctx.answerCallbackQuery({ text: "E'lon topilmadi" });
    }
  });

  // ==========================================
  // ✏️ STEP-BY-STEP AD EDITING WIZARD
  // ==========================================
  bot.callbackQuery(/^edit_ad_(.+)$/, async (ctx) => {
    const adId = ctx.match[1];
    await ctx.answerCallbackQuery();

    const ad = db.getAdById(adId);
    if (!ad) {
      await ctx.reply("❌ Eʼlon topilmadi.");
      return;
    }

    ctx.session.editAdId = ad.id;
    ctx.session.editDraft = {
      categoryId: ad.categoryId,
      title: ad.title,
      price: ad.price,
      currency: ad.currency,
      isNegotiable: ad.isNegotiable,
      description: ad.description,
      region: ad.region,
      phone: ad.phone,
      telegram: ad.telegram,
      attributes: { ...(ad.attributes || {}) },
      images: [...(ad.images || [])],
      telegramPhotoIds: [...(ad.telegramPhotoIds || [])]
    };

    await askEditTitle(ctx);
  });

  async function askEditTitle(ctx: MyContext) {
    ctx.session.step = 'edit_title';
    const draft = ctx.session.editDraft;
    const currentTitle = draft?.title || '';

    const kb = new InlineKeyboard()
      .text('⏭ Oʻzgarishsiz qoldirish', 'edit_skip_title').row()
      .text('❌ Tahrirlashni bekor qilish', 'edit_cancel');

    await ctx.reply(
      `✏️ <b>EʼLONNI TAHRIRLASH — 1/6: Sarlavha</b>\n\n` +
      `📌 Hozirgi sarlavha:\n<b>${escapeHtml(currentTitle)}</b>\n\n` +
      `<i>Yangi sarlavhani yozib yuboring yoki oʻzgarishsiz qoldirish uchun pastdagi tugmani bosing:</i>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  }

  async function askEditPrice(ctx: MyContext) {
    ctx.session.step = 'edit_price';
    const draft = ctx.session.editDraft;
    const priceText = `${Number(draft?.price || 0).toLocaleString('uz-UZ')} ${draft?.currency === 'USD' ? '$' : "so'm"}`;

    const kb = new InlineKeyboard()
      .text('⏭ Oʻzgarishsiz qoldirish', 'edit_skip_price').row()
      .text('❌ Tahrirlashni bekor qilish', 'edit_cancel');

    await ctx.reply(
      `💰 <b>EʼLONNI TAHRIRLASH — 2/6: Narx</b>\n\n` +
      `📌 Hozirgi narxi: <b>${priceText}</b>\n\n` +
      `<i>Yangi narxni yozing (masalan: <code>1500000</code> yoki <code>150 $</code>) yoki oʻzgarishsiz qoldirish tugmasini bosing:</i>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  }

  async function askEditDesc(ctx: MyContext) {
    ctx.session.step = 'edit_desc';
    const draft = ctx.session.editDraft;
    const desc = draft?.description || "Tavsif yo'q";

    const kb = new InlineKeyboard()
      .text('⏭ Oʻzgarishsiz qoldirish', 'edit_skip_desc').row()
      .text('❌ Tahrirlashni bekor qilish', 'edit_cancel');

    await ctx.reply(
      `📝 <b>EʼLONNI TAHRIRLASH — 3/6: Tavsif</b>\n\n` +
      `📌 Hozirgi tavsif:\n<i>${escapeHtml(desc)}</i>\n\n` +
      `<i>Yangi tavsif matnini yozib yuboring yoki oʻzgarishsiz qoldirish tugmasini bosing:</i>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  }

  async function askEditRegion(ctx: MyContext) {
    ctx.session.step = 'edit_region';
    const draft = ctx.session.editDraft;

    const kb = new InlineKeyboard();
    UZBEK_REGIONS.forEach((reg, idx) => {
      kb.text(reg, `edit_reg_${idx}`);
      if (idx % 2 === 1) kb.row();
    });
    if (UZBEK_REGIONS.length % 2 !== 0) kb.row();
    kb.text('⏭ Oʻzgarishsiz qoldirish', 'edit_skip_region').row();
    kb.text('❌ Tahrirlashni bekor qilish', 'edit_cancel');

    await ctx.reply(
      `📍 <b>EʼLONNI TAHRIRLASH — 4/6: Hudud</b>\n\n` +
      `📌 Hozirgi hudud: <b>${escapeHtml(draft?.region || '')}</b>\n\n` +
      `<i>Yangi hududni tanlang yoki oʻzgarishsiz qoldirish tugmasini bosing:</i>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  }

  async function askEditPhone(ctx: MyContext) {
    ctx.session.step = 'edit_phone';
    const draft = ctx.session.editDraft;

    const kb = new InlineKeyboard()
      .text('⏭ Oʻzgarishsiz qoldirish', 'edit_skip_phone').row()
      .text('❌ Tahrirlashni bekor qilish', 'edit_cancel');

    await ctx.reply(
      `📞 <b>EʼLONNI TAHRIRLASH — 5/6: Bogʻlanish (Telefon)</b>\n\n` +
      `📌 Hozirgi telefon: <b>${escapeHtml(draft?.phone || '')}</b>\n` +
      `📌 Telegram: <b>@${escapeHtml((draft?.telegram || '').replace('@', ''))}</b>\n\n` +
      `<i>Yangi telefon raqamini yozing (masalan: <code>+998901234567</code>) yoki oʻzgarishsiz qoldirish tugmasini bosing:</i>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  }

  async function askEditPhotos(ctx: MyContext) {
    ctx.session.step = 'edit_photos';
    const draft = ctx.session.editDraft;
    const photoCount = (draft?.images || []).length;

    const kb = new InlineKeyboard()
      .text('⏭ Oʻzgarishsiz qoldirish', 'edit_skip_photos').row()
      .text('❌ Tahrirlashni bekor qilish', 'edit_cancel');

    await ctx.reply(
      `📸 <b>EʼLONNI TAHRIRLASH — 6/6: Rasmlar</b>\n\n` +
      `📌 Hozirgi rasmlar soni: <b>${photoCount} ta</b>\n\n` +
      `<i>Yangi rasm yuborishingiz mumkin (yuborilgan rasmlar avtomatik siqiladi) yoki mavjud rasmlarni oʻzgarishsiz qoldirish uchun pastdagi tugmani bosing:</i>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  }

  async function showEditPreviewAndConfirm(ctx: MyContext) {
    ctx.session.step = 'edit_preview';
    const d = ctx.session.editDraft;
    if (!d) return;

    const priceText = `${Number(d.price).toLocaleString('uz-UZ')} ${d.currency === 'USD' ? '$' : "so'm"}${d.isNegotiable ? ' (Kelishiladi)' : ''}`;
    let text = `✨ <b>TAHRIRLANGAN TOʻLIQ EʼLONINGIZ:</b>\n\n` +
      `🛍 <b>Sarlavha:</b> ${escapeHtml(d.title || '')}\n` +
      `💰 <b>Narxi:</b> ${priceText}\n` +
      `📍 <b>Hudud:</b> ${escapeHtml(d.region || '')}\n\n`;

    if (d.attributes && Object.keys(d.attributes).length > 0) {
      text += `📋 <b>XUSUSIYATLAR:</b>\n`;
      for (const [k, v] of Object.entries(d.attributes)) {
        text += `• <b>${escapeHtml(formatKeyLabel(k, d.categoryId))}:</b> ${escapeHtml(String(v))}\n`;
      }
      text += `\n`;
    }

    if (d.description) {
      text += `📝 <b>Tavsif:</b>\n${escapeHtml(d.description)}\n\n`;
    }

    text += `📞 <b>Telefon:</b> <code>${escapeHtml(d.phone || '')}</code>\n` +
      `✈️ <b>Telegram:</b> @${escapeHtml((d.telegram || '').replace('@', ''))}\n\n` +
      `📸 <b>Rasmlar soni:</b> ${(d.images || []).length} ta\n\n` +
      `⚠️ <i>Barcha maʼlumotlar toʻgʻrimi? Oʻzgarishlarni tasdiqlaysizmi?</i>`;

    const kb = new InlineKeyboard()
      .text('✅ Oʻzgarishlarni saqlash', 'edit_confirm_save').row()
      .text('✏️ Boshidan tahrirlash', 'edit_restart')
      .text('❌ Bekor qilish', 'edit_cancel');

    const baseUrl = getPublicBaseUrl();
    const photoToSend = (d.telegramPhotoIds && d.telegramPhotoIds.length > 0)
      ? d.telegramPhotoIds[0]
      : (d.images && d.images.length > 0 && !d.images[0].includes('api.telegram.org'))
        ? (d.images[0].startsWith('/') ? `${baseUrl}${d.images[0]}` : d.images[0])
        : null;

    let photoSent = false;
    if (photoToSend) {
      try {
        await ctx.replyWithPhoto(photoToSend, { caption: text, parse_mode: 'HTML', reply_markup: kb });
        photoSent = true;
      } catch (_) {
        photoSent = false;
      }
    }

    if (!photoSent) {
      await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
    }
  }

  // Edit skip & action callbacks
  bot.callbackQuery('edit_skip_title', async (ctx) => {
    await ctx.answerCallbackQuery();
    await askEditPrice(ctx);
  });

  bot.callbackQuery('edit_skip_price', async (ctx) => {
    await ctx.answerCallbackQuery();
    await askEditDesc(ctx);
  });

  bot.callbackQuery('edit_skip_desc', async (ctx) => {
    await ctx.answerCallbackQuery();
    await askEditRegion(ctx);
  });

  bot.callbackQuery('edit_skip_region', async (ctx) => {
    await ctx.answerCallbackQuery();
    await askEditPhone(ctx);
  });

  bot.callbackQuery(/^edit_reg_(\d+)$/, async (ctx) => {
    const regIdx = parseInt(ctx.match[1], 10);
    if (UZBEK_REGIONS[regIdx] && ctx.session.editDraft) {
      ctx.session.editDraft.region = UZBEK_REGIONS[regIdx];
    }
    await ctx.answerCallbackQuery({ text: `Tanlandi: ${UZBEK_REGIONS[regIdx]}` });
    await askEditPhone(ctx);
  });

  bot.callbackQuery('edit_skip_phone', async (ctx) => {
    await ctx.answerCallbackQuery();
    await askEditPhotos(ctx);
  });

  bot.callbackQuery('edit_skip_photos', async (ctx) => {
    await ctx.answerCallbackQuery();
    await showEditPreviewAndConfirm(ctx);
  });

  bot.callbackQuery('edit_photos_done', async (ctx) => {
    await ctx.answerCallbackQuery();
    await showEditPreviewAndConfirm(ctx);
  });

  bot.callbackQuery('edit_restart', async (ctx) => {
    await ctx.answerCallbackQuery();
    await askEditTitle(ctx);
  });

  bot.callbackQuery('edit_cancel', async (ctx) => {
    await ctx.answerCallbackQuery({ text: "Tahrirlash bekor qilindi" });
    ctx.session.editAdId = undefined;
    ctx.session.editDraft = undefined;
    ctx.session.step = 'idle';
    await ctx.reply("❌ Tahrirlash bekor qilindi. Eʼloningiz oʻzgarishsiz qoldi.", {
      reply_markup: getMainInlineKeyboard(webAppUrl)
    });
  });

  bot.callbackQuery('edit_confirm_save', async (ctx) => {
    const adId = ctx.session.editAdId;
    const draft = ctx.session.editDraft;
    if (!adId || !draft) {
      await ctx.answerCallbackQuery({ text: "Xatolik: e'lon topilmadi" });
      return;
    }

    await ctx.answerCallbackQuery({ text: "Oʻzgarishlar saqlanmoqda..." });

    if (Array.isArray(draft.images)) {
      draft.images = draft.images.slice(0, MAX_AD_PHOTOS);
    }
    if (Array.isArray(draft.telegramPhotoIds)) {
      draft.telegramPhotoIds = draft.telegramPhotoIds.slice(0, MAX_AD_PHOTOS);
    }
    const updated = db.updateAd(adId, draft);
    if (updated && updated.channelPostId) {
      await channelPublisher.updateChannelPost(updated, webAppUrl);
    }

    ctx.session.editAdId = undefined;
    ctx.session.editDraft = undefined;
    ctx.session.step = 'idle';

    await ctx.reply(
      `🎉 <b>TABRIKLAYMIZ! EʼLONINGIZ MUVAFFAQIYATLI YANGILANDI!</b>\n\n` +
      `Barcha yangilangan maʼlumotlar saytda hamda Telegram kanalida darhol aks ettirildi! 🚀`,
      {
        parse_mode: 'HTML',
        reply_markup: getMainInlineKeyboard(webAppUrl)
      }
    );
  });

  // Start "Sotish" wizard
  async function startSellFlow(ctx: MyContext) {
    resetSessionFlow(ctx);
    const userId = ctx.from?.id;

    if (userId && !isAdminUser(userId)) {
      const subCheck = await checkUserSubscriptions(userId, ctx);
      if (!subCheck.passed) {
        const kb = new InlineKeyboard();
        subCheck.unjoined.forEach((chan, i) => {
          const label = chan.isJoinRequest
            ? `🔒 ${i + 1}-Kanalga aʼzo boʻlish (Zayavka)`
            : `📢 ${i + 1}-Kanalga aʼzo boʻlish`;
          kb.url(label, chan.inviteLink).row();
        });
        kb.text('🔄 Aʼzo boʻldim, tekshirish', 'check_sub_and_start_sell');

        await ctx.reply(
          `⚠️ <b>Eʼlon berish uchun homiy kanalimizga obuna boʻlishingiz kerak!</b>\n\n` +
          `Quyidagi kanalimizga obuna boʻling (yoki zayavka yuboring), soʻng «🔄 Aʼzo boʻldim, tekshirish» tugmasini bosing:`,
          { parse_mode: 'HTML', reply_markup: kb }
        );
        return;
      }
    }

    ctx.session = {
      step: 'choose_category',
      attributes: {},
      images: [],
      telegramPhotoIds: []
    };

    const keyboard = new InlineKeyboard();
    const categories = db.getCategories();
    categories.forEach((cat, index) => {
      keyboard.text(cat.name, `cat_${cat.id}`);
      if (index % 2 === 1) keyboard.row();
    });

    await ctx.reply(
      "🛍 <b>Nimani sotmoqchisiz yoki reklama qilmoqchisiz?</b>\n\nIltimos, mahsulotingizga mos toifani tanlang:",
      { parse_mode: 'HTML', reply_markup: keyboard }
    );
  }

  bot.callbackQuery('check_sub_and_start_sell', async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;
    await ctx.answerCallbackQuery();

    const subCheck = await checkUserSubscriptions(userId, ctx);
    if (!subCheck.passed) {
      await ctx.reply("❌ Siz hali barcha majburiy kanallarga aʼzo boʻlmadingiz (yoki zayavka yubormadingiz). Iltimos, aʼzo boʻlib qayta tekshiring!");
      return;
    }
    await ctx.reply("✅ Obunangiz tasdiqlandi!");
    await startSellFlow(ctx);
  });

  bot.callbackQuery('check_sub_and_start_search', async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;
    await ctx.answerCallbackQuery();

    const subCheck = await checkUserSubscriptions(userId, ctx);
    if (!subCheck.passed) {
      await ctx.reply("❌ Siz hali barcha majburiy kanallarga aʼzo boʻlmadingiz (yoki zayavka yubormadingiz). Iltimos, aʼzo boʻlib qayta tekshiring!");
      return;
    }
    await ctx.reply("✅ Obunangiz tasdiqlandi!");
    await startSearch(ctx);
  });

  bot.hears(['🛍 Sotish', 'Sotish', '🛍 Sotish (Eʼlon berish)', 'Sotish (Eʼlon berish)', '/sotish', '/sell'], startSellFlow);
  bot.callbackQuery('start_sell', async (ctx) => {
    await ctx.answerCallbackQuery();
    await startSellFlow(ctx);
  });

  // Category chosen
  bot.callbackQuery(/^cat_(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    const category = db.getCategoryById(catId) || CATEGORIES.find(c => c.id === catId);
    if (!category) return;

    ctx.session.categoryId = catId;
    ctx.session.step = 'category_fields';
    ctx.session.currentFieldIndex = 0;
    ctx.session.attributes = {};

    await askCategoryField(ctx, category, 0);
  });

  // Dynamic field asking
  async function askCategoryField(ctx: MyContext, category: any, fieldIndex: number) {
    if (fieldIndex >= category.fields.length) {
      ctx.session.step = 'enter_title';
      await ctx.reply(`🏷 <b>Mahsulot yoki eʼlonning qisqa sarlavhasini yozing:</b>\n(Masalan: <i>iPhone 15 Pro Max 256GB Natural</i> yoki <i>Gentra 3-pozitsiya Elegant Plus 2022</i>)`, {
        parse_mode: 'HTML'
      });
      return;
    }

    const field = category.fields[fieldIndex];
    let prompt = `📋 <b>${escapeHtml(field.label)}:</b>\n`;
    if (field.helpText) {
      prompt += `<i>${escapeHtml(field.helpText)}</i>\n`;
    }

    if (field.type === 'select' && field.options) {
      const keyboard = new InlineKeyboard();
      let renderedCount = 0;
      field.options.forEach((opt: string, i: number) => {
        if (field.allowCustom && opt.trim().toLowerCase() === 'boshqa') {
          return;
        }
        keyboard.text(opt, `field_${fieldIndex}_${i}`);
        renderedCount++;
        if (renderedCount % 2 === 0) keyboard.row();
      });
      if (renderedCount % 2 !== 0) keyboard.row();
      if (field.allowCustom) {
        keyboard.text('✍️ Boshqa', `field_${fieldIndex}_custom`).row();
      }
      if (!field.required) {
        keyboard.text("Keyingisi (Oʻtkazib yuborish) ⏭", `field_${fieldIndex}_skip`);
      }
      await ctx.reply(prompt, { parse_mode: 'HTML', reply_markup: keyboard });
    } else {
      if (!field.required) {
        const keyboard = new InlineKeyboard().text("Oʻtkazib yuborish ⏭", `field_${fieldIndex}_skip`);
        await ctx.reply(prompt + `\n<i>Agar kiritishni xohlamasangiz, pastdagi oʻtkazib yuborishni bosing:</i>`, {
          parse_mode: 'HTML',
          reply_markup: keyboard
        });
      } else {
        await ctx.reply(prompt + `\nIltimos, maʼlumotni xabar sifatida yozib yuboring:`, { parse_mode: 'HTML' });
      }
    }
  }

  // Field select callback
  bot.callbackQuery(/^field_(\d+)_(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const fieldIndex = parseInt(ctx.match[1]);
    const optionIndexStr = ctx.match[2];

    const category = db.getCategoryById(ctx.session.categoryId || '') || CATEGORIES.find(c => c.id === ctx.session.categoryId);
    if (!category) return;
    const field = category.fields[fieldIndex];

    if (optionIndexStr === 'skip') {
      ctx.session.currentFieldIndex = fieldIndex + 1;
      await askCategoryField(ctx, category, ctx.session.currentFieldIndex);
      return;
    }

    if (optionIndexStr === 'custom') {
      if (!field || !field.allowCustom) {
        await ctx.reply(`👆 Iltimos, «${escapeHtml(field?.label || 'Xususiyat')}» uchun yuqoridagi variantlardan birini tanlang.`, { parse_mode: 'HTML' });
        return;
      }
      ctx.session.step = 'category_fields';
      ctx.session.currentFieldIndex = fieldIndex;
      const kb = !field.required
        ? new InlineKeyboard().text("Keyingisi (Oʻtkazib yuborish) ⏭", `field_${fieldIndex}_skip`)
        : undefined;
      await ctx.reply(
        `✍️ <b>«${escapeHtml(field.label)}» ni qoʻlda kiriting:</b>\n\n` +
        `<i>Oʻzingiz kiritmoqchi boʻlgan qiymatni xabar sifatida yozib yuboring:</i>`,
        { parse_mode: 'HTML', ...(kb ? { reply_markup: kb } : {}) }
      );
      return;
    }

    const optionIndex = parseInt(optionIndexStr);
    if (field && field.options && field.options[optionIndex]) {
      ctx.session.attributes[field.id] = field.options[optionIndex];
    }

    ctx.session.currentFieldIndex = fieldIndex + 1;
    await askCategoryField(ctx, category, ctx.session.currentFieldIndex);
  });

  // Handle Photo Uploads with Compression & Space Optimization
  bot.on(':photo', async (ctx) => {
    // 1. Payment receipt photo handler
    if (ctx.session.step === 'wait_payment_receipt' && ctx.session.paymentAdId) {
      const photos = ctx.message?.photo;
      if (!photos || photos.length === 0) return;
      const bestPhoto = photos[photos.length - 1];
      const adId = ctx.session.paymentAdId;
      const ad = db.getAdById(adId);
      const userId = ctx.from?.id;
      const userName = ctx.from?.first_name || 'Foydalanuvchi';
      const userHandle = ctx.from?.username ? `@${ctx.from.username}` : `(username yoʻq)`;
      const settings = db.getSettings();

      ctx.session.step = 'idle';
      ctx.session.paymentAdId = undefined;

      await ctx.reply(
        `✅ <b>Toʻlov chekingiz qabul qilindi!</b>\n\n` +
        `Chek admin tekshiruviga yuborildi. Admin tasdiqlashi bilan eʼloningiz «Sot va Top» kanali hamda saytiga joylashtiriladi va sizga xabar keladi.`,
        {
          parse_mode: 'HTML',
          reply_markup: getMainInlineKeyboard(webAppUrl)
        }
      );

      // Send photo and payment review card to admin payment channel
      if (ad && userId) {
        const caption =
          `💳 <b>YANGI TOʻLOV CHEKI!</b>\n\n` +
          `👤 <b>Foydalanuvchi:</b> ${escapeHtml(userName)} (${userHandle}) [ID: <code>${userId}</code>]\n` +
          `📦 <b>Eʼlon:</b> «${escapeHtml(ad.title)}» (ID: <code>${ad.id}</code>)\n` +
          `💰 <b>Mahsulot narxi:</b> ${ad.price.toLocaleString('uz-UZ')} ${ad.currency}\n` +
          `💵 <b>Toʻlanishi kerak boʻlgan summa:</b> <b>${settings.adPrice.toLocaleString('uz-UZ')} soʻm</b>\n` +
          `📍 <b>Hudud:</b> ${ad.region}\n` +
          `📞 <b>Telefon:</b> ${ad.phone}\n` +
          `✈️ <b>Telegram:</b> @${ad.telegram}\n\n` +
          `<i>Quyidagi tugmalar orqali toʻlovni tasdiqlang yoki bekor qiling:</i>`;

        const kb = new InlineKeyboard()
          .text("✅ Tasdiqlash", `admin_pay_ok:${ad.id}:${userId}`)
          .text("❌ Bekor qilish", `admin_pay_rej:${ad.id}:${userId}`);

        try {
          await ctx.api.sendPhoto(ADMIN_PAYMENT_CHANNEL_ID, bestPhoto.file_id, {
            caption,
            parse_mode: 'HTML',
            reply_markup: kb
          });
          console.log(`[Payment Receipt] Chek kanalga (${ADMIN_PAYMENT_CHANNEL_ID}) yuborildi: ${ad.id}`);
        } catch (err: any) {
          console.error(`[Admin Channel Error] To'lov cheki kanalga (${ADMIN_PAYMENT_CHANNEL_ID}) yuborilmadi:`, err.message);
        }
      }
      return;
    }

    // 2. Edit ad photos handler
    if (ctx.session.step === 'edit_photos') {
      const photos = ctx.message?.photo;
      if (!photos || photos.length === 0) return;
      const bestPhoto = photos[photos.length - 1];
      const mediaGroupId = (ctx.message as any)?.media_group_id as string | undefined;

      ctx.session.editDraft = ctx.session.editDraft || {};
      ctx.session.editDraft.telegramPhotoIds = ctx.session.editDraft.telegramPhotoIds || [];
      ctx.session.editDraft.images = ctx.session.editDraft.images || [];

      // If previous ad only had default placeholder banner, replace it once user uploads real photo
      if (
        ctx.session.editDraft.telegramPhotoIds.length === 0 &&
        ctx.session.editDraft.images.length === 1 &&
        ctx.session.editDraft.images[0].includes('images.unsplash.com')
      ) {
        ctx.session.editDraft.images = [];
      }

      const existingCount = Math.max(
        ctx.session.editDraft.telegramPhotoIds.length,
        ctx.session.editDraft.images.length
      );
      if (existingCount >= MAX_AD_PHOTOS) {
        if (shouldSendPhotoLimitWarning(ctx.from?.id, mediaGroupId, 'edit_photos')) {
          const kb = new InlineKeyboard()
            .text(`✅ Rasmlar yetarli (${MAX_AD_PHOTOS} ta) -> Koʻrib chiqish`, 'edit_photos_done').row()
            .text('❌ Bekor qilish', 'edit_cancel');
          await ctx.reply(
            `⚠️ <b>7 tadan koʻp rasm yuklab boʻlmaydi!</b>\n\nDastlabki ${MAX_AD_PHOTOS} ta rasm saqlandi. Davom etish uchun pastdagi tugmani bosing:`,
            { parse_mode: 'HTML', reply_markup: kb }
          );
        }
        return;
      }

      ctx.session.editDraft.telegramPhotoIds.push(bestPhoto.file_id);
      ctx.session.editDraft.images.push(`/api/tg-photo/${bestPhoto.file_id}`);

      const totalPhotos = ctx.session.editDraft.images.length;
      const kb = new InlineKeyboard()
        .text(`✅ Rasmlar yetarli (${totalPhotos} ta) -> Koʻrib chiqish`, 'edit_photos_done').row()
        .text('❌ Bekor qilish', 'edit_cancel');

      await ctx.reply(
        `📸 <b>Yangi rasm qabul qilindi va saqlandi (Jami: ${totalPhotos}/${MAX_AD_PHOTOS} ta).</b>\n\n` +
        `Yana rasm yuborishingiz yoki yakunlash uchun pastdagi tugmani bosishingiz mumkin:`,
        { parse_mode: 'HTML', reply_markup: kb }
      );
      return;
    }

    if (ctx.session.step !== 'upload_photos') {
      return;
    }

    const photos = ctx.message?.photo;
    if (!photos || photos.length === 0) return;
    const mediaGroupId = (ctx.message as any)?.media_group_id as string | undefined;

    ctx.session.telegramPhotoIds = ctx.session.telegramPhotoIds || [];
    ctx.session.images = ctx.session.images || [];

    if (ctx.session.telegramPhotoIds.length >= MAX_AD_PHOTOS) {
      if (shouldSendPhotoLimitWarning(ctx.from?.id, mediaGroupId, 'upload_photos')) {
        const finishKb = new InlineKeyboard()
          .text(`✅ Rasmlar yetarli (${MAX_AD_PHOTOS} ta yuklandi) -> Davom etish`, 'finish_photos');
        await ctx.reply(
          `⚠️ <b>7 tadan koʻp rasm yuklab boʻlmaydi!</b>\n\nDastlabki <b>${MAX_AD_PHOTOS} ta</b> rasmingiz saqlandi. Davom etish uchun quyidagi tugmani bosing:`,
          { parse_mode: 'HTML', reply_markup: finishKb }
        );
      }
      return;
    }

    // Highest resolution photo file_id (stored permanently on Telegram servers - 0 MB disk usage!)
    const bestPhoto = photos[photos.length - 1];
    ctx.session.telegramPhotoIds.push(bestPhoto.file_id);
    ctx.session.images.push(`/api/tg-photo/${bestPhoto.file_id}`);

    const currentCount = ctx.session.telegramPhotoIds.length;

    const finishKb = new InlineKeyboard()
      .text(`✅ Rasmlar yetarli (${currentCount} ta yuklandi) -> Davom etish`, 'finish_photos');

    await ctx.reply(`📸 <b>Rasm qabul qilindi (${currentCount}/${MAX_AD_PHOTOS} ta).</b>\nSiz yana rasm yuborishingiz yoki quyidagi tugmani bosib davom etishingiz mumkin:`, {
      parse_mode: 'HTML',
      reply_markup: finishKb
    });
  });

  async function enforceMinPhotosBeforeProceeding(ctx: MyContext): Promise<boolean> {
    const isJobs = ctx.session.categoryId === 'jobs';
    const photoCount = ctx.session.telegramPhotoIds?.length || 0;
    if (!isJobs && photoCount < 1) {
      await ctx.reply(
        `❌ <b>Ushbu boʻlimda kamida 1 ta rasm yuklash majburiy!</b>\n\n` +
        `Iltimos, davom etish uchun mahsulotingizning fotosuratini yuboring (1 tadan ${MAX_AD_PHOTOS} tagacha).`,
        { parse_mode: 'HTML' }
      );
      return false;
    }
    return true;
  }

  // Skip or Finish photos
  bot.hears(['⏭ Rasmsiz davom etish', /^✅ Rasmlar yetarli/], async (ctx) => {
    if (ctx.session.step === 'upload_photos') {
      if (!(await enforceMinPhotosBeforeProceeding(ctx))) return;
      await proceedToContacts(ctx);
    }
  });

  bot.callbackQuery('skip_photos', async (ctx) => {
    await ctx.answerCallbackQuery();
    if (ctx.session.step === 'upload_photos') {
      if (!(await enforceMinPhotosBeforeProceeding(ctx))) return;
      await proceedToContacts(ctx);
    }
  });

  bot.callbackQuery('finish_photos', async (ctx) => {
    await ctx.answerCallbackQuery();
    if (ctx.session.step === 'upload_photos') {
      if (!(await enforceMinPhotosBeforeProceeding(ctx))) return;
      await proceedToContacts(ctx);
    }
  });

  async function proceedToContacts(ctx: MyContext) {
    ctx.session.step = 'enter_phone';
    const contactKb = new Keyboard()
      .requestContact('📱 Telefon raqamimni yuborish')
      .oneTime()
      .resized();

    await ctx.reply(`📞 <b>Bogʻlanish uchun telefon raqamingizni kiriting:</b>\nQuyidagi tugmani bosing yoki raqamingizni <code>+998901234567</code> formatida yozing:`, {
      parse_mode: 'HTML',
      reply_markup: contactKb
    });
  }

  // Handle Contact button share
  bot.on(':contact', async (ctx) => {
    if (ctx.session.step === 'enter_phone') {
      const phone = ctx.message?.contact?.phone_number;
      if (phone) {
        ctx.session.phone = phone.startsWith('+') ? phone : `+${phone}`;
        await ctx.reply(`✅ Telefon raqamingiz qabul qilindi.`, {
          reply_markup: { remove_keyboard: true }
        });
        await proceedToTelegramUsername(ctx);
      }
    }
  });

  async function proceedToTelegramUsername(ctx: MyContext) {
    ctx.session.step = 'enter_telegram';
    const tgUsername = ctx.from?.username;

    const keyboard = new InlineKeyboard();
    if (tgUsername) {
      keyboard.text(`✅ @${tgUsername} sifatida qoldirish`, 'use_my_telegram').row();
    }
    keyboard.text("Boshqa Telegram nom kiritish", 'enter_custom_telegram');

    await ctx.reply(
      `✈️ <b>Telegram orqali bogʻlanish:</b>\n\nXaridorlar sizga Telegramdan yozishi uchun profil nomingizni tasdiqlang:`,
      { parse_mode: 'HTML', reply_markup: keyboard }
    );
  }

  bot.callbackQuery('use_my_telegram', async (ctx) => {
    await ctx.answerCallbackQuery();
    if (ctx.from?.username) {
      ctx.session.telegram = ctx.from.username;
      await showAdPreview(ctx);
    } else {
      await ctx.reply("Sizda username yoʻq ekan, iltimos boshqa nom yozing:");
    }
  });

  bot.callbackQuery('enter_custom_telegram', async (ctx) => {
    await ctx.answerCallbackQuery();
    ctx.session.step = 'enter_telegram';
    await ctx.reply("Iltimos, Telegram username yoki telefon raqamingizni yozing (masalan: <code>sardor_uz</code>):", { parse_mode: 'HTML' });
  });

  // Handle Text inputs
  bot.on('message:text', async (ctx) => {
    const text = ctx.message.text.trim();
    const step = ctx.session.step;

    // Search keyword handler
    if (step === 'search_enter_keyword') {
      ctx.session.searchQuery = ctx.session.searchQuery || {};
      ctx.session.searchQuery.keyword = text;
      ctx.session.step = 'idle';
      await executeSearch(ctx);
      return;
    }

    // Search max price handler
    if (step === 'search_enter_max_price') {
      const num = parseFloat(text.replace(/[^\d.]/g, ''));
      ctx.session.searchQuery = ctx.session.searchQuery || {};
      if (!isNaN(num) && num > 0) {
        ctx.session.searchQuery.maxPrice = num;
      }
      ctx.session.step = 'idle';
      await executeSearch(ctx);
      return;
    }

    // ==========================================
    // Edit flow text inputs
    // ==========================================
    if (step === 'edit_title') {
      if (await rejectIfProhibitedLink(ctx, text)) return;
      if (ctx.session.editDraft) {
        ctx.session.editDraft.title = text;
      }
      await askEditPrice(ctx);
      return;
    }

    if (step === 'edit_price') {
      const isUsd = text.includes('$') || text.toLowerCase().includes('usd') || text.toLowerCase().includes('dollar');
      const cleanNum = text.replace(/[^0-9]/g, '');
      const parsedPrice = parseInt(cleanNum, 10);
      if (isNaN(parsedPrice) || parsedPrice <= 0) {
        await ctx.reply("⚠️ Narxni toʻgʻri raqam bilan yozing (masalan: <code>1500000</code> yoki <code>150 $</code>):", { parse_mode: 'HTML' });
        return;
      }
      if (ctx.session.editDraft) {
        ctx.session.editDraft.price = parsedPrice;
        ctx.session.editDraft.currency = isUsd ? 'USD' : 'UZS';
      }
      await askEditDesc(ctx);
      return;
    }

    if (step === 'edit_desc') {
      if (await rejectIfProhibitedLink(ctx, text)) return;
      if (ctx.session.editDraft) {
        ctx.session.editDraft.description = text;
      }
      await askEditRegion(ctx);
      return;
    }

    if (step === 'edit_phone') {
      if (ctx.session.editDraft) {
        ctx.session.editDraft.phone = text;
      }
      await askEditPhotos(ctx);
      return;
    }


    // Admin text inputs
    if (ctx.session.adminAction === 'wait_channel_info') {
      const parts = text.split(';').map(s => s.trim());
      if (parts.length < 3) {
        await ctx.reply(
          "❌ Notoʻgʻri format. Namuna:\n<code>-100...; Nomi; https://t.me/...; oddiy</code>",
          { parse_mode: 'HTML', reply_markup: new InlineKeyboard().text('⬅️ Bekor qilish', 'admin_channels_menu') }
        );
        return;
      }
      ctx.session.adminAction = undefined;
      const newChan: RequiredChannel = {
        id: parts[0],
        title: parts[1],
        inviteLink: parts[2],
        isJoinRequest: (parts[3] || '').toLowerCase().includes('zayavka')
      };
      db.addRequiredChannel(newChan);
      await ctx.reply(`✅ Majburiy kanal qoʻshildi: <b>${escapeHtml(newChan.title)}</b>`, { parse_mode: 'HTML' });
      await showChannelsMenu(ctx);
      return;
    }

    // Admin Card Number input
    if (ctx.session.adminAction === 'wait_card_number') {
      const cleanCard = text.replace(/[^\d\s]/g, '').trim();
      const digitsOnly = cleanCard.replace(/\s+/g, '');
      if (digitsOnly.length < 16) {
        await ctx.reply("❌ Karta raqami kamida 16 ta raqamdan iborat boʻlishi kerak. Qaytadan kiriting:\n<i>(Masalan: 8600 1234 5678 9012)</i>", { parse_mode: 'HTML' });
        return;
      }
      const formattedCard = digitsOnly.replace(/(\d{4})(?=\d)/g, '$1 ').trim();
      ctx.session.tempCardNumber = formattedCard;
      ctx.session.adminAction = 'wait_card_holder';

      const kb = new InlineKeyboard().text('⬅️ Bekor qilish', 'admin_payment_settings');
      await ctx.reply(
        `✅ <b>Karta raqami qabul qilindi:</b> <code>${formattedCard}</code>\n\n` +
        `👤 <b>Endi ushbu karta egasining ism-familiyasini kiriting:</b>\n` +
        `<i>(Foydalanuvchilar toʻlov qilayotganda adashmasligi uchun koʻrsatiladi)</i>\n\n` +
        `<i>Namuna:</i> <code>Alijon Valiyev</code> yoki <code>Sot va Top Rasmiy</code>`,
        { parse_mode: 'HTML', reply_markup: kb }
      );
      return;
    }

    // Admin Card Holder Name input
    if (ctx.session.adminAction === 'wait_card_holder') {
      const holderName = text.trim();
      if (holderName.length < 2) {
        await ctx.reply("❌ Iltimos, toʻgʻri ism-familiya kiriting:");
        return;
      }
      ctx.session.tempCardHolder = holderName;
      ctx.session.adminAction = undefined;

      const cardNumber = ctx.session.tempCardNumber;
      const kb = new InlineKeyboard()
        .text('✅ Ha, tasdiqlayman va saqlash', 'admin_confirm_save_card').row()
        .text('❌ Bekor qilish', 'admin_payment_settings');

      await ctx.reply(
        `🔍 <b>KARTA MAʼLUMOTLARINI TASDIQLAYSIZMI?</b>\n\n` +
        `• 💳 <b>Karta raqami:</b> <code>${cardNumber}</code>\n` +
        `• 👤 <b>Karta egasi:</b> <b>${escapeHtml(holderName)}</b>\n\n` +
        `<i>Doʻst taklif qilmasdan pul toʻlab eʼlon joylamoqchi boʻlganlarga aynan shu maʼlumotlar chiqariladi va chek soʻraladi.</i>`,
        { parse_mode: 'HTML', reply_markup: kb }
      );
      return;
    }

    if (ctx.session.adminAction === 'wait_price') {
      const cleaned = text.replace(/\s+/g, '');
      const num = parseInt(cleaned.replace(/\D/g, ''), 10);
      if (!isNaN(num) && num >= 0 && /\d/.test(text)) {
        ctx.session.adminAction = undefined;
        db.updateSettings({ adPrice: num });
        if (num === 0) {
          await ctx.reply(`🆓 <b>Pul rejimi oʻchirildi (Bepul qilindi).</b>`, { parse_mode: 'HTML' });
        } else {
          await ctx.reply(`✅ Eʼlon berish narxi: <b>${num.toLocaleString('uz-UZ')} soʻm</b> qilib saqlandi.`, { parse_mode: 'HTML' });
        }
        await showModesMenu(ctx);
      } else {
        await ctx.reply(
          "❌ Iltimos, summani faqat raqam bilan kiriting (masalan: <code>15000</code> yoki bepul qilish uchun <code>0</code>):",
          { parse_mode: 'HTML', reply_markup: new InlineKeyboard().text('⬅️ Orqaga', 'admin_modes') }
        );
      }
      return;
    }

    if (ctx.session.adminAction === 'wait_ref_count') {
      const cleaned = text.replace(/\s+/g, '');
      const num = parseInt(cleaned.replace(/\D/g, ''), 10);
      if (!isNaN(num) && num >= 0 && /\d/.test(text)) {
        ctx.session.adminAction = undefined;
        db.updateSettings({ requiredReferrals: num });
        if (num === 0) {
          await ctx.reply(`❌ <b>Taklif qilish rejimi oʻchirildi.</b>`, { parse_mode: 'HTML' });
        } else {
          await ctx.reply(`✅ Taklif qilish talabi: <b>${num} ta odam</b> qilib saqlandi.`, { parse_mode: 'HTML' });
        }
        await showModesMenu(ctx);
      } else {
        await ctx.reply(
          "❌ Iltimos, nechta odam taklif qilishini raqam bilan kiriting (masalan: <code>5</code> yoki oʻchirish uchun <code>0</code>):",
          { parse_mode: 'HTML', reply_markup: new InlineKeyboard().text('⬅️ Orqaga', 'admin_modes') }
        );
      }
      return;
    }

    // Admin custom rejection reason handler (from DM via pendingAdminCustomRejections map)
    if (ctx.from?.id && pendingAdminCustomRejections.has(ctx.from.id) && isAdminUser(ctx.from.id)) {
      const pendingRej = pendingAdminCustomRejections.get(ctx.from.id)!;
      pendingAdminCustomRejections.delete(ctx.from.id);
      const reasonText = text;
      const ad = db.getAdById(pendingRej.adId);
      const adTitle = ad ? ad.title : 'Mahsulot';

      try {
        await ctx.api.sendMessage(
          pendingRej.targetUserId,
          `❌ <b>Kechirasiz, «${escapeHtml(adTitle)}» eʼloningiz uchun yuborilgan toʻlov cheki admin tomonidan bekor qilindi.</b>\n\n` +
          `📝 <b>Admin izohi:</b> <i>${escapeHtml(reasonText)}</i>\n\n` +
          `Iltimos, «📋 Eʼlonlarim» boʻlimiga kirib toʻgʻri toʻlov chekini qayta yuboring yoki @sotvatop admini bilan bogʻlaning.`,
          { parse_mode: 'HTML', reply_markup: getMainInlineKeyboard(webAppUrl) }
        );
      } catch (e: any) {
        console.warn(`User ${pendingRej.targetUserId} could not be notified:`, e.message);
      }

      await ctx.reply(`✅ Foydalanuvchiga bekor qilish sababi yuborildi: <i>${escapeHtml(reasonText)}</i>`, { parse_mode: 'HTML' });
      return;
    }

    // Admin Add Category Name input
    if (ctx.session.adminAction === 'wait_new_cat_name') {
      ctx.session.adminAction = undefined;
      const catName = text.trim();
      if (catName.length < 2) {
        await ctx.reply("❌ Iltimos, toʻgʻri toifa nomini yozing.");
        return;
      }
      const catId = generateCategoryId(catName);
      const newCat = {
        id: catId,
        name: catName,
        icon: 'Package',
        description: catName,
        defaultBanner: 'https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?w=1000&q=80',
        fields: []
      };
      db.addCategory(newCat);

      await ctx.reply(`🎉 <b>Yangi «${escapeHtml(catName)}» toifasi muvaffaqiyatli qoʻshildi!</b>\n\nEndi unga xususiyatlar (marka, model, xotira kabi) qoʻshishingiz mumkin.`, { parse_mode: 'HTML' });
      const kb = new InlineKeyboard()
        .text('➕ Yangi xususiyat qoʻshish', `admin_add_field:${catId}`).row()
        .text('⬅️ Barcha toifalar', 'admin_manage_categories');
      await ctx.reply(`🗂 <b>Toifa: ${escapeHtml(catName)}</b>\nID: <code>${catId}</code>\nXususiyatlar soni: 0 ta`, { parse_mode: 'HTML', reply_markup: kb });
      return;
    }

    // Admin Rename Category input
    if (ctx.session.adminAction && ctx.session.adminAction.startsWith('wait_edit_cat_name:')) {
      const catId = ctx.session.adminAction.replace('wait_edit_cat_name:', '');
      ctx.session.adminAction = undefined;
      const newName = text.trim();
      if (newName.length < 2) {
        await ctx.reply("❌ Nomi juda qisqa.");
        return;
      }
      db.updateCategory(catId, { name: newName });
      await ctx.reply(`✅ <b>Toifa nomi «${escapeHtml(newName)}» ga oʻzgartirildi!</b>`, { parse_mode: 'HTML' });
      await sendCategoryDetailMenu(ctx, catId);
      return;
    }

    // Admin Add Field Label input
    if (ctx.session.adminAction && ctx.session.adminAction.startsWith('wait_new_field_label:')) {
      const catId = ctx.session.adminAction.replace('wait_new_field_label:', '');
      ctx.session.adminAction = undefined;
      const label = text.trim();
      if (label.length < 2) {
        await ctx.reply("❌ Maydon nomi juda qisqa.");
        return;
      }
      ctx.session.tempFieldLabel = label;

      const kb = new InlineKeyboard()
        .text('🔘 Tanlov roʻyxati (Select)', `admin_set_field_type:${catId}:select`).row()
        .text('✍️ Matn kiritish (Text)', `admin_set_field_type:${catId}:text`).row()
        .text('🔢 Raqam kiritish (Number)', `admin_set_field_type:${catId}:number`).row()
        .text('⬅️ Bekor qilish', `admin_cat_fields:${catId}`);

      await ctx.reply(
        `⚙️ <b>«${escapeHtml(label)}» XUSUSIYATI TURINI TANLANG:</b>\n\n` +
        `• <b>🔘 Tanlov roʻyxati:</b> Foydalanuvchi tugmalarni bosib variantlardan birini tanlaydi (masalan: <i>Apple, Samsung</i> yoki <i>64GB, 128GB</i>);\n` +
        `• <b>✍️ Matn kiritish:</b> Foydalanuvchi oʻzi matn yozadi (masalan: <i>Modeli, Ish tajribasi</i>);\n` +
        `• <b>🔢 Raqam kiritish:</b> Faqat sonlar kiritiladi (masalan: <i>Xonalar soni, Ishlab chiqarilgan yili</i>).`,
        { parse_mode: 'HTML', reply_markup: kb }
      );
      return;
    }

    // Admin Add Field Options input (for select type)
    if (ctx.session.adminAction && ctx.session.adminAction.startsWith('wait_new_field_options:')) {
      const catId = ctx.session.adminAction.replace('wait_new_field_options:', '');
      ctx.session.adminAction = undefined;
      const label = ctx.session.tempFieldLabel || 'Xususiyat';
      const options = text.split(/[\n,]+/).map(s => s.trim()).filter(s => s.length > 0);

      if (options.length === 0) {
        await ctx.reply("❌ Hech boʻlmaganda bitta variant kiriting.");
        return;
      }

      const fieldId = 'f_' + Date.now().toString(36);
      db.addField(catId, {
        id: fieldId,
        label,
        type: 'select',
        options,
        allowCustom: false,
        required: false
      });
      ctx.session.tempFieldLabel = undefined;

      await ctx.reply(
        `🎉 <b>«${escapeHtml(label)}» xususiyati ${options.length} ta variant bilan qoʻshildi!</b>\n\n` +
        `<i>Pastdagi «✍️ Qoʻlda yozish (Boshqa)» tugmasi orqali foydalanuvchilar roʻyxatdan tashqari oʻzi qoʻlda yoza olishini yoqishingiz mumkin:</i>`,
        { parse_mode: 'HTML' }
      );
      await sendFieldDetailMenu(ctx, catId, fieldId);
      return;
    }

    // Admin Edit Field Label input
    if (ctx.session.adminAction && ctx.session.adminAction.startsWith('wait_edit_field_label:')) {
      const [catId, fieldId] = ctx.session.adminAction.replace('wait_edit_field_label:', '').split(':');
      ctx.session.adminAction = undefined;

      const newLabel = text.trim();
      if (newLabel.length < 2) {
        await ctx.reply("❌ Nomi juda qisqa.");
        return;
      }

      db.updateField(catId, fieldId, { label: newLabel });
      await ctx.reply(`✅ <b>Xususiyat nomi «${escapeHtml(newLabel)}» ga oʻzgartirildi!</b>`, { parse_mode: 'HTML' });
      await sendFieldDetailMenu(ctx, catId, fieldId);
      return;
    }

    // Admin Add Options to Existing Field input
    if (ctx.session.adminAction && ctx.session.adminAction.startsWith('wait_add_option:')) {
      const [catId, fieldId] = ctx.session.adminAction.replace('wait_add_option:', '').split(':');
      ctx.session.adminAction = undefined;

      const newOpts = text.split(/[\n,]+/).map(s => s.trim()).filter(s => s.length > 0);
      if (newOpts.length === 0) {
        await ctx.reply("❌ Variant kiritilmadi.");
        return;
      }

      const cat = db.getCategoryById(catId);
      const field = cat?.fields?.find(f => f.id === fieldId);
      if (cat && field) {
        const merged = [...(field.options || []), ...newOpts];
        const uniqueOpts = Array.from(new Set(merged));
        db.updateField(catId, fieldId, { options: uniqueOpts });
        await ctx.reply(`✅ <b>${newOpts.length} ta yangi variant qoʻshildi!</b>`, { parse_mode: 'HTML' });
        await sendFieldDetailMenu(ctx, catId, fieldId);
      }
      return;
    }

    // Admin Delete Ad Handler by Link or ID (continuous mode: stays active until Chiqish!)
    if (ctx.session.adminAction === 'wait_ad_delete_link') {
      const ad = db.findAdByLinkOrId(text);
      if (!ad) {
        const kb = new InlineKeyboard()
          .text('🚪 Chiqish', 'admin_back');

        await ctx.reply(
          `❌ <b>Eʼlon topilmadi!</b>\n\n` +
          `Siz kiritgan havola yoki ID boʻyicha maʼlumotlar bazasidan hech qanday eʼlon topilmadi.\n` +
          `Boshqa eʼlon havolasini (masalan: <code>${getPublicBaseUrl()}/#ad-id</code>) yoki ID raqamini tashlashingiz mumkin, yoki «🚪 Chiqish» tugmasini bosing:`,
          { parse_mode: 'HTML', reply_markup: kb }
        );
        return;
      }

      const priceText = `${ad.price.toLocaleString('uz-UZ')} ${ad.currency === 'USD' ? '$' : "so'm"}`;
      const cardText =
        `⚠️ <b>OʻCHIRILISHI KERAK BOʻLGAN EʼLON TOPILDI:</b>\n\n` +
        `📦 <b>Nomi:</b> «${escapeHtml(ad.title)}»\n` +
        `🆔 <b>ID:</b> <code>${ad.id}</code>\n` +
        `💰 <b>Narxi:</b> ${priceText}\n` +
        `📍 <b>Hudud:</b> ${ad.region}\n` +
        `📞 <b>Telefon:</b> ${ad.phone}\n` +
        `✈️ <b>Telegram:</b> @${ad.telegram}\n` +
        `📢 <b>Kanal post ID:</b> ${ad.channelPostId ? ad.channelPostId : 'Kanalga chiqmagan'}\n` +
        `Holati: <b>${ad.status || 'active'}</b>\n\n` +
        `❗ <i>Tasdiqlasangiz, ushbu eʼlon <b>saytdan ham, Telegram kanalidan ham BUTUNLAY OʻCHIRILADI</b>.</i>`;

      const kb = new InlineKeyboard()
        .text('🗑 Ha, butunlay oʻchirilsin!', `admin_wipe_${ad.id}`).row()
        .text('❌ Bekor qilish', 'admin_delete_ad_cancel_one')
        .text('🚪 Chiqish', 'admin_back');

      await ctx.reply(cardText, { parse_mode: 'HTML', reply_markup: kb });
      return;
    }

    if (step === 'category_fields') {
      const category = db.getCategoryById(ctx.session.categoryId || '') || CATEGORIES.find(c => c.id === ctx.session.categoryId);
      if (!category) return;

      const fieldIndex = ctx.session.currentFieldIndex || 0;
      const field = category.fields[fieldIndex];

      if (field) {
        if (field.type === 'select' && !field.allowCustom) {
          await ctx.reply(
            `👆 Iltimos, «${escapeHtml(field.label)}» uchun yuqoridagi tugmalardan birini tanlang.`,
            { parse_mode: 'HTML' }
          );
          return;
        }
        if (await rejectIfProhibitedLink(ctx, text)) return;
        ctx.session.attributes[field.id] = text;
        ctx.session.currentFieldIndex = fieldIndex + 1;
        await askCategoryField(ctx, category, ctx.session.currentFieldIndex);
      }
      return;
    }

    if (step === 'enter_title') {
      if (await rejectIfProhibitedLink(ctx, text)) return;
      ctx.session.title = text;
      ctx.session.step = 'enter_price';

      const kb = new InlineKeyboard()
        .text('$ AQSH Dollari', 'curr_USD')
        .text("so'm (UZS)", 'curr_UZS');

      await ctx.reply(`💰 <b>Mahsulot narxi va valyutasini tanlang:</b>\nAvval valyutani tanlang:`, {
        parse_mode: 'HTML',
        reply_markup: kb
      });
      return;
    }

    if (step === 'enter_price_amount') {
      const cleanedNum = text.replace(/[\s,]/g, '').replace(/[^\d.]/g, '');
      const num = parseFloat(cleanedNum);
      if (isNaN(num) || num <= 0) {
        await ctx.reply("Iltimos, haqiqiy narx raqamini kiriting (masalan: <code>950</code> yoki <code>12000000</code>):", { parse_mode: 'HTML' });
        return;
      }
      ctx.session.price = num;
      ctx.session.step = 'enter_negotiable';

      const kb = new InlineKeyboard()
        .text('✅ Ha, kelishiladi', 'neg_yes')
        .text('❌ Yoʻq, boʻlishi shu', 'neg_no');

      await ctx.reply("🤝 <b>Narxni kelishsa boʻladimi (savdolashish bormi)?</b>", {
        parse_mode: 'HTML',
        reply_markup: kb
      });
      return;
    }

    if (step === 'enter_description') {
      if (await rejectIfProhibitedLink(ctx, text)) return;
      ctx.session.description = text;
      ctx.session.step = 'choose_region';

      const kb = new InlineKeyboard();
      UZBEK_REGIONS.forEach((reg, i) => {
        kb.text(reg, `reg_${i}`);
        if (i % 2 === 1) kb.row();
      });

      await ctx.reply("📍 <b>Qaysi hududdasiz (mahsulot qayerda)?</b>", {
        parse_mode: 'HTML',
        reply_markup: kb
      });
      return;
    }

    if (step === 'upload_photos') {
      if (!(await enforceMinPhotosBeforeProceeding(ctx))) return;
      const count = ctx.session.telegramPhotoIds?.length || 0;
      const finishKb = new InlineKeyboard()
        .text(`✅ Rasmlar yetarli (${count} ta yuklandi) -> Davom etish`, 'finish_photos');
      await ctx.reply(
        `📸 Yana rasm yuborishingiz yoki quyidagi tugmani bosib davom etishingiz mumkin:`,
        { parse_mode: 'HTML', reply_markup: finishKb }
      );
      return;
    }

    if (step === 'enter_phone') {
      if (text.length < 7) {
        await ctx.reply("Iltimos, toʻgʻri telefon raqam kiriting (masalan: <code>+998901234567</code>):", { parse_mode: 'HTML' });
        return;
      }
      ctx.session.phone = text;
      await ctx.reply(`✅ Telefon raqamingiz qabul qilindi.`, {
        reply_markup: { remove_keyboard: true }
      });
      await proceedToTelegramUsername(ctx);
      return;
    }

    if (step === 'enter_telegram') {
      if (isProhibitedTelegramHandle(text)) {
        await ctx.reply(
          "🚫 <b>Kanal yoki guruh havolasi emas, faqat shaxsiy Telegram username kiriting</b> (masalan: <code>sardor_uz</code>):",
          { parse_mode: 'HTML' }
        );
        return;
      }
      const clean = text.replace('@', '').replace(/\s+/g, '').trim();
      if (!clean || clean.length < 3) {
        await ctx.reply("Iltimos, probelsiz toʻgʻri Telegram username (masalan: <code>sardor_uz</code>) yoki telefon raqam kiriting:", { parse_mode: 'HTML' });
        return;
      }
      ctx.session.telegram = clean;
      await showAdPreview(ctx);
      return;
    }
  });

  // Currency callback
  bot.callbackQuery(/^curr_(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    ctx.session.currency = ctx.match[1] as 'USD' | 'UZS';
    ctx.session.step = 'enter_price_amount';
    await ctx.reply(`✍️ Endi narx miqdorini raqamlarda yozing (masalan: <code>850</code> yoki <code>12000000</code>):`, { parse_mode: 'HTML' });
  });

  // Negotiable callback
  bot.callbackQuery(/^neg_(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    ctx.session.isNegotiable = ctx.match[1] === 'yes';
    ctx.session.step = 'enter_description';

    const kb = new InlineKeyboard().text("Tavsifsiz davom etish ⏭", 'skip_description');

    await ctx.reply(`📝 <b>Mahsulot haqida batafsil maʼlumot (tavsif) yozing:</b>\n(Holati, aybi bormi, xarid qilish shartlari va h.k.)`, {
      parse_mode: 'HTML',
      reply_markup: kb
    });
  });

  bot.callbackQuery('skip_description', async (ctx) => {
    await ctx.answerCallbackQuery();
    ctx.session.description = '';
    ctx.session.step = 'choose_region';

    const kb = new InlineKeyboard();
    UZBEK_REGIONS.forEach((reg, i) => {
      kb.text(reg, `reg_${i}`);
      if (i % 2 === 1) kb.row();
    });

    await ctx.reply("📍 <b>Qaysi hududdasiz (mahsulot qayerda)?</b>", {
      parse_mode: 'HTML',
      reply_markup: kb
    });
  });

  // Region chosen
  bot.callbackQuery(/^reg_(\d+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const idx = parseInt(ctx.match[1]);
    ctx.session.region = UZBEK_REGIONS[idx] || 'Toshkent shahri';
    ctx.session.step = 'upload_photos';
    ctx.session.images = [];
    ctx.session.telegramPhotoIds = [];

    if (ctx.session.categoryId === 'jobs') {
      const photoKb = new InlineKeyboard().text("⏭ Rasmsiz davom etish", 'skip_photos');
      await ctx.reply(
        `📸 <b>Endi eʼlon uchun rasm yuborishingiz mumkin (ixtiyoriy):</b>\n\n` +
        `• Rasmlar soni: koʻpi bilan <b>${MAX_AD_PHOTOS} ta</b>.\n` +
        `• Agar hozir rasm boʻlmasa, quyidagi tugmani bosing:`,
        { parse_mode: 'HTML', reply_markup: photoKb }
      );
    } else {
      await ctx.reply(
        `📸 <b>Endi mahsulotingizning fotosuratlarini yuboring (MAJBURIY):</b>\n\n` +
        `• Kamida <b>1 ta</b>, koʻpi bilan <b>${MAX_AD_PHOTOS} ta</b> rasm yuklash mumkin.\n` +
        `• <b>7 tadan koʻp</b> rasm yuklab boʻlmaydi — hoziroq mahsulot rasmini yuboring:`,
        { parse_mode: 'HTML' }
      );
    }
  });

  // Preview before publish
  async function showAdPreview(ctx: MyContext) {
    ctx.session.step = 'confirm_publish';
    const currencySign = ctx.session.currency === 'USD' ? '$' : "so'm";
    const formattedPrice = Number(ctx.session.price).toLocaleString('uz-UZ');

    let preview = `🔍 <b>EʼLON TAYYOR BOʻLDI! Tekshirib oling:</b>\n\n`;
    preview += `🛍 <b>Sarlavha:</b> ${escapeHtml(ctx.session.title || '')}\n`;
    preview += `💰 <b>Narxi:</b> ${formattedPrice} ${currencySign} ${ctx.session.isNegotiable ? '(Kelishiladi)' : ''}\n`;
    preview += `📍 <b>Hudud:</b> ${ctx.session.region}\n`;
    preview += `📞 <b>Telefon:</b> ${ctx.session.phone}\n`;
    preview += `✈️ <b>Telegram:</b> @${ctx.session.telegram}\n\n`;

    if (ctx.session.attributes && Object.keys(ctx.session.attributes).length > 0) {
      preview += `📋 <b>Xususiyatlari:</b>\n`;
      for (const [k, v] of Object.entries(ctx.session.attributes)) {
        preview += `• ${escapeHtml(formatKeyLabel(k, ctx.session.categoryId))}: <b>${escapeHtml(String(v))}</b>\n`;
      }
      preview += `\n`;
    }

    if (ctx.session.description) {
      preview += `📝 <b>Tavsif:</b>\n${escapeHtml(ctx.session.description)}\n\n`;
    }

    const photoCount = ctx.session.telegramPhotoIds?.length || 0;
    preview += `📸 Yuklangan rasmlar soni: <b>${photoCount} ta</b> ${photoCount === 0 ? '(standart banner qoʻyiladi)' : ''}\n`;

    const kb = new InlineKeyboard()
      .text('🚀 Kanal va Saytga chiqarish', 'publish_confirm').row()
      .text('❌ Bekor qilish', 'publish_cancel');

    await ctx.reply(preview, {
      parse_mode: 'HTML',
      reply_markup: kb
    });
  }

  // Helper: Save draft as pending ad
  function savePendingAd(ctx: MyContext): Ad {
    const category = db.getCategoryById(ctx.session.categoryId || '') || CATEGORIES.find(c => c.id === ctx.session.categoryId);
    const defaultBanner = category?.defaultBanner || 'https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?w=1000&q=80';

    const limitedImages = (ctx.session.images || []).slice(0, MAX_AD_PHOTOS);
    const limitedTgPhotos = (ctx.session.telegramPhotoIds || []).slice(0, MAX_AD_PHOTOS);
    const finalImages = limitedImages.length > 0 ? limitedImages : [defaultBanner];

    const userId = ctx.from?.id;

    const createdAd = db.createAd({
      title: ctx.session.title || 'Mahsulot',
      categoryId: ctx.session.categoryId || 'other',
      categoryName: category?.name || 'Boshqa',
      price: ctx.session.price || 0,
      currency: ctx.session.currency || 'USD',
      isNegotiable: !!ctx.session.isNegotiable,
      description: ctx.session.description || '',
      attributes: ctx.session.attributes || {},
      images: finalImages,
      telegramPhotoIds: limitedTgPhotos,
      phone: ctx.session.phone || '',
      telegram: ctx.session.telegram || '',
      region: ctx.session.region || 'Toshkent',
      source: 'bot',
      creatorUserId: userId
    });

    createdAd.status = 'pending';
    db.save();

    ctx.session = {
      step: 'idle',
      attributes: {},
      images: [],
      telegramPhotoIds: [],
      searchQuery: {}
    };

    return createdAd;
  }

  async function handlePublishMonetization(ctx: MyContext, userId: number) {
    const settings = db.getSettings();
    const adPrice = settings.adPrice || 0;
    const requiredRefs = db.getRequiredReferrals();

    // Agar barcha pullik va taklif cheklovlari oʻchirilgan boʻlsa — avtomatik BEPUL:
    if (adPrice <= 0 && requiredRefs <= 0) {
      await executePublishAd(ctx);
      return;
    }

    const availableRefs = db.getAvailableReferrals(userId);
    const cardNum = settings.cardNumber || settings.paymentDetails;
    const cardHolder = settings.cardHolderName ? `\n• Karta egasi: <b>${escapeHtml(settings.cardHolderName)}</b>` : '';

    // 1) Ikkalasi ham yoniq boʻlsa (Pul + Odam taklif qilish) -> foydalanuvchiga 2 ta yoʻl chiqadi
    if (adPrice > 0 && requiredRefs > 0) {
      if (availableRefs >= requiredRefs) {
        const kb = new InlineKeyboard()
          .text(`👥 Odam taklif hisobidan joylash (${requiredRefs} ta doʻst)`, 'publish_with_refs').row()
          .text(`💳 Pul toʻlash (${adPrice.toLocaleString('uz-UZ')} soʻm)`, 'publish_show_card').row()
          .text('❌ Bekor qilish', 'publish_cancel');

        await ctx.reply(
          `📌 <b>Eʼlonni joylash uchun 2 ta yoʻldan birini tanlang:</b>\n\n` +
          `1️⃣ <b>Odam taklif qilish:</b> Sizda <b>${availableRefs} ta</b> tayyor doʻst bor (${requiredRefs} ta sarflanadi)\n` +
          `2️⃣ <b>Pul toʻlash:</b> <b>${adPrice.toLocaleString('uz-UZ')} soʻm</b>\n\n` +
          `Qaysi usul orqali eʼlon joylaysiz?`,
          { parse_mode: 'HTML', reply_markup: kb }
        );
        return;
      }

      const pendingAd = savePendingAd(ctx);
      const needed = requiredRefs - availableRefs;
      const botInfo = await ctx.api.getMe();
      const refLink = `https://t.me/${botInfo.username}?start=ref_${userId}`;
      const shareText = encodeURIComponent(`Assalomu alaykum! Oʻzbekistondagi eng yaxshi savdo boti «Sot va Top» ga kiring:\n${refLink}`);

      const kb = new InlineKeyboard()
        .url(`👥 Odam taklif qilish (${availableRefs}/${requiredRefs})`, `https://t.me/share/url?url=${refLink}&text=${shareText}`).row()
        .text('✅ Doʻstlarim yigʻildi — Joylash', `activate_pen_${pendingAd.id}`).row()
        .text(`💳 Pul toʻlash (${adPrice.toLocaleString('uz-UZ')} soʻm)`, `start_pay_${pendingAd.id}`).row()
        .text('📋 Eʼlonlarim boʻlimi', 'my_ads_menu');

      await ctx.reply(
        `📌 <b>Eʼlonni joylash uchun 2 ta yoʻldan birini tanlang:</b>\n\n` +
        `<i>Eʼloningiz «📋 Eʼlonlarim» -> «⏳ Kutilayotgan eʼlonlarim» boʻlimida saqlandi.</i>\n\n` +
        `1️⃣ <b>Odam taklif qilish:</b>\n` +
        `• Talab qilinadi: <b>${requiredRefs} ta odam</b>\n` +
        `• Hozir mavjud: <b>${availableRefs} / ${requiredRefs} ta</b> (yana <b>${needed} ta</b> kerak)\n` +
        `🔗 Taklif havolangiz:\n<code>${refLink}</code>\n\n` +
        `2️⃣ <b>Pul toʻlash:</b>\n` +
        `• Eʼlon narxi: <b>${adPrice.toLocaleString('uz-UZ')} soʻm</b>\n` +
        `• Karta raqami: <code>${escapeHtml(cardNum)}</code>` +
        `${cardHolder}`,
        { parse_mode: 'HTML', reply_markup: kb }
      );
      return;
    }

    // 2) Faqat Pul rejimi yoniq (Taklif qilish oʻchiq)
    if (adPrice > 0) {
      const pendingAd = savePendingAd(ctx);

      await ctx.reply(
        `💰 <b>Eʼlon berish narxi: ${adPrice.toLocaleString('uz-UZ')} soʻm</b>\n\n` +
        `• Karta raqami: <code>${escapeHtml(cardNum)}</code>` +
        `${cardHolder}\n\n` +
        `<i>Toʻlovni amalga oshirib, chek skrinshotini yuborish uchun pastdagi tugmani bosing:</i>`,
        {
          parse_mode: 'HTML',
          reply_markup: new InlineKeyboard()
            .text(`💳 Pul toʻlash / Chek yuborish`, `start_pay_${pendingAd.id}`).row()
            .text("❌ Bekor qilish", `del_pen_${pendingAd.id}`)
        }
      );
      return;
    }

    // 3) Faqat Odam taklif qilish rejimi yoniq (Pul oʻchiq)
    if (availableRefs >= requiredRefs) {
      const kb = new InlineKeyboard()
        .text(`🚀 Eʼlonni joylash (${requiredRefs} ta doʻst bilan)`, 'publish_with_refs').row()
        .text('❌ Bekor qilish', 'publish_cancel');

      await ctx.reply(
        `👥 <b>Eʼlonni joylash uchun sizda yetarli doʻstlar bor!</b>\n\n` +
        `• Mavjud doʻstlaringiz: <b>${availableRefs} ta</b>\n` +
        `• Ushbu eʼlon uchun sarflanadi: <b>${requiredRefs} ta doʻst</b>`,
        { parse_mode: 'HTML', reply_markup: kb }
      );
      return;
    }

    const pendingAd = savePendingAd(ctx);
    const needed = requiredRefs - availableRefs;
    const botInfo = await ctx.api.getMe();
    const refLink = `https://t.me/${botInfo.username}?start=ref_${userId}`;
    const shareText = encodeURIComponent(`Assalomu alaykum! Oʻzbekistondagi eng yaxshi savdo boti «Sot va Top» ga kiring:\n${refLink}`);

    const kb = new InlineKeyboard()
      .url(`👥 Odam taklif qilish (${availableRefs}/${requiredRefs})`, `https://t.me/share/url?url=${refLink}&text=${shareText}`).row()
      .text('✅ Doʻstlarim yigʻildi — Joylash', `activate_pen_${pendingAd.id}`).row()
      .text('📋 Eʼlonlarim boʻlimi', 'my_ads_menu');

    await ctx.reply(
      `👥 <b>Eʼlon joylash uchun ${requiredRefs} ta odam taklif qiling!</b>\n\n` +
      `<i>Eʼloningiz «📋 Eʼlonlarim» -> «⏳ Kutilayotgan eʼlonlarim» boʻlimida saqlandi.</i>\n\n` +
      `• Taklif qilingan odamlar: <b>${availableRefs} / ${requiredRefs} ta</b>\n` +
      `• Yana kerak: <b>${needed} ta odam</b>\n` +
      `🔗 Taklif havolangiz:\n<code>${refLink}</code>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  }

  // Publish Confirm with Channel & Monetization Gate
  bot.callbackQuery('publish_confirm', async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;

    await ctx.answerCallbackQuery();

    if (ctx.session.step !== 'confirm_publish' || !ctx.session.title || !ctx.session.phone) {
      await ctx.reply("⚠️ Ushbu eʼlon allaqachon yuborilgan yoki bekor qilingan.");
      return;
    }

    const settings = db.getSettings();
    const isAdmin = settings.adminIds && (settings.adminIds.includes(userId) || settings.adminIds.map(String).includes(String(userId)));

    // ADMIN (YARATUVCHI) UCHUN CHEKSIZ VA BEPUL REJIM:
    if (isAdmin) {
      await ctx.reply(
        `👑 <b>Admin (Yaratuvchi) rejimi:</b> Eʼloningiz hech qanday toʻlov va obuna cheklovisiz toʻgʻridan-toʻgʻri kanal hamda saytga chiqarilmoqda... 🚀`,
        { parse_mode: 'HTML' }
      );
      await executePublishAd(ctx);
      return;
    }

    // 1. Mandatory Channel Subscription Check
    const subCheck = await checkUserSubscriptions(userId, ctx);
    if (!subCheck.passed && !isAdmin) {
      const kb = new InlineKeyboard();
      subCheck.unjoined.forEach((chan, i) => {
        const label = chan.isJoinRequest
          ? `🔒 ${i + 1}-Kanalga aʼzo boʻlish (Zayavka)`
          : `📢 ${i + 1}-Kanalga aʼzo boʻlish`;
        kb.url(label, chan.inviteLink).row();
      });

      kb.text('🔄 Aʼzo boʻldim, tekshirish', 'check_sub_and_publish');

      await ctx.reply(
        `⚠️ <b>Eʼloningiz deyarli tayyor!</b>\n\n` +
        `Eʼloningizni kanalimiz va saytimizga chiqarish uchun quyidagi homiy kanalimizga aʼzo boʻling (yoki zayavka yuboring):\n\n` +
        `<i>Aʼzo boʻlgach yoki zayavka tashlagach, pastdagi <b>«🔄 Aʼzo boʻldim, tekshirish»</b> tugmasini bosing!</i>`,
        {
          parse_mode: 'HTML',
          reply_markup: kb
        }
      );
      return;
    }

    // 2. Paid / Referral / Free gate (NO free limit for regular users)
    await handlePublishMonetization(ctx, userId);
  });

  // Spend referrals to publish ad
  bot.callbackQuery('publish_with_refs', async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;
    await ctx.answerCallbackQuery();

    if (ctx.session.step !== 'confirm_publish' || !ctx.session.title || !ctx.session.phone) {
      await ctx.reply("⚠️ Ushbu eʼlon allaqachon yuborilgan yoki bekor qilingan.");
      return;
    }

    const availableRefs = db.getAvailableReferrals(userId);
    const requiredRefs = db.getRequiredReferrals();

    if (requiredRefs <= 0) {
      await executePublishAd(ctx);
      return;
    }

    if (availableRefs < requiredRefs) {
      await ctx.reply(`❌ Kechirasiz, taklif qilingan odamlar soni yetarli emas (${availableRefs}/${requiredRefs} ta).`);
      return;
    }

    db.useReferralsForAd(userId, requiredRefs);
    await ctx.reply(`🎉 <b>${requiredRefs} ta doʻst taklifi hisobidan eʼloningiz chiqarilmoqda!</b>`, { parse_mode: 'HTML' });
    await executePublishAd(ctx);
  });

  // Show card details for payment & wait for receipt
  bot.callbackQuery('publish_show_card', async (ctx) => {
    const settings = db.getSettings();
    await ctx.answerCallbackQuery();

    if (ctx.session.step !== 'confirm_publish' || !ctx.session.title || !ctx.session.phone) {
      await ctx.reply("⚠️ Ushbu eʼlon allaqachon yuborilgan yoki bekor qilingan.");
      return;
    }

    const pendingAd = savePendingAd(ctx);

    ctx.session.step = 'wait_payment_receipt';
    ctx.session.paymentAdId = pendingAd.id;

    const cardNum = settings.cardNumber || settings.paymentDetails;
    const cardHolder = settings.cardHolderName ? `\n👤 <b>Karta egasi:</b> <b>${escapeHtml(settings.cardHolderName)}</b>` : '';

    await ctx.reply(
      `💳 <b>EʼLON UCHUN TOʻLOV MAʼLUMOTLARI:</b>\n\n` +
      `📦 <b>Mahsulot:</b> ${escapeHtml(pendingAd.title)}\n` +
      `💵 <b>Toʻlov summasi:</b> <b>${settings.adPrice.toLocaleString('uz-UZ')} soʻm</b>\n\n` +
      `💳 <b>Karta raqami:</b> <code>${escapeHtml(cardNum)}</code>` +
      `${cardHolder}\n\n` +
      `📸 <b>Toʻlovni amalga oshirib, chek skrinshotini (rasmini) shu yerga yuboring:</b>\n` +
      `<i>(Chek adminga tekshirish uchun yuboriladi va tasdiqlangach eʼloningiz darhol kanal hamda saytga chiqadi)</i>`,
      {
        parse_mode: 'HTML',
        reply_markup: new InlineKeyboard().text("❌ Bekor qilish", 'cancel_pay_receipt')
      }
    );
  });

  // Verify subscription callback
  bot.callbackQuery('check_sub_and_publish', async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;

    await ctx.answerCallbackQuery();

    const subCheck = await checkUserSubscriptions(userId, ctx);
    if (!subCheck.passed) {
      await ctx.reply("❌ Siz hali barcha majburiy kanallarga aʼzo boʻlmadingiz (yoki zayavka yubormadingiz). Iltimos, aʼzo boʻlib qayta tekshiring!");
      return;
    }

    await ctx.reply("✅ Obuna tasdiqlandi!");
    if (ctx.session.step !== 'confirm_publish' || !ctx.session.title || !ctx.session.phone) {
      await ctx.reply("⚠️ Eʼlon maʼlumotlari topilmadi. Qaytadan boshlang.");
      return;
    }
    await handlePublishMonetization(ctx, userId);
  });

  async function executePublishAd(ctx: MyContext) {
    try {
      const category = db.getCategoryById(ctx.session.categoryId || '') || CATEGORIES.find(c => c.id === ctx.session.categoryId);
      const defaultBanner = category?.defaultBanner || 'https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?w=1000&q=80';

      const limitedImages = (ctx.session.images || []).slice(0, MAX_AD_PHOTOS);
      const limitedTgPhotos = (ctx.session.telegramPhotoIds || []).slice(0, MAX_AD_PHOTOS);
      const finalImages = limitedImages.length > 0 ? limitedImages : [defaultBanner];

      const userId = ctx.from?.id;

      const createdAd = db.createAd({
        title: ctx.session.title || 'Mahsulot',
        categoryId: ctx.session.categoryId || 'other',
        categoryName: category?.name || 'Boshqa',
        price: ctx.session.price || 0,
        currency: ctx.session.currency || 'USD',
        isNegotiable: !!ctx.session.isNegotiable,
        description: ctx.session.description || '',
        attributes: ctx.session.attributes || {},
        images: finalImages,
        telegramPhotoIds: limitedTgPhotos,
        phone: ctx.session.phone || '',
        telegram: ctx.session.telegram || '',
        region: ctx.session.region || 'Toshkent',
        source: 'bot',
        creatorUserId: userId
      });

      if (userId) {
        db.recordAdPublished(userId);
      }

      // Publish to channel (with photos and contact buttons!)
      const postId = await channelPublisher.publishToChannel(createdAd, webAppUrl);
      if (postId) {
        db.updateChannelPostId(createdAd.id, postId);
      }

      ctx.session = {
        step: 'idle',
        attributes: {},
        images: [],
        telegramPhotoIds: [],
        searchQuery: {}
      };

      const successText = `🎉 <b>TABRIKLAYMIZ!</b>\n\n` +
        `Eʼloningiz muvaffaqiyatli qabul qilindi va <b>«Sot va Top» kanaliga hamda saytimizga</b> siqilgan sifatli rasmi bilan joylandi!\n\n` +
        `Xaridorlar telefon raqamingiz yoki Telegram lichkangiz orqali siz bilan bogʻlanishadi.`;

      await ctx.reply(successText, {
        parse_mode: 'HTML',
        reply_markup: getMainInlineKeyboard(webAppUrl)
      });

    } catch (err: any) {
      await ctx.reply(`❌ Xatolik yuz berdi: ${err.message || err}`);
    }
  }

  // Cancel callback
  bot.callbackQuery('publish_cancel', async (ctx) => {
    await ctx.answerCallbackQuery({ text: 'Bekor qilindi' });
    ctx.session = {
      step: 'idle',
      attributes: {},
      images: [],
      telegramPhotoIds: [],
      searchQuery: {}
    };
    await ctx.reply("❌ Eʼlon bekor qilindi. Bosh menyuga qaytdingiz.", {
      reply_markup: getMainInlineKeyboard(webAppUrl)
    });
  });

  return bot;
}

function escapeHtml(text: string): string {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
