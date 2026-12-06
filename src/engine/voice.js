const EMOTION_VOICE_MOD = {
  calm: { rateMul: 1.0, pitchMul: 1.0 },
  happy: { rateMul: 1.06, pitchMul: 1.06 },
  playful: { rateMul: 1.08, pitchMul: 1.08 },
  loving: { rateMul: 0.94, pitchMul: 1.03 },
  shy: { rateMul: 0.93, pitchMul: 1.05 },
  curious: { rateMul: 1.03, pitchMul: 1.04 },
  excited: { rateMul: 1.12, pitchMul: 1.1 },
  sad: { rateMul: 0.88, pitchMul: 0.94 },
  concerned: { rateMul: 0.94, pitchMul: 0.97 },
};

// Broad phonetic matching for English, Banglish, and Bangla script ("Hey Aira" / "Aira" / "আইরা" / "আয়রা")
const WAKE_WORD_REGEX =
  /(?:\b(?:hey|ok|hi|ei|oy|hello)\s+)?\b(?:aira|ayra|ira|era|aera|myra|hera)\b|(?:(?:হেই|হে|এই|ওকে|হাই)\s*)?(?:আইরা|আয়রা|আয়রা|ইরা|হাইরা)/i;

const IS_MOBILE = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');

export class VoiceEngine {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;

    this.lang = 'bn-BD';
    this.handsFree = true;
    this.wakeWordMode = true;
    this.isAwake = false;
    this.awakeTimer = null;
    this.awakeDurationMs = 22000;

    this.isLive = false;
    this.isListeningNow = false;
    this.isSpeaking = false;
    this.muted = false;
    this.rate = 1.02;
    this.pitch = 1.08;
    this.selectedVoiceURI = '';

    this.recognition = null;
    this.voices = [];
    this.audioCtx = null;
    this.lipTimer = null;
    this.restartTimer = null;

    this._initVoices();
  }

  isRecognitionSupported() {
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  _ensureAudioCtx() {
    try {
      const AudioContextCls = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCls) return null;
      if (!this.audioCtx) this.audioCtx = new AudioContextCls();
      if (this.audioCtx.state === 'suspended') this.audioCtx.resume();
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  playWakeChime() {
    try {
      const ctx = this._ensureAudioCtx();
      if (!ctx) return;

      const now = ctx.currentTime;
      const notes = [587.33, 880.0];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.09);
        gain.gain.setValueAtTime(0.001, now + idx * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.16, now + idx * 0.09 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.24);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.09);
        osc.stop(now + idx * 0.09 + 0.26);
      });
    } catch {
      // Ignore chime errors
    }
  }

  _bumpAwakeWindow() {
    this.isAwake = true;
    clearTimeout(this.awakeTimer);
    this.awakeTimer = setTimeout(() => {
      if (this.isLive && this.wakeWordMode && !this.isSpeaking) {
        this.isAwake = false;
        this.callbacks.onStateChange?.('standby');
      }
    }, this.awakeDurationMs);
  }

  _createRecognition() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) return null;

    const rec = new SpeechRec();
    // Android Chrome works far more reliably with continuous = false + auto-restart
    rec.continuous = !IS_MOBILE;
    rec.interimResults = true;
    rec.maxAlternatives = 3;
    rec.lang = this.lang;

    rec.onstart = () => {
      this.isListeningNow = true;
      if (!this.isSpeaking) {
        this.callbacks.onStateChange?.(this.wakeWordMode && !this.isAwake ? 'standby' : 'listening');
      }
    };

    rec.onresult = (event) => {
      let interim = '';
      let finalTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        // Check all alternatives for wake-word match when in standby
        let bestText = res[0].transcript;
        if (this.wakeWordMode && !this.isAwake && res.length > 1) {
          for (let a = 0; a < res.length; a++) {
            if (WAKE_WORD_REGEX.test(res[a].transcript)) {
              bestText = res[a].transcript;
              break;
            }
          }
        }
        if (res.isFinal) {
          finalTranscript += bestText;
        } else {
          interim += bestText;
        }
      }

      const combined = (finalTranscript || interim).trim();

      // Always show what the mic hears so the user gets immediate visual feedback
      if (interim.trim()) {
        this.callbacks.onInterim?.(interim.trim());
      }

      // Barge-in: stop TTS if user starts speaking
      if (combined.length > 2 && this.isSpeaking) {
        if (!this.wakeWordMode || this.isAwake || WAKE_WORD_REGEX.test(combined)) {
          this.stopSpeaking();
        }
      }

      if (finalTranscript.trim()) {
        const text = finalTranscript.trim();
        this.callbacks.onInterim?.('');

        if (this.wakeWordMode && !this.isAwake) {
          const match = text.match(WAKE_WORD_REGEX);
          if (!match) {
            return; // Wait for "Hey Aira"
          }
          this.playWakeChime();
          this._bumpAwakeWindow();
          this.callbacks.onStateChange?.('listening');

          const afterWake = text
            .slice(match.index + match[0].length)
            .replace(/^[\s,.:!?-]+/, '')
            .trim();

          if (afterWake.length > 1) {
            this.callbacks.onWakeWord?.(afterWake);
            this.callbacks.onFinalTranscript?.(afterWake);
          } else {
            this.callbacks.onWakeWord?.('');
          }
          return;
        }

        if (this.wakeWordMode) {
          this._bumpAwakeWindow();
        }
        this.callbacks.onFinalTranscript?.(text);
      }
    };

    rec.onerror = (event) => {
      this.isListeningNow = false;
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        this.isLive = false;
        this.isAwake = false;
        this.callbacks.onError?.('Mic permission denied. Chrome settings-e giye Microphone Allow din.');
        this.callbacks.onStateChange?.('idle');
      } else if (event.error === 'audio-capture') {
        this.isLive = false;
        this.callbacks.onError?.('Mic busy or unavailable. Onno app-e mic bondho kore abar tap korun.');
        this.callbacks.onStateChange?.('idle');
      } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
        this.callbacks.onError?.(`Mic error: ${event.error}`);
      }
    };

    rec.onend = () => {
      this.isListeningNow = false;
      if (this.isLive && this.handsFree && !this.isSpeaking) {
        clearTimeout(this.restartTimer);
        this.restartTimer = setTimeout(() => {
          if (this.isLive && !this.isSpeaking && !this.isListeningNow) {
            this._startRecognitionInstance();
          }
        }, IS_MOBILE ? 380 : 250);
      } else if (!this.isLive && !this.isSpeaking) {
        this.callbacks.onStateChange?.('idle');
      }
    };

    return rec;
  }

  _startRecognitionInstance() {
    if (!this.isRecognitionSupported()) return false;
    try {
      if (this.recognition) {
        try {
          this.recognition.onend = null;
          this.recognition.onerror = null;
          this.recognition.abort();
        } catch {
          // Ignore
        }
      }
      this.recognition = this._createRecognition();
      this.recognition.lang = this.lang;
      this.recognition.start();
      return true;
    } catch (err) {
      this.callbacks.onError?.(`Could not start mic: ${err.message}`);
      return false;
    }
  }

  _initVoices() {
    const load = () => {
      this.voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
      this.callbacks.onVoicesLoaded?.(this.voices);
    };
    setTimeout(load, 0);
    if (window.speechSynthesis && 'onvoiceschanged' in window.speechSynthesis) {
      window.speechSynthesis.onvoiceschanged = load;
    }
  }

  setWakeWordMode(enabled) {
    this.wakeWordMode = Boolean(enabled);
    if (!this.wakeWordMode) {
      clearTimeout(this.awakeTimer);
      this.isAwake = true;
      if (this.isLive && !this.isSpeaking) {
        this.callbacks.onStateChange?.('listening');
      }
    } else {
      this.isAwake = false;
      if (this.isLive && !this.isSpeaking) {
        this.callbacks.onStateChange?.('standby');
      }
    }
  }

  /**
   * Synchronous start inside click gesture (NO getUserMedia conflict on Android Chrome!)
   */
  startLive() {
    if (!this.isRecognitionSupported()) {
      this.callbacks.onError?.('Browser-e Voice Mic support nei. Chrome-e open korun.');
      return false;
    }

    // Unlock audio context on user tap
    this._ensureAudioCtx();

    this.isLive = true;
    this.isAwake = !this.wakeWordMode;

    const ok = this._startRecognitionInstance();
    if (ok) {
      this.callbacks.onStateChange?.(this.wakeWordMode ? 'standby' : 'listening');
    } else {
      this.isLive = false;
      this.callbacks.onStateChange?.('idle');
    }
    return ok;
  }

  stopLive() {
    this.isLive = false;
    this.isAwake = false;
    this.isListeningNow = false;
    clearTimeout(this.restartTimer);
    clearTimeout(this.awakeTimer);
    if (this.recognition) {
      try {
        this.recognition.onend = null;
        this.recognition.stop();
      } catch {
        // Ignore
      }
    }
    if (!this.isSpeaking) {
      this.callbacks.onStateChange?.('idle');
    }
  }

  getMicLevel() {
    // Synthetic reactive level (keeps mic hardware 100% free for Android SpeechRecognition)
    return this.isListeningNow ? 0.45 : 0;
  }

  setLanguage(lang) {
    this.lang = lang;
    if (this.isLive && !this.isSpeaking) {
      this._startRecognitionInstance();
    }
  }

  _pickBestVoice(text) {
    if (!this.voices.length) return null;

    if (this.selectedVoiceURI) {
      const exact = this.voices.find((v) => v.voiceURI === this.selectedVoiceURI);
      if (exact) return exact;
    }

    const hasBengaliScript = /[\u0980-\u09FF]/.test(text);
    const preferredLang = hasBengaliScript ? 'bn' : this.lang.startsWith('bn') ? 'bn' : 'en';

    const femaleHints = [
      'female', 'woman', 'girl', 'bnf', 'baf', 'sfg', 'iol', 'iog',
      'samantha', 'aria', 'jenny', 'zira', 'tanisha', 'priya', 'nabanita',
      'kalpana', 'sara', 'victoria', 'karen', 'moira', 'heera', 'neerja',
      'swara', 'shruti', 'ava', 'emma', 'olivia', 'sophia', 'luna', 'fiona',
    ];
    const maleHints = [
      'male', 'man', 'boy', 'bnm', 'bam', 'pradeep', 'bashkar', 'david',
      'mark', 'alex', 'daniel', 'guy', 'andrew', 'brian', 'christopher',
      'eric', 'roger', 'steffan', 'rishi', 'madhur', 'arjun',
    ];

    const scoreVoice = (v) => {
      let score = 0;
      const l = v.lang.toLowerCase();
      const n = `${v.name} ${v.voiceURI}`.toLowerCase();
      if (l.startsWith(preferredLang)) score += 12;
      else if (l.startsWith('en')) score += 4;

      if (femaleHints.some((h) => n.includes(h))) score += 14;
      if (maleHints.some((h) => n.includes(h))) score -= 18;
      if (n.includes('natural') || n.includes('neural')) score += 3;
      return score;
    };

    return [...this.voices].sort((a, b) => scoreVoice(b) - scoreVoice(a))[0] || null;
  }

  speak(text, emotion = 'calm') {
    this.stopSpeaking();

    if (this.muted || !window.speechSynthesis || !text.trim()) {
      return;
    }

    // Pause recognition while speaking to prevent echo loop
    if (this.isLive && this.recognition) {
      try {
        this.recognition.onend = null;
        this.recognition.stop();
        this.isListeningNow = false;
      } catch {
        // Ignore
      }
    }

    const cleanText = text.replace(/[*_`~#]/g, '').trim();
    const utter = new SpeechSynthesisUtterance(cleanText);
    const voice = this._pickBestVoice(cleanText);
    if (voice) {
      utter.voice = voice;
      utter.lang = voice.lang;
    } else {
      utter.lang = /[\u0980-\u09FF]/.test(cleanText) ? 'bn-BD' : 'en-US';
    }

    const mod = EMOTION_VOICE_MOD[emotion] || EMOTION_VOICE_MOD.calm;
    utter.rate = Math.max(0.7, Math.min(1.5, this.rate * mod.rateMul));
    utter.pitch = Math.max(0.7, Math.min(1.5, this.pitch * mod.pitchMul));

    let visemeIdx = 0;

    utter.onstart = () => {
      this.isSpeaking = true;
      this.callbacks.onSpeakStart?.();
      this.callbacks.onStateChange?.('speaking');

      clearInterval(this.lipTimer);
      this.lipTimer = setInterval(() => {
        visemeIdx = (visemeIdx + 1) % 5;
        const energy = 0.35 + Math.random() * 0.55;
        this.callbacks.onLipSync?.(energy, visemeIdx);
      }, 115);
    };

    utter.onboundary = () => {
      visemeIdx = (visemeIdx + 1) % 5;
      this.callbacks.onLipSync?.(0.88, visemeIdx);
    };

    const finish = () => {
      clearInterval(this.lipTimer);
      this.isSpeaking = false;
      this.callbacks.onSpeakEnd?.();

      if (this.isLive && this.handsFree) {
        if (this.wakeWordMode && this.isAwake) {
          this._bumpAwakeWindow();
        }
        this.callbacks.onStateChange?.(this.wakeWordMode && !this.isAwake ? 'standby' : 'listening');
        clearTimeout(this.restartTimer);
        this.restartTimer = setTimeout(() => {
          if (this.isLive && !this.isSpeaking) {
            this._startRecognitionInstance();
          }
        }, 380);
      } else {
        this.callbacks.onStateChange?.('idle');
      }
    };

    utter.onend = finish;
    utter.onerror = finish;

    window.speechSynthesis.speak(utter);
  }

  stopSpeaking() {
    clearInterval(this.lipTimer);
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    if (this.isSpeaking) {
      this.isSpeaking = false;
      this.callbacks.onSpeakEnd?.();
    }
  }
}
