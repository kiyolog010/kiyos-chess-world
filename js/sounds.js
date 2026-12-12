/* ============================================================================
   Kiyo's Chess World — js/sounds.js
   Chess.com-Style Tactile Wooden Board Acoustics (Pure Web Audio API)
   Exposes: window.KiyoSound
   ============================================================================ */

(function () {
  'use strict';

  const STORAGE_KEY = 'kiyo_sound_enabled';
  let ctx = null;
  let noiseBuffer = null;
  let enabled = true;

  try {
    enabled = localStorage.getItem(STORAGE_KEY) !== 'false';
  } catch (_) {}

  function ensureContext() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (!noiseBuffer && ctx) {
      const length = Math.floor(ctx.sampleRate * 0.14);
      noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    return ctx;
  }

  // Core wooden piece-on-board impact synthesizer
  function woodImpact(audio, startTime, opts = {}) {
    const {
      bodyStart = 290,
      bodyEnd = 96,
      bodyGain = 0.42,
      bodyDur = 0.055,
      clickFreq = 1650,
      clickQ = 1.6,
      clickGain = 0.32,
      clickDur = 0.022,
      woodFreq = 720,
      woodGain = 0.14
    } = opts;

    // 1. Hollow wooden board body thump
    const bodyOsc = audio.createOscillator();
    const bodyAmp = audio.createGain();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(bodyStart, startTime);
    bodyOsc.frequency.exponentialRampToValueAtTime(Math.max(30, bodyEnd), startTime + bodyDur);

    bodyAmp.gain.setValueAtTime(0.0001, startTime);
    bodyAmp.gain.linearRampToValueAtTime(bodyGain, startTime + 0.0025);
    bodyAmp.gain.exponentialRampToValueAtTime(0.0008, startTime + bodyDur);

    const bodyFilter = audio.createBiquadFilter();
    bodyFilter.type = 'lowpass';
    bodyFilter.frequency.setValueAtTime(620, startTime);

    bodyOsc.connect(bodyFilter);
    bodyFilter.connect(bodyAmp);
    bodyAmp.connect(audio.destination);
    bodyOsc.start(startTime);
    bodyOsc.stop(startTime + bodyDur + 0.015);

    // 2. Crisp short wood-contact transient (filtered noise burst)
    if (noiseBuffer) {
      const noise = audio.createBufferSource();
      noise.buffer = noiseBuffer;

      const bp = audio.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(clickFreq, startTime);
      bp.Q.setValueAtTime(clickQ, startTime);

      const nAmp = audio.createGain();
      nAmp.gain.setValueAtTime(0.0001, startTime);
      nAmp.gain.linearRampToValueAtTime(clickGain, startTime + 0.0018);
      nAmp.gain.exponentialRampToValueAtTime(0.0008, startTime + clickDur);

      noise.connect(bp);
      bp.connect(nAmp);
      nAmp.connect(audio.destination);
      noise.start(startTime);
      noise.stop(startTime + clickDur + 0.01);
    }

    // 3. Subtle mid-wood cavity resonance ("tok" character)
    const woodOsc = audio.createOscillator();
    const woodAmp = audio.createGain();
    woodOsc.type = 'sine';
    woodOsc.frequency.setValueAtTime(woodFreq, startTime);
    woodOsc.frequency.exponentialRampToValueAtTime(woodFreq * 0.58, startTime + 0.028);

    woodAmp.gain.setValueAtTime(0.0001, startTime);
    woodAmp.gain.linearRampToValueAtTime(woodGain, startTime + 0.002);
    woodAmp.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.032);

    woodOsc.connect(woodAmp);
    woodAmp.connect(audio.destination);
    woodOsc.start(startTime);
    woodOsc.stop(startTime + 0.038);
  }

  function toneBurst(audio, startTime, freq, endFreq, dur, peakGain, type = 'sine') {
    const osc = audio.createOscillator();
    const amp = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + dur);
    }
    amp.gain.setValueAtTime(0.0001, startTime);
    amp.gain.linearRampToValueAtTime(peakGain, startTime + 0.006);
    amp.gain.exponentialRampToValueAtTime(0.0008, startTime + dur);

    osc.connect(amp);
    amp.connect(audio.destination);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.015);
  }

  function play(kind = 'move') {
    if (!enabled) return;
    try {
      const audio = ensureContext();
      if (!audio) return;
      const now = audio.currentTime + 0.004;

      switch (kind) {
        case 'move': {
          // Clean, crisp wooden placement tap
          woodImpact(audio, now, {
            bodyStart: 275,
            bodyEnd: 92,
            bodyGain: 0.44,
            bodyDur: 0.052,
            clickFreq: 1650,
            clickQ: 1.7,
            clickGain: 0.30,
            clickDur: 0.020,
            woodFreq: 690,
            woodGain: 0.14
          });
          break;
        }

        case 'capture': {
          // Sharp two-stage wood snap (piece knocks piece + lands firmly)
          woodImpact(audio, now, {
            bodyStart: 360,
            bodyEnd: 130,
            bodyGain: 0.34,
            bodyDur: 0.038,
            clickFreq: 2500,
            clickQ: 1.3,
            clickGain: 0.44,
            clickDur: 0.022,
            woodFreq: 1120,
            woodGain: 0.18
          });
          woodImpact(audio, now + 0.026, {
            bodyStart: 230,
            bodyEnd: 74,
            bodyGain: 0.52,
            bodyDur: 0.068,
            clickFreq: 1350,
            clickQ: 1.2,
            clickGain: 0.34,
            clickDur: 0.028,
            woodFreq: 540,
            woodGain: 0.15
          });
          break;
        }

        case 'castle': {
          // Signature quick double wooden tap (King then Rook)
          woodImpact(audio, now, {
            bodyStart: 265,
            bodyEnd: 90,
            bodyGain: 0.40,
            bodyDur: 0.048,
            clickFreq: 1550,
            clickGain: 0.28,
            woodFreq: 650,
            woodGain: 0.13
          });
          woodImpact(audio, now + 0.105, {
            bodyStart: 305,
            bodyEnd: 102,
            bodyGain: 0.44,
            bodyDur: 0.052,
            clickFreq: 1850,
            clickGain: 0.32,
            woodFreq: 760,
            woodGain: 0.15
          });
          break;
        }

        case 'check': {
          // Firm wooden snap + crisp resonant warning knock
          woodImpact(audio, now, {
            bodyStart: 320,
            bodyEnd: 98,
            bodyGain: 0.48,
            bodyDur: 0.062,
            clickFreq: 2200,
            clickQ: 1.4,
            clickGain: 0.40,
            clickDur: 0.026,
            woodFreq: 860,
            woodGain: 0.16
          });
          toneBurst(audio, now + 0.008, 920, 640, 0.11, 0.11, 'triangle');
          toneBurst(audio, now + 0.008, 1380, 1280, 0.08, 0.055, 'sine');
          break;
        }

        case 'promote': {
          // Crisp tap + bright ascending promotion chime
          woodImpact(audio, now, {
            bodyStart: 295,
            bodyEnd: 98,
            bodyGain: 0.40,
            bodyDur: 0.05,
            clickFreq: 1900,
            clickGain: 0.32,
            woodFreq: 740,
            woodGain: 0.14
          });
          toneBurst(audio, now + 0.025, 587.3, 587.3, 0.09, 0.10, 'triangle');
          toneBurst(audio, now + 0.085, 880.0, 880.0, 0.16, 0.12, 'triangle');
          break;
        }

        case 'gameEnd': {
          // Decisive final move tap + warm two-note cadence
          woodImpact(audio, now, {
            bodyStart: 240,
            bodyEnd: 72,
            bodyGain: 0.50,
            bodyDur: 0.075,
            clickFreq: 1500,
            clickGain: 0.32,
            woodFreq: 560,
            woodGain: 0.14
          });
          toneBurst(audio, now + 0.06, 440, 440, 0.18, 0.09, 'triangle');
          toneBurst(audio, now + 0.15, 554.37, 554.37, 0.24, 0.09, 'triangle');
          break;
        }

        case 'notify': {
          // Clean positive chime for solved drill move
          toneBurst(audio, now, 523.25, 523.25, 0.10, 0.10, 'sine');
          toneBurst(audio, now + 0.075, 659.25, 659.25, 0.16, 0.11, 'sine');
          break;
        }

        case 'illegal': {
          // Soft muted low double-thud for wrong retry guess
          toneBurst(audio, now, 185, 130, 0.08, 0.16, 'triangle');
          toneBurst(audio, now + 0.085, 150, 105, 0.10, 0.14, 'triangle');
          break;
        }

        default:
          woodImpact(audio, now);
      }
    } catch (_) {}
  }

  function setEnabled(val) {
    enabled = Boolean(val);
    try {
      localStorage.setItem(STORAGE_KEY, String(enabled));
    } catch (_) {}
  }

  window.KiyoSound = {
    play,
    setEnabled,
    isEnabled: () => enabled
  };
})();
