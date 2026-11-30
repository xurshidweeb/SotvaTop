import { Bot, Keyboard, InlineKeyboard, Context, session, SessionFlavor } from 'grammy';
import { CATEGORIES, UZBEK_REGIONS } from '../shared/categories';
import { db } from './db';
import { ChannelPublisher, formatKeyLabel } from './channelPublisher';
import { Ad, RequiredChannel } from '../shared/types';
import { optimizeAndSaveImage } from './imageOptimizer';
import fs from 'fs';
import path from 'path';

interface SearchQueryState {
  categoryId?: string;
  brand?: string;
  region?: string;
  sort?: 'newest' | 'price_asc' | 'price_desc';
  maxPrice?: number;
  keyword?: string;
}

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
  adminTestingAsUser?: boolean;
  tempCardNumber?: string;
  tempCardHolder?: string;
  tempFieldLabel?: string;
  searchQuery?: SearchQueryState;
  paymentAdId?: string;
  editAdId?: string;
  editDraft?: Partial<Ad>;
}

const ADMIN_PAYMENT_CHANNEL_ID = process.env.TELEGRAM_PAYMENT_CHANNEL_ID || '-1004305708892';

export type MyContext = Context & SessionFlavor<SessionData>;

export function initBot(token: string, channelPublisher: ChannelPublisher, webAppUrl?: string): Bot<MyContext> {
  const bot = new Bot<MyContext>(token);

  // Global error handler
  bot.catch((err) => {
    console.error(`[Telegram Bot Error]`, err.error || err);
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

  // Helper: Build main interactive reply keyboard (Sotish + Bozor [MiniApp] / Qidirish + Eʼlonlarim)
  function getMainKeyboard(url?: string): Keyboard {
    const currentWebAppUrl = (url && url.startsWith('https://'))
      ? url
      : (webAppUrl && webAppUrl.startsWith('https://'))
        ? webAppUrl
        : 'https://sotvatop.onrender.com';
    const kb = new Keyboard()
      .text('🛍 Sotish')
      .webApp('🛍 Bozor', currentWebAppUrl)
      .row()
      .text('🔎 Qidirish')
      .text('📋 Eʼlonlarim')
      .resized();
    return kb;
  }

  // Helper: Check user subscription to required channels
  async function checkUserSubscriptions(userId: number, ctx: MyContext): Promise<{ passed: boolean; unjoined: RequiredChannel[] }> {
    const settings = db.getSettings();
    if (!settings.requiredChannels || settings.requiredChannels.length === 0) {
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

  // Helper: Show rich welcome message
  async function showWelcomeMessage(ctx: MyContext, webAppUrl?: string) {
    const userName = ctx.from?.first_name || 'Foydalanuvchi';
    const welcomeText = `Assalomu alaykum, <b>${escapeHtml(userName)}</b>! 🌟\n\n` +
      `<b>«Sot va Top»</b> rasmiy savdo botiga xush kelibsiz!\n\n` +
      `Bu yerda siz har qanday tovaringizni sotishingiz, kerakli narsani qulay filtrlar bilan topishingiz hamda doʻstlaringizni taklif qilib bepul eʼlon berishingiz mumkin.\n\n` +
      `👇 <i>Pastdagi menyudan kerakli boʻlimni tanlang:</i>`;

    const appUrl = (webAppUrl && webAppUrl.startsWith('https://')) ? webAppUrl : 'https://sotvatop.onrender.com';
    const inlineKb = new InlineKeyboard()
      .webApp('🛍 Bozor / Mini Appni ochish', appUrl)
      .row()
      .text('➕ Eʼlon berish (Sotish)', 'start_sell')
      .row()
      .text('🔎 Qidirish va Topish', 'start_search')
      .text('📋 Eʼlonlarim', 'my_ads_menu');

    await ctx.reply(welcomeText, {
      parse_mode: 'HTML',
      reply_markup: getMainKeyboard(webAppUrl)
    });

    await ctx.reply(`⚡️ <b>Tezkor amallar:</b>`, {
      parse_mode: 'HTML',
      reply_markup: inlineKb
    });

    // Foydalanuvchining shaxsiy chatidagi menyu tugmasini standart holatga qaytarish (Mini app olib tashlandi)
    if (ctx.chat?.id) {
      ctx.api.setChatMenuButton({
        chat_id: ctx.chat.id,
        menu_button: { type: 'default' }
      }).catch((e) => console.log("[Bot] Chat menu button reset:", e.message));
    }
  }

  // /start command & deep-link routing
  bot.command('start', async (ctx) => {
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
        const settings = db.getSettings();
        const refId = regResult.referrer.userId;
        const availRefs = db.getAvailableReferrals(refId);
        const refName = escapeHtml(firstName || 'Foydalanuvchi');
        const requiredRefs = Math.max(1, Math.ceil(settings.adPrice / (settings.referralReward || 5000)));
        const needed = Math.max(0, requiredRefs - availRefs);
        try {
          await ctx.api.sendMessage(
            refId,
            `🎉 <b>Yangi doʻstingiz qoʻshildi!</b>\n\n` +
            `👤 <b>${refName}</b> sizning taklif havolangiz orqali botga kirdi.\n\n` +
            `👥 Sizning jami taklif qilgan doʻstlaringiz: <b>${regResult.referrer.referrals.length} ta</b>\n` +
            `✨ Bepul eʼlon uchun mavjud: <b>${availRefs} / ${requiredRefs} ta doʻst</b> ${needed > 0 ? `(yana ${needed} ta qoldi)` : '(✅ Bepul eʼlon olishingiz mumkin!)'}`,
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
        const cleanPhone = ad.phone.replace(/[\s\-\(\)]/g, '');
        const text = `📞 <b>«${escapeHtml(ad.title)}»</b> sotuvchisining telefon raqami:\n\n` +
          `📱 <b>${escapeHtml(ad.phone)}</b>\n\n` +
          `<i>Qoʻngʻiroq qilish uchun yuqoridagi raqamni bosing yoki nusxa oling.</i>`;

        const kb = new InlineKeyboard()
          .url('💬 Telegramdan yozish', `https://t.me/${ad.telegram.replace('@', '')}`).row()
          .url('📱 Qoʻngʻiroq qilish', `tel:${cleanPhone}`);

        await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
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
    const userId = ctx.from?.id;
    const settings = db.getSettings();
    if (!userId || !settings.adminIds.includes(userId)) {
      await ctx.reply("❌ Kechirasiz, siz admin emassiz.");
      return;
    }
    await showAdminMenu(ctx);
  });

  async function showAdminMenu(ctx: MyContext) {
    const settings = db.getSettings();
    const modeLabels: Record<string, string> = {
      smart_monetization: "🌟 Smart Monetizatsiya (1-bepul, keyin taklif/pullik)",
      channel_subscription: "📢 Majburiy kanalga aʼzo boʻlish (Kino botlardek)",
      paid: "💰 Faqat pullik eʼlon",
      free: "🆓 Bepul (Cheklovsiz)"
    };

    const refReward = settings.referralReward || 5000;
    const reqRefs = Math.max(1, Math.ceil(settings.adPrice / refReward));

    const catCount = db.getCategories().length;

    let text = `👑 <b>«Sot va Top» ADMIN PANELI</b>\n\n`;
    text += `⚙️ <b>Hozirgi sozlamalar:</b>\n`;
    text += `• Eʼlon berish rejimi: <b>${modeLabels[settings.monetizationMode] || settings.monetizationMode}</b>\n`;
    text += `• Eʼlon narxi: <b>${settings.adPrice.toLocaleString('uz-UZ')} soʻm</b>\n`;
    text += `• Karta: <b>${escapeHtml(settings.cardNumber || settings.paymentDetails || 'Kiritilmagan')}</b> (${escapeHtml(settings.cardHolderName || '')})\n`;
    text += `• 1 ta doʻst taklifi qiymati: <b>${refReward.toLocaleString('uz-UZ')} soʻm</b>\n`;
    text += `• 1 ta bepul eʼlon uchun: <b>${reqRefs} ta doʻst</b> kerak\n`;
    text += `• Kategoriyalar soni: <b>${catCount} ta</b>\n`;
    text += `• Majburiy kanallar soni: <b>${settings.requiredChannels.length} ta</b>\n`;

    const kb = new InlineKeyboard()
      .text(`🔄 Rejimni almashtirish`, 'admin_toggle_mode').row()
      .text(`💳 Toʻlov va Karta sozlamalari`, 'admin_payment_settings').row()
      .text(`🗂 Kategoriyalar boshqaruvi (${catCount})`, 'admin_manage_categories').row()
      .text(`📢 Majburiy kanallar (${settings.requiredChannels.length})`, 'admin_list_channels').row()
      .text(`➕ Yangi kanal qoʻshish`, 'admin_add_channel').row()
      .text(`🗑 Eʼlonni oʻchirish (Moderatsiya)`, 'admin_delete_ad_prompt');

    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
  }

  // Admin Payment Settings Sub-menu
  bot.callbackQuery('admin_payment_settings', async (ctx) => {
    await ctx.answerCallbackQuery();
    const settings = db.getSettings();
    const refReward = settings.referralReward || 2000;
    const reqRefs = Math.max(1, Math.ceil(settings.adPrice / refReward));

    let text = `💳 <b>TOʻLOV VA KARTA SOZLAMALARI</b>\n\n`;
    text += `• 💳 <b>Karta raqami:</b> <code>${escapeHtml(settings.cardNumber || settings.paymentDetails || 'Kiritilmagan')}</code>\n`;
    text += `• 👤 <b>Karta egasi:</b> <b>${escapeHtml(settings.cardHolderName || 'Kiritilmagan')}</b>\n`;
    text += `• 💰 <b>Eʼlon berish narxi:</b> <b>${settings.adPrice.toLocaleString('uz-UZ')} soʻm</b>\n`;
    text += `• 🎁 <b>1 ta doʻst taklifi bonusi:</b> <b>${refReward.toLocaleString('uz-UZ')} soʻm</b>\n`;
    text += `• 👥 <b>1 ta bepul eʼlon uchun:</b> <b>${reqRefs} ta doʻst</b> kerak\n`;
    text += `• 📸 <b>Cheklar tushadigan kanal ID:</b> <code>${ADMIN_PAYMENT_CHANNEL_ID}</code>\n\n`;
    text += `<i>Doʻst taklif qilmasdan toʻgʻridan-toʻgʻri pul toʻlab eʼlon joylamoqchi boʻlganlarga aynan shu karta va ism tashlab beriladi hamda toʻlov cheki soʻraladi.</i>`;

    const kb = new InlineKeyboard()
      .text('💳 Kartani oʻzgartirish', 'admin_change_card').row()
      .text('💰 Eʼlon narxini oʻzgartirish', 'admin_change_price')
      .text('🎁 Doʻst bonusini oʻzgartirish', 'admin_change_ref_reward').row()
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

  // Admin Delete Ad Prompt
  bot.callbackQuery('admin_delete_ad_prompt', async (ctx) => {
    await ctx.answerCallbackQuery();
    ctx.session.adminAction = 'wait_ad_delete_link';

    const kb = new InlineKeyboard()
      .text('⬅️ Orqaga', 'admin_back');

    await ctx.reply(
      `🗑 <b>NOQONUNIY YOKI TAQIQLANGAN EʼLONNI OʻCHIRISH</b>\n\n` +
      `Oʻchirmoqchi boʻlgan eʼlonning saytdagi <b>ulashish havolasini</b> (linkini), Telegram kanaldagi post havolasini yoki <b>ID raqamini</b> yuboring:\n\n` +
      `<i>Namuna:</i>\n` +
      `• Sayt havolasi: <code>http://localhost:5000/#ad-ad-phone-iphone15promax</code>\n` +
      `• Telegram kanal havolasi: <code>https://t.me/sotvatop/123</code>\n` +
      `• yoki shunchaki ID: <code>ad-phone-iphone15promax</code>\n\n` +
      `<i>(Bot eʼlonni topib, sizdan tasdiqlashni soʻraydi va bir zumda sayt hamda kanaldan oʻchiradi)</i>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  // Admin confirms permanent wipe
  bot.callbackQuery(/^admin_wipe_(.+)$/, async (ctx) => {
    const adId = ctx.match[1];
    await ctx.answerCallbackQuery({ text: "Oʻchirilmoqda..." });

    const ad = db.getAdById(adId);
    if (!ad) {
      await ctx.reply("❌ Eʼlon topilmadi yoki allaqachon oʻchirilgan.");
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

    await ctx.reply(
      `✅ <b>EʼLON BUTUNLAY YOʻQ QILINDI!</b>\n\n` +
      `• 🌐 <b>Saytdan:</b> Muvaffaqiyatli oʻchirildi (boshqa koʻrinmaydi)\n` +
      `• 📢 <b>Telegram kanaldan:</b> ${channelDeleted ? 'Post butunlay oʻchirildi' : 'Kanalda mavjud emas edi'}\n` +
      `• ⚠️ <b>Muallif:</b> Ogohlantirish xabari yuborildi`,
      { parse_mode: 'HTML', reply_markup: new InlineKeyboard().text('⬅️ Admin panel', 'admin_back') }
    );
  });

  bot.callbackQuery('admin_toggle_mode', async (ctx) => {
    const settings = db.getSettings();
    const modes: ('smart_monetization' | 'free' | 'channel_subscription' | 'paid')[] = [
      'smart_monetization',
      'free',
      'channel_subscription',
      'paid'
    ];
    const currentIdx = modes.indexOf(settings.monetizationMode as any);
    const nextIdx = (currentIdx + 1) % modes.length;
    const newMode = modes[nextIdx];

    db.updateSettings({ monetizationMode: newMode });
    await ctx.answerCallbackQuery({ text: `Rejim oʻzgardi: ${newMode}` });
    await showAdminMenu(ctx);
  });

  bot.callbackQuery('admin_list_channels', async (ctx) => {
    const settings = db.getSettings();
    if (settings.requiredChannels.length === 0) {
      await ctx.answerCallbackQuery({ text: "Hozircha majburiy kanal yoʻq" });
      return;
    }

    let text = `📢 <b>Majburiy kanallar roʻyxati:</b>\n\n`;
    const kb = new InlineKeyboard();

    settings.requiredChannels.forEach((c, idx) => {
      text += `${idx + 1}. <b>${escapeHtml(c.title)}</b> (${c.id})\n   Turi: ${c.isJoinRequest ? '🔒 Zayavkali' : '🌐 Ochiq'}\n   Havola: ${c.inviteLink}\n\n`;
      kb.text(`❌ Oʻchirish: ${c.title.slice(0, 15)}`, `admin_del_chan_${idx}`).row();
    });

    kb.text(`⬅️ Orqaga`, 'admin_back');

    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
  });

  bot.callbackQuery(/^admin_del_chan_(\d+)$/, async (ctx) => {
    const idx = parseInt(ctx.match[1]);
    const settings = db.getSettings();
    const chan = settings.requiredChannels[idx];
    if (chan) {
      db.removeRequiredChannel(chan.id);
      await ctx.answerCallbackQuery({ text: `Oʻchirildi: ${chan.title}` });
    }
    await showAdminMenu(ctx);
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
      { parse_mode: 'HTML' }
    );
  });

  bot.callbackQuery('admin_change_price', async (ctx) => {
    await ctx.answerCallbackQuery();
    ctx.session.adminAction = 'wait_price';
    await ctx.reply(`💰 Eʼlon berish narxini soʻmda raqam bilan yozing (masalan: <code>50000</code>):`, { parse_mode: 'HTML' });
  });

  bot.callbackQuery('admin_change_ref_reward', async (ctx) => {
    await ctx.answerCallbackQuery();
    ctx.session.adminAction = 'wait_ref_reward';
    await ctx.reply(
      `🎁 <b>1 ta doʻst taklifi qiymatini soʻmda kiriting:</b>\n\n` +
      `Masalan: <code>5000</code> yoki <code>2000</code>\n` +
      `<i>(Hozirgi qiymat: ${(db.getSettings().referralReward || 5000).toLocaleString('uz-UZ')} soʻm)</i>`,
      { parse_mode: 'HTML' }
    );
  });

  // ==========================================
  // Admin: Category & Fields Management
  // ==========================================

  function generateCategoryId(name: string): string {
    const latin = name
      .toLowerCase()
      .replace(/ʻ|ʼ|'/g, '')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/\s+/g, '_');
    let id = latin || `cat_${Date.now().toString(36)}`;
    if (db.getCategoryById(id)) {
      id = `${id}_${Date.now().toString(36).slice(-4)}`;
    }
    return id;
  }

  // 1. List Categories
  bot.callbackQuery('admin_manage_categories', async (ctx) => {
    await ctx.answerCallbackQuery();
    ctx.session.adminAction = undefined;
    const categories = db.getCategories();

    let text = `🗂 <b>KATEGORIYALAR VA XUSUSIYATLAR BOSHQARUVI</b>\n\n`;
    text += `Jami toifalar soni: <b>${categories.length} ta</b>\n\n`;
    text += `Toifani tahrirlash, uning ichki xususiyatlarini (markasi, modeli, xotirasi va h.k.) oʻzgartirish yoki yangi parametr qoʻshish uchun kerakli toifani bosing:`;

    const kb = new InlineKeyboard();
    categories.forEach((cat, idx) => {
      kb.text(cat.name, `admin_cat_view_${cat.id}`);
      if (idx % 2 === 1) kb.row();
    });
    if (categories.length % 2 !== 0) kb.row();

    kb.text(`➕ Yangi toifa qoʻshish`, 'admin_add_cat_prompt').row();
    kb.text(`⬅️ Bosh admin panel`, 'admin_back');

    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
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
  bot.callbackQuery(/^admin_cat_view_(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    ctx.session.adminAction = undefined;
    const catId = ctx.match[1];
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
      .text('✏️ Toifa nomini tahrirlash', `admin_edit_cat_${catId}`).row()
      .text(`⚙️ Xususiyatlarni boshqarish (${fields.length})`, `admin_cat_fields_${catId}`).row()
      .text('➕ Yangi xususiyat qoʻshish', `admin_add_field_${catId}`).row()
      .text('🗑 Ushbu toifani oʻchirish', `admin_del_cat_ask_${catId}`).row()
      .text('⬅️ Barcha toifalar', 'admin_manage_categories');

    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
  });

  // 4. Rename Category Prompt
  bot.callbackQuery(/^admin_edit_cat_(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    const cat = db.getCategoryById(catId);
    if (!cat) return;

    ctx.session.adminAction = `wait_edit_cat_name_${catId}`;
    const kb = new InlineKeyboard().text('⬅️ Bekor qilish', `admin_cat_view_${catId}`);
    await ctx.reply(
      `✏️ <b>«${escapeHtml(cat.name)}» toifasining yangi nomini kiriting:</b>\n\n` +
      `<i>Namuna:</i> <code>📱 Smartfonlar va Gadjetlar</code>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  // 5. Delete Category Ask & Confirm
  bot.callbackQuery(/^admin_del_cat_ask_(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    const cat = db.getCategoryById(catId);
    if (!cat) return;

    const kb = new InlineKeyboard()
      .text('🗑 Ha, oʻchirilsin!', `admin_del_cat_confirm_${catId}`).row()
      .text('❌ Bekor qilish', `admin_cat_view_${catId}`);

    await ctx.reply(
      `⚠️ <b>DIQQAT! «${escapeHtml(cat.name)}» toifasini butunlay oʻchirmoqchimisiz?</b>\n\n` +
      `Ushbu toifani oʻchirsangiz, foydalanuvchilar unda yangi eʼlon bera olmaydi.`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  bot.callbackQuery(/^admin_del_cat_confirm_(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    const cat = db.getCategoryById(catId);
    const catName = cat ? cat.name : catId;
    db.deleteCategory(catId);

    await ctx.reply(`✅ <b>«${escapeHtml(catName)}» toifasi oʻchirildi.</b>`, { parse_mode: 'HTML' });

    const categories = db.getCategories();
    let text = `🗂 <b>KATEGORIYALAR BOSHQARUVI</b>\n\nJami toifalar soni: <b>${categories.length} ta</b>`;
    const kb = new InlineKeyboard();
    categories.forEach((c, idx) => {
      kb.text(c.name, `admin_cat_view_${c.id}`);
      if (idx % 2 === 1) kb.row();
    });
    if (categories.length % 2 !== 0) kb.row();
    kb.text(`➕ Yangi toifa qoʻshish`, 'admin_add_cat_prompt').row();
    kb.text(`⬅️ Bosh admin panel`, 'admin_back');
    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
  });

  // 6. Manage Fields of Category
  bot.callbackQuery(/^admin_cat_fields_(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    ctx.session.adminAction = undefined;
    const catId = ctx.match[1];
    const cat = db.getCategoryById(catId);
    if (!cat) return;

    const fields = cat.fields || [];
    let text = `⚙️ <b>«${escapeHtml(cat.name)}» — XUSUSIYATLARNI BOSHQARISH</b>\n\n`;
    text += `Tahrirlash yoki oʻchirish uchun xususiyat ustiga bosing:\n\n`;

    const kb = new InlineKeyboard();
    if (fields.length > 0) {
      fields.forEach((field) => {
        const typeIcon = field.type === 'select' ? '🔘' : field.type === 'number' ? '🔢' : '✍️';
        kb.text(`${typeIcon} ${field.label}`, `admin_view_field_${catId}_${field.id}`).row();
      });
    } else {
      text += `<i>Hozircha xususiyatlar mavjud emas.</i>\n\n`;
    }

    kb.text('➕ Yangi xususiyat qoʻshish', `admin_add_field_${catId}`).row();
    kb.text('⬅️ Toifaga qaytish', `admin_cat_view_${catId}`);

    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
  });

  // 7. Add Field Step 1: Prompt Label
  bot.callbackQuery(/^admin_add_field_(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    const cat = db.getCategoryById(catId);
    if (!cat) return;

    ctx.session.adminAction = `wait_new_field_label_${catId}`;
    const kb = new InlineKeyboard().text('⬅️ Bekor qilish', `admin_cat_fields_${catId}`);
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
  bot.callbackQuery(/^admin_set_field_type_([^_]+)_(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    const fieldType = ctx.match[2] as 'select' | 'text' | 'number';
    const cat = db.getCategoryById(catId);
    const label = ctx.session.tempFieldLabel || 'Yangi xususiyat';

    if (!cat) return;

    if (fieldType === 'select') {
      ctx.session.adminAction = `wait_new_field_options_${catId}`;
      const kb = new InlineKeyboard().text('⬅️ Bekor qilish', `admin_cat_fields_${catId}`);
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

    // Otherwise text or number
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

    const updatedCat = db.getCategoryById(catId);
    const fields = updatedCat?.fields || [];
    let text = `⚙️ <b>«${escapeHtml(updatedCat?.name || '')}» — XUSUSIYATLARNI BOSHQARISH</b>\n\n`;
    const kb = new InlineKeyboard();
    fields.forEach((field) => {
      const typeIcon = field.type === 'select' ? '🔘' : field.type === 'number' ? '🔢' : '✍️';
      kb.text(`${typeIcon} ${field.label}`, `admin_view_field_${catId}_${field.id}`).row();
    });
    kb.text('➕ Yangi xususiyat qoʻshish', `admin_add_field_${catId}`).row();
    kb.text('⬅️ Toifaga qaytish', `admin_cat_view_${catId}`);
    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
  });

  // 9. View / Manage Specific Field
  bot.callbackQuery(/^admin_view_field_([^_]+)_(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    ctx.session.adminAction = undefined;
    const catId = ctx.match[1];
    const fieldId = ctx.match[2];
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
    text += `• Majburiyligi: <b>${field.required ? 'Majburiy 🔴' : 'Ixtiyoriy (oʻtkazib yuborish mumkin) 🟢'}</b>\n\n`;

    if (field.type === 'select' && field.options) {
      text += `<b>Mavjud variantlar (${field.options.length} ta):</b>\n`;
      field.options.forEach((opt, idx) => {
        text += `  ${idx + 1}. <code>${escapeHtml(opt)}</code>\n`;
      });
      text += `\n`;
    }

    const kb = new InlineKeyboard()
      .text('✏️ Nomini oʻzgartirish', `admin_edit_flabel_${catId}_${fieldId}`).row()
      .text(field.required ? '🟢 Ixtiyoriy qilish' : '🔴 Majburiy qilish', `admin_toggle_freq_${catId}_${fieldId}`).row();

    if (field.type === 'select') {
      kb.text('➕ Yangi variant qoʻshish', `admin_add_fopt_${catId}_${fieldId}`)
        .text('🗑 Variantni oʻchirish', `admin_del_fopt_menu_${catId}_${fieldId}`).row();
    }

    kb.text('🗑 Ushbu xususiyatni oʻchirish', `admin_del_field_ask_${catId}_${fieldId}`).row()
      .text('⬅️ Xususiyatlar roʻyxati', `admin_cat_fields_${catId}`);

    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
  });

  // 10. Toggle Field Required
  bot.callbackQuery(/^admin_toggle_freq_([^_]+)_(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    const fieldId = ctx.match[2];
    const cat = db.getCategoryById(catId);
    const field = cat?.fields?.find(f => f.id === fieldId);

    if (cat && field) {
      db.updateField(catId, fieldId, { required: !field.required });
      await ctx.reply(`✅ Xususiyat holati oʻzgartirildi: <b>${!field.required ? 'Majburiy 🔴' : 'Ixtiyoriy 🟢'}</b>`, { parse_mode: 'HTML' });

      const updatedCat = db.getCategoryById(catId);
      const updatedField = updatedCat?.fields?.find(f => f.id === fieldId);
      if (updatedCat && updatedField) {
        const typeStr = updatedField.type === 'select' ? '🔘 Tanlov roʻyxati' : updatedField.type === 'number' ? '🔢 Raqam' : '✍️ Matn';
        let text = `⚙️ <b>XUSUSIYAT: ${escapeHtml(updatedField.label)}</b>\n\n`;
        text += `• Toifa: <b>${escapeHtml(updatedCat.name)}</b>\n`;
        text += `• Turi: <b>${typeStr}</b>\n`;
        text += `• Majburiyligi: <b>${updatedField.required ? 'Majburiy 🔴' : 'Ixtiyoriy 🟢'}</b>\n\n`;
        const kb = new InlineKeyboard()
          .text('✏️ Nomini oʻzgartirish', `admin_edit_flabel_${catId}_${fieldId}`).row()
          .text(updatedField.required ? '🟢 Ixtiyoriy qilish' : '🔴 Majburiy qilish', `admin_toggle_freq_${catId}_${fieldId}`).row();
        if (updatedField.type === 'select') {
          kb.text('➕ Yangi variant qoʻshish', `admin_add_fopt_${catId}_${fieldId}`)
            .text('🗑 Variantni oʻchirish', `admin_del_fopt_menu_${catId}_${fieldId}`).row();
        }
        kb.text('🗑 Ushbu xususiyatni oʻchirish', `admin_del_field_ask_${catId}_${fieldId}`).row()
          .text('⬅️ Xususiyatlar roʻyxati', `admin_cat_fields_${catId}`);
        await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
      }
    }
  });

  // 11. Rename Field Prompt
  bot.callbackQuery(/^admin_edit_flabel_([^_]+)_(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    const fieldId = ctx.match[2];
    const cat = db.getCategoryById(catId);
    const field = cat?.fields?.find(f => f.id === fieldId);
    if (!cat || !field) return;

    ctx.session.adminAction = `wait_edit_field_label_${catId}_${fieldId}`;
    const kb = new InlineKeyboard().text('⬅️ Bekor qilish', `admin_view_field_${catId}_${fieldId}`);
    await ctx.reply(
      `✏️ <b>«${escapeHtml(field.label)}» xususiyatining yangi nomini yozing:</b>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  // 12. Add Option to Field Prompt
  bot.callbackQuery(/^admin_add_fopt_([^_]+)_(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    const fieldId = ctx.match[2];
    const cat = db.getCategoryById(catId);
    const field = cat?.fields?.find(f => f.id === fieldId);
    if (!cat || !field) return;

    ctx.session.adminAction = `wait_add_option_${catId}_${fieldId}`;
    const kb = new InlineKeyboard().text('⬅️ Bekor qilish', `admin_view_field_${catId}_${fieldId}`);
    await ctx.reply(
      `➕ <b>«${escapeHtml(field.label)}» UCHUN YANGI VARIANT(LAR) QOʻSHISH:</b>\n\n` +
      `Yangi variantni (yoki bir nechta variantni vergul bilan ajratib) yozing:\n\n` +
      `<i>Namuna:</i> <code>Realme, Vivo, Infinix</code>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  // 13. Delete Option Menu
  bot.callbackQuery(/^admin_del_fopt_menu_([^_]+)_(.+)$/, async (ctx) => {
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
      kb.text(`❌ ${opt}`, `admin_del_opt_${catId}_${fieldId}_${idx}`);
      if (idx % 2 === 1) kb.row();
    });
    if (field.options.length % 2 !== 0) kb.row();
    kb.text('⬅️ Orqaga', `admin_view_field_${catId}_${fieldId}`);

    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
  });

  // 14. Delete Option Execution
  bot.callbackQuery(/^admin_del_opt_([^_]+)_([^_]+)_(\d+)$/, async (ctx) => {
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

      const updatedCat = db.getCategoryById(catId);
      const updatedField = updatedCat?.fields?.find(f => f.id === fieldId);
      if (updatedCat && updatedField) {
        let fieldText = `⚙️ <b>XUSUSIYAT: ${escapeHtml(updatedField.label)}</b>\n\n`;
        fieldText += `• Toifa: <b>${escapeHtml(updatedCat.name)}</b>\n`;
        fieldText += `• Mavjud variantlar (${updatedField.options?.length || 0} ta):\n`;
        updatedField.options?.forEach((opt, idx) => {
          fieldText += `  ${idx + 1}. <code>${escapeHtml(opt)}</code>\n`;
        });
        const kb = new InlineKeyboard()
          .text('✏️ Nomini oʻzgartirish', `admin_edit_flabel_${catId}_${fieldId}`).row()
          .text(updatedField.required ? '🟢 Ixtiyoriy qilish' : '🔴 Majburiy qilish', `admin_toggle_freq_${catId}_${fieldId}`).row()
          .text('➕ Yangi variant qoʻshish', `admin_add_fopt_${catId}_${fieldId}`)
          .text('🗑 Variantni oʻchirish', `admin_del_fopt_menu_${catId}_${fieldId}`).row()
          .text('🗑 Ushbu xususiyatni oʻchirish', `admin_del_field_ask_${catId}_${fieldId}`).row()
          .text('⬅️ Xususiyatlar roʻyxati', `admin_cat_fields_${catId}`);
        await ctx.reply(fieldText, { parse_mode: 'HTML', reply_markup: kb });
      }
    }
  });

  // 15. Delete Field Ask & Confirm
  bot.callbackQuery(/^admin_del_field_ask_([^_]+)_(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    const fieldId = ctx.match[2];
    const cat = db.getCategoryById(catId);
    const field = cat?.fields?.find(f => f.id === fieldId);
    if (!cat || !field) return;

    const kb = new InlineKeyboard()
      .text('🗑 Ha, oʻchirilsin!', `admin_del_field_confirm_${catId}_${fieldId}`).row()
      .text('❌ Bekor qilish', `admin_view_field_${catId}_${fieldId}`);

    await ctx.reply(
      `⚠️ <b>DIQQAT! «${escapeHtml(field.label)}» xususiyatini butunlay oʻchirmoqchimisiz?</b>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  bot.callbackQuery(/^admin_del_field_confirm_([^_]+)_(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const catId = ctx.match[1];
    const fieldId = ctx.match[2];
    const cat = db.getCategoryById(catId);
    const field = cat?.fields?.find(f => f.id === fieldId);
    const label = field ? field.label : fieldId;

    db.deleteField(catId, fieldId);
    await ctx.reply(`✅ <b>«${escapeHtml(label)}» xususiyati oʻchirildi.</b>`, { parse_mode: 'HTML' });

    const updatedCat = db.getCategoryById(catId);
    const fields = updatedCat?.fields || [];
    let text = `⚙️ <b>«${escapeHtml(updatedCat?.name || '')}» — XUSUSIYATLARNI BOSHQARISH</b>\n\n`;
    const kb = new InlineKeyboard();
    fields.forEach((f) => {
      const typeIcon = f.type === 'select' ? '🔘' : f.type === 'number' ? '🔢' : '✍️';
      kb.text(`${typeIcon} ${f.label}`, `admin_view_field_${catId}_${f.id}`).row();
    });
    kb.text('➕ Yangi xususiyat qoʻshish', `admin_add_field_${catId}`).row();
    kb.text('⬅️ Toifaga qaytish', `admin_cat_view_${catId}`);
    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
  });

  bot.callbackQuery('admin_back', async (ctx) => {
    await ctx.answerCallbackQuery();
    ctx.session.adminAction = undefined;
    ctx.session.tempFieldLabel = undefined;
    await showAdminMenu(ctx);
  });

  // Bot info & rules
  const handleRules = async (ctx: MyContext) => {
    const text = `ℹ️ <b>«Sot va Top» — Oʻzbekistondagi zamonaviy eʼlonlar ekotizimi!</b>\n\n` +
      `📌 <b>Qoidalar va Imkoniyatlar:</b>\n` +
      `1. <b>Sotish:</b> Mahsulot toifasini tanlang va maʼlumotlarni kiriting. Eʼlon tasdiqlangach kanal va saytga bir zumda chiqadi.\n` +
      `2. <b>Qidirish:</b> «🔎 Qidirish va Topish» tugmasi orqali toifa, marka, hudud va narx boʻyicha aniq filtrlab qidiring.\n` +
      `3. <b>Doʻstlarni taklif qilish:</b> Har bir doʻstingiz uchun hisobingizga bonus qoʻshiladi va bepul eʼlon berishingiz mumkin.\n` +
      `4. <b>Rasm yuklash:</b> Rasm yuklash ixtiyoriy, kelgan barcha rasmlar avtomatik siqilib saqlanadi.\n` +
      `5. <b>Bogʻlanish:</b> Xaridorlar siz bilan Telegram yoki toʻgʻridan-toʻgʻri telefon orqali bogʻlanishadi.\n\n` +
      `📞 Yordam va savollar uchun: @sotvatop`;

    await ctx.reply(text, { parse_mode: 'HTML' });
  };

  bot.hears('ℹ️ Bot haqida va Qoidalar', handleRules);
  bot.command(['qoidalar', 'help'], handleRules);

  // Referral system
  const handleReferral = async (ctx: MyContext) => {
    const userId = ctx.from?.id;
    if (!userId) return;

    const settings = db.getSettings();
    const user = db.getUser(userId, ctx.from?.username, ctx.from?.first_name);
    const availableRefs = db.getAvailableReferrals(userId);
    const totalInvited = user.referrals?.length || 0;
    const refReward = settings.referralReward || 5000;
    const requiredRefs = Math.max(1, Math.ceil(settings.adPrice / refReward));
    const botInfo = await ctx.api.getMe();
    const refLink = `https://t.me/${botInfo.username}?start=ref_${userId}`;

    const shareText = encodeURIComponent(
      `Assalomu alaykum! Oʻzbekistondagi eng qulay «Sot va Top» savdo botiga kiring va eʼloningizni bepul joylang:\n${refLink}`
    );

    const text = `👥 <b>TAKLIF QILINGANLAR VA HISOBINGIZ</b>\n\n` +
      `Quyidagi shaxsiy taklif havolangiz orqali <b>${requiredRefs} ta doʻstingizni</b> botga taklif qiling va keyingi eʼloningizni <b>100% BEPUL</b> joylashtiring!\n\n` +
      `📊 <b>Sizning koʻrsatkichlaringiz:</b>\n` +
      `• Jami taklif qilgan doʻstlaringiz: <b>${totalInvited} ta</b>\n` +
      `• Eʼlon uchun mavjud doʻstlaringiz: <b>${availableRefs} ta</b> (1 ta bepul eʼlon = ${requiredRefs} ta doʻst)\n` +
      `• Bepul eʼlon uchun qolgani: <b>${Math.max(0, requiredRefs - availableRefs)} ta doʻst</b>\n\n` +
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
    const userId = ctx.from?.id;
    if (!userId) return;
    const username = ctx.from?.username;

    const pendingAds = db.getUserPendingAds(userId, username);
    if (pendingAds.length === 0) {
      await ctx.reply(
        `⏳ <b>Sizda hozircha kutilayotgan eʼlonlar mavjud emas.</b>\n\n` +
        `Eʼlon berish uchun «🛍 Sotish (Eʼlon berish)» tugmasini bosing. Chiqarilgan eʼlonlaringiz «🟢 Faol eʼlonlarim» boʻlimida joylashgan.`,
        { parse_mode: 'HTML' }
      );
      return;
    }

    const settings = db.getSettings();
    const availableRefs = db.getAvailableReferrals(userId);
    const requiredRefs = Math.max(1, Math.ceil(settings.adPrice / (settings.referralReward || 5000)));

    await ctx.reply(
      `⏳ <b>Kutilayotgan eʼlonlaringiz (${pendingAds.length} ta):</b>\n\n` +
      `Ushbu eʼlonlar saqlangan. Eʼlonni chiqarish uchun doʻstlaringizni taklif qiling yoki toʻlov qiling:`,
      { parse_mode: 'HTML' }
    );

    for (const ad of pendingAds) {
      const priceText = `${ad.price.toLocaleString('uz-UZ')} ${ad.currency === 'USD' ? '$' : "so'm"}`;
      const text = `📦 <b>${escapeHtml(ad.title)}</b>\n` +
        `💰 Mahsulot narxi: ${priceText} ${ad.isNegotiable ? '(Kelishiladi)' : ''}\n` +
        `📍 Hudud: ${ad.region}\n` +
        `👥 Taklif qilingan doʻstlar: <b>${availableRefs} / ${requiredRefs} ta</b>\n` +
        `Holati: <i>Doʻstlar toʻplanishi yoki toʻlov kutilmoqda</i>`;

      const kb = new InlineKeyboard();
      if (availableRefs >= requiredRefs) {
        kb.text(`🚀 Eʼlonni joylash (Bepul - ${requiredRefs} ta doʻst bilan)`, `activate_pen_${ad.id}`).row();
      } else {
        kb.text(`👥 Doʻstlarni taklif qilish (${availableRefs}/${requiredRefs})`, 'show_referral').row();
      }
      kb.text(`💳 Toʻlov qilish (${settings.adPrice.toLocaleString('uz-UZ')} soʻm)`, `start_pay_${ad.id}`).row();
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

  // Activate pending ad for free using referrals
  bot.callbackQuery(/^activate_pen_(.+)$/, async (ctx) => {
    const adId = ctx.match[1];
    const userId = ctx.from?.id;
    if (!userId) return;
    await ctx.answerCallbackQuery();

    const settings = db.getSettings();
    const availableRefs = db.getAvailableReferrals(userId);
    const requiredRefs = Math.max(1, Math.ceil(settings.adPrice / (settings.referralReward || 5000)));

    if (availableRefs < requiredRefs) {
      await ctx.reply(`⚠️ Bepul chiqarish uchun hali doʻstlaringiz yetarli emas (${availableRefs}/${requiredRefs} ta).`);
      return;
    }

    db.useReferralsForAd(userId, requiredRefs);
    const activated = db.activatePendingAd(adId);
    if (activated) {
      db.recordAdPublished(userId);
      const postId = await channelPublisher.publishToChannel(activated, webAppUrl);
      if (postId) {
        db.updateChannelPostId(activated.id, postId);
      }
      await ctx.reply(
        `🎉 <b>TABRIKLAYMIZ!</b>\n\n` +
        `«${escapeHtml(activated.title)}» eʼloningiz <b>${requiredRefs} ta doʻst taklifi hisobidan BEPUL</b> chiqarildi va «Sot va Top» kanali hamda saytiga joylandi! 🚀`,
        { parse_mode: 'HTML', reply_markup: getMainKeyboard(webAppUrl) }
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
    await ctx.reply("Bekor qilindi. Bosh menyudasiz.", { reply_markup: getMainKeyboard(webAppUrl) });
  });

  // Admin approves payment receipt from admin channel
  bot.callbackQuery(/^admin_pay_ok_(.+)_(.+)$/, async (ctx) => {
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
          reply_markup: getMainKeyboard(webAppUrl)
        }
      );
    } catch (e: any) {
      console.warn(`User ${targetUserId} could not be notified:`, e.message);
    }
  });

  // Admin rejects payment receipt -> choose reason
  bot.callbackQuery(/^admin_pay_rej_(.+)_(.+)$/, async (ctx) => {
    const adId = ctx.match[1];
    const targetUserId = ctx.match[2];
    await ctx.answerCallbackQuery();

    const kb = new InlineKeyboard()
      .text("💳 Pul tushmadi / Chek soxta", `rej_rsn_${adId}_${targetUserId}_not_received`).row()
      .text("📉 Toʻlov summasi toʻliq emas", `rej_rsn_${adId}_${targetUserId}_not_full`).row()
      .text("✍️ Boshqa sabab yozish", `rej_custom_${adId}_${targetUserId}`);

    await ctx.reply(
      `❓ <b>Toʻlovni bekor qilish sababini tanlang:</b>\n` +
      `<i>Tanlangan sabab foydalanuvchiga yuboriladi.</i>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  // Rejection reason preset chosen
  bot.callbackQuery(/^rej_rsn_(.+)_(.+)_(.+)$/, async (ctx) => {
    const adId = ctx.match[1];
    const targetUserId = parseInt(ctx.match[2], 10);
    const reasonCode = ctx.match[3];
    const adminName = ctx.from?.first_name || 'Admin';
    const adminUser = ctx.from?.username ? `@${ctx.from.username}` : adminName;

    await ctx.answerCallbackQuery();

    let reasonText = "To'lov chekida xatolik bor.";
    if (reasonCode === 'not_received') reasonText = "Kartaga pul kelib tushmadi yoki chek soxta.";
    if (reasonCode === 'not_full') reasonText = "To'lov summasi to'liq emas.";

    const ad = db.getAdById(adId);
    const adTitle = ad ? ad.title : 'Mahsulot';

    // Notify user with reason
    try {
      await ctx.api.sendMessage(
        targetUserId,
        `❌ <b>Kechirasiz, «${escapeHtml(adTitle)}» eʼloningiz uchun yuborilgan toʻlov cheki admin tomonidan bekor qilindi.</b>\n\n` +
        `📝 <b>Sababi:</b> <i>${escapeHtml(reasonText)}</i>\n\n` +
        `Iltimos, «📋 Eʼlonlarim» boʻlimiga kirib toʻgʻri toʻlov chekini qayta yuboring yoki @sotvatop admini bilan bogʻlaning.`,
        { parse_mode: 'HTML', reply_markup: getMainKeyboard(webAppUrl) }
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

  // Rejection custom reason prompt
  bot.callbackQuery(/^rej_custom_(.+)_(.+)$/, async (ctx) => {
    const adId = ctx.match[1];
    const targetUserId = ctx.match[2];
    await ctx.answerCallbackQuery();

    ctx.session.adminAction = `wait_custom_rej_${adId}_${targetUserId}`;
    await ctx.reply(
      `✍️ <b>Bekor qilish sababini yozing:</b>\n` +
      `<i>Siz yozgan izoh toʻgʻridan-toʻgʻri foydalanuvchiga xabar qilib yuboriladi:</i>`,
      { parse_mode: 'HTML' }
    );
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
    const userId = ctx.from?.id;
    const settings = db.getSettings();
    const isAdmin = userId && settings.adminIds && (settings.adminIds.includes(userId) || settings.adminIds.map(String).includes(String(userId)));

    if (userId && !isAdmin) {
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
    const currentUrl = (webAppUrl && webAppUrl.startsWith('https://')) ? webAppUrl : 'https://sotvatop.onrender.com';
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
    ctx.session.searchQuery = ctx.session.searchQuery || {};
    ctx.session.searchQuery.categoryId = catId;

    if (catId === 'all') {
      await askSearchRegion(ctx);
      return;
    }

    const cat = db.getCategoryById(catId) || CATEGORIES.find(c => c.id === catId);
    const firstSelectField = cat?.fields?.find(f => f.type === 'select' && f.options && f.options.length > 0);
    if (firstSelectField && firstSelectField.options) {
      const kb = new InlineKeyboard();
      firstSelectField.options.slice(0, 8).forEach((opt, idx) => {
        kb.text(opt, `srch_brd_${opt}`);
        if (idx % 2 === 1) kb.row();
      });
      if (firstSelectField.options.length % 2 !== 0) kb.row();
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

    // Attribute brand filter
    if (brand && brand !== 'all') {
      ads = ads.filter(a => {
        const b = String(a.attributes?.brand || '').toLowerCase();
        const t = a.title.toLowerCase();
        return b.includes(brand.toLowerCase()) || t.includes(brand.toLowerCase());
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
    filterSummary += `<i>Filtr: ${catName}${brand ? ` • ${brand}` : ''}${region ? ` • ${region}` : ''}${maxPrice ? ` • ${maxPrice.toLocaleString('uz-UZ')} gacha` : ''}</i>`;

    await ctx.reply(filterSummary, { parse_mode: 'HTML' });

    // Show top 5 ads cleanly
    const adsToShow = ads.slice(0, 5);
    for (const ad of adsToShow) {
      const price = `${Number(ad.price).toLocaleString('uz-UZ')} ${ad.currency === 'USD' ? '$' : "so'm"}`;
      let text = `🛍 <b>${escapeHtml(ad.title)}</b>\n`;
      text += `💰 <b>Narxi:</b> ${price}${ad.isNegotiable ? ' (Kelishiladi)' : ''}\n`;
      text += `📍 <b>Hudud:</b> ${ad.region}\n`;

      if (ad.attributes) {
        if (ad.attributes.year) text += `📅 <b>Yili:</b> ${ad.attributes.year} • Probeg: ${ad.attributes.mileage || '—'}\n`;
        if (ad.attributes.batteryHealth) text += `🔋 <b>Yomkost:</b> ${ad.attributes.batteryHealth} • Xotira: ${ad.attributes.storage || '—'}\n`;
        if (ad.attributes.condition) text += `✨ <b>Holati:</b> ${ad.attributes.condition}\n`;
      }

      text += `👁 <b>Koʻrishlar soni:</b> ${ad.views} marta\n`;
      text += `📞 <b>Tel:</b> ${ad.phone}\n`;
      text += `✈️ <b>Telegram:</b> @${ad.telegram.replace('@', '')}`;

      const kb = new InlineKeyboard()
        .url('💬 Telegram', `https://t.me/${ad.telegram.replace('@', '')}`)
        .url('📞 Telefon kontakt', `https://t.me/sotvatopbot?start=tel_${ad.id}`);

      let photoSent = false;
      const photoToSend = (ad.telegramPhotoIds && ad.telegramPhotoIds.length > 0)
        ? ad.telegramPhotoIds[0]
        : (ad.images && ad.images.length > 0 && !ad.images[0].includes('api.telegram.org'))
          ? (ad.images[0].startsWith('/uploads') ? `http://localhost:5000${ad.images[0]}` : ad.images[0])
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
      if (webAppUrl && webAppUrl.startsWith('https://')) {
        bottomKb.webApp(`🌐 Saytda barchasini koʻrish (${ads.length} ta)`, webAppUrl).row();
      } else {
        bottomKb.url(`🌐 Saytda barchasini koʻrish (${ads.length} ta)`, 'http://localhost:5000').row();
      }
    }
    bottomKb.text('🔄 Yangi qidiruv', 'srch_restart');

    await ctx.reply(`Qidiruv yakunlandi:`, { reply_markup: bottomKb });
  }

  // User Ads Unified Menu (E'lonlarim)
  const handleMyAdsMenu = async (ctx: MyContext) => {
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
      const photoToSend = (ad.telegramPhotoIds && ad.telegramPhotoIds.length > 0)
        ? ad.telegramPhotoIds[0]
        : (ad.images && ad.images.length > 0 && !ad.images[0].includes('api.telegram.org'))
          ? (ad.images[0].startsWith('/uploads') ? `http://localhost:5000${ad.images[0]}` : ad.images[0])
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
        text += `• <b>${formatKeyLabel(k)}:</b> ${escapeHtml(String(v))}\n`;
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

    const photoToSend = (d.telegramPhotoIds && d.telegramPhotoIds.length > 0)
      ? d.telegramPhotoIds[0]
      : (d.images && d.images.length > 0 && !d.images[0].includes('api.telegram.org'))
        ? (d.images[0].startsWith('/uploads') ? `http://localhost:5000${d.images[0]}` : d.images[0])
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
      reply_markup: getMainKeyboard(webAppUrl)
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
        reply_markup: getMainKeyboard(webAppUrl)
      }
    );
  });

  // Start "Sotish" wizard
  async function startSellFlow(ctx: MyContext) {
    const userId = ctx.from?.id;
    const settings = db.getSettings();
    const isAdmin = userId && settings.adminIds && (settings.adminIds.includes(userId) || settings.adminIds.map(String).includes(String(userId)));

    if (userId && !isAdmin) {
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
      field.options.forEach((opt: string, i: number) => {
        keyboard.text(opt, `field_${fieldIndex}_${i}`);
        if (i % 2 === 1) keyboard.row();
      });
      if (!field.required) {
        keyboard.row().text("Keyingisi (Oʻtkazib yuborish) ⏭", `field_${fieldIndex}_skip`);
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
          reply_markup: getMainKeyboard(webAppUrl)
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
          .text("✅ Tasdiqlash", `admin_pay_ok_${ad.id}_${userId}`)
          .text("❌ Bekor qilish", `admin_pay_rej_${ad.id}_${userId}`);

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

      ctx.session.editDraft = ctx.session.editDraft || {};
      ctx.session.editDraft.telegramPhotoIds = ctx.session.editDraft.telegramPhotoIds || [];
      ctx.session.editDraft.images = ctx.session.editDraft.images || [];

      ctx.session.editDraft.telegramPhotoIds.push(bestPhoto.file_id);

      try {
        const file = await ctx.api.getFile(bestPhoto.file_id);
        if (file.file_path) {
          const fileUrl = `https://api.telegram.org/file/bot${token}/${file.file_path}`;
          const res = await fetch(fileUrl);
          if (res.ok) {
            const arrayBuffer = await res.arrayBuffer();
            const optimized = await optimizeAndSaveImage(Buffer.from(arrayBuffer), 'tg');
            ctx.session.editDraft.images.push(optimized.webUrl);
            console.log(`[Bot Edit] Foto siqildi va saqlandi: ${optimized.webUrl} (${optimized.sizeKb} KB)`);
          }
        }
      } catch (e) {
        console.warn("Could not download/compress edit photo:", e);
      }

      const totalPhotos = ctx.session.editDraft.images.length;
      const kb = new InlineKeyboard()
        .text(`✅ Rasmlar yetarli (${totalPhotos} ta) -> Koʻrib chiqish`, 'edit_photos_done').row()
        .text('❌ Bekor qilish', 'edit_cancel');

      await ctx.reply(
        `📸 <b>Yangi rasm qabul qilindi va siqildi (Jami: ${totalPhotos} ta).</b>\n\n` +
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

    // Highest resolution photo file_id
    const bestPhoto = photos[photos.length - 1];
    ctx.session.telegramPhotoIds = ctx.session.telegramPhotoIds || [];
    ctx.session.images = ctx.session.images || [];

    ctx.session.telegramPhotoIds.push(bestPhoto.file_id);

    // Save & compress image to server uploads directory
    try {
      const file = await ctx.api.getFile(bestPhoto.file_id);
      if (file.file_path) {
        const fileUrl = `https://api.telegram.org/file/bot${token}/${file.file_path}`;
        const res = await fetch(fileUrl);
        if (res.ok) {
          const arrayBuffer = await res.arrayBuffer();
          const optimized = await optimizeAndSaveImage(Buffer.from(arrayBuffer), 'tg');
          ctx.session.images.push(optimized.webUrl);
          console.log(`[Bot] Foto muvaffaqiyatli siqildi va saqlandi: ${optimized.webUrl} (${optimized.sizeKb} KB)`);
        } else {
          console.warn("[Bot] Photo fetch failed with status:", res.status);
        }
      }
    } catch (e) {
      console.warn("Could not download/compress photo:", e);
    }

    const currentCount = ctx.session.telegramPhotoIds.length;

    const finishKb = new Keyboard()
      .text(`✅ Rasmlar yetarli (${currentCount} ta yuklandi) -> Davom etish`)
      .resized();

    await ctx.reply(`📸 <b>Rasm qabul qilindi va siqildi (${currentCount}/7 ta).</b>\nSiz yana rasm yuborishingiz yoki pastdagi tugmani bosib davom etishingiz mumkin:`, {
      parse_mode: 'HTML',
      reply_markup: finishKb
    });
  });

  // Skip or Finish photos
  bot.hears(['⏭ Rasmsiz davom etish', /^✅ Rasmlar yetarli/], async (ctx) => {
    if (ctx.session.step === 'upload_photos') {
      await proceedToContacts(ctx);
    }
  });

  bot.callbackQuery('skip_photos', async (ctx) => {
    await ctx.answerCallbackQuery();
    if (ctx.session.step === 'upload_photos') {
      await proceedToContacts(ctx);
    }
  });

  bot.callbackQuery('finish_photos', async (ctx) => {
    await ctx.answerCallbackQuery();
    if (ctx.session.step === 'upload_photos') {
      await proceedToContacts(ctx);
    }
  });

  async function proceedToContacts(ctx: MyContext) {
    ctx.session.step = 'enter_phone';
    const contactKb = new Keyboard()
      .requestContact('📱 Telefon raqamimni yuborish')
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
      ctx.session.adminAction = undefined;
      const parts = text.split(';').map(s => s.trim());
      if (parts.length < 3) {
        await ctx.reply("❌ Notoʻgʻri format. Namuna:\n<code>-100...; Nomi; https://t.me/...; oddiy</code>");
        return;
      }
      const newChan: RequiredChannel = {
        id: parts[0],
        title: parts[1],
        inviteLink: parts[2],
        isJoinRequest: (parts[3] || '').toLowerCase().includes('zayavka')
      };
      db.addRequiredChannel(newChan);
      await ctx.reply(`✅ Majburiy kanal qoʻshildi: <b>${escapeHtml(newChan.title)}</b>`, { parse_mode: 'HTML' });
      await showAdminMenu(ctx);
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
      ctx.session.adminAction = undefined;
      const num = parseInt(text.replace(/\D/g, ''), 10);
      if (!isNaN(num) && num >= 0) {
        db.updateSettings({ adPrice: num });
        await ctx.reply(`✅ Eʼlon berish narxi: <b>${num.toLocaleString('uz-UZ')} soʻm</b> qilindi.`, { parse_mode: 'HTML' });
      } else {
        await ctx.reply("❌ Notoʻgʻri raqam kiritildi.");
      }
      await showAdminMenu(ctx);
      return;
    }

    if (ctx.session.adminAction === 'wait_ref_reward') {
      ctx.session.adminAction = undefined;
      const num = parseInt(text.replace(/\D/g, ''), 10);
      if (!isNaN(num) && num > 0) {
        db.updateSettings({ referralReward: num });
        await ctx.reply(`✅ 1 ta doʻst taklifi bonusi: <b>${num.toLocaleString('uz-UZ')} soʻm</b> qilindi.`, { parse_mode: 'HTML' });
      } else {
        await ctx.reply("❌ Notoʻgʻri raqam kiritildi.");
      }
      await showAdminMenu(ctx);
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
        .text('➕ Yangi xususiyat qoʻshish', `admin_add_field_${catId}`).row()
        .text('⬅️ Barcha toifalar', 'admin_manage_categories');
      await ctx.reply(`🗂 <b>Toifa: ${escapeHtml(catName)}</b>\nID: <code>${catId}</code>\nXususiyatlar soni: 0 ta`, { parse_mode: 'HTML', reply_markup: kb });
      return;
    }

    // Admin Rename Category input
    if (ctx.session.adminAction && ctx.session.adminAction.startsWith('wait_edit_cat_name_')) {
      const catId = ctx.session.adminAction.replace('wait_edit_cat_name_', '');
      ctx.session.adminAction = undefined;
      const newName = text.trim();
      if (newName.length < 2) {
        await ctx.reply("❌ Nomi juda qisqa.");
        return;
      }
      db.updateCategory(catId, { name: newName });
      await ctx.reply(`✅ <b>Toifa nomi «${escapeHtml(newName)}» ga oʻzgartirildi!</b>`, { parse_mode: 'HTML' });
      const cat = db.getCategoryById(catId);
      const fieldsCount = cat?.fields?.length || 0;
      const kb = new InlineKeyboard()
        .text('✏️ Nomini tahrirlash', `admin_edit_cat_${catId}`).row()
        .text(`⚙️ Xususiyatlar (${fieldsCount})`, `admin_cat_fields_${catId}`).row()
        .text('⬅️ Barcha toifalar', 'admin_manage_categories');
      await ctx.reply(`🗂 <b>${escapeHtml(newName)}</b>`, { parse_mode: 'HTML', reply_markup: kb });
      return;
    }

    // Admin Add Field Label input
    if (ctx.session.adminAction && ctx.session.adminAction.startsWith('wait_new_field_label_')) {
      const catId = ctx.session.adminAction.replace('wait_new_field_label_', '');
      ctx.session.adminAction = undefined;
      const label = text.trim();
      if (label.length < 2) {
        await ctx.reply("❌ Maydon nomi juda qisqa.");
        return;
      }
      ctx.session.tempFieldLabel = label;

      const kb = new InlineKeyboard()
        .text('🔘 Tanlov roʻyxati (Select)', `admin_set_field_type_${catId}_select`).row()
        .text('✍️ Matn kiritish (Text)', `admin_set_field_type_${catId}_text`).row()
        .text('🔢 Raqam kiritish (Number)', `admin_set_field_type_${catId}_number`).row()
        .text('⬅️ Bekor qilish', `admin_cat_fields_${catId}`);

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
    if (ctx.session.adminAction && ctx.session.adminAction.startsWith('wait_new_field_options_')) {
      const catId = ctx.session.adminAction.replace('wait_new_field_options_', '');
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
        required: false
      });
      ctx.session.tempFieldLabel = undefined;

      await ctx.reply(`🎉 <b>«${escapeHtml(label)}» xususiyati ${options.length} ta variant bilan qoʻshildi!</b>`, { parse_mode: 'HTML' });

      const updatedCat = db.getCategoryById(catId);
      const fields = updatedCat?.fields || [];
      let catText = `⚙️ <b>«${escapeHtml(updatedCat?.name || '')}» — XUSUSIYATLARNI BOSHQARISH</b>\n\n`;
      const kb = new InlineKeyboard();
      fields.forEach((f) => {
        const typeIcon = f.type === 'select' ? '🔘' : f.type === 'number' ? '🔢' : '✍️';
        kb.text(`${typeIcon} ${f.label}`, `admin_view_field_${catId}_${f.id}`).row();
      });
      kb.text('➕ Yangi xususiyat qoʻshish', `admin_add_field_${catId}`).row();
      kb.text('⬅️ Toifaga qaytish', `admin_cat_view_${catId}`);
      await ctx.reply(catText, { parse_mode: 'HTML', reply_markup: kb });
      return;
    }

    // Admin Edit Field Label input
    if (ctx.session.adminAction && ctx.session.adminAction.startsWith('wait_edit_field_label_')) {
      const parts = ctx.session.adminAction.replace('wait_edit_field_label_', '').split('_');
      const catId = parts[0];
      const fieldId = parts.slice(1).join('_');
      ctx.session.adminAction = undefined;

      const newLabel = text.trim();
      if (newLabel.length < 2) {
        await ctx.reply("❌ Nomi juda qisqa.");
        return;
      }

      db.updateField(catId, fieldId, { label: newLabel });
      await ctx.reply(`✅ <b>Xususiyat nomi «${escapeHtml(newLabel)}» ga oʻzgartirildi!</b>`, { parse_mode: 'HTML' });

      const updatedCat = db.getCategoryById(catId);
      const updatedField = updatedCat?.fields?.find(f => f.id === fieldId);
      if (updatedCat && updatedField) {
        const typeStr = updatedField.type === 'select' ? '🔘 Tanlov roʻyxati' : updatedField.type === 'number' ? '🔢 Raqam' : '✍️ Matn';
        let fieldText = `⚙️ <b>XUSUSIYAT: ${escapeHtml(updatedField.label)}</b>\n\n`;
        fieldText += `• Toifa: <b>${escapeHtml(updatedCat.name)}</b>\n`;
        fieldText += `• Turi: <b>${typeStr}</b>\n`;
        fieldText += `• Majburiyligi: <b>${updatedField.required ? 'Majburiy 🔴' : 'Ixtiyoriy 🟢'}</b>\n\n`;
        const kb = new InlineKeyboard()
          .text('✏️ Nomini oʻzgartirish', `admin_edit_flabel_${catId}_${fieldId}`).row()
          .text(updatedField.required ? '🟢 Ixtiyoriy qilish' : '🔴 Majburiy qilish', `admin_toggle_freq_${catId}_${fieldId}`).row();
        if (updatedField.type === 'select') {
          kb.text('➕ Yangi variant qoʻshish', `admin_add_fopt_${catId}_${fieldId}`)
            .text('🗑 Variantni oʻchirish', `admin_del_fopt_menu_${catId}_${fieldId}`).row();
        }
        kb.text('🗑 Ushbu xususiyatni oʻchirish', `admin_del_field_ask_${catId}_${fieldId}`).row()
          .text('⬅️ Xususiyatlar roʻyxati', `admin_cat_fields_${catId}`);
        await ctx.reply(fieldText, { parse_mode: 'HTML', reply_markup: kb });
      }
      return;
    }

    // Admin Add Options to Existing Field input
    if (ctx.session.adminAction && ctx.session.adminAction.startsWith('wait_add_option_')) {
      const parts = ctx.session.adminAction.replace('wait_add_option_', '').split('_');
      const catId = parts[0];
      const fieldId = parts.slice(1).join('_');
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

        const updatedCat = db.getCategoryById(catId);
        const updatedField = updatedCat?.fields?.find(f => f.id === fieldId);
        if (updatedCat && updatedField) {
          let fieldText = `⚙️ <b>XUSUSIYAT: ${escapeHtml(updatedField.label)}</b>\n\n`;
          fieldText += `• Toifa: <b>${escapeHtml(updatedCat.name)}</b>\n`;
          fieldText += `• Mavjud variantlar (${updatedField.options?.length || 0} ta):\n`;
          updatedField.options?.forEach((opt, idx) => {
            fieldText += `  ${idx + 1}. <code>${escapeHtml(opt)}</code>\n`;
          });
          const kb = new InlineKeyboard()
            .text('✏️ Nomini oʻzgartirish', `admin_edit_flabel_${catId}_${fieldId}`).row()
            .text(updatedField.required ? '🟢 Ixtiyoriy qilish' : '🔴 Majburiy qilish', `admin_toggle_freq_${catId}_${fieldId}`).row()
            .text('➕ Yangi variant qoʻshish', `admin_add_fopt_${catId}_${fieldId}`)
            .text('🗑 Variantni oʻchirish', `admin_del_fopt_menu_${catId}_${fieldId}`).row()
            .text('🗑 Ushbu xususiyatni oʻchirish', `admin_del_field_ask_${catId}_${fieldId}`).row()
            .text('⬅️ Xususiyatlar roʻyxati', `admin_cat_fields_${catId}`);
          await ctx.reply(fieldText, { parse_mode: 'HTML', reply_markup: kb });
        }
      }
      return;
    }

    // Admin Delete Ad Handler by Link or ID
    if (ctx.session.adminAction === 'wait_ad_delete_link') {
      ctx.session.adminAction = undefined;
      const ad = db.findAdByLinkOrId(text);
      if (!ad) {
        const kb = new InlineKeyboard()
          .text('🔄 Qaytadan urinish', 'admin_delete_ad_prompt')
          .text('⬅️ Admin panel', 'admin_back');

        await ctx.reply(
          `❌ <b>Eʼlon topilmadi!</b>\n\n` +
          `Siz kiritgan havola yoki ID boʻyicha maʼlumotlar bazasidan hech qanday eʼlon topilmadi.\n` +
          `Iltimos, havolani toʻliq nusxalang (masalan: <code>http://localhost:5000/#ad-id</code>) yoki eʼlon ID raqamini kiriting.`,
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
        .text('❌ Bekor qilish', 'admin_back');

      await ctx.reply(cardText, { parse_mode: 'HTML', reply_markup: kb });
      return;
    }

    // Admin custom rejection reason handler
    if (ctx.session.adminAction && ctx.session.adminAction.startsWith('wait_custom_rej_')) {
      const parts = ctx.session.adminAction.replace('wait_custom_rej_', '').split('_');
      const adId = parts[0];
      const targetUserId = parseInt(parts[1], 10);
      ctx.session.adminAction = undefined;

      const reasonText = text;
      const ad = db.getAdById(adId);
      const adTitle = ad ? ad.title : 'Mahsulot';

      try {
        await ctx.api.sendMessage(
          targetUserId,
          `❌ <b>Kechirasiz, «${escapeHtml(adTitle)}» eʼloningiz uchun yuborilgan toʻlov cheki admin tomonidan bekor qilindi.</b>\n\n` +
          `📝 <b>Admin izohi:</b> <i>${escapeHtml(reasonText)}</i>\n\n` +
          `Iltimos, «📋 Eʼlonlarim» boʻlimiga kirib toʻgʻri toʻlov chekini qayta yuboring yoki @sotvatop admini bilan bogʻlaning.`,
          { parse_mode: 'HTML', reply_markup: getMainKeyboard(webAppUrl) }
        );
      } catch (e: any) {
        console.warn(`User ${targetUserId} could not be notified:`, e.message);
      }

      await ctx.reply(`✅ Foydalanuvchiga bekor qilish sababi yuborildi: <i>${escapeHtml(reasonText)}</i>`, { parse_mode: 'HTML' });
      return;
    }

    if (step === 'category_fields') {
      const category = db.getCategoryById(ctx.session.categoryId || '') || CATEGORIES.find(c => c.id === ctx.session.categoryId);
      if (!category) return;

      const fieldIndex = ctx.session.currentFieldIndex || 0;
      const field = category.fields[fieldIndex];

      if (field) {
        ctx.session.attributes[field.id] = text;
        ctx.session.currentFieldIndex = fieldIndex + 1;
        await askCategoryField(ctx, category, ctx.session.currentFieldIndex);
      }
      return;
    }

    if (step === 'enter_title') {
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
      const num = parseFloat(text.replace(/[\s,]/g, ''));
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

    if (step === 'enter_phone') {
      if (text.length < 7) {
        await ctx.reply("Iltimos, toʻgʻri telefon raqam kiriting (masalan: <code>+998901234567</code>):", { parse_mode: 'HTML' });
        return;
      }
      ctx.session.phone = text;
      await proceedToTelegramUsername(ctx);
      return;
    }

    if (step === 'enter_telegram') {
      const clean = text.replace('@', '').trim();
      if (!clean) {
        await ctx.reply("Iltimos, toʻgʻri Telegram nomini kiriting:");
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

    const photoKb = new InlineKeyboard().text("⏭ Rasmsiz davom etish (Standart banner bilan)", 'skip_photos');

    await ctx.reply(
      `📸 <b>Endi mahsulotingizning fotosuratlarini yuboring:</b>\n\n` +
      `• Rasmlar soni: <b>1 tadan 7 tagacha</b> yuborishingiz mumkin.\n` +
      `• Rasmlar avtomatik siqiladi va xotirani tejaydi.\n` +
      `• Agar hozir rasm boʻlmasa, quyidagi tugmani bosing (standart toifa banneri qoʻyiladi):`,
      { parse_mode: 'HTML', reply_markup: photoKb }
    );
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
        preview += `• ${k}: <b>${escapeHtml(String(v))}</b>\n`;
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

    const finalImages = (ctx.session.images && ctx.session.images.length > 0)
      ? ctx.session.images
      : [defaultBanner];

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
      telegramPhotoIds: ctx.session.telegramPhotoIds || [],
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

  // Publish Confirm with Monetization / Subscription Gate
  bot.callbackQuery('publish_confirm', async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;

    await ctx.answerCallbackQuery();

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

    // 2. Free or Channel Subscription Mode
    if (settings.monetizationMode === 'free' || settings.monetizationMode === 'channel_subscription') {
      await executePublishAd(ctx);
      return;
    }

    // 3. Paid Mode Check
    if (settings.monetizationMode === 'paid') {
      const pendingAd = savePendingAd(ctx);
      const cardNum = settings.cardNumber || settings.paymentDetails;
      const cardHolder = settings.cardHolderName ? `\n• Karta egasi: <b>${escapeHtml(settings.cardHolderName)}</b>` : '';

      await ctx.reply(
        `💰 <b>Eʼlon berish narxi: ${settings.adPrice.toLocaleString('uz-UZ')} soʻm</b>\n\n` +
        `• Karta raqami: <code>${escapeHtml(cardNum)}</code>` +
        `${cardHolder}\n\n` +
        `<i>Iltimos, toʻlovni amalga oshirib, chek skrinshotini yuborish uchun pastdagi tugmani bosing:</i>`,
        {
          parse_mode: 'HTML',
          reply_markup: new InlineKeyboard()
            .text("💳 Chek yuborish", `start_pay_${pendingAd.id}`).row()
            .text("❌ Bekor qilish", 'publish_cancel')
        }
      );
      return;
    }

    // 4. Smart Monetization Mode: 1-eʼlon MUTLAQO BEPUL, 2-eʼlondan boshlab DOʻST yoki TOʻLOV!
    if (settings.monetizationMode === 'smart_monetization') {
      const userAdsCount = db.getUserAdsCount(userId);

      // 1-chi eʼlon MUTLAQO BEPUL (Sovgʻa sifatida darhol kanal va saytga chiqadi):
      if (userAdsCount === 0) {
        await ctx.reply(
          `🎁 <b>TABRIKLAYMIZ! Sizning 1-eʼloningiz 100% BEPUL!</b>\n\n` +
          `«Sot va Top» loyihasining sovgʻasi sifatida birinchi eʼloningiz toʻlovsiz va hech qanday cheklovlarsiz kanal hamda saytga joylanmoqda... 🚀\n\n` +
          `<i>(Eslatma: Keyingi eʼlonlaringiz uchun doʻstlaringizni taklif qilishingiz yoki toʻlov qilishingiz kerak boʻladi).</i>`,
          { parse_mode: 'HTML' }
        );
        await executePublishAd(ctx);
        return;
      }

      // 2-eʼlon va undan keyingilari: DOʻSTLAR YETARLIMI?
      const availableRefs = db.getAvailableReferrals(userId);
      const refReward = settings.referralReward || 2000;
      const requiredRefs = Math.max(1, Math.ceil(settings.adPrice / refReward));

      if (availableRefs >= requiredRefs) {
        // User has enough referrals!
        const kb = new InlineKeyboard()
          .text(`🎁 Bepul chiqarish (${requiredRefs} ta doʻst sarflash)`, 'publish_with_refs').row()
          .text(`💳 Karta orqali toʻlash (${settings.adPrice.toLocaleString('uz-UZ')} soʻm)`, 'publish_show_card').row()
          .text('❌ Bekor qilish', 'publish_cancel');

        await ctx.reply(
          `🎉 <b>Sizda bepul eʼlon berish uchun yetarli doʻstlar bor!</b>\n\n` +
          `• Faol doʻstlaringiz: <b>${availableRefs} ta</b>\n` +
          `• Ushbu eʼlon uchun sarflanadi: <b>${requiredRefs} ta doʻst</b>\n\n` +
          `Quyidagi usullardan birini tanlang:`,
          { parse_mode: 'HTML', reply_markup: kb }
        );
        return;
      } else {
        // Not enough referrals yet: EʼLON KUTISH REJIMIGA TUSHADI!
        const pendingAd = savePendingAd(ctx);
        const needed = requiredRefs - availableRefs;
        const botInfo = await ctx.api.getMe();
        const refLink = `https://t.me/${botInfo.username}?start=ref_${userId}`;
        const shareText = encodeURIComponent(`Assalomu alaykum! Oʻzbekistondagi eng yaxshi savdo boti «Sot va Top» ga kiring:\n${refLink}`);

        const cardNum = settings.cardNumber || settings.paymentDetails;
        const cardHolder = settings.cardHolderName ? `\n• Karta egasi: <b>${escapeHtml(settings.cardHolderName)}</b>` : '';

        const kb = new InlineKeyboard()
          .url('👥 Doʻstlarni taklif qilish (Ulashish)', `https://t.me/share/url?url=${refLink}&text=${shareText}`).row()
          .text(`💳 Toʻlov qilish (${settings.adPrice.toLocaleString('uz-UZ')} soʻm)`, `start_pay_${pendingAd.id}`).row()
          .text('📋 Eʼlonlarim boʻlimi', 'my_ads_menu');

        await ctx.reply(
          `🔒 <b>Ushbu eʼloningiz pullik (Sizning ${userAdsCount + 1}-eʼloningiz)</b>\n\n` +
          `<i>Eʼloningiz «📋 Eʼlonlarim» -> «⏳ Kutilayotgan eʼlonlarim» boʻlimida <b>kutish rejimiga olindi</b>. Uni kanal va saytga chiqarish uchun 2 ta yoʻl mavjud:</i>\n\n` +
          `1️⃣ <b>Doʻstlarni taklif qilish (MUTLAQO BEPUL):</b>\n` +
          `Quyidagi havola orqali <b>${requiredRefs} ta doʻstingizni</b> botga taklif qiling va eʼloningizni bepulga joylashtiring!\n` +
          `• Taklif qilingan doʻstlar: <b>${availableRefs} / ${requiredRefs} ta</b>\n` +
          `• Yana kerak: <b>${needed} ta doʻst</b>\n` +
          `🔗 Taklif havolangiz:\n<code>${refLink}</code>\n\n` +
          `2️⃣ <b>Toʻlov orqali chiqarish:</b>\n` +
          `• Eʼlon narxi: <b>${settings.adPrice.toLocaleString('uz-UZ')} soʻm</b>\n` +
          `• Karta raqami: <code>${escapeHtml(cardNum)}</code>` +
          `${cardHolder}\n\n` +
          `<i>Doʻst taklif qilmasdan toʻlov qilib chiqarish uchun «💳 Toʻlov qilish» tugmasini bosing va chek rasmini yuboring:</i>`,
          { parse_mode: 'HTML', reply_markup: kb }
        );
        return;
      }
    }

    // Default fallback
    await executePublishAd(ctx);
  });

  // Spend referrals to publish ad for free
  bot.callbackQuery('publish_with_refs', async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;
    await ctx.answerCallbackQuery();

    const settings = db.getSettings();
    const availableRefs = db.getAvailableReferrals(userId);
    const refReward = settings.referralReward || 5000;
    const requiredRefs = Math.max(1, Math.ceil(settings.adPrice / refReward));

    if (availableRefs < requiredRefs) {
      await ctx.reply(`❌ Kechirasiz, doʻstlaringiz soni yetarli emas (${availableRefs}/${requiredRefs} ta).`);
      return;
    }

    db.useReferralsForAd(userId, requiredRefs);
    await ctx.reply(`🎉 <b>${requiredRefs} ta doʻst taklifi hisobidan eʼloningiz bepul chiqarilmoqda!</b>`, { parse_mode: 'HTML' });
    await executePublishAd(ctx);
  });

  // Re-check referrals and publish
  bot.callbackQuery('check_refs_and_publish', async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;
    await ctx.answerCallbackQuery();

    const settings = db.getSettings();
    const availableRefs = db.getAvailableReferrals(userId);
    const refReward = settings.referralReward || 5000;
    const requiredRefs = Math.max(1, Math.ceil(settings.adPrice / refReward));

    if (availableRefs >= requiredRefs) {
      db.useReferralsForAd(userId, requiredRefs);
      await ctx.reply(`🎉 <b>Tabriklaymiz! Sizda ${availableRefs} ta doʻst bor. ${requiredRefs} ta doʻst taklifi hisobidan eʼloningiz bepul chiqarilmoqda!</b>`, { parse_mode: 'HTML' });
      await executePublishAd(ctx);
    } else {
      const needed = requiredRefs - availableRefs;
      await ctx.reply(
        `⚠️ Hozircha sizda <b>${availableRefs} ta</b> doʻst bor. Eʼlonni bepul chiqarish uchun yana <b>${needed} ta</b> doʻstingiz botga kirishi kerak!`
      );
    }
  });

  // Show card details for payment & wait for receipt
  bot.callbackQuery('publish_show_card', async (ctx) => {
    const settings = db.getSettings();
    await ctx.answerCallbackQuery();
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
    const settings = db.getSettings();
    if (settings.monetizationMode === 'smart_monetization' || settings.monetizationMode === 'paid') {
      ctx.session.step = 'confirm_publish';
      await showAdPreview(ctx);
    } else {
      await executePublishAd(ctx);
    }
  });

  bot.callbackQuery('publish_final_execute', async (ctx) => {
    await ctx.answerCallbackQuery();
    await executePublishAd(ctx);
  });

  async function executePublishAd(ctx: MyContext) {
    try {
      const category = db.getCategoryById(ctx.session.categoryId || '') || CATEGORIES.find(c => c.id === ctx.session.categoryId);
      const defaultBanner = category?.defaultBanner || 'https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?w=1000&q=80';

      const finalImages = (ctx.session.images && ctx.session.images.length > 0)
        ? ctx.session.images
        : [defaultBanner];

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
        telegramPhotoIds: ctx.session.telegramPhotoIds || [],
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
        reply_markup: getMainKeyboard(webAppUrl)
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
      reply_markup: getMainKeyboard(webAppUrl)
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
