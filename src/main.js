import './styles/main.css';
import { Avatar3DEngine, EMOTION_PROFILES } from './engine/avatar3d.js';
import { VoiceEngine } from './engine/voice.js';
import { AiraBrain, PROVIDER_DEFAULTS, DEFAULT_PERSONA, fetchAvailableModels, setProxyBase } from './engine/brain.js';

const STORAGE_KEY = 'aira_studio_settings_v2';

// DOM References
const canvas = document.getElementById('avatar-canvas');
const statusText = document.getElementById('status-text');
const emotionDot = document.getElementById('emotion-dot');
const emotionLabel = document.getElementById('emotion-label');
const userInterimEl = document.getElementById('user-interim');
const airaCaptionEl = document.getElementById('aira-caption');
const avatarLoader = document.getElementById('avatar-loader');
const avatarLoaderText = document.getElementById('avatar-loader-text');

const btnMic = document.getElementById('btn-mic');
const iconMicOn = document.getElementById('icon-mic-on');
const iconMicStop = document.getElementById('icon-mic-stop');
const waveLeft = document.getElementById('wave-left');
const waveRight = document.getElementById('wave-right');
const waveBars = [...waveLeft.querySelectorAll('span'), ...waveRight.querySelectorAll('span')];

const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const btnMuteTts = document.getElementById('btn-mute-tts');
const iconVolOn = document.getElementById('icon-vol-on');
const iconVolOff = document.getElementById('icon-vol-off');
const btnLang = document.getElementById('btn-lang');
const langLabel = document.getElementById('lang-label');
const btnWake = document.getElementById('btn-wake');
const wakeLabel = document.getElementById('wake-label');

// Drawers
const transcriptDrawer = document.getElementById('transcript-drawer');
const transcriptList = document.getElementById('transcript-list');
const btnTranscript = document.getElementById('btn-transcript');
const btnCloseTranscript = document.getElementById('btn-close-transcript');
const btnClearChat = document.getElementById('btn-clear-chat');

const settingsDrawer = document.getElementById('settings-drawer');
const btnSettings = document.getElementById('btn-settings');
const btnCloseSettings = document.getElementById('btn-close-settings');

// Settings Controls
const inputRpmUrl = document.getElementById('input-rpm-url');
const btnLoadRpm = document.getElementById('btn-load-rpm');
const inputGlbFile = document.getElementById('input-glb-file');
const btnResetAvatar = document.getElementById('btn-reset-avatar');

const selectProvider = document.getElementById('select-provider');
const providerConfig = document.getElementById('provider-config');
const inputEndpoint = document.getElementById('input-endpoint');
const inputProxy = document.getElementById('input-proxy');
const selectModel = document.getElementById('select-model');
const btnFetchModels = document.getElementById('btn-fetch-models');
const modelFetchStatus = document.getElementById('model-fetch-status');
const inputModel = document.getElementById('input-model');
const apiKeyWrap = document.getElementById('api-key-wrap');
const inputApiKey = document.getElementById('input-apikey');
const btnToggleKey = document.getElementById('btn-toggle-key');
const btnTestApi = document.getElementById('btn-test-api');
const apiTestStatus = document.getElementById('api-test-status');
const inputPersona = document.getElementById('input-persona');

const toggleWakeWord = document.getElementById('toggle-wakeword');
const toggleHandsFree = document.getElementById('toggle-handsfree');
const selectSpeechLang = document.getElementById('select-speech-lang');
const selectTtsVoice = document.getElementById('select-tts-voice');
const btnTestVoice = document.getElementById('btn-test-voice');
const rangeRate = document.getElementById('range-rate');
const valRate = document.getElementById('val-rate');
const rangePitch = document.getElementById('range-pitch');
const valPitch = document.getElementById('val-pitch');
const btnSaveSettings = document.getElementById('btn-save-settings');

const emoChips = document.querySelectorAll('.emo-chip');

// Core Engines
let avatar;
try {
  avatar = new Avatar3DEngine(canvas);
} catch (err) {
  console.error('3D Avatar init failed:', err);
  avatar = {
    setEmotion() {},
    setSpeaking() {},
    pulseSpeech() {},
    async loadGLBAvatar() { throw new Error('WebGL unavailable'); },
    resetToBuiltin() {},
  };
}
const brain = new AiraBrain();
let isProcessing = false;
let currentVoiceState = 'idle';

let voice = null;
voice = new VoiceEngine({
  onStateChange(state) {
    currentVoiceState = state;
    updateVoiceUI(state);
  },
  onWakeWord(afterWakeText) {
    applyEmotion('excited');
    if (!afterWakeText) {
      const greeting = voice.lang.startsWith('bn')
        ? 'Haan bolo, ami shunchi!'
        : 'Yes, I am listening!';
      airaCaptionEl.textContent = greeting;
      voice.speak(greeting, 'happy');
    }
  },
  onInterim(text) {
    userInterimEl.textContent = text ? `"${text}..."` : '';
  },
  onFinalTranscript(text) {
    handleUserMessage(text);
  },
  onSpeakStart() {
    avatar.setSpeaking(true);
  },
  onSpeakEnd() {
    avatar.setSpeaking(false);
  },
  onLipSync(energy, visemeIdx) {
    avatar.pulseSpeech(energy, visemeIdx);
  },
  onVoicesLoaded(voices) {
    populateVoiceSelect(voices);
  },
  onError(msg) {
    statusText.textContent = msg;
    airaCaptionEl.textContent = msg;
  },
});

// Emotion & UI Helpers
function applyEmotion(emotionKey) {
  const key = EMOTION_PROFILES[emotionKey] ? emotionKey : 'calm';
  const profile = EMOTION_PROFILES[key];
  avatar.setEmotion(key);
  emotionLabel.textContent = profile.label;
  emotionDot.style.backgroundColor = profile.dotColor;

  emoChips.forEach((chip) => {
    chip.classList.toggle('active', chip.dataset.emotion === key);
  });
}

function updateVoiceUI(state) {
  btnMic.classList.remove('live', 'speaking');
  waveLeft.classList.remove('listening', 'speaking');
  waveRight.classList.remove('listening', 'speaking');

  if (state === 'standby') {
    btnMic.classList.add('live');
    btnMic.setAttribute('aria-pressed', 'true');
    iconMicOn.classList.add('hidden');
    iconMicStop.classList.remove('hidden');
    statusText.textContent = 'Standby — Say "Hey Aira" to wake me';
  } else if (state === 'listening') {
    btnMic.classList.add('live');
    btnMic.setAttribute('aria-pressed', 'true');
    iconMicOn.classList.add('hidden');
    iconMicStop.classList.remove('hidden');
    waveLeft.classList.add('listening');
    waveRight.classList.add('listening');
    statusText.textContent = 'Awake & listening hands-free...';
  } else if (state === 'speaking') {
    btnMic.classList.add('speaking');
    btnMic.setAttribute('aria-pressed', String(voice.isLive));
    iconMicOn.classList.add('hidden');
    iconMicStop.classList.remove('hidden');
    waveLeft.classList.add('speaking');
    waveRight.classList.add('speaking');
    statusText.textContent = 'Aira is speaking...';
  } else {
    btnMic.setAttribute('aria-pressed', 'false');
    iconMicOn.classList.remove('hidden');
    iconMicStop.classList.add('hidden');
    statusText.textContent = 'Ready — Tap mic, then say "Hey Aira"';
  }
}

function appendTranscript(role, text, emotion) {
  const div = document.createElement('div');
  div.className = `msg-bubble ${role}`;
  const meta = document.createElement('span');
  meta.className = 'msg-meta';
  meta.textContent = role === 'user' ? 'You' : `Aira · ${emotion || 'calm'}`;
  const body = document.createElement('div');
  body.textContent = text;
  div.append(meta, body);
  transcriptList.appendChild(div);
  transcriptList.scrollTop = transcriptList.scrollHeight;
}

async function handleUserMessage(rawText) {
  const text = rawText.trim();
  if (!text || isProcessing) return;

  isProcessing = true;
  userInterimEl.textContent = '';
  appendTranscript('user', text);
  statusText.textContent = 'Aira is thinking...';
  applyEmotion('curious');

  try {
    const reply = await brain.respond(text);
    applyEmotion(reply.emotion);
    airaCaptionEl.textContent = reply.text;
    appendTranscript('aira', reply.text, reply.emotion);
    voice.speak(reply.text, reply.emotion);
  } finally {
    isProcessing = false;
  }
}

// Waveform Visualizer Loop
function animateWaves() {
  requestAnimationFrame(animateWaves);
  const t = performance.now() * 0.006;

  if (currentVoiceState === 'listening') {
    const micLevel = voice.getMicLevel();
    waveBars.forEach((bar, i) => {
      const wave = Math.max(0.18, micLevel * 1.4 + Math.abs(Math.sin(t + i * 0.7)) * 0.25);
      bar.style.height = `${Math.round(6 + wave * 26)}px`;
    });
  } else if (currentVoiceState === 'speaking') {
    waveBars.forEach((bar, i) => {
      const wave = 0.25 + Math.abs(Math.sin(t * 1.8 + i * 0.85)) * 0.75;
      bar.style.height = `${Math.round(6 + wave * 24)}px`;
    });
  } else {
    waveBars.forEach((bar) => {
      bar.style.height = '6px';
    });
  }
}
animateWaves();

// Settings Persistence & Wiring
function loadSettings() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    saved = {};
  }

  const provider = saved.provider || 'free-live';
  selectProvider.value = provider;
  updateProviderFields(provider, saved);

  inputProxy.value = saved.proxyUrl || (location.hostname.endsWith('.vercel.app') ? '/api/proxy' : '');
  inputPersona.value = saved.persona || DEFAULT_PERSONA;
  inputRpmUrl.value = saved.rpmUrl || '';
  toggleWakeWord.checked = saved.wakeWordMode !== false;
  toggleHandsFree.checked = saved.handsFree !== false;
  selectSpeechLang.value = saved.speechLang || 'bn-BD';
  rangeRate.value = saved.rate || 1.02;
  rangePitch.value = saved.pitch || 1.2;
  valRate.textContent = `${Number(rangeRate.value).toFixed(2)}x`;
  valPitch.textContent = Number(rangePitch.value).toFixed(2);

  voice.setWakeWordMode(toggleWakeWord.checked);
  voice.handsFree = toggleHandsFree.checked;
  voice.setLanguage(selectSpeechLang.value);
  voice.rate = Number(rangeRate.value);
  voice.pitch = Number(rangePitch.value);
  voice.selectedVoiceURI = saved.voiceURI || '';
  updateLangPill();
  updateWakePill();

  brain.configure({
    provider,
    endpoint: inputEndpoint.value,
    model: inputModel.value,
    apiKey: inputApiKey.value,
    persona: inputPersona.value,
    proxyUrl: inputProxy.value.trim(),
  });

  if (saved.rpmUrl) {
    loadAvatarFromUrl(saved.rpmUrl, false);
  }
}

function updateProviderFields(provider, saved = {}) {
  const defaults = PROVIDER_DEFAULTS[provider] || PROVIDER_DEFAULTS['free-live'];
  const hideConfig = provider === 'local-smart' || provider === 'free-live';
  providerConfig.classList.toggle('hidden', hideConfig);
  apiKeyWrap.classList.toggle('hidden', !defaults.needsKey);

  inputEndpoint.value = saved.provider === provider && saved.endpoint ? saved.endpoint : defaults.endpoint;
  inputModel.value = saved.provider === provider && saved.model ? saved.model : defaults.model;
  inputApiKey.value = saved.provider === provider && saved.apiKey ? saved.apiKey : '';
}

function saveSettings(closeDrawer = true) {
  const cleanKey = inputApiKey.value.trim().replace(/\.+$/, '');
  if (cleanKey !== inputApiKey.value) inputApiKey.value = cleanKey;

  const payload = {
    provider: selectProvider.value,
    endpoint: inputEndpoint.value.trim(),
    model: inputModel.value.trim(),
    apiKey: cleanKey,
    persona: inputPersona.value.trim() || DEFAULT_PERSONA,
    proxyUrl: inputProxy.value.trim(),
    rpmUrl: inputRpmUrl.value.trim(),
    wakeWordMode: toggleWakeWord.checked,
    handsFree: toggleHandsFree.checked,
    speechLang: selectSpeechLang.value,
    voiceURI: selectTtsVoice.value,
    rate: Number(rangeRate.value),
    pitch: Number(rangePitch.value),
  };

  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));

  voice.setWakeWordMode(payload.wakeWordMode);
  voice.handsFree = payload.handsFree;
  voice.setLanguage(payload.speechLang);
  voice.selectedVoiceURI = payload.voiceURI;
  voice.rate = payload.rate;
  voice.pitch = payload.pitch;
  updateLangPill();
  updateWakePill();

  brain.configure(payload);
  if (closeDrawer) {
    settingsDrawer.classList.remove('open');
    settingsDrawer.setAttribute('aria-hidden', 'true');
  }
  statusText.textContent = `Saved (${payload.provider}${payload.model ? ' · ' + payload.model : ''})`;
}

function populateVoiceSelect(voices) {
  const current = voice ? voice.selectedVoiceURI : '';
  selectTtsVoice.innerHTML = '<option value="">Auto-select best female voice</option>';
  voices.forEach((v) => {
    const opt = document.createElement('option');
    opt.value = v.voiceURI;
    opt.textContent = `${v.name} (${v.lang})`;
    if (v.voiceURI === current) opt.selected = true;
    selectTtsVoice.appendChild(opt);
  });
}

function updateLangPill() {
  langLabel.textContent = voice.lang.startsWith('bn') ? 'BN / EN' : 'EN';
}

function updateWakePill() {
  const on = voice.wakeWordMode;
  wakeLabel.textContent = on ? 'Hey Aira: ON' : 'Direct Mic';
  btnWake.classList.toggle('active-pill', on);
}

async function loadAvatarFromUrl(url, save = true) {
  if (!url) return;
  avatarLoader.classList.remove('hidden');
  avatarLoaderText.textContent = 'Loading 3D Realistic Avatar...';

  try {
    await avatar.loadGLBAvatar(url, (pct) => {
      avatarLoaderText.textContent = `Loading 3D Avatar... ${pct}%`;
    });
    statusText.textContent = '3D Realistic Avatar loaded';
    if (save) {
      const existing = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      existing.rpmUrl = url;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(existing));
    }
  } catch {
    statusText.textContent = 'Could not load GLB URL — using built-in 3D avatar';
  } finally {
    avatarLoader.classList.add('hidden');
  }
}

// Event Listeners
btnMic.addEventListener('click', () => {
  if (voice.isSpeaking) {
    voice.stopSpeaking();
    if (!voice.isLive) {
      voice.startLive();
    } else {
      voice._startRecognitionInstance();
      updateVoiceUI('listening');
    }
    return;
  }

  if (voice.isLive) {
    voice.stopLive();
  } else {
    voice.startLive();
  }
});

chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const msg = chatInput.value.trim();
  if (!msg) return;
  chatInput.value = '';
  voice.stopSpeaking();
  handleUserMessage(msg);
});

btnMuteTts.addEventListener('click', () => {
  voice.muted = !voice.muted;
  if (voice.muted) voice.stopSpeaking();
  iconVolOn.classList.toggle('hidden', voice.muted);
  iconVolOff.classList.toggle('hidden', !voice.muted);
});

btnWake.addEventListener('click', () => {
  const next = !voice.wakeWordMode;
  voice.setWakeWordMode(next);
  toggleWakeWord.checked = next;
  updateWakePill();
  statusText.textContent = next
    ? 'Wake-Word ON — Say "Hey Aira" to activate'
    : 'Direct Hands-Free Mode — Speak anytime';
});

btnLang.addEventListener('click', () => {
  const next = voice.lang.startsWith('bn') ? 'en-US' : 'bn-BD';
  voice.setLanguage(next);
  selectSpeechLang.value = next;
  updateLangPill();
  statusText.textContent = next === 'bn-BD' ? 'Listening in Bangla + Banglish' : 'Listening in English';
});

emoChips.forEach((chip) => {
  chip.addEventListener('click', () => {
    applyEmotion(chip.dataset.emotion);
  });
});

// Drawers
btnTranscript.addEventListener('click', () => {
  transcriptDrawer.classList.toggle('open');
  transcriptDrawer.setAttribute('aria-hidden', String(!transcriptDrawer.classList.contains('open')));
});

btnCloseTranscript.addEventListener('click', () => {
  transcriptDrawer.classList.remove('open');
  transcriptDrawer.setAttribute('aria-hidden', 'true');
});

btnClearChat.addEventListener('click', () => {
  transcriptList.innerHTML = '';
  brain.clearHistory();
});

btnSettings.addEventListener('click', () => {
  settingsDrawer.classList.toggle('open');
  settingsDrawer.setAttribute('aria-hidden', String(!settingsDrawer.classList.contains('open')));
});

btnCloseSettings.addEventListener('click', () => {
  settingsDrawer.classList.remove('open');
  settingsDrawer.setAttribute('aria-hidden', 'true');
});

async function handleFetchModels() {
  const provider = selectProvider.value;
  const endpoint = inputEndpoint.value.trim();
  const apiKey = inputApiKey.value.trim();

  setProxyBase(inputProxy.value);
  modelFetchStatus.textContent = 'Loading all models from provider...';
  btnFetchModels.disabled = true;

  try {
    const models = await fetchAvailableModels(provider, endpoint, apiKey);
    selectModel.innerHTML = '';
    if (!models.length) {
      selectModel.innerHTML = '<option value="">No models returned — type manually below</option>';
      modelFetchStatus.textContent = '0 models returned. Type model name below.';
      return;
    }

    const currentVal = inputModel.value.trim();
    models.forEach((id) => {
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = id;
      if (id === currentVal) opt.selected = true;
      selectModel.appendChild(opt);
    });

    if (!currentVal || !models.includes(currentVal)) {
      inputModel.value = models[0];
      selectModel.value = models[0];
    }

    modelFetchStatus.textContent = `Loaded ${models.length} models! Pick any model you like.`;
  } catch (err) {
    modelFetchStatus.textContent = `Could not fetch models (${err.message}). Check URL/API key or type model name manually.`;
  } finally {
    btnFetchModels.disabled = false;
  }
}

selectProvider.addEventListener('change', () => {
  updateProviderFields(selectProvider.value);
  selectModel.innerHTML = '<option value="">Tap "Load" to fetch all models...</option>';
  modelFetchStatus.textContent = '';
  apiTestStatus.textContent = '';
  saveSettings(false);
});

btnFetchModels.addEventListener('click', async () => {
  await handleFetchModels();
  saveSettings(false);
});

selectModel.addEventListener('change', () => {
  if (selectModel.value) {
    inputModel.value = selectModel.value;
    saveSettings(false);
  }
});

// Auto-save whenever any setting field changes (so closing with X never loses API key/model/voice!)
[inputEndpoint, inputProxy, inputModel, inputPersona].forEach((el) => {
  el.addEventListener('change', () => saveSettings(false));
  el.addEventListener('blur', () => saveSettings(false));
});

inputApiKey.addEventListener('change', async () => {
  saveSettings(false);
  if (inputApiKey.value.trim().length > 10) {
    await handleFetchModels();
    saveSettings(false);
  }
});

inputApiKey.addEventListener('blur', () => saveSettings(false));

[toggleWakeWord, toggleHandsFree, selectSpeechLang, selectTtsVoice].forEach((el) => {
  el.addEventListener('change', () => saveSettings(false));
});

btnToggleKey.addEventListener('click', () => {
  const hidden = inputApiKey.type === 'password';
  inputApiKey.type = hidden ? 'text' : 'password';
  btnToggleKey.textContent = hidden ? 'Hide' : 'Show';
});

btnTestApi.addEventListener('click', async () => {
  saveSettings(false);
  apiTestStatus.textContent = 'Testing connection...';
  btnTestApi.disabled = true;
  try {
    const reply = await brain.respond('Say hi in 3 words');
    if (reply.text.includes('(Note:')) {
      apiTestStatus.textContent = `Failed: ${reply.text.split('(Note:')[1].replace(/\)$/, '').trim()}`;
    } else {
      apiTestStatus.textContent = `Connected! Aira replied: "${reply.text}"`;
    }
  } catch (err) {
    apiTestStatus.textContent = `Failed: ${err.message}`;
  } finally {
    btnTestApi.disabled = false;
  }
});

btnTestVoice.addEventListener('click', () => {
  saveSettings(false);
  const sample = voice.lang.startsWith('bn')
    ? 'হ্যালো! আমি আইরা, এখন কি আমার কণ্ঠ মেয়ের মতো শোনাচ্ছে?'
    : 'Hi! I am Aira, how does my voice sound now?';
  voice.speak(sample, 'happy');
});

rangeRate.addEventListener('input', () => {
  valRate.textContent = `${Number(rangeRate.value).toFixed(2)}x`;
  saveSettings(false);
});

rangePitch.addEventListener('input', () => {
  valPitch.textContent = Number(rangePitch.value).toFixed(2);
  saveSettings(false);
});

btnLoadRpm.addEventListener('click', () => {
  loadAvatarFromUrl(inputRpmUrl.value.trim(), true);
});

inputGlbFile.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const objectUrl = URL.createObjectURL(file);
  loadAvatarFromUrl(objectUrl, false);
});

btnResetAvatar.addEventListener('click', () => {
  avatar.resetToBuiltin();
  inputRpmUrl.value = '';
  const existing = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  existing.rpmUrl = '';
  localStorage.setItem(STORAGE_KEY, JSON.stringify(existing));
  statusText.textContent = 'Using built-in 3D avatar';
});

btnSaveSettings.addEventListener('click', () => saveSettings(true));

// Initial Boot
loadSettings();
applyEmotion('calm');
appendTranscript('aira', airaCaptionEl.textContent, 'calm');
