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

const WAKE_WORD_REGEX =
  /\b(?:hey\s+aira|ok\s+aira|hi\s+aira|ei\s+aira|oy\s+aira|hello\s+aira|aira|ayra|era)\b|(?:হেই\s*আইরা|এই\s*আইরা|ওকে\s*আইরা|আইরা)/i;

export class VoiceEngine {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;

    this.lang = 'bn-BD';
    this.handsFree = true;
    this.wakeWordMode = true; // "Hey Aira" standby mode by default
    this.isAwake = false;
    this.awakeTimer = null;
    this.awakeDurationMs = 20000;

    this.isLive = false;
    this.isSpeaking = false;
    this.muted = false;
    this.rate = 1.02;
    this.pitch = 1.08;
    this.selectedVoiceURI = '';

    this.recognition = null;
    this.voices = [];
    this.audioCtx = null;
    this.analyser = null;
    this.micStream = null;
    this.audioData = null;
    this.lipTimer = null;
    this.restartTimer = null;

    this._initSpeechRecognition();
    this._initVoices();
  }

  isRecognitionSupported() {
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  playWakeChime() {
    try {
      const AudioContextCls = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCls) return;
      const ctx = this.audioCtx || new AudioContextCls();
      if (ctx.state === 'suspended') ctx.resume();

      const now = ctx.currentTime;
      const notes = [587.33, 880.0]; // warm D5 -> A5 chime
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.09);
        gain.gain.setValueAtTime(0.001, now + idx * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.09 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.24);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.09);
        osc.stop(now + idx * 0.09 + 0.26);
      });
    } catch {
      // Ignore audio errors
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

  _initSpeechRecognition() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) return;

    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.lang = this.lang;

    rec.onstart = () => {
      if (!this.isSpeaking) {
        this.callbacks.onStateChange?.(this.wakeWordMode && !this.isAwake ? 'standby' : 'listening');
      }
    };

    rec.onresult = (event) => {
      let interim = '';
      let finalTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          finalTranscript += res[0].transcript;
        } else {
          interim += res[0].transcript;
        }
      }

      const combined = (finalTranscript || interim).trim();

      // Barge-in: if user speaks while Aira is talking
      if (combined.length > 2 && this.isSpeaking) {
        if (!this.wakeWordMode || this.isAwake || WAKE_WORD_REGEX.test(combined)) {
          this.stopSpeaking();
        }
      }

      if (interim.trim()) {
        if (!this.wakeWordMode || this.isAwake || WAKE_WORD_REGEX.test(interim)) {
          this.callbacks.onInterim?.(interim.trim());
        }
      }

      if (finalTranscript.trim()) {
        const text = finalTranscript.trim();
        this.callbacks.onInterim?.('');

        if (this.wakeWordMode && !this.isAwake) {
          const match = text.match(WAKE_WORD_REGEX);
          if (!match) {
            return; // Ignore background speech in standby until "Hey Aira"
          }
          // Wake-word detected!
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
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        this.isLive = false;
        this.isAwake = false;
        this.callbacks.onError?.('Microphone permission denied. Please allow mic access in Chrome.');
        this.callbacks.onStateChange?.('idle');
      } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
        this.callbacks.onError?.(`Voice notice: ${event.error}`);
      }
    };

    rec.onend = () => {
      if (this.isLive && this.handsFree && !this.isSpeaking) {
        clearTimeout(this.restartTimer);
        this.restartTimer = setTimeout(() => {
          if (this.isLive && !this.isSpeaking) {
            try {
              this.recognition.lang = this.lang;
              this.recognition.start();
            } catch {
              // Already running
            }
          }
        }, 280);
      } else if (!this.isLive && !this.isSpeaking) {
        this.callbacks.onStateChange?.('idle');
      }
    };

    this.recognition = rec;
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

  async startLive() {
    if (!this.isRecognitionSupported()) {
      this.callbacks.onError?.('Speech Recognition is not supported in this browser. Open in Chrome or Edge.');
      return false;
    }

    this.isLive = true;
    this.isAwake = !this.wakeWordMode;
    await this._initMicVisualizer();

    try {
      this.recognition.lang = this.lang;
      this.recognition.start();
    } catch {
      // May already be running
    }
    this.callbacks.onStateChange?.(this.wakeWordMode ? 'standby' : 'listening');
    return true;
  }

  stopLive() {
    this.isLive = false;
    this.isAwake = false;
    clearTimeout(this.restartTimer);
    clearTimeout(this.awakeTimer);
    try {
      this.recognition?.stop();
    } catch {
      // Ignore
    }
    this._stopMicVisualizer();
    if (!this.isSpeaking) {
      this.callbacks.onStateChange?.('idle');
    }
  }

  async _initMicVisualizer() {
    if (this.analyser || !navigator.mediaDevices?.getUserMedia) return;
    try {
      this.micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioContextCls = window.AudioContext || window.webkitAudioContext;
      this.audioCtx = new AudioContextCls();
      const source = this.audioCtx.createMediaStreamSource(this.micStream);
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 64;
      source.connect(this.analyser);
      this.audioData = new Uint8Array(this.analyser.frequencyBinCount);
    } catch {
      // Visualizer falls back gracefully
    }
  }

  _stopMicVisualizer() {
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.analyser = null;
    this.audioData = null;
  }

  getMicLevel() {
    if (!this.analyser || !this.audioData) return 0;
    this.analyser.getByteFrequencyData(this.audioData);
    let sum = 0;
    for (let i = 0; i < this.audioData.length; i++) sum += this.audioData[i];
    return Math.min(1, sum / (this.audioData.length * 140));
  }

  setLanguage(lang) {
    this.lang = lang;
    if (this.recognition) {
      this.recognition.lang = lang;
      if (this.isLive && !this.isSpeaking) {
        try {
          this.recognition.stop();
        } catch {
          // Will auto-restart with new language
        }
      }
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
    const femaleHints = ['female', 'samantha', 'aria', 'jenny', 'zira', 'google', 'tanisha', 'priya', 'nabanita', 'kalpana', 'sara', 'victoria', 'karen', 'moira'];

    const scoreVoice = (v) => {
      let score = 0;
      const l = v.lang.toLowerCase();
      const n = v.name.toLowerCase();
      if (l.startsWith(preferredLang)) score += 10;
      else if (l.startsWith('en')) score += 4;
      if (femaleHints.some((h) => n.includes(h))) score += 5;
      if (n.includes('natural') || n.includes('neural') || n.includes('google')) score += 3;
      return score;
    };

    return [...this.voices].sort((a, b) => scoreVoice(b) - scoreVoice(a))[0] || null;
  }

  speak(text, emotion = 'calm') {
    this.stopSpeaking();

    if (this.muted || !window.speechSynthesis || !text.trim()) {
      return;
    }

    if (this.isLive) {
      try {
        this.recognition?.stop();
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
            try {
              this.recognition.lang = this.lang;
              this.recognition.start();
            } catch {
              // Ignore
            }
          }
        }, 320);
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
