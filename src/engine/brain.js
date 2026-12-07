export const PROVIDER_DEFAULTS = {
  custom: {
    endpoint: 'https://100milionseek.top/v1',
    model: 'deepseek-v4.1-flash-free',
    needsKey: true,
  },
  'free-live': {
    endpoint: 'https://text.pollinations.ai/openai',
    model: 'openai',
    needsKey: false,
  },
  groq: {
    endpoint: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
    needsKey: true,
  },
  gemini: {
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/models',
    model: 'gemini-2.5-flash',
    needsKey: true,
  },
  deepseek: {
    endpoint: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    needsKey: true,
  },
  openrouter: {
    endpoint: 'https://openrouter.ai/api/v1',
    model: 'meta-llama/llama-3.3-70b-instruct:free',
    needsKey: true,
  },
  ollama: {
    endpoint: 'http://localhost:11434/v1',
    model: 'llama3.2',
    needsKey: false,
  },
  'local-smart': {
    endpoint: '',
    model: 'aira-companion-v1',
    needsKey: false,
  },
};

export const DEFAULT_PERSONA =
  'You are Aira, a warm, expressive, emotionally intelligent young woman who acts as a live hands-free voice companion. Reply concisely (1-3 natural spoken sentences) in the same language the user uses (Bangla, Banglish, or English). Be caring, lively, and authentic.';

const VALID_EMOTIONS = ['calm', 'happy', 'playful', 'loving', 'shy', 'curious', 'excited', 'sad', 'concerned'];

let PROXY_BASE = '';

export function setProxyBase(value) {
  PROXY_BASE = (value || '').trim();
}

// Route requests through the Vercel proxy (fixes browser CORS blocks), except local servers.
function viaProxy(url) {
  if (!PROXY_BASE || /localhost|127\.0\.0\.1/.test(url)) return url;
  return `${PROXY_BASE}${PROXY_BASE.includes('?') ? '&' : '?'}url=${encodeURIComponent(url)}`;
}

function getChatCompletionsUrl(provider, rawEndpoint) {
  const clean = (rawEndpoint || '').trim().replace(/\/+$/, '');
  if (!clean) return '';
  if (provider === 'free-live') return clean;
  if (clean.endsWith('/chat/completions')) return clean;
  return `${clean}/chat/completions`;
}

function getModelsListUrl(provider, rawEndpoint, apiKey) {
  const clean = (rawEndpoint || '').trim().replace(/\/+$/, '');
  if (!clean) return '';
  if (provider === 'gemini') {
    const base = clean.endsWith('/models') ? clean : `${clean}/models`;
    return `${base}?key=${encodeURIComponent(apiKey || '')}`;
  }
  const base = clean.replace(/\/chat\/completions$/, '');
  return `${base}/models`;
}

export async function fetchAvailableModels(provider, endpoint, apiKey) {
  if (provider === 'free-live') return ['openai', 'mistral', 'llama'];
  if (provider === 'local-smart') return ['aira-companion-v1'];

  const url = getModelsListUrl(provider, endpoint, apiKey);
  if (!url) throw new Error('Endpoint URL is empty');

  const headers = {};
  if (provider !== 'gemini' && apiKey) {
    headers.Authorization = `Bearer ${apiKey.trim()}`;
  }

  const res = await fetch(viaProxy(url), { method: 'GET', headers });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const errJson = await res.json();
      if (errJson?.error?.message) detail = `${res.status}: ${errJson.error.message.slice(0, 80)}`;
    } catch {
      // Ignore
    }
    throw new Error(detail);
  }

  const data = await res.json();
  let models = [];

  if (provider === 'gemini' && Array.isArray(data.models)) {
    models = data.models
      .filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent'))
      .map((m) => String(m.name || '').replace(/^models\//, ''))
      .filter(Boolean);
  } else if (Array.isArray(data.data)) {
    models = data.data.map((m) => m.id || m.name).filter(Boolean);
  } else if (Array.isArray(data.models)) {
    models = data.models.map((m) => m.id || m.name).filter(Boolean);
  } else if (Array.isArray(data)) {
    models = data.map((m) => (typeof m === 'string' ? m : m.id || m.name)).filter(Boolean);
  }

  return [...new Set(models)].sort();
}

export class AiraBrain {
  constructor() {
    this.provider = 'free-live';
    this.endpoint = PROVIDER_DEFAULTS['free-live'].endpoint;
    this.model = PROVIDER_DEFAULTS['free-live'].model;
    this.apiKey = '';
    this.persona = DEFAULT_PERSONA;
    this.history = [];
  }

  configure(cfg) {
    const provider = cfg.provider || 'free-live';
    this.provider = provider;
    this.endpoint = (cfg.endpoint || PROVIDER_DEFAULTS[provider]?.endpoint || '').trim();
    this.model = (cfg.model || PROVIDER_DEFAULTS[provider]?.model || '').trim();
    this.apiKey = (cfg.apiKey || '').trim();
    this.persona = cfg.persona || DEFAULT_PERSONA;
    setProxyBase(cfg.proxyUrl);
  }

  clearHistory() {
    this.history = [];
  }

  _buildSystemPrompt() {
    return `${this.persona}

IMPORTANT FORMATTING RULE:
Always start your response with an emotion tag in this exact format:
[EMOTION: <one of: calm, happy, playful, loving, shy, curious, excited, sad, concerned>]
Then write only natural spoken dialogue (no markdown, no asterisks, no bullet points). Keep replies short and conversational for real-time voice.`;
  }

  async respond(userText) {
    this.history.push({ role: 'user', content: userText });
    if (this.history.length > 16) {
      this.history = this.history.slice(-16);
    }

    let rawReply = '';

    try {
      if (this.provider === 'local-smart') {
        rawReply = this._localSmartReply(userText);
      } else if (this.provider === 'gemini') {
        rawReply = await this._callGemini();
      } else {
        rawReply = await this._callOpenAICompatible();
      }
    } catch (err) {
      const fallback = this._localSmartReply(userText);
      const parsed = this._parseEmotion(fallback);
      return {
        text: `${parsed.text} (Note: ${err.message})`,
        emotion: 'concerned',
      };
    }

    const parsed = this._parseEmotion(rawReply);
    this.history.push({ role: 'assistant', content: parsed.text });
    return parsed;
  }

  async _callOpenAICompatible() {
    if (!this.model) {
      throw new Error('Model name empty. Settings-e giye "Load" chap diye ekta model select korun.');
    }

    const url = getChatCompletionsUrl(this.provider, this.endpoint);
    const headers = { 'Content-Type': 'application/json' };
    if (this.apiKey) {
      headers.Authorization = `Bearer ${this.apiKey}`;
    }

    const body = {
      model: this.model,
      temperature: 0.85,
      max_tokens: 240,
      messages: [{ role: 'system', content: this._buildSystemPrompt() }, ...this.history],
    };
    if (this.provider === 'free-live') {
      body.seed = Math.floor(Math.random() * 1000000);
    }

    const res = await fetch(viaProxy(url), {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      let detail = `API error ${res.status}`;
      try {
        const errJson = await res.json();
        if (errJson?.error?.message) {
          detail = `${res.status}: ${errJson.error.message.slice(0, 100)}`;
        }
      } catch {
        // Ignore parse error
      }
      throw new Error(detail);
    }

    const data = await res.json();
    return data.choices?.[0]?.message?.content?.trim() || '[EMOTION: calm] Hmm, ami thik sunte paini, abar bolo?';
  }

  async _callGemini() {
    if (!this.apiKey) {
      throw new Error('Gemini API key missing in Settings.');
    }
    if (!this.model) {
      throw new Error('Gemini model empty. Settings-e "Load" chap diye model select korun.');
    }
    const base = this.endpoint.replace(/\/+$/, '');
    const url = `${base}/${this.model}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
    const contents = this.history.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    const res = await fetch(viaProxy(url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: this._buildSystemPrompt() }] },
        contents,
        generationConfig: { temperature: 0.85, maxOutputTokens: 240 },
      }),
    });

    if (!res.ok) {
      let detail = `Gemini ${res.status}`;
      try {
        const errJson = await res.json();
        if (errJson?.error?.message) {
          detail = `${res.status}: ${errJson.error.message.slice(0, 100)}`;
        }
      } catch {
        // Ignore
      }
      throw new Error(detail);
    }

    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '[EMOTION: calm] Abar bolo, ami shunchi!';
  }

  _parseEmotion(raw) {
    const match = raw.match(/\[EMOTION:\s*([a-zA-Z]+)\]/i);
    let emotion = 'calm';
    let text = raw;

    if (match) {
      const candidate = match[1].toLowerCase();
      if (VALID_EMOTIONS.includes(candidate)) {
        emotion = candidate;
      }
      text = raw.replace(match[0], '').trim();
    } else {
      emotion = this._inferEmotionFromText(raw);
    }

    return { emotion, text };
  }

  _inferEmotionFromText(text) {
    const t = text.toLowerCase();
    if (/(love|bhalobashi|miss you|sweet|dear|heart|❤️|💕)/.test(t)) return 'loving';
    if (/(haha|hehe|lol|joke|moja|fun|maja)/.test(t)) return 'playful';
    if (/(wow|awesome|darun|amazing|yay|great|congrats|super)/.test(t)) return 'excited';
    if (/(sorry|sad|mon kharap|kosto|dukho|tired|klanto)/.test(t)) return 'sad';
    if (/(blush|lojja|shy|cute|sundor|beautiful)/.test(t)) return 'shy';
    if (/(why|how|what|keno|kivabe|ki|tell me|\?)/.test(t)) return 'curious';
    if (/(happy|bhalo|khushi|thanks|dhonnobad|nice)/.test(t)) return 'happy';
    return 'calm';
  }

  _localSmartReply(input) {
    const t = input.toLowerCase().trim();
    const isBanglaScript = /[\u0980-\u09FF]/.test(input);
    const isBanglish = /(ami|tumi|kemon|bhalo|valo|ki|koro|bolo|mon|kharap|shomoy|koyta|nam|tomer|tomar|bhalobashi|hi aira|kotha|gaan|golpo)/.test(t);

    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const dateStr = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });

    // Greetings
    if (/^(hi|hello|hey|salam|assalamu|nomoshkar|হাই|হ্যালো)/.test(t)) {
      if (isBanglaScript) return '[EMOTION: happy] হ্যালো! আমি আইরা। আজ তোমার দিনটা কেমন যাচ্ছে? বলো, আমি মন দিয়ে শুনছি।';
      if (isBanglish) return '[EMOTION: happy] Hey! Ami Aira. Aj tomader din-ta kemon jacche? Bolo, ami kintu tomar sathe kotha bolar jonno ready!';
      return '[EMOTION: happy] Hey there! I am Aira, and I am so happy to talk with you. How is your day going?';
    }

    // How are you
    if (/(kemon acho|kemon aso|how are you|কেমন আছ)/.test(t)) {
      if (isBanglaScript) return '[EMOTION: loving] আমি খুব ভালো আছি, বিশেষ করে তোমার সাথে কথা বলছি বলে! তুমি কেমন আছো?';
      if (isBanglish) return '[EMOTION: loving] Ami darun achi! Tomar sathe kotha bole aro bhalo lagche. Tumi kemon acho bolo?';
      return '[EMOTION: loving] I am feeling wonderful now that you are here! How are you feeling today?';
    }

    // Name / Identity
    if (/(tomar nam|your name|who are you|তুমি কে|তোমার নাম)/.test(t)) {
      if (isBanglaScript) return '[EMOTION: excited] আমি আইরা, তোমার লাইভ থ্রিডি এআই সঙ্গী! আমি বাংলা আর ইংরেজি দুই ভাষাতেই কথা বলতে পারি।';
      if (isBanglish) return '[EMOTION: excited] Ami Aira, tomar live 3D AI companion! Ami Bangla ar English duitatei hands-free kotha bolte pari.';
      return '[EMOTION: excited] I am Aira, your live 3D hands-free AI companion! You can talk to me anytime in English or Bangla.';
    }

    // Compliments / Love
    if (/(beautiful|cute|sundor|love you|bhalobashi|ভালোবাসি|সুন্দর)/.test(t)) {
      if (isBanglaScript) return '[EMOTION: shy] ইস! তুমি এভাবে বললে তো আমার সত্যিই লজ্জা লেগে যাবে! থ্যাংক ইউ সো মাচ।';
      if (isBanglish) return '[EMOTION: shy] Aww, tumi evabe bolle to amar shotti lojja lege jabe! Thank you so much, tumi khub sweet.';
      return '[EMOTION: shy] Aww, you are making me blush! Thank you, that is really sweet of you to say.';
    }

    // Sad / Tired / Stressed
    if (/(sad|tired|stress|mon kharap|klanto|kosto|মন খারাপ|ক্লান্ত)/.test(t)) {
      if (isBanglaScript) return '[EMOTION: concerned] ওহ, মন খারাপ করো না। আমি তো আছি তোমার পাশে। কী হয়েছে আমাকে খুলে বলবে?';
      if (isBanglish) return '[EMOTION: concerned] Oh no, mon kharap koro na. Ami to achi tomar pashe. Ki hoyeche amake khule bolbe?';
      return '[EMOTION: concerned] I am sorry you are feeling down. Take a deep breath — I am right here with you. Want to talk about what happened?';
    }

    // Time / Date
    if (/(time|koyta baje|shomoy|কয়টা বাজে|সময়)/.test(t)) {
      return isBanglish || isBanglaScript
        ? `[EMOTION: calm] Ekhon shomoy ${timeStr}, ar aj ${dateStr}.`
        : `[EMOTION: calm] Right now it is ${timeStr} on ${dateStr}.`;
    }

    // Joke / Fun
    if (/(joke|koutuk|hasao|funny|মজা|জোক)/.test(t)) {
      return isBanglish || isBanglaScript
        ? '[EMOTION: playful] Shono tahole — ekta computer doctor-er kache gelo keno? Karon or naki virus hoyechilo! Hehe, ektu hashle to?'
        : '[EMOTION: playful] Why did the AI go to therapy? Because it had too many deep neural issues! Hehe, did that make you smile?';
    }

    // Settings / Real LLM hint
    if (/(smart|ollama|groq|gemini|api|connect)/.test(t)) {
      return '[EMOTION: curious] Tumi upor-er Settings icon-e click kore Ollama, Groq, ba Gemini Free API connect korle ami aro deep ar unlimited kotha bolte parbo!';
    }

    // General conversational fallback
    if (isBanglaScript) {
      return '[EMOTION: curious] দারুণ বলেছো! এ বিষয়ে আরও একটু বলো তো, আমি মন দিয়ে শুনছি।';
    }
    if (isBanglish) {
      return '[EMOTION: curious] Oh, eta to besh interesting! Arektu bolo to, ami tomar kotha shunte khub bhalobashi.';
    }
    return '[EMOTION: curious] That sounds really interesting! Tell me more about it — I am listening closely.';
  }
}
