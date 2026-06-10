/**
 * AI Translator — chat.js
 * Handles the floating chatbot widget + persona / system-prompt customization.
 */

/* ── DOM refs ─────────────────────────────────────────── */
const chatFab         = document.getElementById('chatFab');
const chatFabIcon     = document.getElementById('chatFabIcon');
const chatPanel       = document.getElementById('chatPanel');
const chatMessages    = document.getElementById('chatMessages');
const chatInput       = document.getElementById('chatInput');
const chatSendBtn     = document.getElementById('chatSendBtn');
const chatCloseBtn    = document.getElementById('chatCloseBtn');
const chatResetBtn    = document.getElementById('chatResetBtn');
const chatSettingsBtn = document.getElementById('chatSettingsBtn');
const chatTyping      = document.getElementById('chatTyping');
const chatStatus      = document.getElementById('chatStatus');
const chatUnread      = document.getElementById('chatUnread');
const chatPersonaName = document.getElementById('chatPersonaName');

// Persona panel
const personaPanel     = document.getElementById('personaPanel');
const personaSelect    = document.getElementById('personaSelect');
const personaPrompt    = document.getElementById('personaPrompt');
const personaCharCount = document.getElementById('personaCharCount');
const personaSaveBtn   = document.getElementById('personaSaveBtn');
const personaCancelBtn = document.getElementById('personaCancelBtn');

/* ── State ────────────────────────────────────────────── */
let isOpen          = false;
let sessionId       = null;
let isThinking      = false;
let isSettingsOpen  = false;
let activePersonaId = 'default';
let activePersonaLabel = '🤖 General Assistant';

/* ══════════════════════════════════════════════════════
   OPEN / CLOSE CHAT PANEL
══════════════════════════════════════════════════════ */
function openChat() {
  isOpen = true;
  chatPanel.classList.add('visible');
  chatPanel.setAttribute('aria-hidden', 'false');
  chatFab.classList.add('open');
  chatFabIcon.textContent = '✕';
  chatUnread.hidden = true;
  setTimeout(() => chatInput.focus(), 200);
}

function closeChat() {
  isOpen = false;
  chatPanel.classList.remove('visible');
  chatPanel.setAttribute('aria-hidden', 'true');
  chatFab.classList.remove('open');
  chatFabIcon.textContent = '💬';
  if (isSettingsOpen) closeSettings();
}

chatFab.addEventListener('click', () => (isOpen ? closeChat() : openChat()));
chatCloseBtn.addEventListener('click', closeChat);

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && isOpen) {
    if (isSettingsOpen) closeSettings();
    else closeChat();
  }
});

/* ══════════════════════════════════════════════════════
   PERSONA SETTINGS PANEL
══════════════════════════════════════════════════════ */

// Load presets from server and populate the dropdown
async function loadPresets() {
  try {
    const res  = await fetch('/chat/presets');
    const data = await res.json();
    personaSelect.innerHTML = '';
    data.presets.forEach((p) => {
      const opt = document.createElement('option');
      opt.value       = p.id;
      opt.textContent = p.label;
      opt.dataset.prompt = p.prompt;
      personaSelect.appendChild(opt);
    });
    // Set active selection
    personaSelect.value = activePersonaId;
    syncPromptTextarea();
  } catch {
    // Silently fail — user can still type a custom prompt
  }
}

// When preset changes, fill the textarea
personaSelect.addEventListener('change', syncPromptTextarea);

function syncPromptTextarea() {
  const selected = personaSelect.options[personaSelect.selectedIndex];
  if (selected && selected.dataset.prompt) {
    personaPrompt.value = selected.dataset.prompt;
  } else {
    personaPrompt.value = '';
  }
  updatePersonaCharCount();
}

// Live character count in persona textarea
personaPrompt.addEventListener('input', () => {
  // Switch to "custom" preset whenever the user edits text
  if (personaSelect.value !== 'custom') {
    personaSelect.value = 'custom';
  }
  updatePersonaCharCount();
});

function updatePersonaCharCount() {
  const len = personaPrompt.value.length;
  personaCharCount.textContent = `${len} / 1000`;
  personaCharCount.classList.toggle('warn', len > 900);
}

// Open settings panel
function openSettings() {
  isSettingsOpen = true;
  personaPanel.hidden = false;
  chatSettingsBtn.classList.add('persona-active');
  // Sync current selection
  personaSelect.value = activePersonaId;
  syncPromptTextarea();
}

// Close settings panel
function closeSettings() {
  isSettingsOpen = false;
  personaPanel.hidden = true;
  chatSettingsBtn.classList.remove('persona-active');
}

chatSettingsBtn.addEventListener('click', () => {
  if (isSettingsOpen) closeSettings();
  else openSettings();
});

personaCancelBtn.addEventListener('click', closeSettings);

// Save / apply persona
personaSaveBtn.addEventListener('click', async () => {
  const prompt = personaPrompt.value.trim();
  if (!prompt) {
    personaPrompt.focus();
    return;
  }

  personaSaveBtn.disabled = true;
  personaSaveBtn.textContent = 'Applying…';

  try {
    const res = await fetch('/chat/persona', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: sessionId, prompt }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to apply persona.');

    // Update local state
    sessionId = data.session_id;
    activePersonaId = personaSelect.value;
    const selected = personaSelect.options[personaSelect.selectedIndex];
    activePersonaLabel = selected ? selected.textContent : '✏️ Custom';

    // Update header to show active persona name
    updatePersonaHeader();

    // Close settings and clear messages with a notice
    closeSettings();
    chatMessages.innerHTML = '';
    appendMessage('ai',
      `✅ Persona applied: ${activePersonaLabel}\n\nConversation reset. How can I help you?`
    );

  } catch (err) {
    appendMessage('ai', `⚠️ ${err.message}`);
  } finally {
    personaSaveBtn.disabled = false;
    personaSaveBtn.textContent = 'Apply Persona';
  }
});

function updatePersonaHeader() {
  // Show persona name + a small badge if it's not the default
  if (activePersonaId === 'default') {
    chatPersonaName.innerHTML = 'AI Assistant';
    chatSettingsBtn.classList.remove('persona-active');
  } else {
    chatPersonaName.innerHTML =
      `AI Assistant <span class="persona-badge">${activePersonaLabel.replace(/^.+?\s/, '')}</span>`;
    chatSettingsBtn.classList.add('persona-active');
  }
}

/* ══════════════════════════════════════════════════════
   SEND MESSAGE
══════════════════════════════════════════════════════ */
chatSendBtn.addEventListener('click', sendMessage);

chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

// Auto-grow textarea
chatInput.addEventListener('input', () => {
  chatInput.style.height = 'auto';
  chatInput.style.height = Math.min(chatInput.scrollHeight, 120) + 'px';
});

async function sendMessage() {
  const text = chatInput.value.trim();
  if (!text || isThinking) return;

  appendMessage('user', text);
  chatInput.value = '';
  chatInput.style.height = 'auto';

  // Close settings panel if open (keep focus on chat)
  if (isSettingsOpen) closeSettings();

  setThinking(true);

  try {
    const res = await fetch('/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: text, session_id: sessionId }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Error ${res.status}`);

    sessionId = data.session_id;
    appendMessage('ai', data.reply);

    if (!isOpen) chatUnread.hidden = false;

  } catch (err) {
    const msg = err.name === 'TypeError'
      ? 'Network error — could not reach the server.'
      : err.message;
    appendMessage('ai', `⚠️ ${msg}`);
  } finally {
    setThinking(false);
  }
}

/* ══════════════════════════════════════════════════════
   RESET CONVERSATION
══════════════════════════════════════════════════════ */
chatResetBtn.addEventListener('click', async () => {
  if (!confirm('Clear this conversation? (Persona will be kept)')) return;

  if (sessionId) {
    await fetch('/chat/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: sessionId }),
    }).catch(() => {});
    // Keep sessionId — server retains the persona for it
  }

  chatMessages.innerHTML = '';
  appendMessage('ai', `🗑 Conversation cleared. Persona is still: ${activePersonaLabel}`);
});

/* ══════════════════════════════════════════════════════
   HELPERS
══════════════════════════════════════════════════════ */
function appendMessage(role, text) {
  const wrap   = document.createElement('div');
  wrap.className = `chat-msg ${role}`;

  const bubble = document.createElement('div');
  bubble.className = 'chat-bubble';
  bubble.textContent = text;

  const time = document.createElement('div');
  time.className = 'chat-time';
  time.textContent = formatTime(new Date());

  wrap.appendChild(bubble);
  wrap.appendChild(time);
  chatMessages.appendChild(wrap);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function setThinking(active) {
  isThinking = active;
  chatTyping.hidden = !active;
  chatSendBtn.disabled = active;
  chatStatus.textContent = active ? 'Thinking…' : 'Online';
  chatStatus.classList.toggle('thinking', active);
  if (active) chatMessages.scrollTop = chatMessages.scrollHeight;
}

function formatTime(date) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/* ── Init ─────────────────────────────────────────────── */
loadPresets();
