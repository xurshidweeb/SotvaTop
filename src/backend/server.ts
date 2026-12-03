import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import multer from 'multer';
import { db, DATA_DIR } from './db';
import { CATEGORIES } from '../shared/categories';
import { findAdLinkViolation, isProhibitedTelegramHandle, PROHIBITED_LINK_ERROR_UZ } from '../shared/linkFilter';
import { ChannelPublisher } from './channelPublisher';
import { initBot } from './bot';
import { optimizeAndSaveImage } from './imageOptimizer';
import { InputFile } from 'grammy';
import {
  buildRobotsTxt,
  buildSitemapXml,
  getRequestBaseUrl,
  renderAdSeoHtml,
  renderCategorySeoHtml,
  renderHomeSeoHtml,
  renderNotFoundSeoHtml
} from './seo';

dotenv.config();

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT || 5000;
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// Multer storage for image uploads
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    const safeName = `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
    cb(null, safeName);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB per file
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error("Faqat fotosuratlar (rasmlar) qabul qilinadi! Video yoki boshqa fayllar taqiqlanadi."));
    }
  }
});

app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '365d', immutable: true }));
app.use('/public', express.static(path.join(process.cwd(), 'public')));

// Channel publisher & Telegram Bot initialization
const channelPublisher = new ChannelPublisher(null, process.env.TELEGRAM_CHANNEL_ID || '-1004421191934');

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '9277321787:AAHnRHa1Vv-p3xVpL6BfVcn7QBYGvO_cyOs';
const WEBAPP_URL =
  process.env.WEBAPP_URL ||
  process.env.RENDER_EXTERNAL_URL ||
  'https://www.sotvatop.uz';

console.log(`[Server Config] DATA_DIR=${DATA_DIR} | WEBAPP_URL=${WEBAPP_URL}`);

let botInstance: any = null;

if (BOT_TOKEN && BOT_TOKEN !== 'YOUR_TELEGRAM_BOT_TOKEN_HERE') {
  try {
    botInstance = initBot(BOT_TOKEN, channelPublisher, WEBAPP_URL);
    channelPublisher.setBot(botInstance);
    botInstance.start({
      onStart: (botInfo: any) => {
        console.log(`🤖 Telegram Bot @${botInfo.username} muvaffaqiyatli ishga tushdi!`);
      }
    }).catch((err: any) => {
      console.error("[Bot Start Error]:", err.message || err);
      setTimeout(() => {
        botInstance?.start({
          onStart: (botInfo: any) => console.log(`🤖 Telegram Bot @${botInfo.username} qayta ishga tushdi!`)
        }).catch((e: any) => console.error("[Bot Retry Error]:", e.message));
      }, 3000);
    });
  } catch (err) {
    console.error("Telegram botni ishga tushirishda xatolik:", err);
  }
} else {
  console.log("ℹ️ TELEGRAM_BOT_TOKEN .env faylida o'rnatilmagan. Bot simulyatsiya rejimida ishlaydi.");
}

// REST API Endpoints

// 1. Get Categories
app.get('/api/categories', (_req, res) => {
  res.json({ success: true, data: db.getCategories() });
});

// 2. Get All Ads with filters
app.get('/api/ads', (req, res) => {
  try {
    const { category, search, region, minPrice, maxPrice, sort } = req.query;

    const ads = db.getAllAds({
      categoryId: category ? String(category) : undefined,
      search: search ? String(search) : undefined,
      region: region ? String(region) : undefined,
      minPrice: minPrice ? Number(minPrice) : undefined,
      maxPrice: maxPrice ? Number(maxPrice) : undefined,
      sort: sort as any
    });

    res.json({ success: true, count: ads.length, data: ads });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3. Get Single Ad by ID
app.get('/api/ads/:id', (req, res) => {
  try {
    const ad = db.getAdById(req.params.id);
    if (!ad) {
      return res.status(404).json({ success: false, error: "E'lon topilmadi" });
    }
    res.json({ success: true, data: ad });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 4. Create New Ad (Web & Mini App)
app.post('/api/ads', async (req, res) => {
  try {
    const input = req.body;

    // Photo validation: max 7 photos everywhere; min 1 required everywhere except 'jobs'
    const isJobs = input.categoryId === 'jobs';
    const rawImages = Array.isArray(input.images) ? input.images : [];
    if (!isJobs && rawImages.length < 1) {
      return res.status(400).json({
        success: false,
        error: "Ushbu boʻlimda kamida 1 ta rasm yuklash majburiy!"
      });
    }

    if (rawImages.length > 7) {
      return res.status(400).json({
        success: false,
        error: "7 tadan koʻp rasm yuklab boʻlmaydi!"
      });
    }

    let finalImages = rawImages;
    if (isJobs && finalImages.length === 0) {
      const jobsCat = db.getCategoryById('jobs') || CATEGORIES.find(c => c.id === 'jobs');
      finalImages = [jobsCat?.defaultBanner || 'https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?w=1000&q=80'];
    }

    if (!input.phone || !input.telegram) {
      return res.status(400).json({
        success: false,
        error: "Telefon raqami va Telegram profili kiritilishi majburiy!"
      });
    }

    if (findAdLinkViolation(input) || isProhibitedTelegramHandle(String(input.telegram || ''))) {
      return res.status(400).json({
        success: false,
        error: PROHIBITED_LINK_ERROR_UZ
      });
    }

    const createdAd = db.createAd({
      ...input,
      images: finalImages,
      source: input.source || 'web'
    });

    // Broadcast to Telegram Channel asynchronously
    channelPublisher.publishToChannel(createdAd, `${WEBAPP_URL}/ad/${createdAd.id}`)
      .then(postId => {
        if (postId) {
          db.updateChannelPostId(createdAd.id, postId);
        }
      })
      .catch(err => {
        console.error("Kanalga yuborishda xatolik:", err);
      });

    res.status(201).json({ success: true, data: createdAd });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 4.1 Update Ad (Web & API)
app.put('/api/ads/:id', async (req, res) => {
  try {
    if (Array.isArray(req.body?.images) && req.body.images.length > 7) {
      return res.status(400).json({ success: false, error: "7 tadan koʻp rasm yuklab boʻlmaydi!" });
    }
    if (findAdLinkViolation(req.body || {}) || isProhibitedTelegramHandle(String(req.body?.telegram || ''))) {
      return res.status(400).json({ success: false, error: PROHIBITED_LINK_ERROR_UZ });
    }
    const updated = db.updateAd(req.params.id, req.body);
    if (!updated) {
      return res.status(404).json({ success: false, error: "E'lon topilmadi" });
    }

    // Update in Telegram channel if it was posted there
    if (updated.channelPostId) {
      channelPublisher.updateChannelPost(updated, `${WEBAPP_URL}/ad/${updated.id}`)
        .catch(e => console.warn("[Server] updateChannelPost failed:", e.message));
    }

    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 4.2 Delete / Mark Ad as Sold (Web & API)
app.delete('/api/ads/:id', async (req, res) => {
  try {
    const ad = db.getAdById(req.params.id);
    if (!ad) {
      return res.status(404).json({ success: false, error: "E'lon topilmadi" });
    }

    db.deleteUserAd(req.params.id);

    // Update channel post to mark as sold
    if (ad.channelPostId) {
      channelPublisher.markChannelPostAsSold(ad)
        .catch(e => console.warn("[Server] markChannelPostAsSold failed:", e.message));
    }

    res.json({ success: true, message: "E'lon muvaffaqiyatli o'chirildi (sotildi)" });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 5. Upload multiple images with automatic compression & optimization
app.post('/api/upload', upload.array('images', 7), async (req, res) => {
  try {
    const files = req.files as Express.Multer.File[];
    if (!files || files.length === 0) {
      return res.status(400).json({ success: false, error: "Hech qanday rasm yuklanmadi" });
    }

    const host = req.get('host');
    const protocol = req.protocol;
    const storageChatId = process.env.TELEGRAM_STORAGE_CHAT_ID;
    const urls: string[] = [];

    for (const f of files) {
      try {
        const buffer = await fs.promises.readFile(f.path);
        if (botInstance && storageChatId) {
          try {
            const msg = await botInstance.api.sendPhoto(storageChatId, new InputFile(buffer, f.originalname || 'photo.jpg'));
            const best = msg?.photo?.[msg.photo.length - 1];
            if (best?.file_id) {
              await fs.promises.unlink(f.path).catch(() => {});
              urls.push(`/api/tg-photo/${best.file_id}`);
              continue;
            }
          } catch (tgErr) {
            console.warn('[Upload] Telegram storage failed, falling back to local disk:', tgErr);
          }
        }
        const opt = await optimizeAndSaveImage(buffer, 'web');
        await fs.promises.unlink(f.path).catch(() => {});
        urls.push(`${protocol}://${host}${opt.webUrl}`);
      } catch (e) {
        urls.push(`${protocol}://${host}/uploads/${f.filename}`);
      }
    }

    res.json({ success: true, count: urls.length, urls });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 5.1 Proxy Telegram-hosted photos securely (0 MB server disk!)
const tgFilePathCache = new Map<string, { filePath: string; expiresAt: number }>();

async function resolveTelegramFileUrl(fileId: string, forceRefresh = false): Promise<string | null> {
  if (!BOT_TOKEN || BOT_TOKEN === 'YOUR_TELEGRAM_BOT_TOKEN_HERE') return null;

  const now = Date.now();
  if (!forceRefresh) {
    const cached = tgFilePathCache.get(fileId);
    if (cached && cached.expiresAt > now) {
      return `https://api.telegram.org/file/bot${BOT_TOKEN}/${cached.filePath}`;
    }
  }

  let filePath: string | undefined;
  if (botInstance) {
    const fileInfo = await botInstance.api.getFile(fileId);
    filePath = fileInfo?.file_path;
  } else {
    const tgRes = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getFile?file_id=${encodeURIComponent(fileId)}`);
    const tgJson = await tgRes.json() as any;
    filePath = tgJson?.result?.file_path;
  }

  if (!filePath) return null;

  if (tgFilePathCache.size > 2000) {
    tgFilePathCache.clear();
  }
  tgFilePathCache.set(fileId, {
    filePath,
    expiresAt: now + 30 * 60 * 1000
  });

  return `https://api.telegram.org/file/bot${BOT_TOKEN}/${filePath}`;
}

app.get('/api/tg-photo/:fileId', async (req, res) => {
  try {
    const { fileId } = req.params;
    if (!fileId || !/^[a-zA-Z0-9_-]{10,200}$/.test(fileId)) {
      return res.status(400).send('Invalid fileId');
    }

    let fileUrl = await resolveTelegramFileUrl(fileId, false);
    if (!fileUrl) {
      return res.status(404).send('Photo not found');
    }

    let upstream = await fetch(fileUrl);
    if (!upstream.ok) {
      fileUrl = await resolveTelegramFileUrl(fileId, true);
      if (!fileUrl) return res.status(404).send('Photo not found');
      upstream = await fetch(fileUrl);
    }

    if (!upstream.ok) {
      return res.status(404).send('Photo unavailable');
    }

    const contentType = upstream.headers.get('content-type') || 'image/jpeg';
    const arrayBuffer = await upstream.arrayBuffer();
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return res.send(Buffer.from(arrayBuffer));
  } catch (err: any) {
    console.warn('[tg-photo proxy error]:', err?.message || err);
    return res.status(502).send('Failed to fetch photo');
  }
});

// 6. Statistics
app.get('/api/stats', (_req, res) => {
  const stats = db.getStats();
  res.json({ success: true, data: stats });
});

// 7. Search Engine Optimization (robots.txt & dynamic sitemap.xml)
app.get('/robots.txt', (req, res) => {
  const baseUrl = getRequestBaseUrl(req, WEBAPP_URL);
  res.type('text/plain; charset=utf-8').send(buildRobotsTxt(baseUrl));
});

app.get('/sitemap.xml', (req, res) => {
  const baseUrl = getRequestBaseUrl(req, WEBAPP_URL);
  const categories = db.getCategories();
  const ads = db.getAllAds({});
  res.type('application/xml; charset=utf-8').send(buildSitemapXml(baseUrl, categories, ads));
});

// Serve Frontend in Production or if built (with dynamic SEO meta + JSON-LD + semantic HTML)
const DIST_PATH = path.join(process.cwd(), 'dist');
if (fs.existsSync(DIST_PATH)) {
  const indexHtmlPath = path.join(DIST_PATH, 'index.html');
  const getBaseHtml = () => {
    try {
      return fs.readFileSync(indexHtmlPath, 'utf-8');
    } catch {
      return '<!DOCTYPE html><html lang="uz"><head></head><body><div id="root"></div></body></html>';
    }
  };

  app.use(express.static(DIST_PATH, { index: false }));

  app.get('/ad/:id', (req, res) => {
    const baseUrl = getRequestBaseUrl(req, WEBAPP_URL);
    const categories = db.getCategories();
    const ad = db.getAdById(req.params.id);
    if (!ad) {
      return res.status(404).type('text/html; charset=utf-8').send(renderNotFoundSeoHtml(getBaseHtml(), baseUrl));
    }
    const related = db.getAllAds({ categoryId: ad.categoryId }).filter(a => a.id !== ad.id).slice(0, 6);
    res.type('text/html; charset=utf-8').send(renderAdSeoHtml(getBaseHtml(), baseUrl, ad, categories, related));
  });

  app.get('/category/:categoryId', (req, res) => {
    const baseUrl = getRequestBaseUrl(req, WEBAPP_URL);
    const categories = db.getCategories();
    const category = db.getCategoryById(req.params.categoryId);
    if (!category) {
      const ads = db.getAllAds({});
      return res.status(404).type('text/html; charset=utf-8').send(renderHomeSeoHtml(getBaseHtml(), baseUrl, categories, ads));
    }
    const categoryAds = db.getAllAds({ categoryId: category.id });
    res.type('text/html; charset=utf-8').send(renderCategorySeoHtml(getBaseHtml(), baseUrl, category, categories, categoryAds));
  });

  app.use((req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ success: false, error: 'Endpoint topilmadi' });
    }
    const baseUrl = getRequestBaseUrl(req, WEBAPP_URL);
    const categories = db.getCategories();
    const ads = db.getAllAds({});
    res.type('text/html; charset=utf-8').send(renderHomeSeoHtml(getBaseHtml(), baseUrl, categories, ads));
  });
}

app.listen(PORT, () => {
  console.log(`🚀 «Sot va Top» API serveri http://localhost:${PORT} manzilida ishlamoqda`);
});
