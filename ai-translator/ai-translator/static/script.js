/**
 * AI Translator — script.js
 * Handles translation requests, UI state, dark mode, history, copy, and swap.
 */

/* ── DOM refs ─────────────────────────────────────────── */
const sourceText   = document.getElementById('sourceText');
const targetLang   = document.getElementById('targetLang');
const translateBtn = document.getElementById('translateBtn');
const spinner      = document.getElementById('spinner');
const resultBox    = document.getElementById('resultBox');
const resultWrap   = document.getElementById('resultWrap');
const copyBtn      = document.getElementById('copyBtn');
const errorBanner  = document.getElementById('errorBanner');
const charCount    = document.getElementById('charCount');
const swapBtn      = document.getElementById('swapBtn');
const themeToggle  = document.getElementById('themeToggle');
const themeIcon    = themeToggle.querySelector('.theme-icon');
const historySection = document.getElementById('historySection');
const historyList    = document.getElementById('historyList');
const clearHistory   = document.getElementById('clearHistory');

const MAX_CHARS  = 5000;
const MAX_HISTORY = 5;
const HISTORY_KEY = 'ai_translator_history';

/* ── State ────────────────────────────────────────────── */
let lastTranslatedText = '';   // track current result for swap

/* ══════════════════════════════════════════════════════
   DARK / LIGHT MODE
══════════════════════════════════════════════════════ */
function applyTheme(isDark) {
  document.body.classList.toggle('light', !isDark);
  themeIcon.textContent = isDark ? '☀️' : '🌙';
  localStorage.setItem('theme', isDark ? 'dark' : 'light');
}

// Restore on load
(function initTheme() {
  const saved = localStorage.getItem('theme');
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(saved ? saved === 'dark' : prefersDark);
})();

themeToggle.addEventListener('click', () => {
  const isDark = document.body.classList.contains('light');
  applyTheme(isDark);
});

/* ══════════════════════════════════════════════════════
   CHARACTER COUNT
══════════════════════════════════════════════════════ */
sourceText.addEventListener('input', () => {
  const len = sourceText.value.length;
  charCount.textContent = `${len.toLocaleString()} / ${MAX_CHARS.toLocaleString()}`;
  charCount.classList.toggle('warn', len > MAX_CHARS * 0.9);
});

/* ══════════════════════════════════════════════════════
   TRANSLATION
══════════════════════════════════════════════════════ */
translateBtn.addEventListener('click', handleTranslate);

// Allow Ctrl/Cmd+Enter to translate
sourceText.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') handleTranslate();
});

async function handleTranslate() {
  const text = sourceText.value.trim();
  const lang = targetLang.value;

  // ── Frontend validation ──
  if (!text) {
    showError('Please enter some text to translate.');
    sourceText.focus();
    return;
  }
  if (text.length > MAX_CHARS) {
    showError(`Text must be ${MAX_CHARS.toLocaleString()} characters or fewer.`);
    return;
  }

  setLoading(true);
  clearError();
  setResult('');

  try {
    const response = await fetch('/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, target_language: lang }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || `Server error (${response.status}).`);
    }

    const translated = data.translated_text;
    setResult(translated);
    lastTranslatedText = translated;
    addToHistory(text, translated, lang);

  } catch (err) {
    if (err.name === 'TypeError') {
      // Network error (offline, CORS, etc.)
      showError('Network error — could not reach the server. Check your connection.');
    } else {
      showError(err.message);
    }
  } finally {
    setLoading(false);
  }
}

/* ── UI helpers ───────────────────────────────────────── */
function setLoading(active) {
  translateBtn.disabled = active;
  spinner.classList.toggle('active', active);
  translateBtn.querySelector('.btn-label').textContent = active ? 'Translating…' : 'Translate';
}

function setResult(text) {
  if (text) {
    resultBox.textContent = text;
    copyBtn.hidden = false;
  } else {
    resultBox.innerHTML = '<span class="result-placeholder">Your translation will appear here.</span>';
    copyBtn.hidden = true;
  }
  copyBtn.textContent = '📋 Copy';
  copyBtn.classList.remove('copied');
}

function showError(msg) {
  errorBanner.textContent = msg;
  errorBanner.hidden = false;
}

function clearError() {
  errorBanner.hidden = true;
  errorBanner.textContent = '';
}

/* ══════════════════════════════════════════════════════
   COPY BUTTON
══════════════════════════════════════════════════════ */
copyBtn.addEventListener('click', async () => {
  const text = resultBox.textContent;
  if (!text) return;

  try {
    await navigator.clipboard.writeText(text);
    copyBtn.textContent = '✅ Copied!';
    copyBtn.classList.add('copied');
    setTimeout(() => {
      copyBtn.textContent = '📋 Copy';
      copyBtn.classList.remove('copied');
    }, 2000);
  } catch {
    // Fallback for older browsers
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    copyBtn.textContent = '✅ Copied!';
    setTimeout(() => { copyBtn.textContent = '📋 Copy'; }, 2000);
  }
});

/* ══════════════════════════════════════════════════════
   SWAP BUTTON
   Moves the translated text back into the source field.
══════════════════════════════════════════════════════ */
swapBtn.addEventListener('click', () => {
  if (!lastTranslatedText) return;

  sourceText.value = lastTranslatedText;
  // Fire input event to update char count
  sourceText.dispatchEvent(new Event('input'));

  // Clear result
  lastTranslatedText = '';
  setResult('');
  clearError();
  sourceText.focus();
});

/* ══════════════════════════════════════════════════════
   TRANSLATION HISTORY (localStorage, last 5)
══════════════════════════════════════════════════════ */
function loadHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
  } catch {
    return [];
  }
}

function saveHistory(items) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(items));
}

function addToHistory(source, translated, lang) {
  const items = loadHistory();
  const entry = {
    source: source.slice(0, 120),        // truncate for storage
    translated: translated.slice(0, 120),
    lang,
    ts: Date.now(),
  };
  // Avoid duplicate consecutive entries
  if (items[0]?.source === entry.source && items[0]?.lang === entry.lang) return;

  items.unshift(entry);
  if (items.length > MAX_HISTORY) items.length = MAX_HISTORY;
  saveHistory(items);
  renderHistory(items);
}

function renderHistory(items) {
  historyList.innerHTML = '';

  if (!items.length) {
    historySection.hidden = true;
    return;
  }

  historySection.hidden = false;

  items.forEach((item) => {
    const li = document.createElement('li');
    li.className = 'history-item';
    li.title = 'Click to restore';
    li.innerHTML = `
      <div class="history-meta">→ ${escapeHtml(item.lang)}</div>
      <div class="history-source">${escapeHtml(item.source)}</div>
      <div class="history-translated">${escapeHtml(item.translated)}</div>
    `;
    li.addEventListener('click', () => {
      sourceText.value = item.source;
      sourceText.dispatchEvent(new Event('input'));
      targetLang.value = item.lang;
      setResult(item.translated);
      lastTranslatedText = item.translated;
      clearError();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    historyList.appendChild(li);
  });
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

clearHistory.addEventListener('click', () => {
  saveHistory([]);
  renderHistory([]);
});

// Render on page load
renderHistory(loadHistory());
