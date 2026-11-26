/* Vercel Serverless Function: Generate SRS Learning Decks using Free Chinese & Frontier AI Models via OpenRouter */

const OPENROUTER_BASE = 'https://openrouter.ai/api/v1';

const CHINESE_PREFIXES = [
  'inclusionai/',
  'baidu/',
  'qwen/',
  'deepseek/',
  'z-ai/',
  'thudm/',
  'moonshotai/',
  'minimax/',
  'stepfun/',
  'baichuan/',
  '01-ai/',
  'internlm/'
];

let cachedModels = null;
let cachedAt = 0;
const CACHE_TTL_MS = 10 * 60 * 1000;

function supportsTextOutput(model) {
  const out = model?.architecture?.output_modalities;
  if (Array.isArray(out) && out.length) {
    return out.includes('text');
  }
  const id = String(model?.id || '').toLowerCase();
  // Exclude audio/image-only generators like Lyria, Flux, Whisper, etc.
  if (id.includes('lyria') || id.includes('flux') || id.includes('whisper') || id.includes('tts')) {
    return false;
  }
  return true;
}

async function fetchFreeModels() {
  if (cachedModels && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cachedModels;
  }
  try {
    const res = await fetch(`${OPENROUTER_BASE}/models`, {
      headers: { Accept: 'application/json' }
    });
    if (!res.ok) return cachedModels || [];
    const json = await res.json();
    const list = Array.isArray(json.data) ? json.data : [];
    const free = list.filter((m) => {
      const id = String(m.id || '');
      if (!supportsTextOutput(m)) return false;
      const promptPrice = Number(m.pricing?.prompt ?? 1);
      const compPrice = Number(m.pricing?.completion ?? 1);
      return id.endsWith(':free') || (promptPrice === 0 && compPrice === 0);
    });
    cachedModels = free;
    cachedAt = Date.now();
    return free;
  } catch {
    return cachedModels || [];
  }
}

function supportsVision(model) {
  const mods = model?.architecture?.input_modalities;
  if (Array.isArray(mods) && mods.includes('image')) return true;
  const id = String(model?.id || '').toLowerCase();
  return id.includes('vl') || id.includes('vision') || id.includes('omni');
}

function isChineseModel(modelId) {
  const lower = String(modelId || '').toLowerCase();
  return CHINESE_PREFIXES.some((p) => lower.startsWith(p));
}

function scoreModel(model, preferredFamily, needVision) {
  const id = String(model.id || '').toLowerCase();
  let score = 0;

  if (isChineseModel(id)) score += 1000;
  if (needVision && supportsVision(model)) score += 600;

  if (preferredFamily && preferredFamily !== 'auto') {
    if (preferredFamily === 'qwen' && id.startsWith('qwen/')) score += 450;
    if (preferredFamily === 'deepseek' && id.startsWith('deepseek/')) score += 450;
    if (preferredFamily === 'glm' && (id.startsWith('z-ai/') || id.startsWith('thudm/'))) score += 450;
    if (preferredFamily === 'chinese' && isChineseModel(id)) score += 450;
  } else {
    // Default priority: top Chinese free models first, then strong open frontier fallbacks
    if (id.startsWith('qwen/')) score += 300;
    else if (id.startsWith('deepseek/')) score += 290;
    else if (id.startsWith('inclusionai/')) score += 280; // Ant Group Ling (Chinese)
    else if (id.startsWith('baidu/')) score += 270; // Baidu ERNIE (Chinese)
    else if (id.startsWith('z-ai/') || id.startsWith('thudm/')) score += 260;
    else if (id.startsWith('moonshotai/')) score += 250;
    else if (id.startsWith('google/gemma')) score += 180;
    else if (id.startsWith('nvidia/nemotron')) score += 170;
  }

  // Prefer instruction / flash / flagship models; slightly deprioritize tiny or coder-only models
  if (id.includes('1.7b') || id.includes('1b') || id.includes('3b')) score -= 120;
  if (id.includes('coder')) score -= 60;
  if (id.includes('ultra') || id.includes('31b') || id.includes('flash') || id.includes('v3')) score += 50;

  const ctx = Number(model.context_length || 0);
  score += Math.min(40, Math.floor(ctx / 16000));
  return score;
}

async function pickCandidateModels(preferredFamily, needVision) {
  const free = await fetchFreeModels();
  let pool = free.filter((m) => m.id && m.id !== 'openrouter/free');

  if (needVision) {
    const visionPool = pool.filter((m) => supportsVision(m));
    if (visionPool.length) pool = visionPool;
  }

  pool.sort((a, b) => scoreModel(b, preferredFamily, needVision) - scoreModel(a, preferredFamily, needVision));

  const picks = pool.slice(0, 5).map((m) => m.id);
  picks.push('openrouter/free');
  return [...new Set(picks)];
}

function buildSystemPrompt({ language, enabledModes }) {
  const langHint =
    language && language !== 'auto'
      ? `The target study language is "${language}".`
      : 'Auto-detect the best BCP-47 language code (e.g. "zh-CN", "es-ES", "fr-FR", "de-DE", "ja-JP", "ko-KR", "en-US") from the user prompt and uploaded content.';

  return `You are an expert flashcard & spaced-repetition (SRS) curriculum designer for the "SRS Learning" app.
Your job is to create a high-quality, accurate study deck from the user's request and any uploaded files (text, PDFs, slides, docs, or photos/screenshots of notes/textbooks).

${langHint}

CRITICAL OUTPUT RULES:
1. Return ONLY a single valid JSON object (no markdown fences, no commentary before or after).
2. Follow this exact JSON schema:
{
  "title": "Short descriptive deck title",
  "subtitle": "Brief 1-line description of what this deck covers",
  "language": "BCP-47 code such as zh-CN, es-ES, fr-FR, de-DE, ja-JP, ko-KR, en-US",
  "frontLabel": "Short label for front (e.g. Pinyin, Spanish, Term, Question)",
  "backLabel": "Short label for back (e.g. Hanzi, English, Definition, Answer)",
  "accentSet": "One of: pinyin, spanish, french, german, portuguese, european, none",
  "enabledModes": {
    "flashcard": ${enabledModes?.flashcard !== false},
    "spelling": ${enabledModes?.spelling !== false},
    "speaking": ${enabledModes?.speaking !== false},
    "reverse": ${enabledModes?.reverse !== false}
  },
  "sections": [
    { "id": "section-slug", "label": "Section Display Name" }
  ],
  "cards": [
    {
      "id": "card-1",
      "front": "Prompt side",
      "back": "Answer side",
      "meaning": "English translation, context, or helpful note (empty string if not needed)",
      "speechText": "Exact text to pronounce out loud in the target language",
      "section": "section-slug"
    }
  ]
}

LANGUAGE-SPECIFIC QUALITY RULES:
- For Chinese (zh-CN):
  - "frontLabel": "Pinyin", "backLabel": "Hanzi", "accentSet": "pinyin".
  - "front" MUST be accurate tone-marked pinyin (e.g. "jiātíng", "nǚ'ér", "xuéxí").
  - "back" MUST be simplified Chinese Hanzi (e.g. "家庭", "女儿", "学习").
  - "meaning" MUST be clear English meaning.
  - "speechText" MUST be the Hanzi.
- For other languages (Spanish, French, German, Japanese, etc.):
  - Include accurate accent marks / scripts and set "speechText" to the target language word/phrase.
- Keep each card concise so large decks (like 50–100 cards) fit cleanly in one valid JSON response without truncation.
- Group cards into 2–5 clean sections when there are 10+ cards, or 1 section if small.`;
}

function extractJsonObject(rawText) {
  let cleaned = String(rawText || '').trim();
  cleaned = cleaned.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) cleaned = fenceMatch[1].trim();

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('AI response did not contain valid JSON.');
  }
  const slice = cleaned.slice(firstBrace, lastBrace + 1);
  return JSON.parse(slice);
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    return res.status(200).json({
      ok: true,
      serverKeyConfigured: Boolean(process.env.OPENROUTER_API_KEY)
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
  const apiKey = (process.env.OPENROUTER_API_KEY || body.clientApiKey || '').trim();

  if (!apiKey) {
    return res.status(400).json({
      error:
        'No OpenRouter API key configured. Add OPENROUTER_API_KEY in Vercel Environment Variables (free at openrouter.ai/keys) or paste a personal key below.'
    });
  }

  const prompt = String(body.prompt || '').trim();
  const extractedText = String(body.extractedText || '').trim().slice(0, 40000);
  const images = Array.isArray(body.images) ? body.images.slice(0, 6) : [];
  const language = String(body.language || 'auto');
  const enabledModes = body.enabledModes || {
    flashcard: true,
    spelling: true,
    speaking: true,
    reverse: true
  };
  const preferredFamily = String(body.preferredFamily || 'auto');

  if (!prompt && !extractedText && !images.length) {
    return res.status(400).json({
      error: 'Please enter a topic/instructions or upload at least one file.'
    });
  }

  const userParts = [];
  let textPayload = '';
  if (prompt) textPayload += `USER REQUEST:\n${prompt}\n\n`;
  if (extractedText) textPayload += `UPLOADED FILE CONTENT:\n${extractedText}\n\n`;
  if (!prompt && (extractedText || images.length)) {
    textPayload += 'Extract the key study terms/concepts from the uploaded material and turn them into a clean SRS deck.\n';
  }
  userParts.push({ type: 'text', text: textPayload.trim() });

  for (const img of images) {
    if (img && typeof img.dataUrl === 'string' && img.dataUrl.startsWith('data:image/')) {
      userParts.push({
        type: 'image_url',
        image_url: { url: img.dataUrl }
      });
    }
  }

  const candidates = await pickCandidateModels(preferredFamily, images.length > 0);
  const systemPrompt = buildSystemPrompt({ language, enabledModes });

  let lastError = 'All free AI models were temporarily busy. Please try again in a moment.';

  for (const modelId of candidates) {
    try {
      const response = await fetch(`${OPENROUTER_BASE}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': req.headers?.origin || 'https://srs-learning-app.vercel.app',
          'X-Title': 'SRS Learning'
        },
        body: JSON.stringify({
          model: modelId,
          temperature: 0.3,
          max_tokens: 10000,
          reasoning: { effort: 'low' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: images.length > 0 ? userParts : textPayload.trim() }
          ]
        })
      });

      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        lastError = json?.error?.message || `Provider error (${response.status})`;
        if (response.status === 401 || response.status === 403) {
          return res.status(response.status).json({ error: lastError });
        }
        continue;
      }

      const msg = json?.choices?.[0]?.message;
      const content = typeof msg?.content === 'string' ? msg.content.trim() : '';
      if (!content) {
        lastError = `${modelId} returned an empty response.`;
        continue;
      }

      const deck = extractJsonObject(content);
      if (!deck || !Array.isArray(deck.cards) || !deck.cards.length) {
        lastError = `${modelId} returned JSON without cards.`;
        continue;
      }

      return res.status(200).json({
        deck,
        modelUsed: json.model || modelId
      });
    } catch (err) {
      lastError = err?.message || 'Failed to parse AI deck output.';
    }
  }

  return res.status(502).json({ error: lastError });
}
