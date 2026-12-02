import type { Request } from 'express';
import { Ad, Category } from '../shared/types';

function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function safeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

function truncateText(text: string, maxLen = 155): string {
  const normalized = String(text || '').replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLen) return normalized;
  return normalized.slice(0, maxLen - 1).trimEnd() + '…';
}

export function getRequestBaseUrl(req: Request, fallbackUrl: string): string {
  const cleanFallback = fallbackUrl.replace(/\/+$/, '');
  const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const host = req.get('x-forwarded-host')?.split(',')[0]?.trim() || req.get('host');
  if (host) {
    // Always keep canonical SEO / sitemap pointing to primary custom domain if accessed via railway subdomain
    if (host.endsWith('.up.railway.app') && cleanFallback && !cleanFallback.includes('.up.railway.app')) {
      return cleanFallback;
    }
    const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1');
    const proto = forwardedProto || (isLocal ? req.protocol : 'https');
    return `${proto}://${host}`.replace(/\/+$/, '');
  }
  return cleanFallback;
}

export function resolveAbsoluteImageUrl(img: string | undefined, baseUrl: string): string {
  const fallback = `${baseUrl}/logo.jpg`;
  if (!img || !img.trim()) return fallback;
  const trimmed = img.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) return `${baseUrl}${trimmed}`;
  return `${baseUrl}/${trimmed}`;
}

export function formatAdPrice(ad: Ad): string {
  const currencySign = ad.currency === 'USD' ? '$' : 'soʻm';
  return `${Number(ad.price).toLocaleString('uz-UZ')} ${currencySign}`;
}

export function buildRobotsTxt(baseUrl: string): string {
  const lines = [
    'User-agent: *',
    'Allow: /',
    '',
    'User-agent: Googlebot',
    'Allow: /',
    '',
    'User-agent: Yandex',
    'Allow: /',
    '',
    `Sitemap: ${baseUrl}/sitemap.xml`
  ];
  return lines.join('\n') + '\n';
}

export function buildSitemapXml(baseUrl: string, categories: Category[], ads: Ad[]): string {
  const nowIso = new Date().toISOString();
  const urls: Array<{ loc: string; lastmod: string; changefreq: string; priority: string }> = [
    { loc: `${baseUrl}/`, lastmod: nowIso, changefreq: 'hourly', priority: '1.0' }
  ];

  for (const cat of categories) {
    urls.push({
      loc: `${baseUrl}/category/${encodeURIComponent(cat.id)}`,
      lastmod: nowIso,
      changefreq: 'daily',
      priority: '0.8'
    });
  }

  for (const ad of ads) {
    if (ad.status !== 'active') continue;
    urls.push({
      loc: `${baseUrl}/ad/${encodeURIComponent(ad.id)}`,
      lastmod: ad.createdAt ? new Date(ad.createdAt).toISOString() : nowIso,
      changefreq: 'daily',
      priority: '0.9'
    });
  }

  const entries = urls
    .map(
      u =>
        `  <url>\n` +
        `    <loc>${escapeXml(u.loc)}</loc>\n` +
        `    <lastmod>${escapeXml(u.lastmod)}</lastmod>\n` +
        `    <changefreq>${u.changefreq}</changefreq>\n` +
        `    <priority>${u.priority}</priority>\n` +
        `  </url>`
    )
    .join('\n');

  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    `${entries}\n` +
    `</urlset>\n`
  );
}

interface SeoRenderOptions {
  title: string;
  description: string;
  keywords: string;
  canonicalUrl: string;
  ogType?: 'website' | 'product';
  imageUrl: string;
  robots?: string;
  extraMeta?: string[];
  jsonLd: unknown;
  semanticHtml: string;
}

function injectSeoIntoHtml(baseHtml: string, opts: SeoRenderOptions): string {
  const safeTitle = escapeHtml(opts.title);
  const safeDesc = escapeHtml(truncateText(opts.description, 160));
  const safeKeywords = escapeHtml(opts.keywords);
  const safeCanonical = escapeHtml(opts.canonicalUrl);
  const safeImage = escapeHtml(opts.imageUrl);
  const ogType = opts.ogType || 'website';
  const robots = opts.robots || 'index, follow, max-image-preview:large, max-snippet:-1';

  const headTags = [
    `<title>${safeTitle}</title>`,
    `<meta name="description" content="${safeDesc}" />`,
    `<meta name="keywords" content="${safeKeywords}" />`,
    `<meta name="robots" content="${escapeHtml(robots)}" />`,
    `<link rel="canonical" href="${safeCanonical}" />`,
    `<meta property="og:type" content="${ogType}" />`,
    `<meta property="og:site_name" content="Sot va Top" />`,
    `<meta property="og:locale" content="uz_UZ" />`,
    `<meta property="og:title" content="${safeTitle}" />`,
    `<meta property="og:description" content="${safeDesc}" />`,
    `<meta property="og:url" content="${safeCanonical}" />`,
    `<meta property="og:image" content="${safeImage}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${safeTitle}" />`,
    `<meta name="twitter:description" content="${safeDesc}" />`,
    `<meta name="twitter:image" content="${safeImage}" />`,
    ...(opts.extraMeta || []),
    `<script type="application/ld+json">${safeJsonLd(opts.jsonLd)}</script>`
  ].join('\n    ');

  let html = baseHtml
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta\s+(?:name|property)=["'](?:description|keywords|robots|og:[^"']+|twitter:[^"']+)["'][^>]*>\s*/gi, '')
    .replace(/<link\s+rel=["']canonical["'][^>]*>\s*/gi, '');

  html = html.replace(/<\/head>/i, () => `    ${headTags}\n  </head>`);
  html = html.replace(/<div id="root">\s*<\/div>/i, () => `<div id="root">${opts.semanticHtml}</div>`);
  return html;
}

function buildCategoriesNavHtml(baseUrl: string, categories: Category[]): string {
  return categories
    .map(c => `<a href="${escapeHtml(baseUrl)}/category/${encodeURIComponent(c.id)}">${escapeHtml(c.name)}</a>`)
    .join(' | ');
}

function buildAdsListHtml(baseUrl: string, ads: Ad[]): string {
  if (ads.length === 0) {
    return '<p>Hozircha faol eʼlonlar kutilmoqda. Telegram bot orqali bepul eʼlon joylashingiz mumkin.</p>';
  }
  return (
    '<ul>' +
    ads
      .slice(0, 30)
      .map(ad => {
        const price = formatAdPrice(ad);
        const imgUrl = resolveAbsoluteImageUrl(ad.images?.[0], baseUrl);
        return (
          `<li>` +
          `<article>` +
          `<h2><a href="${escapeHtml(baseUrl)}/ad/${encodeURIComponent(ad.id)}">${escapeHtml(ad.title)}</a></h2>` +
          `<img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(ad.title)}" loading="lazy" width="240" />` +
          `<p>Narxi: ${escapeHtml(price)} | Hudud: ${escapeHtml(ad.region)} | Boʻlim: ${escapeHtml(ad.categoryName)}</p>` +
          (ad.description ? `<p>${escapeHtml(truncateText(ad.description, 160))}</p>` : '') +
          `</article>` +
          `</li>`
        );
      })
      .join('') +
    '</ul>'
  );
}

export function renderHomeSeoHtml(baseHtml: string, baseUrl: string, categories: Category[], ads: Ad[]): string {
  const catNames = categories.map(c => c.name.replace(/[^\p{L}\p{N}\sʻʼ'-]/gu, '').trim()).filter(Boolean);
  const title = "Sot va Top — Oʻzbekistondagi eʼlonlar va onlayn savdo platformasi | Sotish va Sotib olish";
  const description = `Sot va Top — Oʻzbekiston boʻylab ${ads.length} dan ortiq eʼlonlar: ${catNames.slice(0, 6).join(', ')}. Mahsulotlarni tez soting va arzon narxlarda sotib oling.`;
  const keywords = [
    'Sot va Top',
    'sotvatop',
    'elonlar uzbekistan',
    'sotib olish',
    'sotish',
    'Toshkent elonlar',
    'telefonlar',
    'avtomobillar',
    'kvartira',
    'kiyim-kechak',
    'kosmetika',
    ...catNames
  ].join(', ');

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        name: 'Sot va Top',
        alternateName: 'SotvaTop',
        url: `${baseUrl}/`,
        potentialAction: {
          '@type': 'SearchAction',
          target: `${baseUrl}/?q={search_term_string}`,
          'query-input': 'required name=search_term_string'
        }
      },
      {
        '@type': 'Organization',
        name: 'Sot va Top',
        url: `${baseUrl}/`,
        logo: `${baseUrl}/logo.jpg`,
        sameAs: ['https://t.me/sotvatop', 'https://instagram.com/sotvatop']
      },
      {
        '@type': 'ItemList',
        name: 'Yangi eʼlonlar',
        itemListElement: ads.slice(0, 20).map((ad, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          url: `${baseUrl}/ad/${encodeURIComponent(ad.id)}`,
          name: `${ad.title} — ${formatAdPrice(ad)}`
        }))
      }
    ]
  };

  const semanticHtml =
    `<main style="max-width:960px;margin:0 auto;padding:24px;font-family:sans-serif">` +
    `<h1>Sot va Top — Oʻzbekiston eʼlonlar va onlayn savdo platformasi</h1>` +
    `<p>${escapeHtml(description)}</p>` +
    `<nav aria-label="Toifalar">${buildCategoriesNavHtml(baseUrl, categories)}</nav>` +
    `<section>${buildAdsListHtml(baseUrl, ads)}</section>` +
    `</main>`;

  return injectSeoIntoHtml(baseHtml, {
    title,
    description,
    keywords,
    canonicalUrl: `${baseUrl}/`,
    ogType: 'website',
    imageUrl: `${baseUrl}/logo.jpg`,
    jsonLd,
    semanticHtml
  });
}

export function renderCategorySeoHtml(
  baseHtml: string,
  baseUrl: string,
  category: Category,
  categories: Category[],
  categoryAds: Ad[]
): string {
  const cleanCatName = category.name.replace(/[^\p{L}\p{N}\sʻʼ'-]/gu, '').trim() || category.name;
  const canonicalUrl = `${baseUrl}/category/${encodeURIComponent(category.id)}`;
  const title = `${cleanCatName} — Sotib olish va sotish (${categoryAds.length} ta eʼlon) | Sot va Top`;
  const description = `${cleanCatName} boʻlimidagi barcha eʼlonlar: ${category.description}. Oʻzbekiston boʻylab sotib olish va bepul eʼlon berish — Sot va Top.`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: cleanCatName,
        description,
        url: canonicalUrl
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Bosh sahifa', item: `${baseUrl}/` },
          { '@type': 'ListItem', position: 2, name: cleanCatName, item: canonicalUrl }
        ]
      },
      {
        '@type': 'ItemList',
        itemListElement: categoryAds.slice(0, 20).map((ad, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          url: `${baseUrl}/ad/${encodeURIComponent(ad.id)}`,
          name: `${ad.title} — ${formatAdPrice(ad)}`
        }))
      }
    ]
  };

  const semanticHtml =
    `<main style="max-width:960px;margin:0 auto;padding:24px;font-family:sans-serif">` +
    `<nav><a href="${escapeHtml(baseUrl)}/">Bosh sahifa</a> &raquo; <span>${escapeHtml(cleanCatName)}</span></nav>` +
    `<h1>${escapeHtml(cleanCatName)} — Sot va Top</h1>` +
    `<p>${escapeHtml(category.description)}</p>` +
    `<nav aria-label="Boshqa toifalar">${buildCategoriesNavHtml(baseUrl, categories)}</nav>` +
    `<section>${buildAdsListHtml(baseUrl, categoryAds)}</section>` +
    `</main>`;

  return injectSeoIntoHtml(baseHtml, {
    title,
    description,
    keywords: `${cleanCatName}, ${cleanCatName} sotib olish, ${cleanCatName} narxlari, Sot va Top, Oʻzbekiston`,
    canonicalUrl,
    ogType: 'website',
    imageUrl: resolveAbsoluteImageUrl(categoryAds[0]?.images?.[0], baseUrl),
    jsonLd,
    semanticHtml
  });
}

export function renderAdSeoHtml(
  baseHtml: string,
  baseUrl: string,
  ad: Ad,
  categories: Category[],
  relatedAds: Ad[]
): string {
  const priceText = formatAdPrice(ad);
  const canonicalUrl = `${baseUrl}/ad/${encodeURIComponent(ad.id)}`;
  const primaryImg = resolveAbsoluteImageUrl(ad.images?.[0], baseUrl);
  const allImgs = (ad.images && ad.images.length > 0)
    ? ad.images.map(img => resolveAbsoluteImageUrl(img, baseUrl))
    : [primaryImg];

  const attrEntries = Object.entries(ad.attributes || {})
    .filter(([, val]) => val !== undefined && val !== null && String(val).trim() !== '');
  const attrSummary = attrEntries.map(([, v]) => String(v)).join(', ');

  const title = `${ad.title} — ${priceText} (${ad.region}) | Sot va Top`;
  const descriptionParts = [
    `${ad.title} sotiladi (${ad.region}).`,
    `Narxi: ${priceText}${ad.isNegotiable ? ' (kelishiladi)' : ''}.`,
    attrSummary ? `Xususiyatlari: ${attrSummary}.` : '',
    ad.description || ''
  ].filter(Boolean);
  const description = descriptionParts.join(' ');

  const catObj = categories.find(c => c.id === ad.categoryId);
  const cleanCatName = (catObj?.name || ad.categoryName).replace(/[^\p{L}\p{N}\sʻʼ'-]/gu, '').trim() || ad.categoryName;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Product',
        name: ad.title,
        description: truncateText(description, 500),
        image: allImgs,
        sku: ad.id,
        category: cleanCatName,
        offers: {
          '@type': 'Offer',
          url: canonicalUrl,
          priceCurrency: ad.currency,
          price: ad.price,
          availability: ad.status === 'sold' ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock',
          itemCondition: String(ad.attributes?.condition || '').toLowerCase().includes('yangi')
            ? 'https://schema.org/NewCondition'
            : 'https://schema.org/UsedCondition',
          areaServed: {
            '@type': 'Place',
            name: ad.region
          }
        }
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Bosh sahifa', item: `${baseUrl}/` },
          { '@type': 'ListItem', position: 2, name: cleanCatName, item: `${baseUrl}/category/${encodeURIComponent(ad.categoryId)}` },
          { '@type': 'ListItem', position: 3, name: ad.title, item: canonicalUrl }
        ]
      }
    ]
  };

  const attrsHtml = attrEntries.length > 0
    ? '<ul>' + attrEntries.map(([k, v]) => `<li><strong>${escapeHtml(k)}:</strong> ${escapeHtml(String(v))}</li>`).join('') + '</ul>'
    : '';

  const relatedHtml = relatedAds.length > 0
    ? `<section><h2>Oʻxshash eʼlonlar</h2>${buildAdsListHtml(baseUrl, relatedAds.slice(0, 6))}</section>`
    : '';

  const semanticHtml =
    `<main style="max-width:960px;margin:0 auto;padding:24px;font-family:sans-serif">` +
    `<nav><a href="${escapeHtml(baseUrl)}/">Bosh sahifa</a> &raquo; <a href="${escapeHtml(baseUrl)}/category/${encodeURIComponent(ad.categoryId)}">${escapeHtml(cleanCatName)}</a> &raquo; <span>${escapeHtml(ad.title)}</span></nav>` +
    `<article>` +
    `<h1>${escapeHtml(ad.title)}</h1>` +
    `<p><strong>Narxi:</strong> ${escapeHtml(priceText)}${ad.isNegotiable ? ' (Kelishiladi)' : ''}</p>` +
    `<p><strong>Hudud:</strong> ${escapeHtml(ad.region)}</p>` +
    `<img src="${escapeHtml(primaryImg)}" alt="${escapeHtml(ad.title)}" width="480" />` +
    attrsHtml +
    (ad.description ? `<p>${escapeHtml(ad.description)}</p>` : '') +
    `</article>` +
    relatedHtml +
    `</main>`;

  return injectSeoIntoHtml(baseHtml, {
    title,
    description,
    keywords: `${ad.title}, ${cleanCatName}, ${ad.region}, sotib olish, narxi, ${attrSummary}, Sot va Top`,
    canonicalUrl,
    ogType: 'product',
    imageUrl: primaryImg,
    extraMeta: [
      `<meta property="product:price:amount" content="${escapeHtml(String(ad.price))}" />`,
      `<meta property="product:price:currency" content="${escapeHtml(ad.currency)}" />`
    ],
    jsonLd,
    semanticHtml
  });
}

export function renderNotFoundSeoHtml(baseHtml: string, baseUrl: string): string {
  return injectSeoIntoHtml(baseHtml, {
    title: 'Eʼlon topilmadi | Sot va Top',
    description: 'Ushbu eʼlon oʻchirilgan yoki muddati tugagan. Boshqa eʼlonlarni Sot va Top platformasida koʻrishingiz mumkin.',
    keywords: 'Sot va Top, eʼlonlar',
    canonicalUrl: `${baseUrl}/`,
    ogType: 'website',
    imageUrl: `${baseUrl}/logo.jpg`,
    robots: 'noindex, follow',
    jsonLd: { '@context': 'https://schema.org', '@type': 'WebPage', name: 'Eʼlon topilmadi' },
    semanticHtml: `<main style="max-width:720px;margin:40px auto;padding:24px;font-family:sans-serif"><h1>Eʼlon topilmadi</h1><p><a href="${escapeHtml(baseUrl)}/">Barcha eʼlonlarga qaytish</a></p></main>`
  });
}
