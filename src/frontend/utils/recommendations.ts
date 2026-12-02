import { Ad } from '../../shared/types';

const STORAGE_KEY = 'sotvatop_reco_profile_v1';
const LAST_SLIDER_KEY = 'sotvatop_last_slider_v1';

interface UserInterestProfile {
  categoryScores: Record<string, number>;
  recentAdIds: string[];
  preferredRegion?: string;
}

// Generated once per page load so refreshing the page produces a fresh rotation,
// while in-page re-renders stay rock-solid and never jump around.
const PAGE_VISIT_SEED = Math.floor(Math.random() * 1_000_000_000) + Date.now() % 100000;

function readProfile(): UserInterestProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        categoryScores: parsed?.categoryScores || {},
        recentAdIds: Array.isArray(parsed?.recentAdIds) ? parsed.recentAdIds : [],
        preferredRegion: parsed?.preferredRegion
      };
    }
  } catch {
    // Ignore storage access errors in restricted webviews
  }
  return { categoryScores: {}, recentAdIds: [] };
}

function writeProfile(profile: UserInterestProfile) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage errors
  }
}

function readLastSliderIds(): Set<string> {
  try {
    const raw = localStorage.getItem(LAST_SLIDER_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr.slice(0, 5));
    }
  } catch {
    // Ignore
  }
  return new Set();
}

export function rememberShownSliderIds(ids: string[]) {
  try {
    localStorage.setItem(LAST_SLIDER_KEY, JSON.stringify(ids.slice(0, 8)));
  } catch {
    // Ignore
  }
}

export function recordCategoryInterest(categoryId: string, weight = 1) {
  if (!categoryId || categoryId === 'all') return;
  const profile = readProfile();
  // Gently decay older weights so current browsing habits dominate
  for (const key of Object.keys(profile.categoryScores)) {
    profile.categoryScores[key] = Number((profile.categoryScores[key] * 0.92).toFixed(2));
  }
  profile.categoryScores[categoryId] = (profile.categoryScores[categoryId] || 0) + weight;
  writeProfile(profile);
}

export function recordAdInteraction(ad: Ad) {
  if (!ad?.id) return;
  const profile = readProfile();
  for (const key of Object.keys(profile.categoryScores)) {
    profile.categoryScores[key] = Number((profile.categoryScores[key] * 0.94).toFixed(2));
  }
  profile.categoryScores[ad.categoryId] = (profile.categoryScores[ad.categoryId] || 0) + 2.5;
  profile.recentAdIds = [ad.id, ...profile.recentAdIds.filter(id => id !== ad.id)].slice(0, 20);
  if (ad.region) {
    profile.preferredRegion = ad.region;
  }
  writeProfile(profile);
}

function seededScore(id: string, seed: number): number {
  let h = seed ^ 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 0xffffffff;
}

const RELATED_CATEGORY_CLUSTERS: Record<string, string[]> = {
  beauty: ['women', 'men', 'other'],
  women: ['beauty', 'men', 'other'],
  men: ['women', 'beauty', 'phones'],
  phones: ['computers', 'electronics', 'other'],
  computers: ['phones', 'appliances', 'other'],
  appliances: ['furniture', 'computers', 'other'],
  furniture: ['appliances', 'realestate', 'other'],
  realestate: ['furniture', 'cars', 'jobs'],
  cars: ['realestate', 'other'],
  jobs: ['services', 'realestate', 'other']
};

/**
 * Selects & rotates home-page "Sizga yoqishi mumkin" carousel items on every refresh,
 * balancing user interest, freshness, views, and anti-repeat rotation.
 */
export function getHomeCarouselAds(ads: Ad[], limit = 10, seedOverride?: number): Ad[] {
  if (!ads || ads.length === 0) return [];
  const seed = seedOverride ?? PAGE_VISIT_SEED;
  const profile = readProfile();
  const lastShown = seedOverride !== undefined ? new Set<string>() : readLastSliderIds();
  const recentSet = new Set(profile.recentAdIds.slice(0, 5));

  const scored = ads.map(ad => {
    const affinity = (profile.categoryScores[ad.categoryId] || 0) * 1.4;
    const regionBonus = profile.preferredRegion && ad.region === profile.preferredRegion ? 0.6 : 0;
    const viewsBonus = Math.min((ad.views || 0) * 0.08, 1.5);
    const repeatPenalty = lastShown.has(ad.id) ? -4.5 : 0;
    const alreadyViewedPenalty = recentSet.has(ad.id) ? -1.5 : 0;
    const jitter = seededScore(ad.id, seed) * 5.0; // Strong per-refresh variation

    return {
      ad,
      score: affinity + regionBonus + viewsBonus + repeatPenalty + alreadyViewedPenalty + jitter
    };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, Math.min(limit, ads.length)).map(s => s.ad);
}

/**
 * Orders the home catalog feed smartly on default ('newest') browsing without breaking explicit sorting:
 * - Very fresh ads (last 2 hours) stay at the very top so sellers immediately see their new posts.
 * - Remaining ads softly rotate per visit and lean toward the user's interests so every refresh feels alive.
 */
export function getSmartHomeFeedAds(
  ads: Ad[],
  sortBy: string,
  hasSearchQuery: boolean,
  seedOverride?: number
): Ad[] {
  if (!ads || ads.length <= 1 || sortBy !== 'newest' || hasSearchQuery) {
    return ads;
  }

  const seed = seedOverride ?? PAGE_VISIT_SEED;
  const profile = readProfile();
  const recentSet = new Set(profile.recentAdIds.slice(0, 6));
  const twoHoursMs = 2 * 60 * 60 * 1000;
  const now = Date.now();

  const brandNew: Ad[] = [];
  const rest: Ad[] = [];

  for (const ad of ads) {
    const createdTs = ad.createdAt ? Date.parse(ad.createdAt) : 0;
    if (createdTs && now - createdTs <= twoHoursMs) {
      brandNew.push(ad);
    } else {
      rest.push(ad);
    }
  }

  const scoredRest = rest.map(ad => {
    const affinity = (profile.categoryScores[ad.categoryId] || 0) * 1.2;
    const regionBonus = profile.preferredRegion && ad.region === profile.preferredRegion ? 0.5 : 0;
    const viewedPenalty = recentSet.has(ad.id) ? -1.2 : 0;
    const jitter = seededScore(`feed:${ad.id}`, seed) * 3.8;
    return { ad, score: affinity + regionBonus + viewedPenalty + jitter };
  });

  scoredRest.sort((a, b) => b.score - a.score);
  return [...brandNew, ...scoredRest.map(s => s.ad)];
}

/**
 * Builds two complementary lists for ProductDetailPage:
 * 1) `carouselAds`: Same-category & similar attribute items for the top "Sizga yoqishi mumkin" carousel
 * 2) `gridAds`: Remaining personalized & related ads for the bottom masonry grid (no duplicates at the top)
 */
export function getProductPageRecommendations(
  currentAd: Ad,
  allAds: Ad[],
  carouselLimit = 10,
  gridLimit = 16,
  seedOverride?: number
): { carouselAds: Ad[]; gridAds: Ad[] } {
  const candidates = (allAds || []).filter(a => a.id !== currentAd.id);
  if (candidates.length === 0) return { carouselAds: [], gridAds: [] };

  const seed = seedOverride ?? PAGE_VISIT_SEED;
  const profile = readProfile();
  const currentTitleWords = new Set(
    currentAd.title
      .toLowerCase()
      .split(/[\s,./()-]+/)
      .filter(w => w.length >= 3)
  );
  const clusterCats = new Set(RELATED_CATEGORY_CLUSTERS[currentAd.categoryId] || []);

  const scored = candidates.map(candidate => {
    let score = 0;

    // 1. Strongest signal: exact same category (e.g. Women's cosmetics -> Women's cosmetics)
    if (candidate.categoryId === currentAd.categoryId) {
      score += 12;
    } else if (clusterCats.has(candidate.categoryId)) {
      score += 4.5;
    }

    // 2. Attribute similarity (same brand, clothingType, applianceType, etc.)
    if (currentAd.attributes && candidate.attributes) {
      for (const [k, v] of Object.entries(currentAd.attributes)) {
        const candVal = candidate.attributes[k];
        if (v && candVal && String(v).toLowerCase() === String(candVal).toLowerCase()) {
          score += 3;
        }
      }
    }

    // 3. Title keyword overlap
    const candWords = candidate.title.toLowerCase().split(/[\s,./()-]+/);
    for (const w of candWords) {
      if (w.length >= 3 && currentTitleWords.has(w)) {
        score += 2.2;
      }
    }

    // 4. Same region & similar price bracket bonus
    if (candidate.region === currentAd.region) {
      score += 1.5;
    }
    if (
      candidate.currency === currentAd.currency &&
      currentAd.price > 0 &&
      candidate.price > 0
    ) {
      const ratio = Math.max(candidate.price, currentAd.price) / Math.min(candidate.price, currentAd.price);
      if (ratio <= 2) score += 1.5;
    }

    // 5. Historical user affinity + subtle rotation jitter
    score += Math.min((profile.categoryScores[candidate.categoryId] || 0) * 0.6, 3);
    score += seededScore(`rec:${currentAd.id}:${candidate.id}`, seed) * 2.5;

    return { ad: candidate, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const carouselAds = scored.slice(0, Math.min(carouselLimit, scored.length)).map(s => s.ad);
  const carouselIds = new Set(carouselAds.map(a => a.id));

  // Bottom masonry grid shows additional ads (prioritizing unseen/other matching items first,
  // and if total catalog is small, still keeps rich content below without feeling empty)
  const remaining = scored.filter(s => !carouselIds.has(s.ad.id)).map(s => s.ad);
  const gridAds = remaining.length >= 4
    ? remaining.slice(0, gridLimit)
    : [...remaining, ...carouselAds.slice().reverse()].slice(0, Math.min(gridLimit, candidates.length));

  return { carouselAds, gridAds };
}
