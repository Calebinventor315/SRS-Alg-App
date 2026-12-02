/* SRS Learning — Home Widgets, Multi-Step Create Deck Wizard, Full-Page Card Editor, Study Edit Mode & Timeline Preview */
import {
  getAllDecks,
  getSectionCards,
  inferAccentSet,
  normalizeDeck,
  slugify
} from './decks.js';
import { WORKING_SET_SIZE, createDeckCards, step } from './srs.js';
import { checkSpellingAnswer } from './pinyin.js';
import { ACCENT_PALETTES, insertCharAtCursor } from './accents.js';
import { exportDeckZip, importDeckFile } from './deckPackage.js';
import { deleteDeckAudio } from './audioStore.js';
import {
  isMediaRecorderSupported,
  isSpeechRecognitionSupported,
  playAudioUrl,
  playReferenceAudio,
  startSpeakingSession,
  stopPlayback,
  verifySpokenAnswer
} from './speech.js';
import {
  buildFreshData,
  ensureChineseDeckInLocalStorage,
  ensureTrack,
  loadChineseDeckFromLocalStorage,
  loadLocal,
  saveLocal,
  trackKey
} from './storage.js';

// App state
let currentView = 'home'; // 'home' | 'editor' | 'study'
let userData = buildFreshData();

// Study transient state
let flipped = false;
let lastMovedUuid = null;
let spellingResult = null; // null | { isCorrect, typed, expected, note }
let spellingHintVisible = false;
let selectedAccentPalette = 'pinyin';
let studyEditMode = false;
let resetSnapshot = null; // cleared when leaving/closing deck or switching deck/section

// Timeline preview popup state
let previewPopupFlipped = false;

// Speaking transient state
let speakingSession = null;
let isRecording = false;
let recordedAudioUrl = null;
let speakingResult = null;

// Wizard & Full-Page Deck Editor state
let wizardStep = 1;
let wizardFromEditor = false;
let editorDraft = null; // { id, title, subtitle, language, frontLabel, backLabel, accentSet, enabledModes, isNew }

// Undo stacks keyed by `${deckId}::${sectionId}::${direction}`
const undoStacks = {};

// DOM — Views
const homeView = document.getElementById('home-view');
const deckEditorView = document.getElementById('deck-editor-view');
const studyView = document.getElementById('study-view');

// DOM — Home
const btnOpenBuilder = document.getElementById('btn-open-builder');
const btnImportDeck = document.getElementById('btn-import-deck');
const btnLoadChinese = document.getElementById('btn-load-chinese');
const importFileInput = document.getElementById('import-file-input');
const homeToast = document.getElementById('home-toast');
const deckGrid = document.getElementById('deck-grid');
const btnHomeReverse = document.getElementById('btn-home-reverse');

// DOM — Full-Page Deck Editor
const btnEditorBack = document.getElementById('btn-editor-back');
const editorDeckTitle = document.getElementById('editor-deck-title');
const editorDeckMeta = document.getElementById('editor-deck-meta');
const btnEditorSettings = document.getElementById('btn-editor-settings');
const btnEditorDeleteAll = document.getElementById('btn-editor-delete-all');
const btnEditorAddCard = document.getElementById('btn-editor-add-card');
const btnEditorAddBottom = document.getElementById('btn-editor-add-bottom');
const btnEditorSave = document.getElementById('btn-editor-save');
const editorError = document.getElementById('editor-error');
const editorColFront = document.getElementById('editor-col-front');
const editorColBack = document.getElementById('editor-col-back');
const editorCardRows = document.getElementById('editor-card-rows');
const btnCardFormatFab = document.getElementById('btn-card-format-fab');

// DOM — Card Formatting Modal
const cardFormatModal = document.getElementById('card-format-modal');
const btnCloseCardFormat = document.getElementById('btn-close-card-format');
const btnCancelCardFormat = document.getElementById('btn-cancel-card-format');
const cardFormatText = document.getElementById('card-format-text');
const btnApplyCardFormat = document.getElementById('btn-apply-card-format');

// DOM — Create Deck Multi-Step Wizard
const wizardModal = document.getElementById('wizard-modal');
const wizardStepBadge = document.getElementById('wizard-step-badge');
const wizardModalTitle = document.getElementById('wizard-modal-title');
const btnCloseWizard = document.getElementById('btn-close-wizard');
const wizardForm = document.getElementById('wizard-form');
const wizardStep1 = document.getElementById('wizard-step-1');
const wizardStep2 = document.getElementById('wizard-step-2');
const wizardStep3 = document.getElementById('wizard-step-3');
const wizTitle = document.getElementById('wiz-title');
const wizSubtitle = document.getElementById('wiz-subtitle');
const wizOptFlashcard = document.getElementById('wiz-opt-flashcard');
const wizOptSpelling = document.getElementById('wiz-opt-spelling');
const wizOptSpeaking = document.getElementById('wiz-opt-speaking');
const wizOptReverse = document.getElementById('wiz-opt-reverse');
const wizFrontLabel = document.getElementById('wiz-front-label');
const wizBackLabel = document.getElementById('wiz-back-label');
const wizLangField = document.getElementById('wiz-lang-field');
const wizLanguage = document.getElementById('wiz-language');
const wizToneField = document.getElementById('wiz-tone-field');
const wizAccentSet = document.getElementById('wiz-accent-set');
const wizardError = document.getElementById('wizard-error');
const btnWizBack = document.getElementById('btn-wiz-back');
const btnWizCancel = document.getElementById('btn-wiz-cancel');
const btnWizNext = document.getElementById('btn-wiz-next');
const btnWizCreate = document.getElementById('btn-wiz-create');

// DOM — Study Topbar
const btnBackHome = document.getElementById('btn-back-home');
const deckSelect = document.getElementById('deck-select');
const sectionSelect = document.getElementById('section-select');
const btnResetDeck = document.getElementById('btn-reset-deck');
const btnRestoreDeck = document.getElementById('btn-restore-deck');
const btnStudyDeckSettings = document.getElementById('btn-study-deck-settings');
const btnToggleHints = document.getElementById('btn-toggle-hints');
const btnStudyReverse = document.getElementById('btn-study-reverse');
const btnModeFlashcard = document.getElementById('btn-mode-flashcard');
const btnModeSpelling = document.getElementById('btn-mode-spelling');
const btnModeSpeaking = document.getElementById('btn-mode-speaking');

// DOM — Study Edit Mode
const btnStudyEditFab = document.getElementById('btn-study-edit-fab');
const studyEditPanel = document.getElementById('study-edit-panel');
const studyEditPosBadge = document.getElementById('study-edit-pos-badge');
const studyCardPosNum = document.getElementById('study-card-pos-num');
const studyCardPosTotal = document.getElementById('study-card-pos-total');
const editGraduateEvery = document.getElementById('edit-graduate-every');
const btnStudyOpenNewCard = document.getElementById('btn-study-open-new-card');
const btnStudyDeleteCard = document.getElementById('btn-study-delete-card');
const studyNewCardForm = document.getElementById('study-new-card-form');
const newCardFront = document.getElementById('new-card-front');
const newCardBack = document.getElementById('new-card-back');
const newCardMeaning = document.getElementById('new-card-meaning');
const newCardPos = document.getElementById('new-card-pos');
const btnCancelNewCard = document.getElementById('btn-cancel-new-card');

// DOM — Flashcard
const flashcardEl = document.getElementById('flashcard');
const cardInnerEl = document.getElementById('card-inner');
const frontDirectionPill = document.getElementById('front-direction-pill');
const frontMainEl = document.getElementById('front-main');
const frontSubEl = document.getElementById('front-sub');
const backMainEl = document.getElementById('back-main');
const backSubEl = document.getElementById('back-sub');
const backExtraEl = document.getElementById('back-extra');
const btnFlashcardAudioFront = document.getElementById('btn-flashcard-audio-front');
const btnFlashcardAudioBack = document.getElementById('btn-flashcard-audio-back');

// DOM — Spelling
const spellingPanel = document.getElementById('spelling-panel');
const spellingDirectionPill = document.getElementById('spelling-direction-pill');
const btnSpellingAudio = document.getElementById('btn-spelling-audio');
const btnSpellingHint = document.getElementById('btn-spelling-hint');
const spellingPromptMain = document.getElementById('spelling-prompt-main');
const spellingPromptSub = document.getElementById('spelling-prompt-sub');
const spellingForm = document.getElementById('spelling-form');
const spellingInput = document.getElementById('spelling-input');
const btnSpellingCheck = document.getElementById('btn-spelling-check');
const accentBarWrap = document.getElementById('accent-bar-wrap');
const accentPaletteSelect = document.getElementById('accent-palette-select');
const accentKeys = document.getElementById('accent-keys');
const spellingFeedback = document.getElementById('spelling-feedback');
const spellingVerdict = document.getElementById('spelling-verdict');
const spellingComparison = document.getElementById('spelling-comparison');
const spellingFullCard = document.getElementById('spelling-full-card');
const spellingShortcutHint = document.getElementById('spelling-shortcut-hint');

// DOM — Speaking
const speakingPanel = document.getElementById('speaking-panel');
const speakingPromptBack = document.getElementById('speaking-prompt-back');
const speakingPromptFront = document.getElementById('speaking-prompt-front');
const speakingPromptMeaning = document.getElementById('speaking-prompt-meaning');
const btnRecordVoice = document.getElementById('btn-record-voice');
const btnRecordLabel = document.getElementById('btn-record-label');
const btnPlayReference = document.getElementById('btn-play-reference');
const btnPlayReferenceSlow = document.getElementById('btn-play-reference-slow');
const btnPlayRecording = document.getElementById('btn-play-recording');
const speakingLiveBox = document.getElementById('speaking-live-box');
const speakingLiveText = document.getElementById('speaking-live-text');
const speakingError = document.getElementById('speaking-error');
const speakingFeedback = document.getElementById('speaking-feedback');
const speakingVerdict = document.getElementById('speaking-verdict');
const speakingComparison = document.getElementById('speaking-comparison');
const speakingShortcutHint = document.getElementById('speaking-shortcut-hint');

// DOM — Controls & Queue
const btnRight = document.getElementById('btn-right');
const btnWrong = document.getElementById('btn-wrong');
const btnRightLabel = document.getElementById('btn-right-label');
const btnWrongLabel = document.getElementById('btn-wrong-label');
const btnUndo = document.getElementById('btn-undo');
const multiplierSlider = document.getElementById('multiplier-slider');
const multiplierValue = document.getElementById('multiplier-value');
const queueGrid = document.getElementById('queue-grid');

// DOM — Timeline Preview Popup
const timelinePopup = document.getElementById('timeline-popup');
const timelinePopupPos = document.getElementById('timeline-popup-pos');
const btnCloseTimelinePopup = document.getElementById('btn-close-timeline-popup');
const timelinePopupCard = document.getElementById('timeline-popup-card');
const timelinePopupInner = document.getElementById('timeline-popup-inner');
const timelinePopupFrontMain = document.getElementById('timeline-popup-front-main');
const timelinePopupFrontSub = document.getElementById('timeline-popup-front-sub');
const timelinePopupBackMain = document.getElementById('timeline-popup-back-main');
const timelinePopupBackSub = document.getElementById('timeline-popup-back-sub');
const timelinePopupBackExtra = document.getElementById('timeline-popup-back-extra');

// DOM — Whole Deck Settings Modal
const deckSettingsModal = document.getElementById('deck-settings-modal');
const dsModalTitle = document.getElementById('ds-modal-title');
const btnCloseDs = document.getElementById('btn-close-ds');
const dsForm = document.getElementById('ds-form');
const dsTitle = document.getElementById('ds-title');
const dsSubtitle = document.getElementById('ds-subtitle');
const dsOptFlashcard = document.getElementById('ds-opt-flashcard');
const dsOptSpelling = document.getElementById('ds-opt-spelling');
const dsOptSpeaking = document.getElementById('ds-opt-speaking');
const dsOptReverse = document.getElementById('ds-opt-reverse');
const dsFrontLabel = document.getElementById('ds-front-label');
const dsBackLabel = document.getElementById('ds-back-label');
const dsLangField = document.getElementById('ds-lang-field');
const dsLanguage = document.getElementById('ds-language');
const dsToneField = document.getElementById('ds-tone-field');
const dsAccentSet = document.getElementById('ds-accent-set');
const dsGraduateEvery = document.getElementById('ds-graduate-every');
const dsError = document.getElementById('ds-error');
const btnDsEditCards = document.getElementById('btn-ds-edit-cards');
const btnDsDuplicate = document.getElementById('btn-ds-duplicate');
const btnDsExport = document.getElementById('btn-ds-export');
const btnDsResetProgress = document.getElementById('btn-ds-reset-progress');
const btnDsDeleteDeck = document.getElementById('btn-ds-delete-deck');
const dsConfirmReset = document.getElementById('ds-confirm-reset');
const dsConfirmResetName = document.getElementById('ds-confirm-reset-name');
const btnDsCancelReset = document.getElementById('btn-ds-cancel-reset');
const btnDsConfirmReset = document.getElementById('btn-ds-confirm-reset');
const dsConfirmDelete = document.getElementById('ds-confirm-delete');
const dsConfirmDeleteName = document.getElementById('ds-confirm-delete-name');
const btnDsCancelDelete = document.getElementById('btn-ds-cancel-delete');
const btnDsConfirmDelete = document.getElementById('btn-ds-confirm-delete');

let settingsDeckId = null;

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

let toastTimer = null;
function showHomeToast(message, isError = false) {
  homeToast.textContent = message;
  homeToast.classList.remove('hidden', 'is-error');
  if (isError) homeToast.classList.add('is-error');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    homeToast.classList.add('hidden');
  }, 5000);
}

/* ==================== HELPERS ==================== */

function getDecksMap() {
  return getAllDecks(userData);
}

function getActiveDeck() {
  const all = getDecksMap();
  if (!all[userData.activeDeckId]) {
    userData.activeDeckId = Object.keys(all)[0];
  }
  return all[userData.activeDeckId];
}

function getActiveSectionId(deck) {
  const sec = (userData.activeSections && userData.activeSections[deck.id]) || 'all';
  const valid = (deck.sections || []).some((s) => s.id === sec);
  return valid ? sec : 'all';
}

function setActiveSectionId(deckId, sectionId) {
  if (!userData.activeSections) userData.activeSections = {};
  userData.activeSections[deckId] = sectionId || 'all';
}

function enforceDeckConstraints(deck) {
  const modes = deck.enabledModes || { flashcard: true, spelling: true, speaking: true, reverse: true };
  if (!modes.reverse && userData.direction === 'reverse') {
    userData.direction = 'forward';
  }
  if (!modes[userData.studyMode]) {
    if (modes.flashcard) userData.studyMode = 'flashcard';
    else if (modes.spelling) userData.studyMode = 'spelling';
    else if (modes.speaking) userData.studyMode = 'speaking';
    else userData.studyMode = 'flashcard';
  }
}

function getActiveTrack() {
  const deck = getActiveDeck();
  const sec = getActiveSectionId(deck);
  return ensureTrack(userData, deck, sec, userData.direction);
}

function setActiveTrack(cards) {
  const deck = getActiveDeck();
  const sec = getActiveSectionId(deck);
  const key = trackKey(deck.id, sec, userData.direction);
  userData.progress[key] = cards;
}

function getUndoStack() {
  const deck = getActiveDeck();
  const sec = getActiveSectionId(deck);
  const key = trackKey(deck.id, sec, userData.direction);
  if (!undoStacks[key]) undoStacks[key] = [];
  return undoStacks[key];
}

function persist() {
  userData.updatedAt = Date.now();
  saveLocal(null, userData);
}

function stopActiveRecordingAndAudio() {
  stopPlayback();
  if (speakingSession) {
    try {
      speakingSession.stop();
    } catch {
      // Ignore
    }
    speakingSession = null;
  }
  isRecording = false;
}

function clearResetSnapshot() {
  resetSnapshot = null;
  btnRestoreDeck.classList.add('hidden');
}

function resetCardTransientState() {
  stopActiveRecordingAndAudio();
  flipped = false;
  lastMovedUuid = null;
  spellingResult = null;
  spellingHintVisible = false;
  spellingInput.value = '';
  spellingInput.disabled = false;
  speakingResult = null;
  speakingError.textContent = '';
  speakingLiveBox.classList.add('hidden');
  if (recordedAudioUrl) {
    URL.revokeObjectURL(recordedAudioUrl);
    recordedAudioUrl = null;
  }
}

function showView(view) {
  stopActiveRecordingAndAudio();
  closeTimelinePopup();
  if (view !== 'study') {
    studyEditMode = false;
    studyNewCardForm.classList.add('hidden');
    clearResetSnapshot();
  }
  currentView = view;
  homeView.classList.toggle('hidden', view !== 'home');
  deckEditorView.classList.toggle('hidden', view !== 'editor');
  studyView.classList.toggle('hidden', view !== 'study');

  if (view === 'home') {
    renderHome();
  } else if (view === 'study') {
    const deck = getActiveDeck();
    enforceDeckConstraints(deck);
    selectedAccentPalette =
      deck.accentSet && ACCENT_PALETTES[deck.accentSet]
        ? deck.accentSet
        : inferAccentSet(deck.language);
    populateStudyDropdowns();
    renderAccentBar();
    renderStudy();
    focusSpellingIfNeeded();
  }
}

function updateModeAndReverseControls() {
  const isRev = userData.direction === 'reverse';
  document.querySelectorAll('[data-reverse-toggle]').forEach((btn) => {
    btn.classList.toggle('is-reversed', isRev);
    btn.setAttribute('aria-pressed', String(isRev));
    btn.title = isRev ? 'Reversed (click to switch back)' : 'Forward (click to reverse)';
  });
  document.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.mode === userData.studyMode);
  });
}

/* ==================== HOME VIEW (CLICKABLE DECK WIDGETS) ==================== */

function computeTrackStats(cards) {
  const total = cards.length;
  const grad = Math.max(1, Number(userData.graduateEvery) || 3);
  let learned = 0;
  let strong = 0;
  cards.forEach((c) => {
    if (c.correct >= grad) learned += 1;
    if (c.correct >= grad * 2) strong += 1;
  });
  return {
    total,
    learned,
    strong,
    learnedPct: total ? Math.round((learned / total) * 100) : 0,
    strongPct: total ? Math.round((strong / total) * 100) : 0
  };
}

function renderHome() {
  updateModeAndReverseControls();

  const decksMap = getDecksMap();
  const deckIds = Object.keys(decksMap);
  const grad = Math.max(1, Number(userData.graduateEvery) || 3);

  btnLoadChinese.classList.toggle('hidden', Boolean(decksMap['chinese-unit-4']));

  if (!deckIds.length) {
    deckGrid.innerHTML = `
      <div class="empty-decks-box">
        <p>No decks yet. Click <strong>+ Create Deck</strong> or <strong>Import .srsl</strong> to get started.</p>
      </div>
    `;
    return;
  }

  deckGrid.innerHTML = deckIds
    .map((id) => {
      const deck = decksMap[id];
      const activeSec = getActiveSectionId(deck);
      const effectiveDir = deck.enabledModes.reverse ? userData.direction : 'forward';
      const track = ensureTrack(userData, deck, activeSec, effectiveDir);
      const stats = computeTrackStats(track);
      const nextCard = track[0];
      const previewText = nextCard
        ? effectiveDir === 'reverse'
          ? nextCard.back
          : nextCard.front
        : '';

      const modeBadges = [];
      if (deck.enabledModes.flashcard) modeBadges.push('Flashcards');
      if (deck.enabledModes.spelling) modeBadges.push('Spelling');
      if (deck.enabledModes.speaking) modeBadges.push('Speaking');
      if (deck.enabledModes.reverse) modeBadges.push('Reverse');

      const hasSections = deck.sections && deck.sections.length > 1;
      const sectionDropdownHtml = hasSections
        ? `
          <div class="deck-section-picker" data-stop-card-click>
            <label class="deck-section-label" for="home-sec-${escapeHtml(id)}">Part:</label>
            <select id="home-sec-${escapeHtml(id)}" class="deck-select deck-select-sm" data-deck-section="${escapeHtml(id)}">
              ${deck.sections
                .map((s) => {
                  const count = getSectionCards(deck, s.id).length;
                  return `<option value="${escapeHtml(s.id)}" ${s.id === activeSec ? 'selected' : ''}>${escapeHtml(s.label)} (${count})</option>`;
                })
                .join('')}
            </select>
          </div>
        `
        : '';

      return `
        <article class="deck-card deck-card-rich deck-widget" data-open-deck="${escapeHtml(id)}" role="button" tabindex="0">
          <div class="deck-card-top">
            <div class="deck-card-heading">
              <div class="deck-title-row">
                <h2 class="deck-card-title">${escapeHtml(deck.title)}</h2>
                ${deck.language ? `<span class="lang-pill">${escapeHtml(deck.language)}</span>` : ''}
              </div>
              ${deck.subtitle ? `<p class="deck-card-sub">${escapeHtml(deck.subtitle)}</p>` : ''}
            </div>
            <span class="deck-count-pill">${stats.total} cards</span>
          </div>

          <div class="deck-mode-pills">
            ${modeBadges.map((m) => `<span class="mode-pill">${m}</span>`).join('')}
          </div>

          ${sectionDropdownHtml}

          <div class="deck-progress">
            <div class="deck-progress-bar">
              <div class="deck-progress-fill" style="width: ${stats.learnedPct}%"></div>
              <div class="deck-progress-fill-strong" style="width: ${stats.strongPct}%"></div>
            </div>
            <div class="deck-progress-meta">
              <span>${stats.learned}/${stats.total} mastered (${grad}+)</span>
              <span>${stats.strong} strong (${grad * 2}+)</span>
            </div>
          </div>

          <div class="deck-card-footer">
            <span class="deck-next-preview">Up next: <strong>${escapeHtml(previewText)}</strong></span>
            <div class="deck-card-actions" data-stop-card-click>
              <button type="button" class="btn btn-ghost btn-xs" data-deck-settings="${escapeHtml(id)}" title="Deck Settings">⚙ Settings</button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  // Stop clicks on interactive sub-controls from triggering card open
  deckGrid.querySelectorAll('[data-stop-card-click]').forEach((el) => {
    el.addEventListener('click', (e) => e.stopPropagation());
  });

  // Bind section dropdowns on Home widgets
  deckGrid.querySelectorAll('[data-deck-section]').forEach((sel) => {
    sel.addEventListener('change', () => {
      setActiveSectionId(sel.dataset.deckSection, sel.value);
      persist();
      renderHome();
    });
  });

  // Clicking anywhere on the deck widget opens it directly
  deckGrid.querySelectorAll('[data-open-deck]').forEach((card) => {
    card.addEventListener('click', () => {
      openDeck(card.dataset.openDeck);
    });
    card.addEventListener('keydown', (e) => {
      if (e.target !== card) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openDeck(card.dataset.openDeck);
      }
    });
  });

  // Open Deck Settings modal for any deck
  deckGrid.querySelectorAll('[data-deck-settings]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openDeckSettings(btn.dataset.deckSettings);
    });
  });
}

function openDeck(deckId) {
  const decks = getDecksMap();
  if (!decks[deckId]) return;
  userData.activeDeckId = deckId;
  enforceDeckConstraints(decks[deckId]);
  clearResetSnapshot();
  resetCardTransientState();
  persist();
  showView('study');
}

/* ==================== IMPORT .ZIP / .JSON DECK ==================== */

btnLoadChinese.addEventListener('click', () => {
  const deck = loadChineseDeckFromLocalStorage();
  if (!userData.customDecks) userData.customDecks = {};
  userData.customDecks[deck.id] = deck;
  setActiveSectionId(deck.id, 'all');
  persist();
  renderHome();
  showHomeToast(`Loaded "${deck.title}" (${deck.cards.length} cards) from local storage.`);
});

btnImportDeck.addEventListener('click', () => {
  importFileInput.value = '';
  importFileInput.click();
});

importFileInput.addEventListener('change', async () => {
  const file = importFileInput.files && importFileInput.files[0];
  if (!file) return;
  try {
    const { deck, audioCount } = await importDeckFile(file);
    if (!userData.customDecks) userData.customDecks = {};
    if (deck.id === 'chinese-unit-4') {
      deck.id = `${deck.id}-${Date.now().toString(36)}`;
    }
    userData.customDecks[deck.id] = deck;
    setActiveSectionId(deck.id, 'all');
    persist();
    renderHome();
    const audioNote = audioCount > 0 ? ` with ${audioCount} audio file${audioCount === 1 ? '' : 's'}` : '';
    showHomeToast(`Imported "${deck.title}" (${deck.cards.length} cards${audioNote})!`);
  } catch (err) {
    showHomeToast(err?.message || 'Could not import deck file.', true);
  }
});

/* ==================== MULTI-STEP CREATE DECK WIZARD ==================== */

function wizardNeedsLanguageStep() {
  return wizOptSpelling.checked || wizOptSpeaking.checked;
}

function renderWizardStep() {
  const needsLang = wizardNeedsLanguageStep();
  const totalSteps = needsLang ? 3 : 2;
  if (wizardStep > totalSteps) wizardStep = totalSteps;

  wizardStepBadge.textContent = `Step ${wizardStep} of ${totalSteps}`;
  wizardError.textContent = '';

  wizardStep1.classList.toggle('hidden', wizardStep !== 1);
  wizardStep2.classList.toggle('hidden', wizardStep !== 2);
  wizardStep3.classList.toggle('hidden', wizardStep !== 3);

  // On step 3, show tone/accent picker especially if spelling is checked (and language if speaking or spelling)
  wizLangField.classList.toggle('hidden', !needsLang);
  wizToneField.classList.toggle('hidden', !wizOptSpelling.checked);

  if (wizardStep === 1) {
    wizardModalTitle.textContent = wizardFromEditor ? 'Deck Settings' : 'Name Your Deck';
  } else if (wizardStep === 2) {
    wizardModalTitle.textContent = 'Study Options';
  } else {
    wizardModalTitle.textContent =
      wizOptSpelling.checked && wizOptSpeaking.checked
        ? 'Language & Tones'
        : wizOptSpelling.checked
          ? 'Language & Tone Keyboard'
          : 'Speaking Language';
  }

  btnWizBack.classList.toggle('hidden', wizardStep === 1);
  const isLastStep = wizardStep === totalSteps;
  btnWizNext.classList.toggle('hidden', isLastStep);
  btnWizCreate.classList.toggle('hidden', !isLastStep);
  btnWizCreate.textContent = wizardFromEditor ? 'Update Settings' : 'Create →';
}

function openCreateWizard(fromEditor = false) {
  wizardFromEditor = fromEditor;
  wizardStep = 1;
  wizardError.textContent = '';

  if (fromEditor && editorDraft) {
    wizTitle.value = editorDraft.title || '';
    wizSubtitle.value = editorDraft.subtitle || '';
    wizOptFlashcard.checked = editorDraft.enabledModes.flashcard !== false;
    wizOptSpelling.checked = editorDraft.enabledModes.spelling !== false;
    wizOptSpeaking.checked = editorDraft.enabledModes.speaking !== false;
    wizOptReverse.checked = editorDraft.enabledModes.reverse !== false;
    wizFrontLabel.value = editorDraft.frontLabel || 'Front';
    wizBackLabel.value = editorDraft.backLabel || 'Back';
    wizLanguage.value = editorDraft.language || 'en-US';
    wizAccentSet.value = editorDraft.accentSet || 'none';
  } else {
    wizTitle.value = '';
    wizSubtitle.value = '';
    wizOptFlashcard.checked = true;
    wizOptSpelling.checked = false;
    wizOptSpeaking.checked = false;
    wizOptReverse.checked = true;
    wizFrontLabel.value = 'Front';
    wizBackLabel.value = 'Back';
    wizLanguage.value = 'es-ES';
    wizAccentSet.value = 'spanish';
  }

  renderWizardStep();
  wizardModal.classList.remove('hidden');
  wizTitle.focus();
}

function closeWizard() {
  wizardModal.classList.add('hidden');
}

function validateWizardStep(stepNum) {
  wizardError.textContent = '';
  if (stepNum === 1) {
    if (!wizTitle.value.trim()) {
      wizardError.textContent = 'Please enter a deck name.';
      wizTitle.focus();
      return false;
    }
  } else if (stepNum === 2) {
    if (!wizOptFlashcard.checked && !wizOptSpelling.checked && !wizOptSpeaking.checked) {
      wizardError.textContent = 'Select at least one study option (Flashcards, Spelling, or Speaking).';
      return false;
    }
  }
  return true;
}

wizOptSpelling.addEventListener('change', renderWizardStep);
wizOptSpeaking.addEventListener('change', renderWizardStep);

wizLanguage.addEventListener('change', () => {
  const lang = wizLanguage.value;
  wizAccentSet.value = inferAccentSet(lang);
  if (wizFrontLabel.value.trim() === 'Front' || wizFrontLabel.value.trim() === '') {
    if (lang.startsWith('zh')) {
      wizFrontLabel.value = 'Pinyin';
      wizBackLabel.value = 'Hanzi';
    } else if (lang.startsWith('es')) {
      wizFrontLabel.value = 'Spanish';
      wizBackLabel.value = 'English';
    } else if (lang.startsWith('fr')) {
      wizFrontLabel.value = 'French';
      wizBackLabel.value = 'English';
    } else if (lang.startsWith('de')) {
      wizFrontLabel.value = 'German';
      wizBackLabel.value = 'English';
    } else if (lang.startsWith('ja')) {
      wizFrontLabel.value = 'Reading';
      wizBackLabel.value = 'Japanese';
    } else if (lang.startsWith('ko')) {
      wizFrontLabel.value = 'Korean';
      wizBackLabel.value = 'English';
    }
  }
});

btnOpenBuilder.addEventListener('click', () => openCreateWizard(false));
btnCloseWizard.addEventListener('click', closeWizard);
btnWizCancel.addEventListener('click', closeWizard);

btnWizBack.addEventListener('click', () => {
  if (wizardStep > 1) {
    wizardStep -= 1;
    renderWizardStep();
  }
});

btnWizNext.addEventListener('click', () => {
  if (!validateWizardStep(wizardStep)) return;
  wizardStep += 1;
  renderWizardStep();
});

wizardForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!validateWizardStep(wizardStep)) return;

  const needsLang = wizardNeedsLanguageStep();
  const totalSteps = needsLang ? 3 : 2;
  if (wizardStep < totalSteps) {
    wizardStep += 1;
    renderWizardStep();
    return;
  }

  const title = wizTitle.value.trim();
  const enabledModes = {
    flashcard: wizOptFlashcard.checked,
    spelling: wizOptSpelling.checked,
    speaking: wizOptSpeaking.checked,
    reverse: wizOptReverse.checked
  };
  const language = needsLang ? wizLanguage.value : 'en-US';
  const accentSet = wizOptSpelling.checked ? wizAccentSet.value : 'none';

  const settings = {
    title,
    subtitle: wizSubtitle.value.trim(),
    language,
    frontLabel: wizFrontLabel.value.trim() || 'Front',
    backLabel: wizBackLabel.value.trim() || 'Back',
    accentSet,
    enabledModes
  };

  closeWizard();

  if (wizardFromEditor && editorDraft) {
    editorDraft = { ...editorDraft, ...settings };
    updateEditorHeader();
  } else {
    openFullPageEditor({ ...settings, id: null, cards: [] }, true);
  }
});

/* ==================== FULL-PAGE DECK EDITOR + CARD FORMATTING ==================== */

function updateEditorHeader() {
  if (!editorDraft) return;
  editorDeckTitle.textContent = editorDraft.title || 'Untitled Deck';
  const modes = [];
  if (editorDraft.enabledModes.flashcard) modes.push('Flashcards');
  if (editorDraft.enabledModes.spelling) modes.push('Spelling');
  if (editorDraft.enabledModes.speaking) modes.push('Speaking');
  if (editorDraft.enabledModes.reverse) modes.push('Reverse');
  const count = editorCardRows.children.length;
  editorDeckMeta.textContent = `${modes.join(' · ')} · ${count} card${count === 1 ? '' : 's'}`;
  editorColFront.textContent = editorDraft.frontLabel || 'Front';
  editorColBack.textContent = editorDraft.backLabel || 'Back';
}

function renumberEditorRows() {
  Array.from(editorCardRows.children).forEach((row, idx) => {
    const numEl = row.querySelector('.editor-row-num');
    if (numEl) numEl.textContent = `#${idx + 1}`;
  });
  updateEditorHeader();
}

function createEditorRowElement(card = {}) {
  const secVal = card.section && card.section !== 'all' ? card.section : '';
  const frontPh = editorDraft?.frontLabel || 'Front';
  const backPh = editorDraft?.backLabel || 'Back';
  const wrapper = document.createElement('div');
  wrapper.innerHTML = `
    <div class="editor-card-row">
      <span class="editor-row-num">#1</span>
      <input type="text" class="row-front" placeholder="${escapeHtml(frontPh)}" value="${escapeHtml(card.front || '')}" />
      <input type="text" class="row-back" placeholder="${escapeHtml(backPh)}" value="${escapeHtml(card.back || '')}" />
      <input type="text" class="row-meaning" placeholder="Meaning / hint (optional)" value="${escapeHtml(card.meaning || '')}" />
      <input type="text" class="row-section" placeholder="Section (optional)" value="${escapeHtml(secVal)}" />
      <button type="button" class="btn btn-ghost btn-xs btn-remove-row" title="Remove card">✕</button>
    </div>
  `.trim();
  const row = wrapper.firstElementChild;
  row.querySelector('.btn-remove-row').addEventListener('click', () => {
    if (editorCardRows.children.length > 1) {
      row.remove();
      renumberEditorRows();
    } else {
      row.querySelector('.row-front').value = '';
      row.querySelector('.row-back').value = '';
      row.querySelector('.row-meaning').value = '';
      row.querySelector('.row-section').value = '';
    }
  });
  return row;
}

function insertEditorCardRow(card = {}, position1Based = null) {
  const row = createEditorRowElement(card);
  const existing = editorCardRows.children;
  if (Number.isInteger(position1Based) && position1Based >= 1 && position1Based <= existing.length) {
    editorCardRows.insertBefore(row, existing[position1Based - 1]);
  } else {
    editorCardRows.appendChild(row);
  }
  renumberEditorRows();
  return row;
}

function openFullPageEditor(deckConfig, isNew) {
  editorDraft = {
    id: deckConfig.id || null,
    title: deckConfig.title || 'Untitled Deck',
    subtitle: deckConfig.subtitle || '',
    language: deckConfig.language || 'en-US',
    frontLabel: deckConfig.frontLabel || 'Front',
    backLabel: deckConfig.backLabel || 'Back',
    accentSet: deckConfig.accentSet || 'none',
    enabledModes: { ...(deckConfig.enabledModes || { flashcard: true, spelling: false, speaking: false, reverse: true }) },
    isNew: Boolean(isNew)
  };
  editorError.textContent = '';
  editorCardRows.innerHTML = '';

  const cards = Array.isArray(deckConfig.cards) && deckConfig.cards.length ? deckConfig.cards : [{}, {}, {}];
  cards.forEach((c) => insertEditorCardRow(c));
  updateEditorHeader();
  showView('editor');

  const firstInput = editorCardRows.querySelector('.row-front');
  if (firstInput) firstInput.focus();
}

btnEditorBack.addEventListener('click', () => showView('home'));
btnEditorSettings.addEventListener('click', () => openCreateWizard(true));
btnEditorDeleteAll.addEventListener('click', () => {
  const hasContent = Array.from(editorCardRows.children).some(
    (row) => row.querySelector('.row-front').value.trim() || row.querySelector('.row-back').value.trim()
  );
  if (hasContent && !confirm('Delete all cards in this deck?')) return;
  editorCardRows.innerHTML = '';
  const row = insertEditorCardRow({});
  row.querySelector('.row-front')?.focus();
});
btnEditorAddCard.addEventListener('click', () => {
  const row = insertEditorCardRow({});
  row.querySelector('.row-front')?.focus();
});
btnEditorAddBottom.addEventListener('click', () => {
  const row = insertEditorCardRow({});
  row.querySelector('.row-front')?.focus();
});

// Card Formatting circular widget & modal
function cleanNaValue(val) {
  const trimmed = String(val ?? '').trim();
  if (!trimmed || /^n\/?a$/i.test(trimmed)) return '';
  return trimmed;
}

function parseCardFormattingLine(line) {
  let trimmed = line.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  const parts = trimmed.split('|').map((p) => p.trim());
  const front = parts[0] || '';
  const back = parts[1] || '';
  if (!front && !back) return null;
  const meaning = cleanNaValue(parts[2]);
  const section = cleanNaValue(parts[3]);
  const posRaw = parts[4] !== undefined ? parseInt(parts[4], 10) : NaN;
  const position = Number.isInteger(posRaw) && posRaw >= 1 ? posRaw : null;
  return { front, back, meaning, section, position };
}

function serializeEditorCardsToFormat() {
  const formatted = [];
  Array.from(editorCardRows.children).forEach((row) => {
    const front = row.querySelector('.row-front').value.trim();
    const back = row.querySelector('.row-back').value.trim();
    const meaning = row.querySelector('.row-meaning').value.trim();
    const section = row.querySelector('.row-section').value.trim();
    if (!front && !back) return;
    formatted.push(`|${front}|${back}|${meaning || 'n/a'}|${section || 'n/a'}|`);
  });
  return formatted.join('\n');
}

function openCardFormatModal() {
  cardFormatText.value = serializeEditorCardsToFormat();
  cardFormatModal.classList.remove('hidden');
  cardFormatText.focus();
  cardFormatText.setSelectionRange(cardFormatText.value.length, cardFormatText.value.length);
}

function closeCardFormatModal() {
  cardFormatModal.classList.add('hidden');
}

btnCardFormatFab.addEventListener('click', openCardFormatModal);
btnCloseCardFormat.addEventListener('click', closeCardFormatModal);
btnCancelCardFormat.addEventListener('click', closeCardFormatModal);

btnApplyCardFormat.addEventListener('click', () => {
  const lines = cardFormatText.value
    .split('\n')
    .map(parseCardFormattingLine)
    .filter(Boolean);

  editorCardRows.innerHTML = '';

  if (!lines.length) {
    insertEditorCardRow({});
    closeCardFormatModal();
    return;
  }

  const ordered = [];
  const positioned = [];
  lines.forEach((item) => {
    if (item.position !== null) positioned.push(item);
    else ordered.push(item);
  });

  positioned.forEach((item) => {
    const idx = Math.max(0, Math.min(ordered.length, item.position - 1));
    ordered.splice(idx, 0, item);
  });

  ordered.forEach((item) => {
    insertEditorCardRow({
      front: item.front,
      back: item.back,
      meaning: item.meaning,
      section: item.section
    });
  });

  closeCardFormatModal();
});

btnEditorSave.addEventListener('click', () => {
  if (!editorDraft) return;
  editorError.textContent = '';

  const cards = [];
  Array.from(editorCardRows.children).forEach((row, idx) => {
    const front = row.querySelector('.row-front').value.trim();
    const back = row.querySelector('.row-back').value.trim();
    const meaning = row.querySelector('.row-meaning').value.trim();
    const section = row.querySelector('.row-section').value.trim();
    if (!front && !back) return;
    cards.push({
      id: `c-${idx + 1}`,
      front: front || back,
      back: back || front,
      meaning,
      section: section || undefined
    });
  });

  if (!cards.length) {
    editorError.textContent = 'Add at least one card before saving.';
    return;
  }

  const deckId = editorDraft.id || `${slugify(editorDraft.title)}-${Date.now().toString(36)}`;
  const rawDeck = {
    id: deckId,
    title: editorDraft.title,
    subtitle: editorDraft.subtitle,
    language: editorDraft.language,
    frontLabel: editorDraft.frontLabel,
    backLabel: editorDraft.backLabel,
    accentSet: editorDraft.accentSet,
    enabledModes: editorDraft.enabledModes,
    cards,
    builtIn: false
  };

  try {
    const normalized = normalizeDeck(rawDeck);
    if (!userData.customDecks) userData.customDecks = {};
    userData.customDecks[normalized.id] = normalized;
    if (!editorDraft.isNew) {
      Object.keys(userData.progress || {}).forEach((k) => {
        if (k.startsWith(`${normalized.id}::`)) delete userData.progress[k];
      });
    }
    setActiveSectionId(normalized.id, 'all');
    persist();
    editorDraft = null;
    showView('home');
    showHomeToast(`Saved "${normalized.title}" (${normalized.cards.length} cards).`);
  } catch (err) {
    editorError.textContent = err?.message || 'Could not save deck.';
  }
});

/* ==================== ACCENT BAR (SPELLING MODE) ==================== */

function renderAccentBar() {
  const deck = getActiveDeck();
  if (deck.accentSet === 'none') {
    accentBarWrap.classList.add('hidden');
    return;
  }
  accentBarWrap.classList.remove('hidden');

  if (!accentPaletteSelect.options.length) {
    accentPaletteSelect.innerHTML = Object.keys(ACCENT_PALETTES)
      .map((key) => `<option value="${key}">${escapeHtml(ACCENT_PALETTES[key].label)}</option>`)
      .join('');
  }
  if (!ACCENT_PALETTES[selectedAccentPalette]) {
    selectedAccentPalette = 'pinyin';
  }
  accentPaletteSelect.value = selectedAccentPalette;

  const palette = ACCENT_PALETTES[selectedAccentPalette];
  accentKeys.innerHTML = palette.chars
    .map((ch) => `<button type="button" class="accent-key" data-accent-char="${escapeHtml(ch)}">${escapeHtml(ch)}</button>`)
    .join('');

  accentKeys.querySelectorAll('[data-accent-char]').forEach((btn) => {
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    btn.addEventListener('click', () => {
      insertCharAtCursor(spellingInput, btn.dataset.accentChar);
    });
  });
}

accentPaletteSelect.addEventListener('change', () => {
  selectedAccentPalette = accentPaletteSelect.value;
  renderAccentBar();
  focusSpellingIfNeeded();
});

/* ==================== STUDY VIEW & LIVE EDIT MODE ==================== */

function populateStudyDropdowns() {
  const decksMap = getDecksMap();
  deckSelect.innerHTML = Object.keys(decksMap)
    .map((id) => `<option value="${escapeHtml(id)}">${escapeHtml(decksMap[id].title)}</option>`)
    .join('');
  deckSelect.value = userData.activeDeckId;

  const deck = getActiveDeck();
  const hasSections = deck.sections && deck.sections.length > 1;
  sectionSelect.classList.toggle('hidden', !hasSections);
  if (hasSections) {
    const activeSec = getActiveSectionId(deck);
    sectionSelect.innerHTML = deck.sections
      .map((s) => {
        const count = getSectionCards(deck, s.id).length;
        return `<option value="${escapeHtml(s.id)}">${escapeHtml(s.label)} (${count})</option>`;
      })
      .join('');
    sectionSelect.value = activeSec;
  }
}

function focusSpellingIfNeeded() {
  if (currentView === 'study' && userData.studyMode === 'spelling' && !spellingResult && !studyEditMode) {
    requestAnimationFrame(() => {
      spellingInput.focus();
    });
  }
}

function syncCardEditToCustomDeck(card, field, newValue) {
  const deck = getActiveDeck();
  if (!deck || deck.builtIn || !userData.customDecks?.[deck.id]) return;
  const custom = userData.customDecks[deck.id];
  const match = custom.cards.find(
    (c) => (card.id && c.id === card.id) || (c.front === card.front && c.back === card.back)
  );
  if (match) {
    match[field] = newValue;
    if (field === 'back' || field === 'front') {
      match.speechText = match.back || match.front;
    }
  }
}

function applyEditableState(el, field) {
  el.dataset.editField = field || '';
  if (studyEditMode && field) {
    el.setAttribute('contenteditable', 'true');
    el.classList.add('is-editable');
  } else {
    el.removeAttribute('contenteditable');
    el.classList.remove('is-editable');
  }
}

function applyTextLengthClass(el, text) {
  const len = String(text ?? '').trim().length;
  el.classList.remove('text-len-md', 'text-len-lg', 'text-len-xl');
  if (len > 90) el.classList.add('text-len-xl');
  else if (len > 45) el.classList.add('text-len-lg');
  else if (len > 18) el.classList.add('text-len-md');
}

function bindLiveEditableElement(el) {
  el.addEventListener('click', (e) => {
    if (studyEditMode && el.dataset.editField) {
      e.stopPropagation();
    }
  });
  el.addEventListener('input', () => {
    if (!studyEditMode || !el.dataset.editField) return;
    const cards = getActiveTrack();
    const current = cards[0];
    if (!current) return;
    const field = el.dataset.editField;
    const val = el.textContent;
    applyTextLengthClass(el, val);
    syncCardEditToCustomDeck(current, field, val);
    current[field] = val;
    if (field === 'back' || field === 'front') {
      current.speechText = current.back || current.front;
    }
    persist();
    // Update the #1 slot text in the timeline live without resetting focus
    const firstSlotWord = queueGrid.querySelector('.slot.is-current .slot-word');
    if (firstSlotWord) {
      const isRev = userData.direction === 'reverse';
      firstSlotWord.textContent = isRev || userData.studyMode === 'speaking' ? current.back : current.front;
    }
  });
}

[
  frontMainEl,
  frontSubEl,
  backMainEl,
  backSubEl,
  backExtraEl,
  spellingPromptMain,
  spellingPromptSub,
  speakingPromptBack,
  speakingPromptFront,
  speakingPromptMeaning
].forEach(bindLiveEditableElement);

function renderStudy() {
  const deck = getActiveDeck();
  enforceDeckConstraints(deck);
  updateModeAndReverseControls();

  const modes = deck.enabledModes;
  btnStudyReverse.classList.toggle('hidden', !modes.reverse || userData.studyMode === 'speaking');

  const hintsOn = userData.hintsEnabled !== false;
  btnToggleHints.textContent = hintsOn ? 'Hints: On' : 'Hints: Off';
  btnToggleHints.classList.toggle('is-active-hint', hintsOn);
  btnToggleHints.setAttribute('aria-pressed', String(hintsOn));

  btnModeFlashcard.classList.toggle('hidden', !modes.flashcard);
  btnModeSpelling.classList.toggle('hidden', !modes.spelling);
  btnModeSpeaking.classList.toggle('hidden', !modes.speaking);

  deckSelect.value = deck.id;
  if (deck.sections && deck.sections.length > 1) {
    sectionSelect.value = getActiveSectionId(deck);
  }

  userData.multiplier = Math.min(3.0, Math.max(1.1, Number(userData.multiplier) || 2.0));
  multiplierSlider.value = String(userData.multiplier);
  multiplierValue.textContent = userData.multiplier.toFixed(1) + '×';

  userData.graduateEvery = Math.min(10, Math.max(1, Math.round(Number(userData.graduateEvery) || 3)));
  editGraduateEvery.value = String(userData.graduateEvery);

  const cards = getActiveTrack();
  const current = cards[0];
  const isReverse = userData.direction === 'reverse';
  const mode = userData.studyMode;

  // Edit Mode UI chrome
  btnStudyEditFab.classList.toggle('is-active', studyEditMode);
  btnStudyEditFab.setAttribute('aria-pressed', String(studyEditMode));
  studyEditPanel.classList.toggle('hidden', !studyEditMode);
  studyEditPosBadge.classList.toggle('hidden', !studyEditMode || !current);
  if (current) {
    studyCardPosNum.textContent = '#1';
    studyCardPosTotal.textContent = `/ ${cards.length}`;
  }

  flashcardEl.classList.toggle('hidden', mode !== 'flashcard');
  spellingPanel.classList.toggle('hidden', mode !== 'spelling');
  speakingPanel.classList.toggle('hidden', mode !== 'speaking');

  if (current) {
    if (mode === 'flashcard') {
      frontDirectionPill.textContent = isReverse
        ? `${deck.backLabel} → ${deck.frontLabel}`
        : `${deck.frontLabel} → ${deck.backLabel}`;

      if (isReverse) {
        frontMainEl.textContent = current.back;
        frontMainEl.className = 'card-hanzi card-hanzi-front';
        frontSubEl.textContent = current.meaning;
        frontSubEl.classList.toggle('hidden', (!hintsOn && !studyEditMode) || (!current.meaning && !studyEditMode));

        backMainEl.textContent = current.front;
        backMainEl.className = 'card-pinyin';
        backSubEl.textContent = current.back;
        backExtraEl.textContent = current.meaning;
        backExtraEl.classList.toggle('hidden', !current.meaning && !studyEditMode);

        applyTextLengthClass(frontMainEl, current.back);
        applyTextLengthClass(frontSubEl, current.meaning);
        applyTextLengthClass(backMainEl, current.front);
        applyTextLengthClass(backSubEl, current.back);
        applyTextLengthClass(backExtraEl, current.meaning);

        applyEditableState(frontMainEl, 'back');
        applyEditableState(frontSubEl, 'meaning');
        applyEditableState(backMainEl, 'front');
        applyEditableState(backSubEl, 'back');
        applyEditableState(backExtraEl, 'meaning');
      } else {
        frontMainEl.textContent = current.front;
        frontMainEl.className = 'card-pinyin';
        frontSubEl.textContent = '';
        frontSubEl.classList.add('hidden');

        backMainEl.textContent = current.back;
        backMainEl.className = 'card-hanzi';
        backSubEl.textContent = current.meaning;
        backExtraEl.textContent = '';
        backExtraEl.classList.add('hidden');

        applyTextLengthClass(frontMainEl, current.front);
        applyTextLengthClass(backMainEl, current.back);
        applyTextLengthClass(backSubEl, current.meaning);

        applyEditableState(frontMainEl, 'front');
        applyEditableState(frontSubEl, '');
        applyEditableState(backMainEl, 'back');
        applyEditableState(backSubEl, 'meaning');
        applyEditableState(backExtraEl, '');
      }
      cardInnerEl.classList.toggle('is-flipped', flipped);
    } else if (mode === 'spelling') {
      const targetLabel = isReverse ? deck.frontLabel : deck.backLabel;
      spellingDirectionPill.textContent = `Type ${targetLabel}`;
      spellingInput.placeholder = isReverse
        ? `Type ${deck.frontLabel}…`
        : `Type ${deck.backLabel}…`;

      if (isReverse) {
        spellingPromptMain.textContent = current.back;
        spellingPromptMain.className = 'spelling-prompt-main is-hanzi';
        applyTextLengthClass(spellingPromptMain, current.back);
        spellingPromptSub.textContent = current.meaning;
        applyTextLengthClass(spellingPromptSub, current.meaning);
        spellingPromptSub.classList.toggle(
          'hidden',
          (!hintsOn && !spellingResult && !studyEditMode) || (!current.meaning && !studyEditMode)
        );
        btnSpellingHint.classList.add('hidden');
        applyEditableState(spellingPromptMain, 'back');
        applyEditableState(spellingPromptSub, 'meaning');
      } else {
        spellingPromptMain.textContent = current.front;
        spellingPromptMain.className = 'spelling-prompt-main is-pinyin';
        applyTextLengthClass(spellingPromptMain, current.front);
        btnSpellingHint.classList.toggle('hidden', !hintsOn || !current.meaning || Boolean(spellingResult));
        btnSpellingHint.textContent = spellingHintVisible ? 'Hide hint' : 'Show hint';
        spellingPromptSub.textContent = current.meaning;
        applyTextLengthClass(spellingPromptSub, current.meaning);
        spellingPromptSub.classList.toggle(
          'hidden',
          (!current.meaning && !studyEditMode) || (!studyEditMode && !spellingResult && (!hintsOn || !spellingHintVisible))
        );
        applyEditableState(spellingPromptMain, 'front');
        applyEditableState(spellingPromptSub, 'meaning');
      }

      if (spellingResult) {
        spellingInput.disabled = true;
        btnSpellingCheck.disabled = true;
        spellingFeedback.classList.remove('hidden');
        spellingFeedback.classList.toggle('is-correct', spellingResult.isCorrect);
        spellingFeedback.classList.toggle('is-wrong', !spellingResult.isCorrect);

        if (spellingResult.isCorrect) {
          spellingVerdict.textContent = 'Correct!';
          spellingComparison.innerHTML = spellingResult.note
            ? `<span class="spelling-note">${escapeHtml(spellingResult.note)}</span>`
            : '';
          spellingShortcutHint.innerHTML =
            'Press <kbd class="keycap">Enter</kbd> or <kbd class="keycap">J</kbd> for Right · <kbd class="keycap">K</kbd> for Wrong';
        } else {
          spellingVerdict.textContent = 'Not quite';
          const typedDisplay = spellingResult.typed
            ? `<strong>${escapeHtml(spellingResult.typed)}</strong>`
            : '<em>(blank)</em>';
          spellingComparison.innerHTML = `
            <div class="comp-row"><span class="comp-label">You typed:</span> ${typedDisplay}</div>
            <div class="comp-row"><span class="comp-label">Expected:</span> <strong>${escapeHtml(spellingResult.expected)}</strong></div>
            ${spellingResult.note ? `<div class="spelling-note">${escapeHtml(spellingResult.note)}</div>` : ''}
          `;
          spellingShortcutHint.innerHTML =
            'Press <kbd class="keycap">Enter</kbd> or <kbd class="keycap">K</kbd> for Wrong · Actually right? Press <kbd class="keycap">J</kbd>';
        }

        spellingFullCard.innerHTML = `
          <span class="full-hanzi">${escapeHtml(current.back)}</span>
          <span class="full-sep">·</span>
          <span class="full-pinyin">${escapeHtml(current.front)}</span>
          ${current.meaning ? `<span class="full-sep">·</span><span class="full-english">${escapeHtml(current.meaning)}</span>` : ''}
        `;
      } else {
        spellingInput.disabled = false;
        btnSpellingCheck.disabled = false;
        spellingFeedback.classList.add('hidden');
        spellingFeedback.classList.remove('is-correct', 'is-wrong');
      }
    } else if (mode === 'speaking') {
      speakingPromptBack.textContent = current.back;
      speakingPromptFront.textContent = current.front !== current.back ? current.front : '';
      speakingPromptMeaning.textContent = current.meaning || '';
      speakingPromptMeaning.classList.toggle('hidden', !hintsOn && !studyEditMode);
      applyTextLengthClass(speakingPromptBack, current.back);
      applyTextLengthClass(speakingPromptFront, current.front);
      applyTextLengthClass(speakingPromptMeaning, current.meaning);

      applyEditableState(speakingPromptBack, 'back');
      applyEditableState(speakingPromptFront, 'front');
      applyEditableState(speakingPromptMeaning, 'meaning');

      btnRecordVoice.classList.toggle('is-recording', isRecording);
      btnRecordLabel.textContent = isRecording ? 'Stop Recording' : 'Record & Verify';
      btnPlayRecording.disabled = !recordedAudioUrl || isRecording;

      if (speakingResult) {
        speakingFeedback.classList.remove('hidden', 'is-correct', 'is-wrong', 'is-close');
        if (speakingResult.status === 'match') {
          speakingFeedback.classList.add('is-correct');
          speakingVerdict.textContent = `Verified Match (${speakingResult.score}%)`;
          speakingComparison.innerHTML = `
            <div class="comp-row"><span class="comp-label">Heard:</span> <strong>${escapeHtml(speakingResult.heard)}</strong></div>
          `;
          speakingShortcutHint.innerHTML =
            'Press <kbd class="keycap">Enter</kbd> or <kbd class="keycap">J</kbd> for Right · <kbd class="keycap">K</kbd> for Wrong';
        } else if (speakingResult.status === 'close') {
          speakingFeedback.classList.add('is-close');
          speakingVerdict.textContent = `Close (${speakingResult.score}%) — Listen & Decide`;
          speakingComparison.innerHTML = `
            <div class="comp-row"><span class="comp-label">Heard:</span> <strong>${escapeHtml(speakingResult.heard)}</strong></div>
            <div class="comp-row"><span class="comp-label">Target:</span> <strong>${escapeHtml(speakingResult.target)}</strong></div>
          `;
          speakingShortcutHint.innerHTML =
            'Listen to Reference vs Your Recording · Press <kbd class="keycap">J</kbd> if you got it right, or <kbd class="keycap">K</kbd> for Wrong';
        } else if (speakingResult.status === 'mismatch') {
          speakingFeedback.classList.add('is-wrong');
          speakingVerdict.textContent = `Not a match (${speakingResult.score}%)`;
          speakingComparison.innerHTML = `
            <div class="comp-row"><span class="comp-label">Heard:</span> <strong>${escapeHtml(speakingResult.heard)}</strong></div>
            <div class="comp-row"><span class="comp-label">Target:</span> <strong>${escapeHtml(speakingResult.target)}</strong></div>
          `;
          speakingShortcutHint.innerHTML =
            'Press <kbd class="keycap">K</kbd> for Wrong · Actually said it right? Press <kbd class="keycap">J</kbd>';
        } else {
          speakingFeedback.classList.add('is-close');
          speakingVerdict.textContent = speakingResult.recognitionAvailable
            ? 'Recording saved (no speech text detected)'
            : 'Recording saved (manual comparison)';
          speakingComparison.innerHTML = `
            <div class="spelling-note">Play Reference and Play My Recording above to compare your pronunciation, then grade yourself with J or K.</div>
          `;
          speakingShortcutHint.innerHTML =
            'Press <kbd class="keycap">J</kbd> if you got it right · <kbd class="keycap">K</kbd> for Wrong';
        }
      } else {
        speakingFeedback.classList.add('hidden');
      }
    }
  }

  const isOverride =
    (mode === 'spelling' && spellingResult && !spellingResult.isCorrect) ||
    (mode === 'speaking' && speakingResult && !speakingResult.isCorrect);
  btnRightLabel.textContent = isOverride ? 'I got it right' : 'Right';
  btnWrongLabel.textContent = 'Wrong';
  btnRight.classList.toggle('btn-override', Boolean(isOverride));

  btnUndo.disabled = getUndoStack().length === 0;

  // Render clickable linear queue (timeline)
  const grad = userData.graduateEvery;
  queueGrid.innerHTML = cards
    .map((card, idx) => {
      const pos = idx + 1;
      const classes = ['slot', 'slot-clickable'];
      if (pos === 1) classes.push('is-current');
      else if (pos <= WORKING_SET_SIZE) classes.push('is-working');
      if (card.correct >= grad * 3) classes.push('streak-9');
      else if (card.correct >= grad * 2) classes.push('streak-6');
      else if (card.correct >= grad) classes.push('streak-3');
      else if (card.correct >= 1) classes.push('streak-1');
      if (card.uuid === lastMovedUuid) classes.push('is-moved');

      const word = isReverse || mode === 'speaking' ? card.back : card.front;
      const deleteBtnHtml =
        studyEditMode && cards.length > 1
          ? `<button type="button" class="slot-delete-btn" data-delete-slot="${idx}" title="Delete card #${pos}" aria-label="Delete card #${pos}">✕</button>`
          : '';
      return (
        `<div class="${classes.join(' ')}" data-slot-idx="${idx}" role="button" tabindex="0" title="Click to preview #${pos}">` +
        deleteBtnHtml +
        `<div class="slot-num">#${pos}</div>` +
        `<div class="slot-word">${escapeHtml(word)}</div>` +
        `</div>`
      );
    })
    .join('');

  queueGrid.querySelectorAll('[data-delete-slot]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = parseInt(btn.dataset.deleteSlot, 10);
      deleteStudyCardAt(idx);
    });
  });

  btnStudyDeleteCard.disabled = cards.length <= 1;

  queueGrid.querySelectorAll('[data-slot-idx]').forEach((slotEl) => {
    slotEl.addEventListener('click', () => {
      const idx = parseInt(slotEl.dataset.slotIdx, 10);
      openTimelinePopup(idx);
    });
    slotEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const idx = parseInt(slotEl.dataset.slotIdx, 10);
        openTimelinePopup(idx);
      }
    });
  });
}

/* ==================== TIMELINE QUICK-PREVIEW POPUP ==================== */

function openTimelinePopup(idx) {
  const cards = getActiveTrack();
  const card = cards[idx];
  if (!card) return;

  const isReverse = userData.direction === 'reverse';
  const hintsOn = userData.hintsEnabled !== false;
  previewPopupFlipped = false;
  timelinePopupInner.classList.remove('is-flipped');

  timelinePopupPos.textContent = `#${idx + 1} of ${cards.length}`;

  if (isReverse) {
    timelinePopupFrontMain.textContent = card.back;
    timelinePopupFrontSub.textContent = card.meaning || '';
    timelinePopupFrontSub.classList.toggle('hidden', !hintsOn || !card.meaning);

    timelinePopupBackMain.textContent = card.front;
    timelinePopupBackSub.textContent = card.back;
    timelinePopupBackSub.classList.remove('hidden');
    timelinePopupBackExtra.textContent = card.meaning || '';
    timelinePopupBackExtra.classList.toggle('hidden', !card.meaning);

    applyTextLengthClass(timelinePopupFrontMain, card.back);
    applyTextLengthClass(timelinePopupFrontSub, card.meaning);
    applyTextLengthClass(timelinePopupBackMain, card.front);
    applyTextLengthClass(timelinePopupBackSub, card.back);
  } else {
    timelinePopupFrontMain.textContent = card.front;
    timelinePopupFrontSub.textContent = '';
    timelinePopupFrontSub.classList.add('hidden');

    timelinePopupBackMain.textContent = card.back;
    timelinePopupBackSub.textContent = card.meaning || '';
    timelinePopupBackSub.classList.toggle('hidden', !card.meaning);
    timelinePopupBackExtra.textContent = '';
    timelinePopupBackExtra.classList.add('hidden');

    applyTextLengthClass(timelinePopupFrontMain, card.front);
    applyTextLengthClass(timelinePopupBackMain, card.back);
    applyTextLengthClass(timelinePopupBackSub, card.meaning);
  }

  timelinePopup.classList.remove('hidden');
}

function closeTimelinePopup() {
  timelinePopup.classList.add('hidden');
  previewPopupFlipped = false;
  timelinePopupInner.classList.remove('is-flipped');
}

btnCloseTimelinePopup.addEventListener('click', closeTimelinePopup);
timelinePopup.addEventListener('click', (e) => {
  if (e.target === timelinePopup) closeTimelinePopup();
});
timelinePopupCard.addEventListener('click', () => {
  previewPopupFlipped = !previewPopupFlipped;
  timelinePopupInner.classList.toggle('is-flipped', previewPopupFlipped);
});
timelinePopupCard.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    previewPopupFlipped = !previewPopupFlipped;
    timelinePopupInner.classList.toggle('is-flipped', previewPopupFlipped);
  }
});

/* ==================== STUDY EDIT MODE ACTIONS ==================== */

btnStudyEditFab.addEventListener('click', () => {
  studyEditMode = !studyEditMode;
  if (!studyEditMode) {
    studyNewCardForm.classList.add('hidden');
  }
  renderStudy();
});

editGraduateEvery.addEventListener('change', () => {
  const val = Math.min(10, Math.max(1, Math.round(Number(editGraduateEvery.value) || 3)));
  userData.graduateEvery = val;
  editGraduateEvery.value = String(val);
  persist();
  renderStudy();
});

btnStudyOpenNewCard.addEventListener('click', () => {
  const isHidden = studyNewCardForm.classList.toggle('hidden');
  if (!isHidden) {
    const cards = getActiveTrack();
    newCardFront.value = '';
    newCardBack.value = '';
    newCardMeaning.value = '';
    newCardPos.value = String(cards.length + 1);
    newCardPos.max = String(cards.length + 1);
    newCardFront.focus();
  }
});

btnCancelNewCard.addEventListener('click', () => {
  studyNewCardForm.classList.add('hidden');
});

function deleteStudyCardAt(idx) {
  const cards = getActiveTrack().map((c) => ({ ...c }));
  if (cards.length <= 1) return;
  if (idx < 0 || idx >= cards.length) return;

  const stack = getUndoStack();
  stack.push({
    cards: cards.map((c) => ({ ...c })),
    flipped,
    lastMovedUuid
  });
  if (stack.length > 200) stack.shift();

  const [removed] = cards.splice(idx, 1);
  setActiveTrack(cards);

  const deck = getActiveDeck();
  if (!deck.builtIn && userData.customDecks?.[deck.id] && userData.customDecks[deck.id].cards.length > 1) {
    const customCards = userData.customDecks[deck.id].cards;
    const matchIdx = customCards.findIndex(
      (c) => (removed.id && c.id === removed.id) || (c.front === removed.front && c.back === removed.back)
    );
    if (matchIdx !== -1) customCards.splice(matchIdx, 1);
  }

  resetCardTransientState();
  persist();
  renderStudy();
}

btnStudyDeleteCard.addEventListener('click', () => {
  deleteStudyCardAt(0);
});

studyNewCardForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const front = newCardFront.value.trim();
  const back = newCardBack.value.trim();
  const meaning = newCardMeaning.value.trim();
  if (!front && !back) return;

  const cards = getActiveTrack().map((c) => ({ ...c }));
  const deck = getActiveDeck();
  const activeSec = getActiveSectionId(deck);

  const [newCard] = createDeckCards([
    {
      id: `live-${Date.now().toString(36)}`,
      front: front || back,
      back: back || front,
      meaning,
      section: activeSec !== 'all' ? activeSec : 'all'
    }
  ]);

  const rawPos = parseInt(newCardPos.value, 10);
  const insertIdx =
    Number.isInteger(rawPos) && rawPos >= 1
      ? Math.min(cards.length, rawPos - 1)
      : cards.length;

  // Inserts at insertIdx, pushing existing card at pos -> pos+1, etc.
  cards.splice(insertIdx, 0, newCard);
  setActiveTrack(cards);

  // Also add to custom deck definition if applicable
  if (!deck.builtIn && userData.customDecks?.[deck.id]) {
    userData.customDecks[deck.id].cards.splice(
      Math.min(userData.customDecks[deck.id].cards.length, insertIdx),
      0,
      {
        id: newCard.id,
        front: newCard.front,
        back: newCard.back,
        meaning: newCard.meaning,
        speechText: newCard.speechText,
        section: newCard.section
      }
    );
  }

  lastMovedUuid = newCard.uuid;
  studyNewCardForm.classList.add('hidden');
  persist();
  renderStudy();
});

/* ==================== CORE STUDY ACTIONS ==================== */

function flipCard() {
  if (userData.studyMode !== 'flashcard') return;
  flipped = !flipped;
  renderStudy();
}

function checkCurrentSpelling() {
  const deck = getActiveDeck();
  const current = getActiveTrack()[0];
  if (!current) return;

  const typed = spellingInput.value.trim();
  const res = checkSpellingAnswer(typed, current, userData.direction, deck);
  spellingResult = {
    isCorrect: res.isCorrect,
    typed,
    expected: res.expected,
    note: res.note
  };
  spellingInput.blur();
  renderStudy();
}

async function toggleVoiceRecording() {
  const deck = getActiveDeck();
  const current = getActiveTrack()[0];
  if (!current) return;

  if (isRecording && speakingSession) {
    speakingSession.stop();
    return;
  }

  if (!isMediaRecorderSupported && !isSpeechRecognitionSupported) {
    speakingError.textContent = 'Voice recording is not supported in this browser. Try Chrome, Edge, or Safari.';
    return;
  }

  speakingError.textContent = '';
  speakingResult = null;
  if (recordedAudioUrl) {
    URL.revokeObjectURL(recordedAudioUrl);
    recordedAudioUrl = null;
  }

  isRecording = true;
  speakingLiveBox.classList.remove('hidden');
  speakingLiveText.textContent = 'Listening… speak clearly now.';
  renderStudy();

  const session = await startSpeakingSession({
    lang: deck.language || 'zh-CN',
    onInterim: (text) => {
      speakingLiveText.textContent = `Hearing: "${text}"`;
    },
    onComplete: ({ audioUrl, transcripts, recognitionAvailable }) => {
      isRecording = false;
      speakingSession = null;
      speakingLiveBox.classList.add('hidden');
      recordedAudioUrl = audioUrl || null;
      const verified = verifySpokenAnswer(transcripts, current, deck);
      speakingResult = { ...verified, recognitionAvailable };
      renderStudy();
    },
    onError: (msg) => {
      isRecording = false;
      speakingSession = null;
      speakingLiveBox.classList.add('hidden');
      speakingError.textContent = msg;
      renderStudy();
    }
  });

  if (session) {
    speakingSession = session;
  }
}

async function handlePlayReference(slow = false) {
  const deck = getActiveDeck();
  const current = getActiveTrack()[0];
  if (!current) return;
  try {
    await playReferenceAudio(current, deck, { slow });
  } catch (err) {
    speakingError.textContent = err?.message || 'Unable to play reference audio.';
  }
}

function answer(isRight) {
  const cards = getActiveTrack();
  if (!cards.length) return;

  stopActiveRecordingAndAudio();

  const stack = getUndoStack();
  stack.push({
    cards: cards.map((c) => ({ ...c })),
    flipped,
    lastMovedUuid
  });
  if (stack.length > 200) stack.shift();

  const result = step(cards, isRight, userData.multiplier, userData.graduateEvery);
  setActiveTrack(result.cards);
  resetCardTransientState();
  lastMovedUuid = result.movedUuid;

  persist();
  renderStudy();
  focusSpellingIfNeeded();
}

function undo() {
  const stack = getUndoStack();
  if (!stack.length) return;
  stopActiveRecordingAndAudio();
  const prev = stack.pop();
  setActiveTrack(prev.cards);
  resetCardTransientState();
  flipped = prev.flipped;
  lastMovedUuid = prev.lastMovedUuid;

  persist();
  renderStudy();
  focusSpellingIfNeeded();
}

function resetCurrentDeck() {
  const deck = getActiveDeck();
  const sec = getActiveSectionId(deck);
  if (!confirm(`Reset all progress for "${deck.title}"? You can restore it until you leave this deck.`)) {
    return;
  }
  const cards = getActiveTrack();
  resetSnapshot = {
    deckId: deck.id,
    sectionId: sec,
    direction: userData.direction,
    cards: cards.map((c) => ({ ...c })),
    flipped,
    lastMovedUuid
  };
  setActiveTrack(createDeckCards(getSectionCards(deck, sec)));
  resetCardTransientState();
  btnRestoreDeck.classList.remove('hidden');
  persist();
  renderStudy();
  focusSpellingIfNeeded();
}

function restoreResetDeck() {
  if (!resetSnapshot) return;
  const deck = getActiveDeck();
  const sec = getActiveSectionId(deck);
  if (
    resetSnapshot.deckId === deck.id &&
    resetSnapshot.sectionId === sec &&
    resetSnapshot.direction === userData.direction
  ) {
    setActiveTrack(resetSnapshot.cards.map((c) => ({ ...c })));
    resetCardTransientState();
    flipped = resetSnapshot.flipped;
    lastMovedUuid = resetSnapshot.lastMovedUuid;
    persist();
  }
  clearResetSnapshot();
  renderStudy();
  focusSpellingIfNeeded();
}

/* ==================== EVENT LISTENERS ==================== */

document.querySelectorAll('[data-reverse-toggle]').forEach((btn) => {
  btn.addEventListener('click', () => {
    userData.direction = userData.direction === 'reverse' ? 'forward' : 'reverse';
    clearResetSnapshot();
    resetCardTransientState();
    persist();
    if (currentView === 'home') renderHome();
    else if (currentView === 'study') {
      renderStudy();
      focusSpellingIfNeeded();
    }
  });
});

btnToggleHints.addEventListener('click', () => {
  userData.hintsEnabled = userData.hintsEnabled === false;
  if (!userData.hintsEnabled) spellingHintVisible = false;
  persist();
  renderStudy();
  focusSpellingIfNeeded();
});

document.querySelectorAll('[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const nextMode = btn.dataset.mode;
    if (nextMode === userData.studyMode) return;
    userData.studyMode = nextMode;
    resetCardTransientState();
    persist();
    if (currentView === 'home') renderHome();
    else if (currentView === 'study') {
      renderStudy();
      focusSpellingIfNeeded();
    }
  });
});

btnBackHome.addEventListener('click', () => showView('home'));

deckSelect.addEventListener('change', () => {
  userData.activeDeckId = deckSelect.value;
  const deck = getActiveDeck();
  enforceDeckConstraints(deck);
  selectedAccentPalette =
    deck.accentSet && ACCENT_PALETTES[deck.accentSet]
      ? deck.accentSet
      : inferAccentSet(deck.language);
  clearResetSnapshot();
  resetCardTransientState();
  populateStudyDropdowns();
  renderAccentBar();
  persist();
  renderStudy();
  focusSpellingIfNeeded();
});

sectionSelect.addEventListener('change', () => {
  const deck = getActiveDeck();
  setActiveSectionId(deck.id, sectionSelect.value);
  clearResetSnapshot();
  resetCardTransientState();
  persist();
  renderStudy();
  focusSpellingIfNeeded();
});

btnResetDeck.addEventListener('click', resetCurrentDeck);
btnRestoreDeck.addEventListener('click', restoreResetDeck);
btnRight.addEventListener('click', () => answer(true));
btnWrong.addEventListener('click', () => answer(false));
btnUndo.addEventListener('click', undo);

multiplierSlider.addEventListener('input', () => {
  userData.multiplier = parseFloat(multiplierSlider.value);
  multiplierValue.textContent = userData.multiplier.toFixed(1) + '×';
  persist();
});

// Audio & Speaking buttons
btnFlashcardAudioFront.addEventListener('click', (e) => {
  e.stopPropagation();
  handlePlayReference(false);
});
btnFlashcardAudioBack.addEventListener('click', (e) => {
  e.stopPropagation();
  handlePlayReference(false);
});
btnSpellingAudio.addEventListener('click', () => handlePlayReference(false));
btnRecordVoice.addEventListener('click', toggleVoiceRecording);
btnPlayReference.addEventListener('click', () => handlePlayReference(false));
btnPlayReferenceSlow.addEventListener('click', () => handlePlayReference(true));
btnPlayRecording.addEventListener('click', () => playAudioUrl(recordedAudioUrl));

// Spelling form & hint
spellingForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!spellingResult) checkCurrentSpelling();
});

btnSpellingHint.addEventListener('click', () => {
  spellingHintVisible = !spellingHintVisible;
  renderStudy();
  focusSpellingIfNeeded();
});

// Tap / Click & Touch Swipe on Flashcard
let touchStartX = 0;
let touchStartY = 0;
let touchDeltaX = 0;
let isSwiping = false;
let suppressNextClick = false;

flashcardEl.addEventListener('click', (e) => {
  if (studyEditMode && e.target && e.target.isContentEditable) return;
  if (suppressNextClick) {
    suppressNextClick = false;
    return;
  }
  flipCard();
});

flashcardEl.addEventListener(
  'touchstart',
  (e) => {
    if (studyEditMode || e.touches.length !== 1) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
    touchDeltaX = 0;
    isSwiping = false;
  },
  { passive: true }
);

flashcardEl.addEventListener(
  'touchmove',
  (e) => {
    if (studyEditMode || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - touchStartX;
    const dy = e.touches[0].clientY - touchStartY;
    if (!isSwiping && Math.abs(dx) > 16 && Math.abs(dx) > Math.abs(dy)) {
      isSwiping = true;
    }
    if (isSwiping) {
      touchDeltaX = dx;
      flashcardEl.style.transform = `translateX(${dx * 0.35}px)`;
      flashcardEl.classList.toggle('swiping-right', dx > 45);
      flashcardEl.classList.toggle('swiping-left', dx < -45);
    }
  },
  { passive: true }
);

flashcardEl.addEventListener('touchend', () => {
  flashcardEl.style.transform = '';
  flashcardEl.classList.remove('swiping-right', 'swiping-left');
  if (isSwiping) {
    suppressNextClick = true;
    if (touchDeltaX > 65) answer(true);
    else if (touchDeltaX < -65) answer(false);
  }
  isSwiping = false;
  touchDeltaX = 0;
});

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
  if (!deckSettingsModal.classList.contains('hidden')) {
    if (e.key === 'Escape') closeDeckSettings();
    return;
  }
  if (!timelinePopup.classList.contains('hidden')) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeTimelinePopup();
    }
    return;
  }
  if (!cardFormatModal.classList.contains('hidden')) {
    if (e.key === 'Escape') closeCardFormatModal();
    return;
  }
  if (!wizardModal.classList.contains('hidden')) {
    if (e.key === 'Escape') closeWizard();
    return;
  }
  if (currentView !== 'study') return;

  const target = e.target;
  const tag = target && target.tagName ? target.tagName.toLowerCase() : '';
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || (target && target.isContentEditable)) {
    return;
  }

  const key = e.key.toLowerCase();

  if (userData.studyMode === 'spelling') {
    if (spellingResult) {
      if (key === 'j') {
        e.preventDefault();
        answer(true);
      } else if (key === 'k') {
        e.preventDefault();
        answer(false);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        answer(spellingResult.isCorrect);
      } else if (key === 'u') {
        e.preventDefault();
        undo();
      }
    } else if (key === 'u') {
      e.preventDefault();
      undo();
    }
    return;
  }

  if (userData.studyMode === 'speaking') {
    if (e.key === ' ') {
      e.preventDefault();
      toggleVoiceRecording();
    } else if (key === 'j') {
      e.preventDefault();
      answer(true);
    } else if (key === 'k') {
      e.preventDefault();
      answer(false);
    } else if (e.key === 'Enter' && speakingResult) {
      e.preventDefault();
      answer(speakingResult.isCorrect);
    } else if (key === 'u') {
      e.preventDefault();
      undo();
    }
    return;
  }

  // Flashcard mode
  if (e.key === ' ') {
    e.preventDefault();
    flipCard();
  } else if (key === 'j') {
    e.preventDefault();
    answer(true);
  } else if (key === 'k') {
    e.preventDefault();
    answer(false);
  } else if (key === 'u') {
    e.preventDefault();
    undo();
  }
});

/* ==================== WHOLE DECK SETTINGS MODAL ==================== */

function updateDsConditionalFields() {
  const needsLang = dsOptSpelling.checked || dsOptSpeaking.checked;
  dsLangField.classList.toggle('hidden', !needsLang);
  dsToneField.classList.toggle('hidden', !dsOptSpelling.checked);
}

function hideDsConfirmations() {
  dsConfirmReset.classList.add('hidden');
  dsConfirmDelete.classList.add('hidden');
}

function openDeckSettings(deckId) {
  const deck = getDecksMap()[deckId];
  if (!deck) return;
  settingsDeckId = deck.id;
  dsModalTitle.textContent = deck.title;
  dsTitle.value = deck.title || '';
  dsSubtitle.value = deck.subtitle || '';
  dsOptFlashcard.checked = deck.enabledModes.flashcard !== false;
  dsOptSpelling.checked = deck.enabledModes.spelling !== false;
  dsOptSpeaking.checked = deck.enabledModes.speaking !== false;
  dsOptReverse.checked = deck.enabledModes.reverse !== false;
  dsFrontLabel.value = deck.frontLabel || 'Front';
  dsBackLabel.value = deck.backLabel || 'Back';
  dsLanguage.value = deck.language || 'en-US';
  dsAccentSet.value = deck.accentSet || 'none';
  dsGraduateEvery.value = String(userData.graduateEvery || 3);
  dsError.textContent = '';
  dsConfirmResetName.textContent = `"${deck.title}"`;
  dsConfirmDeleteName.textContent = `"${deck.title}"`;
  hideDsConfirmations();
  updateDsConditionalFields();
  deckSettingsModal.classList.remove('hidden');
}

function closeDeckSettings() {
  deckSettingsModal.classList.add('hidden');
  hideDsConfirmations();
  settingsDeckId = null;
}

dsOptSpelling.addEventListener('change', updateDsConditionalFields);
dsOptSpeaking.addEventListener('change', updateDsConditionalFields);
btnCloseDs.addEventListener('click', closeDeckSettings);
deckSettingsModal.addEventListener('click', (e) => {
  if (e.target === deckSettingsModal) closeDeckSettings();
});

btnStudyDeckSettings.addEventListener('click', () => {
  const deck = getActiveDeck();
  if (deck) openDeckSettings(deck.id);
});

dsForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!settingsDeckId) return;
  const deck = getDecksMap()[settingsDeckId];
  if (!deck) return;
  dsError.textContent = '';

  const title = dsTitle.value.trim();
  if (!title) {
    dsError.textContent = 'Deck name cannot be empty.';
    return;
  }

  const enabledModes = {
    flashcard: dsOptFlashcard.checked,
    spelling: dsOptSpelling.checked,
    speaking: dsOptSpeaking.checked,
    reverse: dsOptReverse.checked
  };
  if (!enabledModes.flashcard && !enabledModes.spelling && !enabledModes.speaking) {
    dsError.textContent = 'Enable at least one study mode (Flashcards, Spelling, or Speaking).';
    return;
  }

  const needsLang = enabledModes.spelling || enabledModes.speaking;
  const updatedRaw = {
    ...deck,
    id: deck.id,
    title,
    subtitle: dsSubtitle.value.trim(),
    frontLabel: dsFrontLabel.value.trim() || 'Front',
    backLabel: dsBackLabel.value.trim() || 'Back',
    language: needsLang ? dsLanguage.value : deck.language || 'en-US',
    accentSet: enabledModes.spelling ? dsAccentSet.value : 'none',
    enabledModes,
    builtIn: false
  };

  userData.graduateEvery = Math.min(10, Math.max(1, Math.round(Number(dsGraduateEvery.value) || 3)));
  if (!userData.customDecks) userData.customDecks = {};
  userData.customDecks[deck.id] = normalizeDeck(updatedRaw);
  persist();
  closeDeckSettings();

  if (currentView === 'study') {
    populateStudyDropdowns();
    renderAccentBar();
    renderStudy();
  } else {
    renderHome();
    showHomeToast(`Updated settings for "${title}".`);
  }
});

btnDsEditCards.addEventListener('click', () => {
  if (!settingsDeckId) return;
  const deck = getDecksMap()[settingsDeckId];
  if (!deck) return;
  closeDeckSettings();
  openFullPageEditor(deck, false);
});

btnDsDuplicate.addEventListener('click', () => {
  if (!settingsDeckId) return;
  const deck = getDecksMap()[settingsDeckId];
  if (!deck) return;
  const copyId = `${slugify(deck.title)}-copy-${Date.now().toString(36)}`;
  const copyDeck = normalizeDeck({
    ...deck,
    id: copyId,
    title: `${deck.title} (Copy)`,
    builtIn: false,
    cards: deck.cards.map((c) => ({ ...c }))
  });
  if (!userData.customDecks) userData.customDecks = {};
  userData.customDecks[copyDeck.id] = copyDeck;
  setActiveSectionId(copyDeck.id, 'all');
  persist();
  closeDeckSettings();
  if (currentView === 'study') {
    populateStudyDropdowns();
  } else {
    renderHome();
    showHomeToast(`Duplicated "${deck.title}" as "${copyDeck.title}".`);
  }
});

btnDsExport.addEventListener('click', async () => {
  if (!settingsDeckId) return;
  const deck = getDecksMap()[settingsDeckId];
  if (!deck) return;
  try {
    await exportDeckZip(deck);
    if (currentView === 'home') showHomeToast(`Exported "${deck.title}" as ${deck.id}.srsl`);
  } catch (err) {
    dsError.textContent = err?.message || 'Failed to export deck.';
  }
});

// Danger Zone: Reset All Progress (with inline confirmation)
btnDsResetProgress.addEventListener('click', () => {
  dsConfirmDelete.classList.add('hidden');
  dsConfirmReset.classList.remove('hidden');
});
btnDsCancelReset.addEventListener('click', () => {
  dsConfirmReset.classList.add('hidden');
});
btnDsConfirmReset.addEventListener('click', () => {
  if (!settingsDeckId) return;
  const id = settingsDeckId;
  const deck = getDecksMap()[id];
  Object.keys(userData.progress || {}).forEach((k) => {
    if (k.startsWith(`${id}::`)) delete userData.progress[k];
  });
  clearResetSnapshot();
  resetCardTransientState();
  persist();
  closeDeckSettings();
  if (currentView === 'study') {
    renderStudy();
  } else {
    renderHome();
    if (deck) showHomeToast(`Reset all progress for "${deck.title}".`);
  }
});

// Danger Zone: Delete Deck (with inline confirmation, works for ANY deck)
btnDsDeleteDeck.addEventListener('click', () => {
  dsConfirmReset.classList.add('hidden');
  dsConfirmDelete.classList.remove('hidden');
});
btnDsCancelDelete.addEventListener('click', () => {
  dsConfirmDelete.classList.add('hidden');
});
btnDsConfirmDelete.addEventListener('click', async () => {
  if (!settingsDeckId) return;
  const id = settingsDeckId;
  const deck = getDecksMap()[id];
  const title = deck ? deck.title : id;

  if (userData.customDecks && userData.customDecks[id]) {
    delete userData.customDecks[id];
  }
  if (!Array.isArray(userData.deletedBuiltInDecks)) {
    userData.deletedBuiltInDecks = [];
  }
  if (!userData.deletedBuiltInDecks.includes(id)) {
    userData.deletedBuiltInDecks.push(id);
  }
  Object.keys(userData.progress || {}).forEach((k) => {
    if (k.startsWith(`${id}::`)) delete userData.progress[k];
  });
  await deleteDeckAudio(id);

  const remainingIds = Object.keys(getDecksMap());
  if (userData.activeDeckId === id) {
    userData.activeDeckId = remainingIds[0] || '';
  }

  persist();
  closeDeckSettings();
  showView('home');
  showHomeToast(`Deleted "${title}".`);
});

/* ==================== BOOTSTRAP ==================== */

function init() {
  ensureChineseDeckInLocalStorage();
  userData = loadLocal(null);
  showView('home');
}

init();
