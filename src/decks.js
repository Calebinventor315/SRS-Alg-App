/* Universal Deck Schema */

export const BUILTIN_DECKS = {};

export function inferAccentSet(language) {
  const lang = String(language || '').toLowerCase();
  if (lang.startsWith('zh')) return 'pinyin';
  if (lang.startsWith('es')) return 'spanish';
  if (lang.startsWith('fr')) return 'french';
  if (lang.startsWith('de')) return 'german';
  if (lang.startsWith('pt') || lang.startsWith('it')) return 'portuguese';
  return 'european';
}

export function slugify(text) {
  return (
    String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'deck'
  );
}

/**
 * Normalize a raw deck definition (from Deck Builder or .zip/.json import)
 * into the canonical internal format.
 */
export function normalizeDeck(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Deck JSON must be an object.');
  }

  const title = String(raw.title || raw.name || 'Untitled Deck').trim();
  const id = String(raw.id || `${slugify(title)}-${Date.now().toString(36)}`).trim();
  const language = String(raw.language || 'en-US').trim();
  const accentSet = raw.accentSet || inferAccentSet(language);
  const frontLabel = String(raw.frontLabel || (language.toLowerCase().startsWith('zh') ? 'Pinyin' : 'Front')).trim();
  const backLabel = String(raw.backLabel || (language.toLowerCase().startsWith('zh') ? 'Hanzi' : 'Back')).trim();

  const rawModes = raw.enabledModes || raw.modes || {};
  const enabledModes = {
    flashcard: rawModes.flashcard !== false,
    spelling: rawModes.spelling !== false,
    speaking: rawModes.speaking !== false,
    reverse: rawModes.reverse !== false
  };
  // Ensure at least one primary study mode is enabled
  if (!enabledModes.flashcard && !enabledModes.spelling && !enabledModes.speaking) {
    enabledModes.flashcard = true;
  }

  const rawCards = Array.isArray(raw.cards) ? raw.cards : [];
  if (!rawCards.length) {
    throw new Error('Deck must contain at least one card.');
  }

  const discoveredSections = new Map();
  if (Array.isArray(raw.sections)) {
    raw.sections.forEach((sec) => {
      if (typeof sec === 'string') {
        const sid = slugify(sec);
        if (sid !== 'all') discoveredSections.set(sid, sec.trim());
      } else if (sec && typeof sec === 'object' && sec.id && sec.id !== 'all') {
        discoveredSections.set(String(sec.id), String(sec.label || sec.name || sec.id));
      }
    });
  }

  const cards = rawCards
    .map((c, idx) => {
      const front = String(c.front ?? c.pinyin ?? c.prompt ?? c.term ?? '').trim();
      const back = String(c.back ?? c.hanzi ?? c.answer ?? c.definition ?? '').trim();
      const meaning = String(c.meaning ?? c.english ?? c.notes ?? c.hint ?? '').trim();
      if (!front && !back) return null;

      let secList = [];
      if (Array.isArray(c.sections) && c.sections.length) {
        secList = c.sections.map((s) => {
          const sid = slugify(s);
          if (sid !== 'all' && !discoveredSections.has(sid)) {
            discoveredSections.set(sid, String(s).trim());
          }
          return sid;
        });
      } else if (c.section) {
        const rawSec = String(c.section).trim();
        const sid = discoveredSections.has(rawSec) ? rawSec : slugify(rawSec);
        if (sid !== 'all' && !discoveredSections.has(sid)) {
          discoveredSections.set(sid, rawSec);
        }
        secList = [sid];
      }

      const speechText = String(
        c.speechText ??
          c.speech ??
          (language.toLowerCase().startsWith('zh') ? back || front : front || back)
      ).trim();

      return {
        id: String(c.id || `card-${idx + 1}`),
        front: front || back,
        back: back || front,
        meaning,
        speechText,
        section: secList[0] || 'all',
        sections: secList.length ? secList : ['all'],
        audio: c.audio ? String(c.audio).trim() : null
      };
    })
    .filter(Boolean);

  if (!cards.length) {
    throw new Error('No valid cards found in deck.');
  }

  const sections = [{ id: 'all', label: 'All Cards' }];
  discoveredSections.forEach((label, secId) => {
    sections.push({ id: secId, label });
  });

  return {
    id,
    title,
    subtitle: String(raw.subtitle || raw.description || '').trim(),
    language,
    frontLabel,
    backLabel,
    accentSet,
    builtIn: Boolean(raw.builtIn),
    enabledModes,
    sections,
    cards
  };
}

export function getSectionCards(deck, sectionId) {
  if (!deck || !Array.isArray(deck.cards)) return [];
  if (!sectionId || sectionId === 'all') return deck.cards;
  return deck.cards.filter((card) => {
    if (Array.isArray(card.sections) && card.sections.includes(sectionId)) return true;
    return card.section === sectionId;
  });
}

export function getAllDecks(userData) {
  const result = {};
  const deletedBuiltIns = new Set(
    Array.isArray(userData?.deletedBuiltInDecks) ? userData.deletedBuiltInDecks : []
  );
  Object.keys(BUILTIN_DECKS).forEach((id) => {
    if (!deletedBuiltIns.has(id)) {
      result[id] = BUILTIN_DECKS[id];
    }
  });
  if (userData && userData.customDecks) {
    Object.keys(userData.customDecks).forEach((id) => {
      try {
        result[id] = normalizeDeck({ ...userData.customDecks[id], id, builtIn: false });
      } catch {
        // Skip invalid custom deck
      }
    });
  }
  return result;
}
