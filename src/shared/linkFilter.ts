export interface TelegramEntityLike {
  type?: string;
  url?: string;
}

const SCHEME_OR_WWW_RE = /(?:https?|tg|ftp)\s*:\s*\/\/\S*|\bwww\.[^\s]+/gi;
const TG_SHORT_LINK_RE = /(^|[^a-z0-9_])(?:t\s*\.\s*me|telegram\s*\.\s*me|telegram\s*\.\s*dog|telegra\s*\.\s*ph)(?:\/[^\s]*|\b)/gi;
const MENTION_RE = /(^|[^a-zA-Z0-9_])@[a-zA-Z0-9_]{3,}/g;
const DOMAIN_RE =
  /(^|[^a-z0-9_])[a-z0-9][a-z0-9-]{0,62}\.(?:uz|com|ru|me|org|net|info|biz|xyz|app|site|online|shop|store|link|club|io|ly|gg|cc|tv|kz|tj|kg|ua|by|az|ge|tr|ai|dev|pro|su|name|mobi|top|vip|click|live|news|press|cloud|space|website|tech|fun|icu|pw|ws|bz|vc|fm|to|la|im|so|ms|co|uk|de|fr|nl|be|es|it|pl|ro|cz|se|no|fi|dk|ch|at|gr|hu|pt|il|ae|sa|ir|pk|bd|vn|th|id|my|ph|sg|hk|tw|jp|kr|cn|au|nz|ca|br|mx|ar|cl)(?:\/[^\s]*|\b)/gi;

export const PROHIBITED_LINK_ERROR_UZ =
  'Eʼlon matnida havola (link), sayt manzili yoki @kanal/@bot reklama qilish taqiqlangan!';

function resetRegexes() {
  SCHEME_OR_WWW_RE.lastIndex = 0;
  TG_SHORT_LINK_RE.lastIndex = 0;
  MENTION_RE.lastIndex = 0;
  DOMAIN_RE.lastIndex = 0;
}

/**
 * Returns true if text (or Telegram message entities) contains URLs, domains,
 * Telegram short links (t.me/...), or @username/@channel mentions.
 */
export function containsProhibitedLinks(text: string, entities?: TelegramEntityLike[]): boolean {
  if (entities && entities.length > 0) {
    for (const ent of entities) {
      if (ent.type === 'url' || ent.type === 'text_link' || ent.type === 'mention') {
        return true;
      }
    }
  }

  if (!text || !text.trim()) return false;
  resetRegexes();
  return (
    SCHEME_OR_WWW_RE.test(text) ||
    TG_SHORT_LINK_RE.test(text) ||
    MENTION_RE.test(text) ||
    DOMAIN_RE.test(text)
  );
}

/**
 * Defense-in-depth sanitizer used before publishing ad text to the Telegram channel.
 */
export function stripProhibitedLinks(text: string): string {
  if (!text) return '';
  resetRegexes();
  return text
    .replace(SCHEME_OR_WWW_RE, ' ')
    .replace(TG_SHORT_LINK_RE, '$1')
    .replace(MENTION_RE, '$1')
    .replace(DOMAIN_RE, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Validates all user-editable ad fields (title, description, attributes).
 * Returns the first offending field name or null when clean.
 */
export function findAdLinkViolation(input: {
  title?: string;
  description?: string;
  attributes?: Record<string, unknown>;
}): string | null {
  if (input.title && containsProhibitedLinks(String(input.title))) {
    return 'title';
  }
  if (input.description && containsProhibitedLinks(String(input.description))) {
    return 'description';
  }
  if (input.attributes && typeof input.attributes === 'object') {
    for (const [k, v] of Object.entries(input.attributes)) {
      if (v !== undefined && v !== null && containsProhibitedLinks(String(v))) {
        return `attributes.${k}`;
      }
    }
  }
  return null;
}

/**
 * Validates seller's Telegram contact handle so channel/invite URLs cannot be pasted there.
 */
export function isProhibitedTelegramHandle(value: string): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (/[/?#]/.test(trimmed)) return true;
  if (/(?:https?:|t\.me|telegram\.me|telegram\.dog|www\.)/i.test(trimmed)) return true;
  return false;
}
