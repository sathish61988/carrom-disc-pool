// Carrom Disc Pool — Championship Parlor Engine
// 100% file:// & Vercel compatible: Procedural 3D-styled Canvas, Rigid-Body Physics,
// Smart Bank-Shot AI (Master Kabir), PeerJS 1.5.4 P2P, Web Audio, Telegram Haptics & Monetag Ads.
(function (global) {
  'use strict';

  var ROOM_PREFIX = 'tapzone-carrom-';
  var ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var TG_APP_URL = 'https://t.me/TapZoneArcadeBot/carrom';
  var WINNERS_RTDB_URL = 'https://tapzone-arcade-default-rtdb.asia-southeast1.firebasedatabase.app/winners.json';
  var _reportedWinKeys = {};
  function getPlayerDisplayName() {
    try {
      var q = new URLSearchParams(global.location.search).get('uname');
      if (q && q.trim()) {
        var clean = q.trim().slice(0, 24);
        try { localStorage.setItem('tz_verified_name', clean); } catch (_) {}
        return clean;
      }
    } catch (_) {}
    try {
      var tgFirst = global.Telegram && global.Telegram.WebApp && global.Telegram.WebApp.initDataUnsafe && global.Telegram.WebApp.initDataUnsafe.user && global.Telegram.WebApp.initDataUnsafe.user.first_name;
      if (tgFirst && String(tgFirst).trim()) return String(tgFirst).trim().slice(0, 24);
    } catch (_) {}
    try {
      var lsName = localStorage.getItem('tz_verified_name');
      if (lsName && lsName.trim() && lsName.trim() !== 'Explorer') return lsName.trim().slice(0, 24);
    } catch (_) {}
    return 'Player';
  }
  function getPlayerUid() {
    try {
      var tgId = global.Telegram && global.Telegram.WebApp && global.Telegram.WebApp.initDataUnsafe && global.Telegram.WebApp.initDataUnsafe.user && global.Telegram.WebApp.initDataUnsafe.user.id;
      if (tgId) return String(tgId);
      var q = new URLSearchParams(global.location.search).get('uid');
      if (q && q.trim() && q.trim() !== 'guest_browser') {
        try { localStorage.setItem('tz_uid', q.trim()); } catch (_) {}
        return q.trim();
      }
      var ls = localStorage.getItem('tz_verified_uid') || localStorage.getItem('tz_uid');
      if (ls && ls.trim() && ls.trim() !== 'guest_browser') return ls.trim();
      var generated = 'web_' + Math.random().toString(36).slice(2, 10);
      localStorage.setItem('tz_uid', generated);
      return generated;
    } catch (_) {}
    return 'web_' + Math.random().toString(36).slice(2, 10);
  }
  function reportLiveWinner(gameTitle, rewardText, eventKey) {
    try {
      if (!rewardText) return;
      if (eventKey) {
        if (_reportedWinKeys[eventKey]) return;
        _reportedWinKeys[eventKey] = true;
      }
      fetch(WINNERS_RTDB_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: getPlayerDisplayName(),
          game: gameTitle,
          reward: String(rewardText).trim(),
          uid: getPlayerUid(),
          ts: Date.now()
        }),
        keepalive: true
      }).catch(function () {});
    } catch (_) {}
  }

  var BOARD_SIZE = 800;
  var WALL_MIN = 60;
  var WALL_MAX = 740;
  var CENTER = 400;
  var DISC_R = 17;
  var STRIKER_R = 22;
  var POCKET_R = 27;
  var DISC_MASS = 1.0;
  var STRIKER_MASS = 2.6;

  var BASELINE_Y_BOTTOM = 626;
  var BASELINE_Y_TOP = 174;
  var BASELINE_X_MIN = 214;
  var BASELINE_X_MAX = 586;

  var RESTITUTION_DISC = 0.87;
  var RESTITUTION_RAIL = 0.78;
  var MAX_SHOT_SPEED = 1760;
  var MIN_DRAG = 18;
  var MAX_DRAG = 170;

  var POCKETS = [
    { x: WALL_MIN + 30, y: WALL_MIN + 30 },
    { x: WALL_MAX - 30, y: WALL_MIN + 30 },
    { x: WALL_MIN + 30, y: WALL_MAX - 30 },
    { x: WALL_MAX - 30, y: WALL_MAX - 30 },
  ];

  var BGM_STORAGE_KEY = 'carrom_parlor_bgm_muted';
  var SFX_STORAGE_KEY = 'carrom_parlor_sfx_muted';

  /* ---------------- Safe Storage & Utilities ---------------- */

  function readStorage(key) {
    try {
      return global.localStorage ? global.localStorage.getItem(key) : null;
    } catch (e) {
      return null;
    }
  }

  function writeStorage(key, value) {
    try {
      if (global.localStorage) global.localStorage.setItem(key, String(value));
    } catch (e) {}
  }

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function hypot(dx, dy) {
    return Math.sqrt(dx * dx + dy * dy);
  }

  function sanitizeCode(raw) {
    return String(raw || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 5);
  }

  function generateRoomCode() {
    var code = '';
    for (var i = 0; i < 5; i++) {
      code += ROOM_CHARS.charAt(Math.floor(Math.random() * ROOM_CHARS.length));
    }
    return code;
  }

  /* ---------------- Telegram WebApp Bridge & Haptics ---------------- */

  var tg = global.Telegram && global.Telegram.WebApp ? global.Telegram.WebApp : null;

  function initTelegram() {
    var profile = {
      isTelegram: false,
      name: 'Player',
      firstName: '',
      avatarUrl: null,
      initials: 'CP',
    };

    if (!tg) return profile;

    try {
      if (typeof tg.ready === 'function') tg.ready();
      if (typeof tg.expand === 'function') tg.expand();
      if (typeof tg.setHeaderColor === 'function') tg.setHeaderColor('#072117');
      if (typeof tg.setBackgroundColor === 'function') tg.setBackgroundColor('#072117');
    } catch (e) {}

    var rawUser = tg.initDataUnsafe && tg.initDataUnsafe.user ? tg.initDataUnsafe.user : null;
    if (rawUser) {
      var first = String(rawUser.first_name || rawUser.username || '').trim();
      var full = [rawUser.first_name, rawUser.last_name].filter(Boolean).join(' ').trim();
      var name = full || rawUser.username || 'Player';
      var initials =
        name
          .split(/\s+/)
          .slice(0, 2)
          .map(function (p) {
            return p && p[0] ? p[0].toUpperCase() : '';
          })
          .join('') || 'TG';
      profile = {
        isTelegram: true,
        name: name.slice(0, 18),
        firstName: first.slice(0, 16),
        avatarUrl: rawUser.photo_url || null,
        initials: initials,
      };
    } else {
      profile.isTelegram = true;
    }

    return profile;
  }

  var lastCollisionHapticAt = 0;

  function triggerHaptic(type) {
    var hf = tg && tg.HapticFeedback ? tg.HapticFeedback : null;
    var now = performance.now();

    if (type === 'hit_light' || type === 'hit_hard') {
      if (now - lastCollisionHapticAt < 65) return;
      lastCollisionHapticAt = now;
    }

    if (hf) {
      try {
        if (type === 'release') {
          if (typeof hf.impactOccurred === 'function') hf.impactOccurred('medium');
        } else if (type === 'hit_light') {
          if (typeof hf.impactOccurred === 'function') hf.impactOccurred('light');
        } else if (type === 'hit_hard') {
          if (typeof hf.impactOccurred === 'function') hf.impactOccurred('heavy');
        } else if (type === 'pocket') {
          if (typeof hf.notificationOccurred === 'function') hf.notificationOccurred('success');
        } else if (type === 'queen') {
          if (typeof hf.notificationOccurred === 'function') hf.notificationOccurred('success');
          if (typeof hf.impactOccurred === 'function') hf.impactOccurred('heavy');
        } else if (type === 'foul') {
          if (typeof hf.notificationOccurred === 'function') hf.notificationOccurred('error');
          if (typeof hf.impactOccurred === 'function') hf.impactOccurred('heavy');
        } else if (type === 'win') {
          if (typeof hf.notificationOccurred === 'function') hf.notificationOccurred('success');
        }
      } catch (e) {}
    }

    try {
      if (global.navigator && typeof global.navigator.vibrate === 'function') {
        if (type === 'release') global.navigator.vibrate(20);
        else if (type === 'hit_light') global.navigator.vibrate(10);
        else if (type === 'hit_hard') global.navigator.vibrate(28);
        else if (type === 'pocket') global.navigator.vibrate([25, 25, 45]);
        else if (type === 'queen') global.navigator.vibrate([45, 30, 75]);
        else if (type === 'foul') global.navigator.vibrate([85, 45, 115]);
        else if (type === 'win') global.navigator.vibrate([70, 40, 70, 40, 140]);
      }
    } catch (e) {}
  }

  function getStartRoomCode() {
    var tgParam =
      tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param
        ? tg.initDataUnsafe.start_param
        : '';
    var urlParam = '';
    try {
      var params = new URLSearchParams(global.location.search || '');
      urlParam = params.get('startapp') || '';
    } catch (e) {}
    var code = sanitizeCode(tgParam || urlParam);
    return code.length === 5 ? code : '';
  }

  function shareOnTelegram(roomCode, onToast) {
    var cleanCode = sanitizeCode(roomCode);
    var targetUrl = cleanCode ? TG_APP_URL + '?startapp=' + cleanCode : TG_APP_URL;
    var text = cleanCode
      ? '🎯 Join my Carrom Disc Pool 1v1 room (' + cleanCode + ') on TapZone Arcade!'
      : '🎯 Play Carrom Disc Pool in 3D on TapZone Arcade! Can you pocket the Queen?';
    var shareUrl =
      'https://t.me/share/url?url=' +
      encodeURIComponent(targetUrl) +
      '&text=' +
      encodeURIComponent(text);

    if (tg && typeof tg.openTelegramLink === 'function') {
      try {
        tg.openTelegramLink(shareUrl);
        return;
      } catch (e) {}
    }

    var popup = null;
    try {
      popup = global.open(shareUrl, '_blank', 'noopener,noreferrer');
    } catch (e) {
      popup = null;
    }

    if (global.navigator && global.navigator.clipboard && global.navigator.clipboard.writeText) {
      global.navigator.clipboard.writeText(text + ' ' + targetUrl).catch(function () {});
      if (onToast) onToast(cleanCode ? 'Room invite copied to clipboard!' : 'Challenge link copied!');
      return;
    }

    if (!popup && onToast) {
      onToast(cleanCode ? 'Share Room Code: ' + cleanCode : 'Invite link ready!');
    }
  }

  /* ---------------- Procedural Web Audio Engine (Zero External Audio) ---------------- */

  function midiToFreq(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  // Soft Parlor Lounge Acoustic/Marimba Loop (~96 BPM)
  var STEP_SEC = 60 / 96 / 2;
  var MELODY_A = [
    72, 0, 76, 79, 0, 74, 72, 0,
    69, 0, 72, 76, 0, 74, 67, 0,
    72, 0, 76, 79, 83, 0, 79, 76,
    74, 0, 72, 69, 72, 0, 0, 0,
  ];
  var MELODY_B = [
    76, 0, 79, 84, 0, 81, 79, 0,
    74, 0, 76, 79, 0, 74, 72, 0,
    69, 72, 76, 0, 79, 76, 74, 0,
    72, 0, 74, 76, 72, 0, 0, 0,
  ];
  var BASS_NOTES = [
    48, 0, 0, 55, 0, 0, 48, 0,
    45, 0, 0, 52, 0, 0, 45, 0,
    41, 0, 0, 48, 0, 0, 41, 0,
    43, 0, 0, 50, 43, 0, 0, 0,
  ];
  var PAD_CHORDS = [
    [48, 55, 62, 64], // Cmaj9
    [45, 52, 57, 60], // Am7
    [53, 57, 60, 64], // Fmaj7
    [55, 59, 62, 64], // G6
  ];

  function CarromAudio() {
    this.ctx = null;
    this.masterComp = null;
    this.bgmGain = null;
    this.sfxGain = null;
    this.echoIn = null;
    this.noiseBuffer = null;

    this.bgmMuted = readStorage(BGM_STORAGE_KEY) === 'true';
    this.sfxMuted = readStorage(SFX_STORAGE_KEY) === 'true';
    this.adPaused = false;
    this.unlocked = false;
    this.bgmTimer = null;
    this.stepIndex = 0;
    this.nextStepTime = 0;
    this.lastClackAt = 0;
    this.lastRailAt = 0;

    this._bindLifecycle();
  }

  CarromAudio.prototype._bindLifecycle = function () {
    var self = this;
    function unlock() {
      if (self.unlocked) return;
      self.unlocked = true;
      self._ensureCtx();
      if (!self.bgmMuted && !self.adPaused && !document.hidden) {
        self.startBgm();
      }
    }

    ['pointerdown', 'click', 'keydown'].forEach(function (evt) {
      global.addEventListener(evt, unlock, { passive: true });
    });

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) {
          self._fadeBgmTo(0, 0.12);
        } else if (!self.bgmMuted && !self.adPaused && self.unlocked) {
          self._ensureCtx();
          self.startBgm();
          self._fadeBgmTo(0.24, 0.25);
        }
      });
    }
  };

  CarromAudio.prototype._ensureCtx = function () {
    if (!this.ctx) {
      var AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.masterComp = this.ctx.createDynamicsCompressor();
      this.masterComp.threshold.value = -14;
      this.masterComp.ratio.value = 4;
      this.masterComp.connect(this.ctx.destination);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = this.bgmMuted || this.adPaused ? 0 : 0.24;
      this.bgmGain.connect(this.masterComp);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxMuted ? 0 : 0.88;
      this.sfxGain.connect(this.masterComp);

      var delay = this.ctx.createDelay(1.0);
      delay.delayTime.value = 0.24;
      var fb = this.ctx.createGain();
      fb.gain.value = 0.22;
      var wet = this.ctx.createGain();
      wet.gain.value = 0.24;
      delay.connect(fb);
      fb.connect(delay);
      delay.connect(wet);
      wet.connect(this.bgmGain);
      this.echoIn = delay;

      var len = Math.floor(this.ctx.sampleRate * 0.5);
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      var ch = this.noiseBuffer.getChannelData(0);
      for (var i = 0; i < len; i++) {
        ch[i] = Math.random() * 2 - 1;
      }
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(function () {});
    }
    return this.ctx;
  };

  CarromAudio.prototype._fadeBgmTo = function (target, sec) {
    if (!this.ctx || !this.bgmGain) return;
    var now = this.ctx.currentTime;
    this.bgmGain.gain.cancelScheduledValues(now);
    this.bgmGain.gain.setValueAtTime(this.bgmGain.gain.value, now);
    this.bgmGain.gain.linearRampToValueAtTime(target, now + (sec || 0.15));
  };

  CarromAudio.prototype.toggleBgm = function () {
    this.bgmMuted = !this.bgmMuted;
    writeStorage(BGM_STORAGE_KEY, this.bgmMuted);
    this._ensureCtx();
    if (this.bgmMuted) {
      this._fadeBgmTo(0, 0.14);
    } else if (!this.adPaused) {
      this.startBgm();
      this._fadeBgmTo(0.24, 0.22);
    }
    return this.bgmMuted;
  };

  CarromAudio.prototype.toggleSfx = function () {
    this.sfxMuted = !this.sfxMuted;
    writeStorage(SFX_STORAGE_KEY, this.sfxMuted);
    var ctx = this._ensureCtx();
    if (ctx && this.sfxGain) {
      this.sfxGain.gain.setValueAtTime(this.sfxMuted ? 0 : 0.88, ctx.currentTime);
    }
    if (!this.sfxMuted) this.playClick();
    return this.sfxMuted;
  };

  CarromAudio.prototype.pauseForAd = function () {
    this.adPaused = true;
    this._fadeBgmTo(0, 0.1);
  };

  CarromAudio.prototype.resumeAfterAd = function () {
    this.adPaused = false;
    if (!this.bgmMuted && !document.hidden) {
      this._ensureCtx();
      this.startBgm();
      this._fadeBgmTo(0.24, 0.22);
    }
  };

  CarromAudio.prototype.startBgm = function () {
    var ctx = this._ensureCtx();
    if (!ctx || this.bgmTimer) return;
    var self = this;
    this.nextStepTime = ctx.currentTime + 0.06;

    this.bgmTimer = setInterval(function () {
      if (!self.ctx || self.bgmMuted || self.adPaused || document.hidden) {
        self.nextStepTime = self.ctx ? self.ctx.currentTime + 0.06 : 0;
        return;
      }
      while (self.nextStepTime < self.ctx.currentTime + 0.22) {
        self._scheduleBgmStep(self.stepIndex, self.nextStepTime);
        self.nextStepTime += STEP_SEC;
        self.stepIndex = (self.stepIndex + 1) % 64;
      }
    }, 65);
  };

  CarromAudio.prototype._scheduleBgmStep = function (step, time) {
    var idx = step % 32;
    var phrase = step < 32 ? MELODY_A : MELODY_B;

    var note = phrase[idx];
    if (note > 0) {
      this._playMarimba(midiToFreq(note), time, ((step % 5) - 2) * 0.1);
    }

    var bass = BASS_NOTES[idx];
    if (bass > 0) {
      this._playBass(midiToFreq(bass), time);
    }

    if (step % 2 === 1) {
      this._playBrush(time, step % 8 === 7 ? 0.036 : 0.02);
    }

    if (idx % 8 === 0) {
      var chord = PAD_CHORDS[Math.floor(idx / 8) % PAD_CHORDS.length];
      this._playPad(chord, time, STEP_SEC * 7.8);
    }
  };

  CarromAudio.prototype._playMarimba = function (freq, time, pan) {
    var ctx = this.ctx;
    var o1 = ctx.createOscillator();
    var o2 = ctx.createOscillator();
    var g = ctx.createGain();
    var g2 = ctx.createGain();

    o1.type = 'sine';
    o1.frequency.setValueAtTime(freq, time);
    o2.type = 'triangle';
    o2.frequency.setValueAtTime(freq * 2, time);
    g2.gain.value = 0.16;

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.18, time + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.32);

    o1.connect(g);
    o2.connect(g2);
    g2.connect(g);

    if (typeof ctx.createStereoPanner === 'function') {
      var p = ctx.createStereoPanner();
      p.pan.setValueAtTime(pan, time);
      g.connect(p);
      p.connect(this.bgmGain);
      if (this.echoIn) p.connect(this.echoIn);
    } else {
      g.connect(this.bgmGain);
      if (this.echoIn) g.connect(this.echoIn);
    }

    o1.start(time);
    o2.start(time);
    o1.stop(time + 0.34);
    o2.stop(time + 0.34);
  };

  CarromAudio.prototype._playBass = function (freq, time) {
    var ctx = this.ctx;
    var o = ctx.createOscillator();
    var lp = ctx.createBiquadFilter();
    var g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(freq, time);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(340, time);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.14, time + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.42);
    o.connect(lp);
    lp.connect(g);
    g.connect(this.bgmGain);
    o.start(time);
    o.stop(time + 0.44);
  };

  CarromAudio.prototype._playBrush = function (time, vol) {
    if (!this.noiseBuffer) return;
    var ctx = this.ctx;
    var src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(5200, time);
    bp.Q.value = 1.4;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(vol, time + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.bgmGain);
    src.start(time);
    src.stop(time + 0.055);
  };

  CarromAudio.prototype._playPad = function (chord, time, dur) {
    var ctx = this.ctx;
    var self = this;
    chord.forEach(function (m) {
      var osc = ctx.createOscillator();
      var lp = ctx.createBiquadFilter();
      var g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(midiToFreq(m), time);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(620, time);
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(0.032, time + 0.4);
      g.gain.linearRampToValueAtTime(0.025, time + dur - 0.3);
      g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      osc.connect(lp);
      lp.connect(g);
      g.connect(self.bgmGain);
      osc.start(time);
      osc.stop(time + dur + 0.05);
    });
  };

  CarromAudio.prototype._sfxTone = function (freq, dur, type, vol, delay, endFreq) {
    if (this.sfxMuted) return;
    var ctx = this._ensureCtx();
    if (!ctx) return;

    var now = ctx.currentTime + (delay || 0);
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), now + dur);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(vol || 0.16, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  };

  CarromAudio.prototype.playClick = function () {
    this._sfxTone(640, 0.045, 'triangle', 0.12, 0, 820);
  };

  CarromAudio.prototype.playRelease = function (power) {
    if (this.sfxMuted) return;
    var p = clamp(power || 0.5, 0.15, 1);
    this._sfxTone(280 + p * 180, 0.065, 'triangle', 0.18 * p, 0, 120);
  };

  CarromAudio.prototype.playDiscClack = function (intensity) {
    if (this.sfxMuted) return;
    var ctx = this._ensureCtx();
    if (!ctx) return;
    var nowMs = performance.now();
    if (nowMs - this.lastClackAt < 18) return;
    this.lastClackAt = nowMs;

    var v = clamp(intensity, 0.08, 1.0);
    var now = ctx.currentTime;
    var pitchJitter = 0.94 + Math.random() * 0.12;

    // Hardwood/acrylic modal resonance
    var o1 = ctx.createOscillator();
    var o2 = ctx.createOscillator();
    var g1 = ctx.createGain();
    o1.type = 'triangle';
    o1.frequency.setValueAtTime(1080 * pitchJitter, now);
    o1.frequency.exponentialRampToValueAtTime(520 * pitchJitter, now + 0.032);
    o2.type = 'sine';
    o2.frequency.setValueAtTime(2350 * pitchJitter, now);
    o2.frequency.exponentialRampToValueAtTime(1250 * pitchJitter, now + 0.022);

    g1.gain.setValueAtTime(0.0001, now);
    g1.gain.linearRampToValueAtTime(0.26 * v, now + 0.002);
    g1.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);

    o1.connect(g1);
    o2.connect(g1);
    g1.connect(this.sfxGain);
    o1.start(now);
    o2.start(now);
    o1.stop(now + 0.042);
    o2.stop(now + 0.042);

    // Crisp transient click snap
    if (this.noiseBuffer) {
      var src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(3200 * pitchJitter, now);
      bp.Q.value = 2.2;
      var gn = ctx.createGain();
      gn.gain.setValueAtTime(0.22 * v, now);
      gn.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);
      src.connect(bp);
      bp.connect(gn);
      gn.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.022);
    }
  };

  CarromAudio.prototype.playRailThud = function (intensity) {
    if (this.sfxMuted) return;
    var nowMs = performance.now();
    if (nowMs - this.lastRailAt < 28) return;
    this.lastRailAt = nowMs;

    var v = clamp(intensity, 0.1, 1.0);
    this._sfxTone(175, 0.08, 'sine', 0.24 * v, 0, 68);
    this._sfxTone(420, 0.035, 'triangle', 0.11 * v, 0, 180);
  };

  CarromAudio.prototype.playPocketDrop = function (isOwn, isQueen) {
    if (this.sfxMuted) return;
    this._sfxTone(230, 0.12, 'sine', 0.22, 0, 96);
    if (isQueen) {
      this._sfxTone(659.25, 0.14, 'triangle', 0.16, 0.04);
      this._sfxTone(880, 0.2, 'triangle', 0.18, 0.12);
    } else if (isOwn) {
      this._sfxTone(523.25, 0.11, 'triangle', 0.14, 0.04);
      this._sfxTone(659.25, 0.16, 'triangle', 0.15, 0.1);
    }
  };

  CarromAudio.prototype.playQueenCover = function () {
    if (this.sfxMuted) return;
    var notes = [523.25, 659.25, 783.99, 1046.5];
    var self = this;
    notes.forEach(function (f, i) {
      self._sfxTone(f, 0.22, 'triangle', 0.15, i * 0.065);
    });
  };

  CarromAudio.prototype.playFoul = function () {
    if (this.sfxMuted) return;
    this._sfxTone(210, 0.14, 'sawtooth', 0.12, 0, 145);
    this._sfxTone(155, 0.22, 'sawtooth', 0.13, 0.12, 95);
  };

  CarromAudio.prototype.playVictory = function () {
    if (this.sfxMuted) return;
    var self = this;
    var fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    fanfare.forEach(function (f, i) {
      self._sfxTone(f, 0.34, 'triangle', 0.16, i * 0.09);
    });
  };

  /* ---------------- AdsGram Rewarded Ad Wrapper ---------------- */
  var ADSGRAM_BLOCK_ID = '64076';

  function getAdsgramBlockId() {
    if (window.__tzAdsgram && typeof window.__tzAdsgram.getBlockId === 'function') {
      return window.__tzAdsgram.getBlockId(ADSGRAM_BLOCK_ID);
    }
    try {
      var qBlock = new URLSearchParams(window.location.search).get('blockId');
      if (qBlock && /^\d+$/.test(qBlock.trim())) return String(qBlock.trim());
    } catch (_) {}
    return String(ADSGRAM_BLOCK_ID);
  }

  async function showRewardedAd(onReward, onError, audio, onToast) {
    if (window.__tzAdsgram) window.__tzAdsgram.hydrateHash();
    if (window.__tzAdsgram && !window.__tzAdsgram.isInsideTelegram()) {
      if (onToast) onToast('Open inside Telegram to watch rewarded ads.');
      if (typeof onError === 'function') onError(new Error('outside_telegram'));
      return false;
    }
    var sdk = window.__tzAdsgram
      ? await window.__tzAdsgram.waitForSdk(3000)
      : (window.Adsgram && typeof window.Adsgram.init === 'function' ? window.Adsgram : null);
    if (!sdk) {
      if (onToast) onToast('Ad SDK still loading. Try again.');
      if (typeof onError === 'function') onError(new Error('adsgram_unavailable'));
      return false;
    }

    if (audio) audio.pauseForAd();
    var blockId = getAdsgramBlockId();
    try {
      var adController = sdk.init({ blockId: blockId });
      if (!adController || typeof adController.show !== 'function') {
        throw new Error('adsgram_controller_invalid');
      }
      var result = await adController.show();
      if (audio) audio.resumeAfterAd();
      if (result && result.done === false) {
        if (typeof onError === 'function') onError(new Error('ad_skipped'));
        return false;
      }
      if (typeof onReward === 'function') onReward(result);
      return true;
    } catch (err) {
      console.error('[AdsGram Error]', blockId, err);
      if (audio) audio.resumeAfterAd();
      var msg = (err && (err.description || err.message)) || 'Ad not filled right now, try again.';
      if (onToast) onToast(msg);
      if (typeof onError === 'function') onError(err);
      return false;
    }
  }

  /* ---------------- PeerJS 1.5.4 P2P Multiplayer ---------------- */

  function MultiplayerManager() {
    this.peer = null;
    this.conn = null;
    this.isHost = false;
    this.roomCode = '';
    this.myPeerId = '';
    this.matchStarted = false;
    this.lobbyPlayers = []; // [{ peerId, name, discColor, isHost }]
    this.handlers = {};
  }

  MultiplayerManager.prototype.on = function (handlers) {
    this.handlers = handlers || {};
  };

  MultiplayerManager.prototype._emit = function (evt, payload) {
    if (this.handlers && typeof this.handlers[evt] === 'function') {
      this.handlers[evt](payload);
    }
  };

  MultiplayerManager.prototype.isAvailable = function () {
    return typeof global.Peer === 'function';
  };

  MultiplayerManager.prototype.leave = function () {
    if (this.conn) {
      try {
        this.conn.close();
      } catch (e) {}
      this.conn = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch (e) {}
      this.peer = null;
    }
    this.isHost = false;
    this.roomCode = '';
    this.myPeerId = '';
    this.matchStarted = false;
    this.lobbyPlayers = [];
  };

  MultiplayerManager.prototype.createRoom = function (hostProfile) {
    var self = this;
    this.leave();

    if (!this.isAvailable()) {
      this._emit('error', 'Online P2P unavailable offline');
      return;
    }

    this.isHost = true;
    this.roomCode = generateRoomCode();
    this.matchStarted = false;

    var peerId = ROOM_PREFIX + this.roomCode;
    var peer = new global.Peer(peerId);
    this.peer = peer;

    peer.on('open', function (id) {
      self.myPeerId = id;
      self.lobbyPlayers = [
        {
          peerId: id,
          name: (hostProfile && hostProfile.name ? hostProfile.name : 'Host').slice(0, 16),
          discColor: hostProfile && hostProfile.discColor === 'black' ? 'black' : 'white',
          isHost: true,
        },
      ];
      self._emit('roomReady', {
        roomCode: self.roomCode,
        isHost: true,
        players: self.lobbyPlayers.slice(),
      });
    });

    peer.on('connection', function (conn) {
      if (self.conn || self.lobbyPlayers.length >= 2 || self.matchStarted) {
        conn.on('open', function () {
          try {
            conn.send({ type: 'join_err', reason: 'Room is already full!' });
          } catch (e) {}
          setTimeout(function () {
            try {
              conn.close();
            } catch (e) {}
          }, 150);
        });
        return;
      }

      self.conn = conn;

      conn.on('data', function (msg) {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'join_req') {
          var hostColor = self.lobbyPlayers[0] ? self.lobbyPlayers[0].discColor : 'white';
          var guestColor = hostColor === 'white' ? 'black' : 'white';
          self.lobbyPlayers = [
            self.lobbyPlayers[0],
            {
              peerId: conn.peer,
              name: String(msg.name || 'Challenger').slice(0, 16),
              discColor: guestColor,
              isHost: false,
            },
          ];
          self._broadcastLobby();
          return;
        }
        self._emit('message', msg);
      });

      conn.on('close', function () {
        var departed = self.lobbyPlayers[1] || { name: 'Opponent' };
        self.conn = null;
        self.lobbyPlayers = self.lobbyPlayers.slice(0, 1);
        self._emit('peerLeft', departed);
        if (!self.matchStarted) {
          self._broadcastLobby();
        }
      });
    });

    peer.on('error', function (err) {
      var msg =
        err && err.type === 'unavailable-id'
          ? 'Room code busy — try creating again'
          : 'P2P connection error';
      self._emit('error', msg);
    });
  };

  MultiplayerManager.prototype.joinRoom = function (rawCode, guestProfile) {
    var self = this;
    var code = sanitizeCode(rawCode);
    if (code.length !== 5) {
      this._emit('error', 'Enter a valid 5-character room code');
      return;
    }

    this.leave();

    if (!this.isAvailable()) {
      this._emit('error', 'Online P2P unavailable offline');
      return;
    }

    this.isHost = false;
    this.roomCode = code;
    this.matchStarted = false;

    var peer = new global.Peer();
    this.peer = peer;

    peer.on('open', function (id) {
      self.myPeerId = id;
      var hostId = ROOM_PREFIX + code;
      var conn = peer.connect(hostId, { reliable: true });
      self.conn = conn;

      conn.on('open', function () {
        conn.send({
          type: 'join_req',
          name: (guestProfile && guestProfile.name ? guestProfile.name : 'Challenger').slice(0, 16),
        });
      });

      conn.on('data', function (msg) {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'join_err') {
          self._emit('error', msg.reason || 'Could not join room');
          self.leave();
          return;
        }
        if (msg.type === 'lobby_state') {
          self.lobbyPlayers = msg.players || [];
          self._emit('roomReady', {
            roomCode: self.roomCode,
            isHost: false,
            players: self.lobbyPlayers.slice(),
          });
          return;
        }
        self._emit('message', msg);
      });

      conn.on('close', function () {
        self._emit('peerLeft', { name: 'Host', isHostDisconnect: true });
      });
    });

    peer.on('error', function () {
      self._emit('error', 'Room ' + code + ' not found or offline');
      self.leave();
    });
  };

  MultiplayerManager.prototype._broadcastLobby = function () {
    var payload = {
      type: 'lobby_state',
      roomCode: this.roomCode,
      players: this.lobbyPlayers.slice(),
    };
    this.send(payload);
    this._emit('roomReady', {
      roomCode: this.roomCode,
      isHost: true,
      players: this.lobbyPlayers.slice(),
    });
  };

  MultiplayerManager.prototype.send = function (msg) {
    if (!this.conn) return;
    try {
      this.conn.send(msg);
    } catch (e) {}
  };

  MultiplayerManager.prototype.startOnlineMatch = function () {
    if (!this.isHost || this.lobbyPlayers.length < 2) return;
    this.matchStarted = true;
    var payload = {
      type: 'start_match',
      players: this.lobbyPlayers.slice(),
    };
    this.send(payload);
    this._emit('message', payload);
  };

  /* ---------------- Global State & DOM Cache ---------------- */

  var audio = new CarromAudio();
  var mp = new MultiplayerManager();
  var dom = {};

  var state = {
    tgUser: { name: 'Player', firstName: '', avatarUrl: null, initials: 'CP' },
    selectedLobbyDisc: 'white',
    pvpDiscs: ['white', 'black'],
    mode: null, // 'bot' | 'local' | 'online' | 'tour'
    gameMode: null, // 'bot' | 'local' | 'online' | 'tour'
    tourLevel: Math.max(1, parseInt(readStorage('carrom_pro_tour_level_v1') || '1', 10) || 1),
    tourTimeLeft: 90,
    tourLastWholeSec: 90,
    matchActive: false,
    isGamePaused: false,
    hasMadeFirstMove: false,
    gameOver: false,
    waitingForOpponent: false,
    isRemoteTurn: false,

    players: [
      { name: 'Player 1', discColor: 'white', isBot: false, peerId: null, laserTurns: 0, duePenalty: 0 },
      { name: 'Master Kabir', discColor: 'black', isBot: true, peerId: null, laserTurns: 0, duePenalty: 0 },
    ],
    localSeatIndex: 0, // Used in online mode (0=host, 1=guest)
    currentPlayerIndex: 0,
    currentTurn: 0,

    discs: [], // { id, type: 'white'|'black'|'queen', x, y, vx, vy, pocketed }
    striker: { x: CENTER, y: BASELINE_Y_BOTTOM, vx: 0, vy: 0, pocketed: false },
    phase: 'aim', // 'aim' | 'shooting' | 'bot_think' | 'gameover'

    queenState: 'on_board', // 'on_board' | 'pending' | 'covered'
    queenHolder: -1,
    queenOwner: -1,

    shotStats: {
      pocketedWhite: 0,
      pocketedBlack: 0,
      pocketedQueen: false,
      strikerPocketed: false,
      firstPocketedByShooter: false,
    },

    matchStats: {
      shots: 0,
      pockets: 0,
      fouls: 0,
    },

    aim: {
      active: false,
      pullX: 0,
      pullY: 0,
      power: 0,
      dirX: 0,
      dirY: -1,
    },

    pocketAnims: [],
    popups: [],
    impactRings: [],

    pendingRemoteSync: null,
    lastStrikerSyncAt: 0,
    botTimeout: null,
    botAnimRaf: null,

    boardCache: null,
    boardCacheDpr: 0,
    canvasDpr: 1,
    toastTimer: null,
    bgRaf: null,
    heroRaf: null,
    confettiRaf: null,
    mainRaf: null,
    lastFrameTime: 0,
  };

  function cacheDom() {
    dom = {
      bgCanvas: document.getElementById('bgCanvas'),
      confettiCanvas: document.getElementById('confettiCanvas'),
      heroPreviewCanvas: document.getElementById('heroPreviewCanvas'),
      carromCanvas: document.getElementById('carromCanvas'),
      boardStage: document.getElementById('boardStage'),
      boardWrap: document.getElementById('boardWrap'),

      modeBadge: document.getElementById('modeBadge'),
      tgAvatar: document.getElementById('tgAvatar'),
      tgAvatarFallback: document.getElementById('tgAvatarFallback'),
      tgUsername: document.getElementById('tgUsername'),
      lobbyAvatar: document.getElementById('lobbyAvatar'),
      lobbyAvatarFallback: document.getElementById('lobbyAvatarFallback'),
      lobbyUsername: document.getElementById('lobbyUsername'),

      btnMusicToggle: document.getElementById('btnMusicToggle'),
      musicIcon: document.getElementById('musicIcon'),
      btnSfxToggle: document.getElementById('btnSfxToggle'),
      sfxIcon: document.getElementById('sfxIcon'),
      btnLobbyMusic: document.getElementById('btnLobbyMusic'),
      lobbyMusicIcon: document.getElementById('lobbyMusicIcon'),
      btnLobbySfx: document.getElementById('btnLobbySfx'),
      lobbySfxIcon: document.getElementById('lobbySfxIcon'),
      btnLobbyHelp: document.getElementById('btnLobbyHelp'),
      btnMenu: document.getElementById('btnMenu'),

      p1Card: document.getElementById('p1Card'),
      p1DiscGem: document.getElementById('p1DiscGem'),
      p1Name: document.getElementById('p1Name'),
      p1Role: document.getElementById('p1Role'),
      p1QueenBadge: document.getElementById('p1QueenBadge'),
      p1DiscCount: document.getElementById('p1DiscCount'),

      p2Card: document.getElementById('p2Card'),
      p2DiscGem: document.getElementById('p2DiscGem'),
      p2Name: document.getElementById('p2Name'),
      p2Role: document.getElementById('p2Role'),
      p2QueenBadge: document.getElementById('p2QueenBadge'),
      p2DiscCount: document.getElementById('p2DiscCount'),

      turnIndicator: document.getElementById('turnIndicator'),
      strikerSlider: document.getElementById('strikerSlider'),
      powerValue: document.getElementById('powerValue'),
      powerBarFill: document.getElementById('powerBarFill'),
      btnLaserAd: document.getElementById('btnLaserAd'),
      laserBtnLabel: document.getElementById('laserBtnLabel'),
      laserAdPill: document.getElementById('laserAdPill'),
      btnChallenge: document.getElementById('btnChallenge'),

      startModal: document.getElementById('startModal'),
      lobbyDiscSwatches: document.getElementById('lobbyDiscSwatches'),
      btnQuickBot: document.getElementById('btnQuickBot'),
      btnProTour: document.getElementById('btnProTour'),
      proTourLevelBadge: document.getElementById('proTourLevelBadge'),
      btnCreateRoom: document.getElementById('btnCreateRoom'),
      inputRoomCode: document.getElementById('inputRoomCode'),
      btnJoinRoom: document.getElementById('btnJoinRoom'),
      btnInviteLobby: document.getElementById('btnInviteLobby'),
      btnPassPlay: document.getElementById('btnPassPlay'),
      btnResume: document.getElementById('btnResume'),

      passPlaySetupModal: document.getElementById('passPlaySetupModal'),
      pvpP1Name: document.getElementById('pvpP1Name'),
      pvpP2Name: document.getElementById('pvpP2Name'),
      pvpDiscAssign: document.getElementById('pvpDiscAssign'),
      btnPvpStart: document.getElementById('btnPvpStart'),
      btnPvpBack: document.getElementById('btnPvpBack'),

      waitingRoomModal: document.getElementById('waitingRoomModal'),
      waitingRoomCode: document.getElementById('waitingRoomCode'),
      waitingPlayersList: document.getElementById('waitingPlayersList'),
      waitingStatusText: document.getElementById('waitingStatusText'),
      btnCopyRoom: document.getElementById('btnCopyRoom'),
      btnStartOnline: document.getElementById('btnStartOnline'),
      btnInviteRoom: document.getElementById('btnInviteRoom'),
      btnLeaveRoom: document.getElementById('btnLeaveRoom'),

      rulesModal: document.getElementById('rulesModal'),
      btnCloseRules: document.getElementById('btnCloseRules'),

      victoryModal: document.getElementById('victoryModal'),
      victoryTitle: document.getElementById('victoryTitle'),
      victoryDesc: document.getElementById('victoryDesc'),
      victoryStats: document.getElementById('victoryStats'),
      btnPlayAgain: document.getElementById('btnPlayAgain'),
      btnVictoryChallenge: document.getElementById('btnVictoryChallenge'),
      btnVictoryMenu: document.getElementById('btnVictoryMenu'),

      toast: document.getElementById('toast'),
    };
  }

  function showToast(msg) {
    if (!dom.toast) return;
    if (state.toastTimer) clearTimeout(state.toastTimer);
    dom.toast.textContent = msg;
    dom.toast.classList.remove('hidden');
    state.toastTimer = setTimeout(function () {
      dom.toast.classList.add('hidden');
    }, 2600);
  }

  /* ---------------- View Flip & Baseline Helpers ---------------- */

  function shouldFlipView() {
    return state.mode === 'online' && state.localSeatIndex === 1;
  }

  function worldToScreen(wx, wy) {
    if (shouldFlipView()) {
      return { x: BOARD_SIZE - wx, y: BOARD_SIZE - wy };
    }
    return { x: wx, y: wy };
  }

  function screenToWorld(sx, sy) {
    if (shouldFlipView()) {
      return { x: BOARD_SIZE - sx, y: BOARD_SIZE - sy };
    }
    return { x: sx, y: sy };
  }

  function getActiveBaselineY() {
    return state.currentPlayerIndex === 0 ? BASELINE_Y_BOTTOM : BASELINE_Y_TOP;
  }

  function canLocalPlayerAct() {
    if (!state.matchActive || state.isGamePaused || state.gameOver || state.phase !== 'aim') return false;
    var active = state.players[state.currentPlayerIndex];
    if (!active || active.isBot) return false;
    if (state.gameMode === 'local') return true;
    if (
      state.gameMode === 'online' &&
      (state.waitingForOpponent || state.isRemoteTurn || state.currentPlayerIndex !== state.localSeatIndex)
    ) {
      return false;
    }
    return true;
  }

  function isStrikerPositionValid(x, y) {
    for (var i = 0; i < state.discs.length; i++) {
      var d = state.discs[i];
      if (d.pocketed) continue;
      if (hypot(d.x - x, d.y - y) < STRIKER_R + DISC_R + 1.5) {
        return false;
      }
    }
    return true;
  }

  function findBestValidBaselineX(preferredX, y) {
    var clamped = clamp(preferredX, BASELINE_X_MIN, BASELINE_X_MAX);
    if (isStrikerPositionValid(clamped, y)) return clamped;
    for (var offset = 4; offset <= BASELINE_X_MAX - BASELINE_X_MIN; offset += 4) {
      var right = clamped + offset;
      if (right <= BASELINE_X_MAX && isStrikerPositionValid(right, y)) return right;
      var left = clamped - offset;
      if (left >= BASELINE_X_MIN && isStrikerPositionValid(left, y)) return left;
    }
    return clamped;
  }

  function sliderToWorldX(val) {
    var norm = clamp(Number(val) || 0, -1, 1);
    var mapped = shouldFlipView() ? -norm : norm;
    return CENTER + mapped * ((BASELINE_X_MAX - BASELINE_X_MIN) * 0.5);
  }

  function worldXToSlider(wx) {
    var norm = (wx - CENTER) / ((BASELINE_X_MAX - BASELINE_X_MIN) * 0.5);
    var val = shouldFlipView() ? -norm : norm;
    return clamp(val, -1, 1);
  }

  /* ---------------- Shared Disc & Striker 3D Renderer ---------------- */

  function drawPieceShadow(ctx, x, y, r, scale) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x + 3.5 * scale, y + 4.8 * scale, r * 1.03, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(14, 5, 2, 0.38)';
    ctx.fill();
    ctx.restore();
  }

  function drawCarromDisc3D(ctx, x, y, r, type, alpha) {
    ctx.save();
    if (alpha !== undefined && alpha < 1) ctx.globalAlpha = alpha;

    drawPieceShadow(ctx, x, y, r, 1);

    // Outer 3D rim edge
    var rimGrad = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
    if (type === 'white') {
      rimGrad.addColorStop(0, '#fffef9');
      rimGrad.addColorStop(0.65, '#f4e0b8');
      rimGrad.addColorStop(0.9, '#c79f66');
      rimGrad.addColorStop(1, '#8c6230');
    } else if (type === 'black') {
      rimGrad.addColorStop(0, '#52525b');
      rimGrad.addColorStop(0.58, '#232329');
      rimGrad.addColorStop(0.88, '#101014');
      rimGrad.addColorStop(1, '#050507');
    } else {
      // Ruby Queen
      rimGrad.addColorStop(0, '#fda4af');
      rimGrad.addColorStop(0.55, '#e11d48');
      rimGrad.addColorStop(0.88, '#9f1239');
      rimGrad.addColorStop(1, '#4c0519');
    }

    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = rimGrad;
    ctx.fill();

    // Rim outline
    ctx.lineWidth = 1.1;
    ctx.strokeStyle =
      type === 'white'
        ? 'rgba(120, 72, 24, 0.6)'
        : type === 'black'
        ? 'rgba(180, 150, 95, 0.45)'
        : 'rgba(254, 240, 138, 0.65)';
    ctx.stroke();

    // Turned-wood concentric lathe grooves
    var grooveColor =
      type === 'white'
        ? 'rgba(148, 102, 48, 0.36)'
        : type === 'black'
        ? 'rgba(212, 175, 110, 0.28)'
        : 'rgba(254, 240, 138, 0.45)';

    [0.72, 0.45].forEach(function (frac) {
      ctx.beginPath();
      ctx.arc(x, y, r * frac, 0, Math.PI * 2);
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = grooveColor;
      ctx.stroke();
    });

    // Queen center golden crown star
    if (type === 'queen') {
      ctx.save();
      ctx.translate(x, y);
      ctx.beginPath();
      for (var i = 0; i < 8; i++) {
        var ang = (i * Math.PI) / 4;
        var rad = i % 2 === 0 ? r * 0.34 : r * 0.16;
        var px = Math.cos(ang) * rad;
        var py = Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(254, 240, 138, 0.85)';
      ctx.fill();
      ctx.restore();
    }

    // Specular highlight arc
    var spec = ctx.createRadialGradient(x - r * 0.36, y - r * 0.38, 0.5, x - r * 0.32, y - r * 0.32, r * 0.58);
    spec.addColorStop(0, 'rgba(255, 255, 255, ' + (type === 'white' ? '0.68' : '0.45') + ')');
    spec.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.beginPath();
    ctx.arc(x, y, r * 0.88, 0, Math.PI * 2);
    ctx.fillStyle = spec;
    ctx.fill();

    ctx.restore();
  }

  function drawStriker3D(ctx, x, y, r, valid) {
    ctx.save();
    drawPieceShadow(ctx, x, y, r, 1.15);

    // Striker ivory & brushed brass body
    var body = ctx.createRadialGradient(x - r * 0.28, y - r * 0.28, r * 0.08, x, y, r);
    body.addColorStop(0, '#ffffff');
    body.addColorStop(0.55, '#fef6dc');
    body.addColorStop(0.84, '#e6b84c');
    body.addColorStop(1, '#8c5d14');

    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = body;
    ctx.fill();

    ctx.lineWidth = 1.6;
    ctx.strokeStyle = valid ? '#fef08a' : '#ef4444';
    ctx.stroke();

    // Ornate golden mandala inlay ring
    ctx.beginPath();
    ctx.arc(x, y, r * 0.66, 0, Math.PI * 2);
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#996b1d';
    ctx.stroke();

    ctx.save();
    ctx.translate(x, y);
    for (var i = 0; i < 8; i++) {
      ctx.rotate(Math.PI / 4);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.26);
      ctx.lineTo(r * 0.14, -r * 0.58);
      ctx.lineTo(-r * 0.14, -r * 0.58);
      ctx.closePath();
      ctx.fillStyle = i % 2 === 0 ? '#065f46' : '#b45309';
      ctx.fill();
    }
    ctx.restore();

    // Center jewel
    var jewel = ctx.createRadialGradient(x - 1.5, y - 1.5, 0.5, x, y, r * 0.26);
    jewel.addColorStop(0, '#fda4af');
    jewel.addColorStop(0.6, '#e11d48');
    jewel.addColorStop(1, '#881337');
    ctx.beginPath();
    ctx.arc(x, y, r * 0.25, 0, Math.PI * 2);
    ctx.fillStyle = jewel;
    ctx.fill();

    // Invalid overlap warning halo
    if (!valid) {
      ctx.beginPath();
      ctx.arc(x, y, r + 5, 0, Math.PI * 2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
      ctx.stroke();
    }

    ctx.restore();
  }

  /* ---------------- Static Championship Board Cache ---------------- */

  function buildBoardCache(dpr) {
    var scale = clamp(dpr || 1, 1, 2.5);
    var c = document.createElement('canvas');
    c.width = Math.round(BOARD_SIZE * scale);
    c.height = Math.round(BOARD_SIZE * scale);
    var ctx = c.getContext('2d');
    ctx.scale(scale, scale);

    // 1. Dark Walnut Outer Frame
    var frameGrad = ctx.createLinearGradient(0, 0, BOARD_SIZE, BOARD_SIZE);
    frameGrad.addColorStop(0, '#3a2011');
    frameGrad.addColorStop(0.5, '#251208');
    frameGrad.addColorStop(1, '#140804');
    ctx.fillStyle = frameGrad;
    ctx.fillRect(0, 0, BOARD_SIZE, BOARD_SIZE);

    // Walnut wood grain lines on rails
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 224, 178, 0.04)';
    ctx.lineWidth = 1.5;
    for (var g = 4; g < BOARD_SIZE; g += 9) {
      ctx.beginPath();
      ctx.moveTo(0, g);
      ctx.lineTo(BOARD_SIZE, g + Math.sin(g) * 3);
      ctx.stroke();
    }
    ctx.restore();

    // Subtle outer brass bevel border
    ctx.strokeStyle = 'rgba(230, 184, 76, 0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, BOARD_SIZE - 16, BOARD_SIZE - 16);

    // 2. Sculpted Brushed-Brass Corner Brackets
    function drawBrassCorner(cx, cy, sx, sy) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(sx, sy);

      var brassGrad = ctx.createLinearGradient(0, 0, 74, 74);
      brassGrad.addColorStop(0, '#fef08a');
      brassGrad.addColorStop(0.45, '#d4a238');
      brassGrad.addColorStop(1, '#7c5310');

      ctx.beginPath();
      ctx.moveTo(4, 4);
      ctx.lineTo(86, 4);
      ctx.lineTo(86, 26);
      ctx.lineTo(36, 26);
      ctx.lineTo(26, 36);
      ctx.lineTo(26, 86);
      ctx.lineTo(4, 86);
      ctx.closePath();
      ctx.fillStyle = brassGrad;
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(40, 20, 4, 0.65)';
      ctx.stroke();

      // Brass corner rivets
      [
        [15, 15],
        [68, 15],
        [15, 68],
      ].forEach(function (pt) {
        ctx.beginPath();
        ctx.arc(pt[0], pt[1], 3.2, 0, Math.PI * 2);
        ctx.fillStyle = '#451a03';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(pt[0] - 0.8, pt[1] - 0.8, 1.8, 0, Math.PI * 2);
        ctx.fillStyle = '#fef08a';
        ctx.fill();
      });

      ctx.restore();
    }

    drawBrassCorner(0, 0, 1, 1);
    drawBrassCorner(BOARD_SIZE, 0, -1, 1);
    drawBrassCorner(0, BOARD_SIZE, 1, -1);
    drawBrassCorner(BOARD_SIZE, BOARD_SIZE, -1, -1);

    // 3. Golden-Maple Playing Surface
    var playW = WALL_MAX - WALL_MIN;
    var mapleGrad = ctx.createRadialGradient(CENTER, CENTER, 30, CENTER, CENTER, playW * 0.72);
    mapleGrad.addColorStop(0, '#fae5b4');
    mapleGrad.addColorStop(0.55, '#efc478');
    mapleGrad.addColorStop(1, '#d99c46');
    ctx.fillStyle = mapleGrad;
    ctx.fillRect(WALL_MIN, WALL_MIN, playW, playW);

    // Natural golden-maple plank grain & subtle satin streaks
    ctx.save();
    ctx.beginPath();
    ctx.rect(WALL_MIN, WALL_MIN, playW, playW);
    ctx.clip();

    for (var y = WALL_MIN; y < WALL_MAX; y += 22) {
      ctx.fillStyle = y % 44 === 0 ? 'rgba(160, 96, 28, 0.03)' : 'rgba(255, 250, 228, 0.04)';
      ctx.fillRect(WALL_MIN, y, playW, 22);
    }

    ctx.strokeStyle = 'rgba(138, 78, 22, 0.055)';
    ctx.lineWidth = 1;
    for (var s = 0; s < 56; s++) {
      var sy = WALL_MIN + (s * playW) / 56;
      ctx.beginPath();
      ctx.moveTo(WALL_MIN, sy);
      ctx.bezierCurveTo(
        WALL_MIN + 220,
        sy + Math.sin(s * 0.7) * 5,
        WALL_MIN + 460,
        sy - Math.cos(s * 0.5) * 5,
        WALL_MAX,
        sy
      );
      ctx.stroke();
    }

    // Inner rail ambient occlusion shadow onto maple
    var railShadow = ctx.createLinearGradient(WALL_MIN, WALL_MIN, WALL_MIN, WALL_MIN + 18);
    railShadow.addColorStop(0, 'rgba(24, 10, 3, 0.34)');
    railShadow.addColorStop(1, 'rgba(24, 10, 3, 0)');
    ctx.fillStyle = railShadow;
    ctx.fillRect(WALL_MIN, WALL_MIN, playW, 18);

    railShadow = ctx.createLinearGradient(WALL_MIN, WALL_MAX, WALL_MIN, WALL_MAX - 18);
    railShadow.addColorStop(0, 'rgba(24, 10, 3, 0.34)');
    railShadow.addColorStop(1, 'rgba(24, 10, 3, 0)');
    ctx.fillStyle = railShadow;
    ctx.fillRect(WALL_MIN, WALL_MAX - 18, playW, 18);

    railShadow = ctx.createLinearGradient(WALL_MIN, WALL_MIN, WALL_MIN + 18, WALL_MIN);
    railShadow.addColorStop(0, 'rgba(24, 10, 3, 0.32)');
    railShadow.addColorStop(1, 'rgba(24, 10, 3, 0)');
    ctx.fillStyle = railShadow;
    ctx.fillRect(WALL_MIN, WALL_MIN, 18, playW);

    railShadow = ctx.createLinearGradient(WALL_MAX, WALL_MIN, WALL_MAX - 18, WALL_MIN);
    railShadow.addColorStop(0, 'rgba(24, 10, 3, 0.32)');
    railShadow.addColorStop(1, 'rgba(24, 10, 3, 0)');
    ctx.fillStyle = railShadow;
    ctx.fillRect(WALL_MAX - 18, WALL_MIN, 18, playW);

    ctx.restore();

    // Inner brushed-brass & walnut frame lip around playfield
    ctx.strokeStyle = '#c5912c';
    ctx.lineWidth = 3;
    ctx.strokeRect(WALL_MIN - 1.5, WALL_MIN - 1.5, playW + 3, playW + 3);

    // 4. Traditional Red & Gold Center Mandala
    ctx.save();
    ctx.translate(CENTER, CENTER);

    // Outer mandala rings
    ctx.beginPath();
    ctx.arc(0, 0, 88, 0, Math.PI * 2);
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = '#9f1239';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, 82, 0, Math.PI * 2);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#b45309';
    ctx.stroke();

    // 8-pointed traditional starburst petals
    for (var p = 0; p < 8; p++) {
      ctx.save();
      ctx.rotate((p * Math.PI) / 4);
      ctx.beginPath();
      ctx.moveTo(0, -21);
      ctx.quadraticCurveTo(15, -50, 0, -78);
      ctx.quadraticCurveTo(-15, -50, 0, -21);
      ctx.closePath();
      ctx.fillStyle = p % 2 === 0 ? 'rgba(159, 18, 57, 0.85)' : 'rgba(30, 27, 24, 0.82)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#d97706';
      ctx.stroke();
      ctx.restore();
    }

    // Center Queen ring
    ctx.beginPath();
    ctx.arc(0, 0, 21, 0, Math.PI * 2);
    ctx.fillStyle = '#9f1239';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fbbf24';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fillStyle = '#fef08a';
    ctx.fill();
    ctx.restore();

    // 5. Four Baselines + Red/Gold End Circles
    function drawBaseline(angle) {
      ctx.save();
      ctx.translate(CENTER, CENTER);
      ctx.rotate(angle);

      var y = BASELINE_Y_BOTTOM - CENTER; // +226
      var halfLen = (BASELINE_X_MAX - BASELINE_X_MIN) * 0.5; // 186
      var halfBand = 16;

      // Double baseline lines
      ctx.strokeStyle = '#3b1c0a';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-halfLen, y - halfBand);
      ctx.lineTo(halfLen, y - halfBand);
      ctx.stroke();

      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-halfLen, y + halfBand);
      ctx.lineTo(halfLen, y + halfBand);
      ctx.stroke();

      // End circles (red-and-gold)
      [-halfLen, halfLen].forEach(function (ex) {
        ctx.beginPath();
        ctx.arc(ex, y, halfBand, 0, Math.PI * 2);
        ctx.fillStyle = '#9f1239';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#3b1c0a';
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(ex, y, 7, 0, Math.PI * 2);
        ctx.fillStyle = '#fbbf24';
        ctx.fill();
      });

      ctx.restore();
    }

    drawBaseline(0);
    drawBaseline(Math.PI * 0.5);
    drawBaseline(Math.PI);
    drawBaseline(Math.PI * 1.5);

    // 6. Four Diagonal Foul Arrows toward Pockets
    POCKETS.forEach(function (pk) {
      var dx = pk.x - CENTER;
      var dy = pk.y - CENTER;
      var len = hypot(dx, dy);
      var ux = dx / len;
      var uy = dy / len;
      var sx = CENTER + ux * 116;
      var sy = CENTER + uy * 116;
      var ex = pk.x - ux * 58;
      var ey = pk.y - uy * 58;

      ctx.save();
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      // Curved arc near arrow tail
      var ang = Math.atan2(uy, ux);
      ctx.beginPath();
      ctx.arc(sx + ux * 20, sy + uy * 20, 18, ang - 1.15, ang + 1.15);
      ctx.stroke();

      // Arrowhead near pocket
      var perpX = -uy;
      var perpY = ux;
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex - ux * 12 + perpX * 6, ey - uy * 12 + perpY * 6);
      ctx.lineTo(ex - ux * 12 - perpX * 6, ey - uy * 12 - perpY * 6);
      ctx.closePath();
      ctx.fillStyle = '#9f1239';
      ctx.fill();
      ctx.restore();
    });

    // 7. Four Netted Corner Pockets
    POCKETS.forEach(function (pk) {
      ctx.save();
      // Brass rim bezel
      ctx.beginPath();
      ctx.arc(pk.x, pk.y, POCKET_R + 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#996b1d';
      ctx.fill();

      // Deep dark well
      var well = ctx.createRadialGradient(pk.x + 2, pk.y + 2, 4, pk.x, pk.y, POCKET_R);
      well.addColorStop(0, '#040201');
      well.addColorStop(0.75, '#120804');
      well.addColorStop(1, '#2c150a');
      ctx.beginPath();
      ctx.arc(pk.x, pk.y, POCKET_R, 0, Math.PI * 2);
      ctx.fillStyle = well;
      ctx.fill();

      // Netted mesh texture inside pocket
      ctx.save();
      ctx.beginPath();
      ctx.arc(pk.x, pk.y, POCKET_R - 1, 0, Math.PI * 2);
      ctx.clip();

      ctx.strokeStyle = 'rgba(214, 178, 108, 0.24)';
      ctx.lineWidth = 1;
      for (var r = 8; r < POCKET_R; r += 7) {
        ctx.beginPath();
        ctx.arc(pk.x, pk.y, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (var k = 0; k < 8; k++) {
        var a = (k * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(pk.x, pk.y);
        ctx.lineTo(pk.x + Math.cos(a) * POCKET_R, pk.y + Math.sin(a) * POCKET_R);
        ctx.stroke();
      }
      ctx.restore();

      ctx.beginPath();
      ctx.arc(pk.x, pk.y, POCKET_R, 0, Math.PI * 2);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#d4a238';
      ctx.stroke();

      ctx.restore();
    });

    state.boardCache = c;
    state.boardCacheDpr = scale;
  }

  /* ---------------- Standard 19-Piece Carrom Rack ---------------- */

  function createStandardRack() {
    var discs = [];
    var d = DISC_R * 2 + 0.8;

    // Center Ruby Queen
    discs.push({ id: 0, type: 'queen', x: CENTER, y: CENTER, vx: 0, vy: 0, pocketed: false });

    var idCounter = 1;
    // Inner ring (6 pieces alternating White / Black)
    for (var i = 0; i < 6; i++) {
      var a = -Math.PI / 2 + (i * Math.PI) / 3;
      discs.push({
        id: idCounter++,
        type: i % 2 === 0 ? 'white' : 'black',
        x: CENTER + Math.cos(a) * d,
        y: CENTER + Math.sin(a) * d,
        vx: 0,
        vy: 0,
        pocketed: false,
      });
    }

    // Outer ring (12 pieces: 6 corners White forming Y-pattern, 6 midpoints Black -> 9W + 9B total)
    for (var j = 0; j < 6; j++) {
      var ac = -Math.PI / 2 + (j * Math.PI) / 3;
      discs.push({
        id: idCounter++,
        type: 'white',
        x: CENTER + Math.cos(ac) * (2 * d),
        y: CENTER + Math.sin(ac) * (2 * d),
        vx: 0,
        vy: 0,
        pocketed: false,
      });

      var am = -Math.PI / 2 + ((j + 0.5) * Math.PI) / 3;
      var dm = Math.sqrt(3) * d;
      discs.push({
        id: idCounter++,
        type: 'black',
        x: CENTER + Math.cos(am) * dm,
        y: CENTER + Math.sin(am) * dm,
        vx: 0,
        vy: 0,
        pocketed: false,
      });
    }

    return discs;
  }

  function placePieceNearCenter(disc) {
    disc.pocketed = false;
    disc.vx = 0;
    disc.vy = 0;
    var rTarget = disc.type === 'queen' ? DISC_R : DISC_R;

    for (var step = 0; step < 180; step++) {
      var rad = step === 0 ? 0 : 4 + step * 2.2;
      var ang = step * 0.65;
      var tx = clamp(CENTER + Math.cos(ang) * rad, WALL_MIN + rTarget + 6, WALL_MAX - rTarget - 6);
      var ty = clamp(CENTER + Math.sin(ang) * rad, WALL_MIN + rTarget + 6, WALL_MAX - rTarget - 6);

      var clear = true;
      for (var i = 0; i < state.discs.length; i++) {
        var other = state.discs[i];
        if (other === disc || other.pocketed) continue;
        if (hypot(other.x - tx, other.y - ty) < DISC_R * 2 + 2) {
          clear = false;
          break;
        }
      }
      if (clear) {
        disc.x = tx;
        disc.y = ty;
        return;
      }
    }

    disc.x = CENTER;
    disc.y = CENTER;
  }

  /* ---------------- Trajectory Raycast & Long Aim Laser ---------------- */

  function castStrikerRay(startX, startY, dirX, dirY, maxLen) {
    var bestT = maxLen;
    var hitType = 'none'; // 'none' | 'rail' | 'disc'
    var hitNormalX = 0;
    var hitNormalY = 0;
    var hitDisc = null;

    // 1. Check rail walls
    var minBound = WALL_MIN + STRIKER_R;
    var maxBound = WALL_MAX - STRIKER_R;

    if (dirX < -1e-6) {
      var txMin = (minBound - startX) / dirX;
      if (txMin > 0.5 && txMin < bestT) {
        bestT = txMin;
        hitType = 'rail';
        hitNormalX = 1;
        hitNormalY = 0;
      }
    } else if (dirX > 1e-6) {
      var txMax = (maxBound - startX) / dirX;
      if (txMax > 0.5 && txMax < bestT) {
        bestT = txMax;
        hitType = 'rail';
        hitNormalX = -1;
        hitNormalY = 0;
      }
    }

    if (dirY < -1e-6) {
      var tyMin = (minBound - startY) / dirY;
      if (tyMin > 0.5 && tyMin < bestT) {
        bestT = tyMin;
        hitType = 'rail';
        hitNormalX = 0;
        hitNormalY = 1;
      }
    } else if (dirY > 1e-6) {
      var tyMax = (maxBound - startY) / dirY;
      if (tyMax > 0.5 && tyMax < bestT) {
        bestT = tyMax;
        hitType = 'rail';
        hitNormalX = 0;
        hitNormalY = -1;
      }
    }

    // 2. Check active discs (circle sweep of radius STRIKER_R + DISC_R)
    var sumR = STRIKER_R + DISC_R;
    var sumR2 = sumR * sumR;

    for (var i = 0; i < state.discs.length; i++) {
      var d = state.discs[i];
      if (d.pocketed) continue;
      var ocX = startX - d.x;
      var ocY = startY - d.y;
      var b = ocX * dirX + ocY * dirY;
      var c = ocX * ocX + ocY * ocY - sumR2;
      if (b > 0 && c > 0) continue;
      var disc = b * b - c;
      if (disc < 0) continue;
      var t = -b - Math.sqrt(disc);
      if (t > 0.5 && t < bestT) {
        bestT = t;
        hitType = 'disc';
        hitDisc = d;
        var hx = startX + dirX * t;
        var hy = startY + dirY * t;
        var nx = hx - d.x;
        var ny = hy - d.y;
        var nLen = hypot(nx, ny) || 1;
        hitNormalX = nx / nLen;
        hitNormalY = ny / nLen;
      }
    }

    return {
      t: bestT,
      endX: startX + dirX * bestT,
      endY: startY + dirY * bestT,
      hitType: hitType,
      nx: hitNormalX,
      ny: hitNormalY,
      hitDisc: hitDisc,
    };
  }

  function traceDiscLine(startX, startY, dirX, dirY, maxLen) {
    var bestT = maxLen;
    var minBound = WALL_MIN + DISC_R;
    var maxBound = WALL_MAX - DISC_R;

    if (dirX < -1e-6) bestT = Math.min(bestT, (minBound - startX) / dirX);
    else if (dirX > 1e-6) bestT = Math.min(bestT, (maxBound - startX) / dirX);
    if (dirY < -1e-6) bestT = Math.min(bestT, (minBound - startY) / dirY);
    else if (dirY > 1e-6) bestT = Math.min(bestT, (maxBound - startY) / dirY);

    // Stop if hitting a pocket
    for (var k = 0; k < POCKETS.length; k++) {
      var pk = POCKETS[k];
      var ocX = startX - pk.x;
      var ocY = startY - pk.y;
      var b = ocX * dirX + ocY * dirY;
      var c = ocX * ocX + ocY * ocY - POCKET_R * POCKET_R;
      var disc = b * b - c;
      if (disc >= 0) {
        var t = -b - Math.sqrt(disc);
        if (t > 0.5 && t < bestT) bestT = t;
      }
    }

    bestT = Math.max(0, bestT);
    return { x: startX + dirX * bestT, y: startY + dirY * bestT };
  }

  /* ---------------- 2D Rigid-Body Physics Step ---------------- */

  function spawnPopup(wx, wy, text, color) {
    state.popups.push({
      x: wx,
      y: wy,
      text: text,
      color: color || '#fef08a',
      life: 0,
      duration: 1.15,
    });
  }

  function spawnImpactRing(wx, wy, color) {
    state.impactRings.push({
      x: wx,
      y: wy,
      color: color || 'rgba(253, 224, 71, 0.7)',
      life: 0,
      duration: 0.3,
    });
  }

  function resolvePairCollision(a, massA, radA, b, massB, radB) {
    var dx = b.x - a.x;
    var dy = b.y - a.y;
    var dist = Math.sqrt(dx * dx + dy * dy);
    var minDist = radA + radB;
    if (dist >= minDist) return;

    var nx, ny;
    if (dist > 0.0001) {
      nx = dx / dist;
      ny = dy / dist;
    } else {
      nx = 1;
      ny = 0;
      dist = 0.0001;
    }

    var invMassA = 1 / massA;
    var invMassB = 1 / massB;
    var invMassSum = invMassA + invMassB;

    // Positional correction so discs never stick together
    var overlap = minDist - dist;
    if (overlap > 0.01) {
      var corr = (overlap / invMassSum) * 0.92;
      a.x -= nx * corr * invMassA;
      a.y -= ny * corr * invMassA;
      b.x += nx * corr * invMassB;
      b.y += ny * corr * invMassB;
    }

    var rvx = b.vx - a.vx;
    var rvy = b.vy - a.vy;
    var velAlongNormal = rvx * nx + rvy * ny;
    if (velAlongNormal > 0) return;

    var j = (-(1 + RESTITUTION_DISC) * velAlongNormal) / invMassSum;
    var impX = j * nx;
    var impY = j * ny;

    a.vx -= impX * invMassA;
    a.vy -= impY * invMassA;
    b.vx += impX * invMassB;
    b.vy += impY * invMassB;

    var impactSpeed = -velAlongNormal;
    if (impactSpeed > 45) {
      var intensity = clamp(impactSpeed / 900, 0.08, 1);
      audio.playDiscClack(intensity);
      if (impactSpeed > 460) {
        triggerHaptic('hit_hard');
        spawnImpactRing(a.x + nx * radA, a.y + ny * radA);
      } else if (impactSpeed > 180) {
        triggerHaptic('hit_light');
      }
    }
  }

  function stepPhysics(dt) {
    var SUB_STEPS = 8;
    var subDt = dt / SUB_STEPS;
    var activePlayer = state.players[state.currentPlayerIndex];
    var shooterColor = activePlayer ? activePlayer.discColor : 'white';

    for (var step = 0; step < SUB_STEPS; step++) {
      // Collect active bodies (striker + unpocketed discs)
      var bodies = [];
      if (!state.striker.pocketed) {
        bodies.push({ ref: state.striker, mass: STRIKER_MASS, r: STRIKER_R, isStriker: true });
      }
      for (var i = 0; i < state.discs.length; i++) {
        var d = state.discs[i];
        if (!d.pocketed) {
          bodies.push({ ref: d, mass: DISC_MASS, r: DISC_R, isStriker: false });
        }
      }

      // Integrate positions & apply powdered-maple friction
      var damp = Math.exp(-1.55 * subDt);
      for (var bi = 0; bi < bodies.length; bi++) {
        var bObj = bodies[bi];
        var body = bObj.ref;
        body.x += body.vx * subDt;
        body.y += body.vy * subDt;

        body.vx *= damp;
        body.vy *= damp;

        var spd = hypot(body.vx, body.vy);
        if (spd > 0) {
          var dryDrop = 108 * subDt;
          if (spd <= dryDrop || spd < 4.5) {
            body.vx = 0;
            body.vy = 0;
          } else {
            var ratio = (spd - dryDrop) / spd;
            body.vx *= ratio;
            body.vy *= ratio;
          }
        }

        // Rail rebounds
        var r = bObj.r;
        var minW = WALL_MIN + r;
        var maxW = WALL_MAX - r;
        var railHitSpeed = 0;

        if (body.x < minW) {
          body.x = minW;
          railHitSpeed = Math.max(railHitSpeed, Math.abs(body.vx));
          body.vx = Math.abs(body.vx) * RESTITUTION_RAIL;
        } else if (body.x > maxW) {
          body.x = maxW;
          railHitSpeed = Math.max(railHitSpeed, Math.abs(body.vx));
          body.vx = -Math.abs(body.vx) * RESTITUTION_RAIL;
        }

        if (body.y < minW) {
          body.y = minW;
          railHitSpeed = Math.max(railHitSpeed, Math.abs(body.vy));
          body.vy = Math.abs(body.vy) * RESTITUTION_RAIL;
        } else if (body.y > maxW) {
          body.y = maxW;
          railHitSpeed = Math.max(railHitSpeed, Math.abs(body.vy));
          body.vy = -Math.abs(body.vy) * RESTITUTION_RAIL;
        }

        if (railHitSpeed > 60) {
          audio.playRailThud(clamp(railHitSpeed / 900, 0.1, 1));
        }

        // Pocket lip suction & capture check
        for (var pkIdx = 0; pkIdx < POCKETS.length; pkIdx++) {
          var pk = POCKETS[pkIdx];
          var pdx = pk.x - body.x;
          var pdy = pk.y - body.y;
          var pDist = hypot(pdx, pdy);

          if (pDist < POCKET_R * 1.06 && pDist > 0.1) {
            var pull = 780 * subDt;
            body.vx += (pdx / pDist) * pull;
            body.vy += (pdy / pDist) * pull;
          }

          var curSpeed = hypot(body.vx, body.vy);
          if (pDist < POCKET_R * 0.72 || (pDist < POCKET_R * 0.94 && curSpeed < 340)) {
            body.pocketed = true;
            body.vx = 0;
            body.vy = 0;

            state.pocketAnims.push({
              x: body.x,
              y: body.y,
              px: pk.x,
              py: pk.y,
              r: bObj.r,
              type: bObj.isStriker ? 'striker' : body.type,
              progress: 0,
            });

            if (bObj.isStriker) {
              state.shotStats.strikerPocketed = true;
              state.matchStats.fouls += 1;
              audio.playFoul();
              triggerHaptic('foul');
              spawnPopup(pk.x, pk.y, 'FOUL!', '#fb7185');
            } else {
              state.matchStats.pockets += 1;
              if (body.type === 'white') state.shotStats.pocketedWhite += 1;
              else if (body.type === 'black') state.shotStats.pocketedBlack += 1;
              else if (body.type === 'queen') state.shotStats.pocketedQueen = true;

              var isOwn = body.type === shooterColor;
              var isQ = body.type === 'queen';
              audio.playPocketDrop(isOwn, isQ);
              triggerHaptic(isQ ? 'queen' : 'pocket');
              spawnPopup(
                pk.x,
                pk.y,
                isQ ? '👑 QUEEN!' : isOwn ? '+1' : 'OPPONENT',
                isQ ? '#fda4af' : isOwn ? '#fde047' : '#cbd5e1'
              );
              updateScoreHUD();
            }
            break;
          }
        }
      }

      // Circle-circle collision pairs
      for (var m = 0; m < bodies.length; m++) {
        if (bodies[m].ref.pocketed) continue;
        for (var n = m + 1; n < bodies.length; n++) {
          if (bodies[n].ref.pocketed) continue;
          resolvePairCollision(
            bodies[m].ref,
            bodies[m].mass,
            bodies[m].r,
            bodies[n].ref,
            bodies[n].mass,
            bodies[n].r
          );
        }
      }
    }

    // Check if everything has settled
    var anyMoving = false;
    if (!state.striker.pocketed && (state.striker.vx !== 0 || state.striker.vy !== 0)) {
      anyMoving = true;
    }
    if (!anyMoving) {
      for (var dIdx = 0; dIdx < state.discs.length; dIdx++) {
        var disc = state.discs[dIdx];
        if (!disc.pocketed && (disc.vx !== 0 || disc.vy !== 0)) {
          anyMoving = true;
          break;
        }
      }
    }

    if (!anyMoving && state.pocketAnims.length === 0) {
      finishShot();
    }
  }

  /* ---------------- Rules Resolution & Turn Switching ---------------- */

  function countRemaining(color) {
    var n = 0;
    for (var i = 0; i < state.discs.length; i++) {
      if (!state.discs[i].pocketed && state.discs[i].type === color) n++;
    }
    return n;
  }

  function returnOnePocketedDisc(color) {
    for (var i = 0; i < state.discs.length; i++) {
      var d = state.discs[i];
      if (d.pocketed && d.type === color) {
        placePieceNearCenter(d);
        return true;
      }
    }
    return false;
  }

  function returnQueenToCenter() {
    for (var i = 0; i < state.discs.length; i++) {
      if (state.discs[i].type === 'queen') {
        placePieceNearCenter(state.discs[i]);
        break;
      }
    }
    state.queenState = 'on_board';
    state.queenHolder = -1;
    state.queenOwner = -1;
  }

  function finishShot() {
    if (state.phase !== 'shooting') return;

    // In Online mode, the non-shooting peer waits for authoritative turn_sync from the shooter
    if (state.mode === 'online' && state.currentPlayerIndex !== state.localSeatIndex) {
      if (state.pendingRemoteSync) {
        var syncMsg = state.pendingRemoteSync;
        state.pendingRemoteSync = null;
        applyRemoteTurnSync(syncMsg);
      } else {
        state.phase = 'waiting_sync';
      }
      return;
    }

    var shooterIdx = state.currentPlayerIndex;
    var shooter = state.players[shooterIdx];
    var shooterColor = shooter.discColor;
    var rawOwnPocketed =
      shooterColor === 'white' ? state.shotStats.pocketedWhite : state.shotStats.pocketedBlack;
    var ownPocketed = rawOwnPocketed;
    var oppPocketed =
      shooterColor === 'white' ? state.shotStats.pocketedBlack : state.shotStats.pocketedWhite;
    var queenPocketed = state.shotStats.pocketedQueen;
    var fouled = state.shotStats.strikerPocketed;

    var keepTurn = false;
    var bannerText = '';
    var bannerType = '';

    if (fouled) {
      // Striker pocketed foul: cancel pending/new Queen, return 1 own disc or add due penalty, lose turn
      if (queenPocketed || state.queenState === 'pending') {
        returnQueenToCenter();
      }
      var returned = returnOnePocketedDisc(shooterColor);
      if (!returned) {
        shooter.duePenalty += 1;
        bannerText = '⚠️ Striker foul! ';
      } else {
        bannerText = '⚠️ Striker foul (1 ' + shooterColor + ' returned)! ';
      }
      bannerType = 'alert';
      keepTurn = false;
    } else {
      // Clear any previously owed due penalties if shooter pocketed own discs
      var paidPenalty = 0;
      while (shooter.duePenalty > 0 && ownPocketed > 0) {
        if (returnOnePocketedDisc(shooterColor)) {
          shooter.duePenalty -= 1;
          ownPocketed -= 1;
          paidPenalty += 1;
        } else {
          break;
        }
      }

      // Queen Cover Rule (uses rawOwnPocketed so paying a due penalty still legally covers)
      if (queenPocketed) {
        if (rawOwnPocketed > 0) {
          state.queenState = 'covered';
          state.queenOwner = shooterIdx;
          state.queenHolder = -1;
          keepTurn = true;
          bannerText = '👑 ' + shooter.name + ' pocketed & covered the Queen!';
          bannerType = 'queen';
          audio.playQueenCover();
          triggerHaptic('queen');
        } else {
          state.queenState = 'pending';
          state.queenHolder = shooterIdx;
          keepTurn = true;
          bannerText = '👑 Queen pocketed! ' + shooter.name + ' — pocket a ' + shooterColor + ' disc to cover!';
          bannerType = 'queen';
        }
      } else if (state.queenState === 'pending' && state.queenHolder === shooterIdx) {
        if (rawOwnPocketed > 0) {
          state.queenState = 'covered';
          state.queenOwner = shooterIdx;
          state.queenHolder = -1;
          keepTurn = true;
          bannerText = '👑 Queen covered by ' + shooter.name + '! Extra turn!';
          bannerType = 'queen';
          audio.playQueenCover();
          triggerHaptic('queen');
        } else {
          returnQueenToCenter();
          keepTurn = false;
          bannerText = 'Queen cover missed — ';
          bannerType = 'alert';
        }
      } else if (rawOwnPocketed > 0) {
        keepTurn = true;
        bannerText = paidPenalty > 0
          ? 'Due disc returned — ' + shooter.name + ' keeps turn!'
          : '✨ Nice shot! ' + shooter.name + ' keeps the turn.';
      } else if (oppPocketed > 0) {
        keepTurn = false;
        bannerText = 'Opponent disc pocketed — ';
      } else {
        keepTurn = false;
      }

      // Guard: cannot clear your last disc while Queen is still uncollected on board
      if (countRemaining(shooterColor) === 0 && state.queenState === 'on_board') {
        returnOnePocketedDisc(shooterColor);
        keepTurn = false;
        bannerText = '👑 Claim & cover Queen first — ';
        bannerType = 'queen';
      }
    }

    // Check Victory (only once Queen is NOT on board or pending)
    var winnerIdx = -1;
    if (state.queenState === 'covered') {
      var p0Left = countRemaining(state.players[0].discColor);
      var p1Left = countRemaining(state.players[1].discColor);
      if (p0Left === 0 && p1Left === 0) {
        winnerIdx = shooterIdx;
      } else if (p0Left === 0) {
        winnerIdx = 0;
      } else if (p1Left === 0) {
        winnerIdx = 1;
      }
    }

    var nextPlayerIndex = keepTurn ? shooterIdx : (shooterIdx + 1) % 2;
    var nextPlayer = state.players[nextPlayerIndex];
    if (!keepTurn && nextPlayer) {
      bannerText = (bannerText || '') + nextPlayer.name + "'s Turn";
    }

    if (state.mode === 'online') {
      mp.send({
        type: 'turn_sync',
        discs: state.discs.map(function (d) {
          return { id: d.id, x: d.x, y: d.y, pocketed: d.pocketed };
        }),
        queenState: state.queenState,
        queenHolder: state.queenHolder,
        queenOwner: state.queenOwner,
        duePenalties: [state.players[0].duePenalty, state.players[1].duePenalty],
        nextPlayerIndex: nextPlayerIndex,
        bannerText: bannerText,
        bannerType: bannerType,
        winnerIndex: winnerIdx,
        matchStats: state.matchStats,
      });
    }

    if (winnerIdx >= 0) {
      handleVictory(winnerIdx);
      return;
    }

    prepareNextTurn(nextPlayerIndex, bannerText, bannerType);
  }

  function applyRemoteTurnSync(msg) {
    if (!msg) return;
    if (Array.isArray(msg.discs)) {
      msg.discs.forEach(function (sd) {
        for (var i = 0; i < state.discs.length; i++) {
          if (state.discs[i].id === sd.id) {
            state.discs[i].x = sd.x;
            state.discs[i].y = sd.y;
            state.discs[i].vx = 0;
            state.discs[i].vy = 0;
            state.discs[i].pocketed = Boolean(sd.pocketed);
            break;
          }
        }
      });
    }
    state.queenState = msg.queenState || 'on_board';
    state.queenHolder = typeof msg.queenHolder === 'number' ? msg.queenHolder : -1;
    state.queenOwner = typeof msg.queenOwner === 'number' ? msg.queenOwner : -1;
    if (Array.isArray(msg.duePenalties)) {
      state.players[0].duePenalty = msg.duePenalties[0] || 0;
      state.players[1].duePenalty = msg.duePenalties[1] || 0;
    }
    if (msg.matchStats) state.matchStats = msg.matchStats;

    if (msg.winnerIndex >= 0) {
      handleVictory(msg.winnerIndex);
      return;
    }

    prepareNextTurn(msg.nextPlayerIndex, msg.bannerText || '', msg.bannerType || '');
  }

  function prepareNextTurn(nextPlayerIdx, customBanner, customType) {
    state.currentPlayerIndex = nextPlayerIdx;
    state.currentTurn = nextPlayerIdx;
    var active = state.players[nextPlayerIdx];
    var y = getActiveBaselineY();
    var validX = findBestValidBaselineX(CENTER, y);

    state.striker = {
      x: validX,
      y: y,
      vx: 0,
      vy: 0,
      pocketed: false,
    };

    if (state.gameMode === 'local') {
      state.waitingForOpponent = false;
      state.isRemoteTurn = false;
    } else if (state.gameMode === 'online') {
      state.waitingForOpponent = false;
      state.isRemoteTurn = nextPlayerIdx !== state.localSeatIndex;
    } else {
      state.waitingForOpponent = false;
      state.isRemoteTurn = false;
    }

    state.phase = active.isBot && !state.gameOver ? 'bot_think' : 'aim';
    state.aim.active = false;
    state.aim.power = 0;
    updatePowerMeterUI(0);
    syncSliderFromStriker();
    updateScoreHUD();
    updateLaserButtonUI();

    var fallbackText;
    if (state.queenState === 'pending' && state.queenHolder === nextPlayerIdx) {
      fallbackText = '👑 ' + active.name + "'s Turn — Pocket a " + active.discColor + ' disc to cover!';
      customType = 'queen';
    } else if (active.isBot) {
      fallbackText = '🤖 ' + active.name + ' is lining up a shot...';
    } else if (state.gameMode === 'online' && nextPlayerIdx !== state.localSeatIndex) {
      fallbackText = 'Waiting for ' + active.name + "'s shot...";
    } else {
      fallbackText = active.name + "'s Turn (" + active.discColor + ')';
    }

    setTurnBanner(customBanner || fallbackText, customType);

    if (active.isBot && !state.gameOver) {
      scheduleBotShot();
    }
  }

  /* ---------------- Master Kabir Smart AI ---------------- */

  function isSegmentClear(x1, y1, x2, y2, clearanceR, ignoreDiscA, ignoreDiscB) {
    var vx = x2 - x1;
    var vy = y2 - y1;
    var len2 = vx * vx + vy * vy;
    if (len2 < 1) return true;

    for (var i = 0; i < state.discs.length; i++) {
      var d = state.discs[i];
      if (d.pocketed || d === ignoreDiscA || d === ignoreDiscB) continue;
      var t = ((d.x - x1) * vx + (d.y - y1) * vy) / len2;
      if (t <= 0.02 || t > 1.02) continue;
      var clampedT = t > 1 ? 1 : t;
      var px = x1 + clampedT * vx;
      var py = y1 + clampedT * vy;
      if (hypot(d.x - px, d.y - py) < clearanceR + DISC_R - 1.5) {
        return false;
      }
    }
    return true;
  }

  function computeBotShot() {
    var botIdx = state.currentPlayerIndex;
    var bot = state.players[botIdx];
    var botColor = bot.discColor;
    var y = getActiveBaselineY();

    var mustCoverQueen = state.queenState === 'pending' && state.queenHolder === botIdx;
    var targets = [];
    for (var i = 0; i < state.discs.length; i++) {
      var d = state.discs[i];
      if (d.pocketed) continue;
      if (d.type === botColor) {
        targets.push({ disc: d, priority: 1.0 });
      } else if (d.type === 'queen' && !mustCoverQueen && state.queenState === 'on_board') {
        targets.push({ disc: d, priority: 1.28 });
      }
    }

    var candidateXs = [];
    for (var x = BASELINE_X_MIN; x <= BASELINE_X_MAX; x += 16) {
      if (isStrikerPositionValid(x, y)) candidateXs.push(x);
    }
    if (candidateXs.length === 0) {
      candidateXs.push(findBestValidBaselineX(CENTER, y));
    }

    var best = null;

    // 1. Direct Pocket Shots & 2. Single-Rail Bank Shots
    for (var xi = 0; xi < candidateXs.length; xi++) {
      var sx = candidateXs[xi];

      for (var ti = 0; ti < targets.length; ti++) {
        var tObj = targets[ti];
        var disc = tObj.disc;

        for (var pi = 0; pi < POCKETS.length; pi++) {
          var pk = POCKETS[pi];
          var toPkX = pk.x - disc.x;
          var toPkY = pk.y - disc.y;
          var distToPk = hypot(toPkX, toPkY);
          if (distToPk < 1) continue;
          var uPkX = toPkX / distToPk;
          var uPkY = toPkY / distToPk;

          var ghostX = disc.x - uPkX * (STRIKER_R + DISC_R - 1);
          var ghostY = disc.y - uPkY * (STRIKER_R + DISC_R - 1);
          if (
            ghostX < WALL_MIN + STRIKER_R ||
            ghostX > WALL_MAX - STRIKER_R ||
            ghostY < WALL_MIN + STRIKER_R ||
            ghostY > WALL_MAX - STRIKER_R
          ) {
            continue;
          }

          var toGhostX = ghostX - sx;
          var toGhostY = ghostY - y;
          var distToGhost = hypot(toGhostX, toGhostY);
          if (distToGhost < 20) continue;
          var uGhostX = toGhostX / distToGhost;
          var uGhostY = toGhostY / distToGhost;

          // Direct shot cut angle check
          var cutDot = uGhostX * uPkX + uGhostY * uPkY;
          if (cutDot > 0.34) {
            var leg1Clear = isSegmentClear(sx, y, ghostX, ghostY, STRIKER_R, disc, null);
            var leg2Clear = isSegmentClear(disc.x, disc.y, pk.x, pk.y, DISC_R, disc, null);

            if (leg1Clear && leg2Clear) {
              var directScore =
                tObj.priority * 100 * cutDot - distToPk * 0.08 - distToGhost * 0.04;
              // Prefer forward shots from top baseline or clean angles
              if (uGhostY > 0.1) directScore += 14;
              var speed = clamp(560 + (distToGhost + distToPk) * 1.15 / cutDot, 680, 1520);

              if (!best || directScore > best.score) {
                best = {
                  sx: sx,
                  dirX: uGhostX,
                  dirY: uGhostY,
                  speed: speed,
                  score: directScore,
                };
              }
            }
          }

          // Bank shots off Left, Right, and Bottom rails
          var rails = [
            { axis: 'x', val: WALL_MIN + STRIKER_R },
            { axis: 'x', val: WALL_MAX - STRIKER_R },
            { axis: 'y', val: WALL_MAX - STRIKER_R },
          ];
          for (var ri = 0; ri < rails.length; ri++) {
            var rail = rails[ri];
            var mirX = rail.axis === 'x' ? 2 * rail.val - ghostX : ghostX;
            var mirY = rail.axis === 'y' ? 2 * rail.val - ghostY : ghostY;

            var bDx = mirX - sx;
            var bDy = mirY - y;
            var bLen = hypot(bDx, bDy);
            if (bLen < 40) continue;
            var ubX = bDx / bLen;
            var ubY = bDy / bLen;

            var tHit = rail.axis === 'x' ? (rail.val - sx) / ubX : (rail.val - y) / ubY;
            if (tHit <= 20 || tHit >= bLen - 20) continue;
            var hitX = sx + ubX * tHit;
            var hitY = y + ubY * tHit;
            if (
              hitX < WALL_MIN + STRIKER_R ||
              hitX > WALL_MAX - STRIKER_R ||
              hitY < WALL_MIN + STRIKER_R ||
              hitY > WALL_MAX - STRIKER_R
            ) {
              continue;
            }

            var r2gX = ghostX - hitX;
            var r2gY = ghostY - hitY;
            var r2gLen = hypot(r2gX, r2gY);
            if (r2gLen < 18) continue;
            var ur2gX = r2gX / r2gLen;
            var ur2gY = r2gY / r2gLen;

            var bankCutDot = ur2gX * uPkX + ur2gY * uPkY;
            if (bankCutDot > 0.45) {
              var bClear1 = isSegmentClear(sx, y, hitX, hitY, STRIKER_R, disc, null);
              var bClear2 = isSegmentClear(hitX, hitY, ghostX, ghostY, STRIKER_R, disc, null);
              var bClear3 = isSegmentClear(disc.x, disc.y, pk.x, pk.y, DISC_R, disc, null);
              if (bClear1 && bClear2 && bClear3) {
                var bankScore =
                  tObj.priority * 80 * bankCutDot - bLen * 0.06 - distToPk * 0.08;
                var bankSpeed = clamp(780 + (bLen + distToPk) * 1.15 / bankCutDot, 850, 1620);
                if (!best || bankScore > best.score) {
                  best = {
                    sx: sx,
                    dirX: ubX,
                    dirY: ubY,
                    speed: bankSpeed,
                    score: bankScore,
                  };
                }
              }
            }
          }
        }
      }
    }

    // 3. Fallback: Break cluster or strike nearest target disc
    if (!best) {
      var sxMid = candidateXs[Math.floor(candidateXs.length / 2)];
      var fallbackDisc = targets.length > 0 ? targets[0].disc : null;
      var tx = fallbackDisc ? fallbackDisc.x : CENTER;
      var ty = fallbackDisc ? fallbackDisc.y : CENTER;
      var fdx = tx - sxMid;
      var fdy = ty - y;
      var flen = hypot(fdx, fdy) || 1;
      best = {
        sx: sxMid,
        dirX: fdx / flen,
        dirY: fdy / flen,
        speed: targets.length >= 8 ? 1520 : 1080,
        score: 0,
      };
    }

    // Subtle human-like micro-precision variance (scales tighter in Pro Tour)
    var jitterRange =
      state.gameMode === 'tour'
        ? Math.max(0.004, 0.036 - (state.tourLevel - 1) * 0.003)
        : 0.022;
    var jitter = (Math.random() - 0.5) * jitterRange;
    var cosJ = Math.cos(jitter);
    var sinJ = Math.sin(jitter);
    return {
      sx: best.sx,
      dirX: best.dirX * cosJ - best.dirY * sinJ,
      dirY: best.dirX * sinJ + best.dirY * cosJ,
      speed: best.speed,
    };
  }

  function scheduleBotShot() {
    if (state.botTimeout) clearTimeout(state.botTimeout);
    if (state.botAnimRaf) cancelAnimationFrame(state.botAnimRaf);

    state.botTimeout = setTimeout(function () {
      if (state.gameOver || state.phase !== 'bot_think') return;
      var plan = computeBotShot();
      var startX = state.striker.x;
      var targetX = plan.sx;
      var startAt = performance.now();
      var glideDuration = 360;

      function glideStep(now) {
        if (state.gameOver || state.phase !== 'bot_think') return;
        var t = clamp((now - startAt) / glideDuration, 0, 1);
        var ease = 1 - Math.pow(1 - t, 3);
        state.striker.x = startX + (targetX - startX) * ease;
        syncSliderFromStriker();

        if (t < 1) {
          state.botAnimRaf = requestAnimationFrame(glideStep);
        } else {
          // Brief aim preview before firing
          state.aim.dirX = plan.dirX;
          state.aim.dirY = plan.dirY;
          state.aim.power = clamp(plan.speed / MAX_SHOT_SPEED, 0.25, 0.95);
          state.aim.active = true;
          updatePowerMeterUI(state.aim.power);

          state.botTimeout = setTimeout(function () {
            if (state.gameOver || state.phase !== 'bot_think') return;
            state.aim.active = false;
            updatePowerMeterUI(0);
            fireShot(plan.sx, state.striker.y, plan.dirX * plan.speed, plan.dirY * plan.speed, false);
          }, 320);
        }
      }

      state.botAnimRaf = requestAnimationFrame(glideStep);
    }, 450);
  }

  /* ---------------- Shot Firing ---------------- */

  function fireShot(sx, sy, vx, vy, isRemote) {
    state.striker.x = sx;
    state.striker.y = sy;
    state.striker.vx = vx;
    state.striker.vy = vy;
    state.striker.pocketed = false;

    state.shotStats = {
      pocketedWhite: 0,
      pocketedBlack: 0,
      pocketedQueen: false,
      strikerPocketed: false,
    };

    state.matchStats.shots += 1;
    if (!state.hasMadeFirstMove) state.hasMadeFirstMove = true;
    state.phase = 'shooting';
    state.aim.active = false;
    syncSliderFromStriker();
    updatePowerMeterUI(0);

    if (!isRemote) {
      var shooter = state.players[state.currentPlayerIndex];
      if (shooter && shooter.laserTurns > 0) {
        shooter.laserTurns -= 1;
        updateLaserButtonUI();
      }
      if (state.mode === 'online') {
        mp.send({
          type: 'shot_fire',
          playerIndex: state.currentPlayerIndex,
          sx: sx,
          sy: sy,
          vx: vx,
          vy: vy,
        });
      }
    }

    var speed = hypot(vx, vy);
    audio.playRelease(speed / MAX_SHOT_SPEED);
    triggerHaptic('release');
  }

  /* ---------------- Pointer / Touch Slingshot Controls ---------------- */

  function clientToWorld(clientX, clientY) {
    var rect = dom.carromCanvas.getBoundingClientRect();
    var sx = ((clientX - rect.left) / rect.width) * BOARD_SIZE;
    var sy = ((clientY - rect.top) / rect.height) * BOARD_SIZE;
    return screenToWorld(sx, sy);
  }

  function updateAimFromPointer(clientX, clientY) {
    var w = clientToWorld(clientX, clientY);
    var pullX = state.striker.x - w.x;
    var pullY = state.striker.y - w.y;
    var dist = hypot(pullX, pullY);

    state.aim.pullX = pullX;
    state.aim.pullY = pullY;

    if (dist < MIN_DRAG) {
      state.aim.power = 0;
    } else {
      var clamped = Math.min(dist, MAX_DRAG);
      state.aim.power = (clamped - MIN_DRAG) / (MAX_DRAG - MIN_DRAG);
      state.aim.dirX = pullX / dist;
      state.aim.dirY = pullY / dist;
    }

    updatePowerMeterUI(state.aim.power);
  }

  function moveStrikerToBaselineX(preferredX) {
    var y = getActiveBaselineY();
    var validX = findBestValidBaselineX(preferredX, y);
    state.striker.x = validX;
    state.striker.y = y;
    syncSliderFromStriker();
    broadcastStrikerPos();
  }

  function bindBoardInput() {
    var canvas = dom.carromCanvas;
    if (!canvas) return;
    var activePointerId = null;
    var pointerMode = null; // 'pending_striker' | 'slide' | 'aim'
    var startWorldX = 0;
    var startWorldY = 0;

    canvas.addEventListener('pointerdown', function (e) {
      if (!canLocalPlayerAct()) return;
      var w = clientToWorld(e.clientX, e.clientY);
      var distToStriker = hypot(w.x - state.striker.x, w.y - state.striker.y);
      var nearBaseline =
        Math.abs(w.y - state.striker.y) <= 44 &&
        w.x >= BASELINE_X_MIN - 30 &&
        w.x <= BASELINE_X_MAX + 30;

      if (distToStriker <= STRIKER_R * 2.7) {
        activePointerId = e.pointerId;
        pointerMode = 'pending_striker';
        startWorldX = w.x;
        startWorldY = w.y;
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch (err) {}
        e.preventDefault();
      } else if (nearBaseline) {
        activePointerId = e.pointerId;
        pointerMode = 'slide';
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch (err) {}
        moveStrikerToBaselineX(w.x);
        e.preventDefault();
      }
    });

    function handleMove(e) {
      if (!pointerMode || e.pointerId !== activePointerId) return;
      var w = clientToWorld(e.clientX, e.clientY);

      if (pointerMode === 'pending_striker') {
        var moveDx = Math.abs(w.x - startWorldX);
        var moveDy = Math.abs(w.y - startWorldY);
        var pullDist = hypot(state.striker.x - w.x, state.striker.y - w.y);

        if (moveDy < 18 && moveDx > 10 && Math.abs(w.y - state.striker.y) < 22) {
          pointerMode = 'slide';
          moveStrikerToBaselineX(w.x);
        } else if (pullDist >= MIN_DRAG || moveDy >= 16) {
          if (!isStrikerPositionValid(state.striker.x, state.striker.y)) {
            moveStrikerToBaselineX(state.striker.x);
          }
          pointerMode = 'aim';
          state.aim.active = true;
          state.aim.power = 0;
          canvas.classList.add('aiming');
          updateAimFromPointer(e.clientX, e.clientY);
        }
      } else if (pointerMode === 'slide') {
        moveStrikerToBaselineX(w.x);
      } else if (pointerMode === 'aim') {
        updateAimFromPointer(e.clientX, e.clientY);
      }
      e.preventDefault();
    }

    function handleEnd(e) {
      if (!pointerMode || e.pointerId !== activePointerId) return;
      var finishedMode = pointerMode;
      pointerMode = null;
      activePointerId = null;
      canvas.classList.remove('aiming');
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch (err) {}

      if (finishedMode === 'slide') {
        syncSliderFromStriker();
        return;
      }

      if (finishedMode === 'aim') {
        var power = state.aim.power;
        var dirX = state.aim.dirX;
        var dirY = state.aim.dirY;
        state.aim.active = false;
        updatePowerMeterUI(0);

        if (power > 0.03 && canLocalPlayerAct() && isStrikerPositionValid(state.striker.x, state.striker.y)) {
          var speed = 180 + Math.pow(power, 1.15) * (MAX_SHOT_SPEED - 180);
          fireShot(state.striker.x, state.striker.y, dirX * speed, dirY * speed, false);
        }
      }
    }

    canvas.addEventListener('pointermove', handleMove);
    canvas.addEventListener('pointerup', handleEnd);
    canvas.addEventListener('pointercancel', handleEnd);
  }

  function broadcastStrikerPos() {
    if (state.mode !== 'online' || !canLocalPlayerAct()) return;
    var now = performance.now();
    if (now - state.lastStrikerSyncAt < 65) return;
    state.lastStrikerSyncAt = now;
    mp.send({
      type: 'striker_pos',
      playerIndex: state.currentPlayerIndex,
      x: state.striker.x,
    });
  }

  /* ---------------- Main Board Rendering Loop ---------------- */

  function renderMainBoard(dt) {
    var canvas = dom.carromCanvas;
    if (!canvas) return;
    var dpr = state.canvasDpr || 1;
    var targetPx = Math.round(BOARD_SIZE * dpr);
    if (canvas.width !== targetPx || canvas.height !== targetPx) {
      canvas.width = targetPx;
      canvas.height = targetPx;
    }
    if (!state.boardCache || state.boardCacheDpr !== dpr) {
      buildBoardCache(dpr);
    }

    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, BOARD_SIZE, BOARD_SIZE);

    // Apply 180deg flip in Online Guest mode so remote player shoots from bottom
    ctx.save();
    if (shouldFlipView()) {
      ctx.translate(BOARD_SIZE, BOARD_SIZE);
      ctx.rotate(Math.PI);
    }

    // 1. Cached Wood, Mandala, Pockets, Baselines
    if (state.boardCache && state.boardCache.width > 0 && state.boardCache.height > 0) {
      ctx.drawImage(state.boardCache, 0, 0, BOARD_SIZE, BOARD_SIZE);
    }

    // 2. Active Baseline Glow
    if (state.matchActive && !state.gameOver && state.phase !== 'shooting') {
      var by = getActiveBaselineY();
      ctx.save();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.36)';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(BASELINE_X_MIN, by);
      ctx.lineTo(BASELINE_X_MAX, by);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Pocketed suction animations
    for (var pa = state.pocketAnims.length - 1; pa >= 0; pa--) {
      var anim = state.pocketAnims[pa];
      anim.progress += dt * 4.5;
      if (anim.progress >= 1) {
        state.pocketAnims.splice(pa, 1);
        continue;
      }
      var ease = 1 - Math.pow(1 - anim.progress, 2);
      var ax = anim.x + (anim.px - anim.x) * ease;
      var ay = anim.y + (anim.py - anim.y) * ease;
      var ar = anim.r * (1 - 0.55 * ease);
      var alpha = 1 - ease * 0.9;
      if (anim.type === 'striker') {
        ctx.save();
        ctx.globalAlpha = alpha;
        drawStriker3D(ctx, ax, ay, ar, true);
        ctx.restore();
      } else {
        drawCarromDisc3D(ctx, ax, ay, ar, anim.type, alpha);
      }
    }

    // 4. Active Discs
    for (var i = 0; i < state.discs.length; i++) {
      var d = state.discs[i];
      if (!d.pocketed) {
        drawCarromDisc3D(ctx, d.x, d.y, DISC_R, d.type, 1);
      }
    }

    // 5. Impact shock rings
    for (var ir = state.impactRings.length - 1; ir >= 0; ir--) {
      var ring = state.impactRings[ir];
      ring.life += dt;
      if (ring.life >= ring.duration) {
        state.impactRings.splice(ir, 1);
        continue;
      }
      var rp = ring.life / ring.duration;
      ctx.save();
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, 10 + rp * 26, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(253, 224, 71, ' + (1 - rp) * 0.65 + ')';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
    }

    // 6. Slingshot Aim Guide & Long Aim Laser
    if (state.aim.active && state.aim.power > 0.01 && !state.striker.pocketed) {
      var sx = state.striker.x;
      var sy = state.striker.y;
      var dx = state.aim.dirX;
      var dy = state.aim.dirY;
      var activePlayer = state.players[state.currentPlayerIndex];
      var laserActive = activePlayer && activePlayer.laserTurns > 0;

      var ray1 = castStrikerRay(sx, sy, dx, dy, laserActive ? 920 : 320);

      // Slingshot pull-back cord
      var pullLen = MIN_DRAG + state.aim.power * (MAX_DRAG - MIN_DRAG);
      var handleX = sx - dx * pullLen;
      var handleY = sy - dy * pullLen;

      ctx.save();
      // Power ring around striker
      ctx.beginPath();
      ctx.arc(sx, sy, STRIKER_R + 10 + state.aim.power * 22, 0, Math.PI * 2);
      ctx.strokeStyle =
        state.aim.power > 0.78
          ? 'rgba(239, 68, 68, 0.72)'
          : state.aim.power > 0.45
          ? 'rgba(251, 191, 36, 0.75)'
          : 'rgba(52, 211, 153, 0.75)';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Pull-back cord + handle
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(handleX, handleY);
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.65)';
      ctx.lineWidth = 3;
      ctx.setLineDash([5, 5]);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(handleX, handleY, 8, 0, Math.PI * 2);
      ctx.fillStyle = '#fde047';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#451a03';
      ctx.stroke();

      // Primary dotted aim guide (or glowing Cyan/Gold Laser)
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ray1.endX, ray1.endY);
      if (laserActive) {
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 3.2;
        ctx.shadowColor = '#22d3ee';
        ctx.shadowBlur = 10;
        ctx.setLineDash([12, 7]);
      } else {
        ctx.strokeStyle = 'rgba(255, 253, 245, 0.9)';
        ctx.lineWidth = 2.6;
        ctx.setLineDash([7, 8]);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.shadowBlur = 0;

      // Ghost impact ring
      if (ray1.hitType !== 'none') {
        ctx.beginPath();
        ctx.arc(ray1.endX, ray1.endY, STRIKER_R * 0.92, 0, Math.PI * 2);
        ctx.strokeStyle = laserActive ? 'rgba(103, 232, 249, 0.9)' : 'rgba(254, 240, 138, 0.75)';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Reflected bounce / target path
        if (ray1.hitType === 'disc' && ray1.hitDisc) {
          var tDirX = -ray1.nx;
          var tDirY = -ray1.ny;
          var targetEnd = traceDiscLine(
            ray1.hitDisc.x,
            ray1.hitDisc.y,
            tDirX,
            tDirY,
            laserActive ? 540 : 120
          );
          ctx.beginPath();
          ctx.moveTo(ray1.hitDisc.x, ray1.hitDisc.y);
          ctx.lineTo(targetEnd.x, targetEnd.y);
          ctx.strokeStyle = laserActive ? '#fde047' : 'rgba(253, 224, 71, 0.78)';
          ctx.lineWidth = laserActive ? 2.8 : 2.2;
          ctx.setLineDash([6, 6]);
          ctx.stroke();
          ctx.setLineDash([]);

          if (laserActive) {
            // Also show striker post-impact deflection ray
            var dot = dx * ray1.nx + dy * ray1.ny;
            var defX = dx - 2 * dot * ray1.nx;
            var defY = dy - 2 * dot * ray1.ny;
            var defLen = hypot(defX, defY) || 1;
            var ray2 = castStrikerRay(ray1.endX, ray1.endY, defX / defLen, defY / defLen, 260);
            ctx.beginPath();
            ctx.moveTo(ray1.endX, ray1.endY);
            ctx.lineTo(ray2.endX, ray2.endY);
            ctx.strokeStyle = 'rgba(103, 232, 249, 0.65)';
            ctx.lineWidth = 2;
            ctx.setLineDash([6, 6]);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        } else if (ray1.hitType === 'rail' && laserActive) {
          // Multi-bounce rail reflection laser
          var rDot = dx * ray1.nx + dy * ray1.ny;
          var refX = dx - 2 * rDot * ray1.nx;
          var refY = dy - 2 * rDot * ray1.ny;
          var rLen = hypot(refX, refY) || 1;
          var rayB1 = castStrikerRay(ray1.endX, ray1.endY, refX / rLen, refY / rLen, 520);
          ctx.beginPath();
          ctx.moveTo(ray1.endX, ray1.endY);
          ctx.lineTo(rayB1.endX, rayB1.endY);
          ctx.strokeStyle = '#22d3ee';
          ctx.lineWidth = 2.6;
          ctx.setLineDash([10, 7]);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.beginPath();
          ctx.arc(rayB1.endX, rayB1.endY, STRIKER_R * 0.8, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(103, 232, 249, 0.8)';
          ctx.lineWidth = 1.8;
          ctx.stroke();

          if (rayB1.hitType === 'rail') {
            var rDot2 = (refX / rLen) * rayB1.nx + (refY / rLen) * rayB1.ny;
            var ref2X = refX / rLen - 2 * rDot2 * rayB1.nx;
            var ref2Y = refY / rLen - 2 * rDot2 * rayB1.ny;
            var r2Len = hypot(ref2X, ref2Y) || 1;
            var rayB2 = castStrikerRay(rayB1.endX, rayB1.endY, ref2X / r2Len, ref2Y / r2Len, 280);
            ctx.beginPath();
            ctx.moveTo(rayB1.endX, rayB1.endY);
            ctx.lineTo(rayB2.endX, rayB2.endY);
            ctx.strokeStyle = 'rgba(103, 232, 249, 0.55)';
            ctx.lineWidth = 2;
            ctx.setLineDash([6, 7]);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }
      }
      ctx.restore();
    }

    // 7. Striker (always render on baseline even before match start; pulse gently when ready)
    if (!state.striker.pocketed) {
      var validPlace =
        state.phase === 'shooting' || isStrikerPositionValid(state.striker.x, state.striker.y);
      if (canLocalPlayerAct() && !state.aim.active) {
        var pulse = 0.45 + 0.35 * Math.sin(performance.now() * 0.005);
        ctx.save();
        ctx.beginPath();
        ctx.arc(state.striker.x, state.striker.y, STRIKER_R + 7, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(253, 224, 71, ' + pulse.toFixed(2) + ')';
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.restore();
      }
      drawStriker3D(ctx, state.striker.x, state.striker.y, STRIKER_R, validPlace);
    }

    ctx.restore(); // End world flip transform

    // 8. Upright Screen-Space Floating Popups
    for (var pp = state.popups.length - 1; pp >= 0; pp--) {
      var pop = state.popups[pp];
      pop.life += dt;
      if (pop.life >= pop.duration) {
        state.popups.splice(pp, 1);
        continue;
      }
      var prog = pop.life / pop.duration;
      var scr = worldToScreen(pop.x, pop.y);
      ctx.save();
      ctx.globalAlpha = 1 - Math.pow(prog, 1.8);
      ctx.font = '800 22px Outfit, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(18, 8, 3, 0.85)';
      ctx.strokeText(pop.text, scr.x, scr.y - prog * 38);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, scr.x, scr.y - prog * 38);
      ctx.restore();
    }

    ctx.restore();
  }

  function mainLoop(now) {
    var dt = state.lastFrameTime ? (now - state.lastFrameTime) / 1000 : 1 / 60;
    state.lastFrameTime = now;
    dt = Math.min(dt, 0.045);

    if (
      state.gameMode === 'tour' &&
      state.matchActive &&
      state.hasMadeFirstMove &&
      !state.isGamePaused &&
      !state.gameOver &&
      !audio.adPaused &&
      (!dom.startModal || dom.startModal.classList.contains('hidden')) &&
      (!dom.victoryModal || dom.victoryModal.classList.contains('hidden')) &&
      (!dom.rulesModal || dom.rulesModal.classList.contains('hidden'))
    ) {
      state.tourTimeLeft = Math.max(0, state.tourTimeLeft - dt);
      var tourSec = Math.ceil(state.tourTimeLeft);
      if (tourSec !== state.tourLastWholeSec) {
        state.tourLastWholeSec = tourSec;
        if (dom.modeBadge) {
          var tm = Math.floor(tourSec / 60);
          var ts = tourSec % 60;
          dom.modeBadge.textContent =
            'Pro Tour Lv ' + state.tourLevel + ' • ⏱️ ' + String(tm).padStart(2, '0') + ':' + String(ts).padStart(2, '0');
        }
      }
      if (state.tourTimeLeft <= 0) {
        handleVictory(1);
      }
    }

    if (state.phase === 'shooting') {
      stepPhysics(dt);
    }

    renderMainBoard(dt);
    state.mainRaf = requestAnimationFrame(mainLoop);
  }

  /* ---------------- Ambient Background & Animated Hero Showcase ---------------- */

  function initAmbientBackground() {
    var canvas = dom.bgCanvas;
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    function resize() {
      canvas.width = global.innerWidth;
      canvas.height = global.innerHeight;
    }
    resize();
    global.addEventListener('resize', resize);

    var motes = [];
    for (var i = 0; i < 22; i++) {
      motes.push({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        r: 1.2 + Math.random() * 2.2,
        vx: (Math.random() - 0.5) * 0.25,
        vy: -0.12 - Math.random() * 0.25,
        phase: Math.random() * Math.PI * 2,
      });
    }

    function frame(now) {
      var w = canvas.width;
      var h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      var spot = ctx.createRadialGradient(w * 0.5, h * 0.2, 10, w * 0.5, h * 0.35, Math.max(w, h) * 0.65);
      spot.addColorStop(0, 'rgba(253, 230, 138, 0.09)');
      spot.addColorStop(0.5, 'rgba(16, 185, 129, 0.04)');
      spot.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = spot;
      ctx.fillRect(0, 0, w, h);

      for (var k = 0; k < motes.length; k++) {
        var m = motes[k];
        m.x += m.vx + Math.sin(now * 0.0008 + m.phase) * 0.14;
        m.y += m.vy;
        if (m.y < -10) m.y = h + 10;
        if (m.x < -10) m.x = w + 10;
        if (m.x > w + 10) m.x = -10;

        var a = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(now * 0.0025 + m.phase));
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(253, 230, 138, ' + a.toFixed(3) + ')';
        ctx.fill();
      }

      state.bgRaf = requestAnimationFrame(frame);
    }

    state.bgRaf = requestAnimationFrame(frame);
  }

  function initHeroPreviewCanvas() {
    var canvas = dom.heroPreviewCanvas;
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    function drawPreview(now) {
      if (dom.startModal && !dom.startModal.classList.contains('hidden')) {
        var w = canvas.width;
        var h = canvas.height;
        ctx.clearRect(0, 0, w, h);

        // Warm golden-maple arena circle in center
        var cx = w * 0.5;
        var cy = h * 0.5;
        var arenaGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 118);
        arenaGrad.addColorStop(0, '#fae5b4');
        arenaGrad.addColorStop(0.65, '#e8b664');
        arenaGrad.addColorStop(0.88, '#965c1b');
        arenaGrad.addColorStop(1, 'rgba(18, 9, 5, 0)');
        ctx.fillStyle = arenaGrad;
        ctx.beginPath();
        ctx.arc(cx, cy, 118, 0, Math.PI * 2);
        ctx.fill();

        // Rotating center mandala
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(now * 0.00035);
        ctx.beginPath();
        ctx.arc(0, 0, 44, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(159, 18, 57, 0.72)';
        ctx.lineWidth = 2;
        ctx.stroke();

        for (var i = 0; i < 8; i++) {
          ctx.rotate(Math.PI / 4);
          ctx.beginPath();
          ctx.moveTo(0, -10);
          ctx.quadraticCurveTo(8, -24, 0, -40);
          ctx.quadraticCurveTo(-8, -24, 0, -10);
          ctx.fillStyle = i % 2 === 0 ? 'rgba(159, 18, 57, 0.72)' : 'rgba(24, 24, 27, 0.72)';
          ctx.fill();
        }
        ctx.restore();

        // Dotted laser sweep from gleaming striker
        var stAngle = Math.sin(now * 0.0014) * 0.42;
        var sx = cx - 122;
        var sy = cy + 28;
        var rayEndX = sx + Math.cos(stAngle) * 185;
        var rayEndY = sy + Math.sin(stAngle) * 185;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(rayEndX, rayEndY);
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.72)';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([7, 6]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        // Swirling glossy 3D White & Black discs around the mandala
        var orbitR = 32;
        for (var k = 0; k < 6; k++) {
          var ang = now * 0.001 + (k * Math.PI) / 3;
          var dx = cx + Math.cos(ang) * orbitR;
          var dy = cy + Math.sin(ang) * orbitR * 0.86;
          drawCarromDisc3D(ctx, dx, dy, 12.5, k % 2 === 0 ? 'white' : 'black', 1);
        }

        // Center Ruby Queen pulsing softly
        var queenScale = 1 + Math.sin(now * 0.0035) * 0.05;
        drawCarromDisc3D(ctx, cx, cy, 13.5 * queenScale, 'queen', 1);

        // Extra floating white & black discs on right flank
        drawCarromDisc3D(ctx, cx + 106, cy - 20 + Math.sin(now * 0.002) * 3, 13, 'white', 1);
        drawCarromDisc3D(ctx, cx + 128, cy + 16 + Math.cos(now * 0.0022) * 3, 13, 'black', 1);

        // Gleaming Ivory & Gold Striker
        drawStriker3D(ctx, sx, sy, 16.5, true);
      }

      state.heroRaf = requestAnimationFrame(drawPreview);
    }

    state.heroRaf = requestAnimationFrame(drawPreview);
  }

  /* ---------------- Confetti Celebration ---------------- */

  function launchConfetti() {
    var canvas = dom.confettiCanvas;
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = global.innerWidth;
    canvas.height = global.innerHeight;

    var colors = ['#fde047', '#10b981', '#e11d48', '#faf6eb', '#e6b84c', '#38bdf8'];
    var pieces = [];
    for (var i = 0; i < 90; i++) {
      pieces.push({
        x: Math.random() * canvas.width,
        y: -20 - Math.random() * canvas.height * 0.35,
        w: 7 + Math.random() * 6,
        h: 5 + Math.random() * 6,
        vx: (Math.random() - 0.5) * 3.4,
        vy: 2.5 + Math.random() * 4.2,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.16,
        color: colors[Math.floor(Math.random() * colors.length)],
      });
    }

    var startAt = performance.now();
    function frame(now) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      var alive = false;
      for (var i = 0; i < pieces.length; i++) {
        var p = pieces[i];
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vRot;
        if (p.y < canvas.height + 30) alive = true;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (alive && now - startAt < 4200) {
        state.confettiRaf = requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    state.confettiRaf = requestAnimationFrame(frame);
  }

  function stopConfetti() {
    if (state.confettiRaf) {
      cancelAnimationFrame(state.confettiRaf);
      state.confettiRaf = null;
    }
    if (dom.confettiCanvas) {
      var ctx = dom.confettiCanvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, dom.confettiCanvas.width, dom.confettiCanvas.height);
    }
  }

  /* ---------------- UI Synchronization ---------------- */

  function updateAudioUI() {
    var bgmOff = audio.bgmMuted;
    var sfxOff = audio.sfxMuted;

    if (dom.musicIcon) dom.musicIcon.textContent = bgmOff ? '🔇' : '🎵';
    if (dom.lobbyMusicIcon) dom.lobbyMusicIcon.textContent = bgmOff ? '🔇' : '🎵';
    if (dom.sfxIcon) dom.sfxIcon.textContent = sfxOff ? '🔇' : '🔊';
    if (dom.lobbySfxIcon) dom.lobbySfxIcon.textContent = sfxOff ? '🔇' : '🔊';

    if (dom.btnMusicToggle) dom.btnMusicToggle.classList.toggle('muted', bgmOff);
    if (dom.btnLobbyMusic) dom.btnLobbyMusic.classList.toggle('muted', bgmOff);
    if (dom.btnSfxToggle) dom.btnSfxToggle.classList.toggle('muted', sfxOff);
    if (dom.btnLobbySfx) dom.btnLobbySfx.classList.toggle('muted', sfxOff);
  }

  function updatePowerMeterUI(power) {
    var pct = Math.round(clamp(power || 0, 0, 1) * 100);
    if (dom.powerValue) dom.powerValue.textContent = pct + '%';
    if (dom.powerBarFill) dom.powerBarFill.style.width = pct + '%';
  }

  function syncSliderFromStriker() {
    if (!dom.strikerSlider) return;
    dom.strikerSlider.value = worldXToSlider(state.striker.x).toFixed(3);
    dom.strikerSlider.disabled = !canLocalPlayerAct();
  }

  function setTurnBanner(text, type) {
    if (!dom.turnIndicator) return;
    dom.turnIndicator.textContent = text;
    dom.turnIndicator.className = 'turn-indicator' + (type ? ' ' + type : '');
  }

  function updateLaserButtonUI() {
    if (!dom.btnLaserAd || !dom.laserBtnLabel || !dom.laserAdPill) return;
    var viewerIdx = state.gameMode === 'local' ? state.currentPlayerIndex : state.localSeatIndex;
    var p = state.players[viewerIdx];
    var turns = p ? p.laserTurns : 0;

    if (turns > 0) {
      dom.btnLaserAd.classList.add('laser-active');
      dom.laserBtnLabel.textContent = '🎯 Aim Laser';
      dom.laserAdPill.textContent = turns + ' LEFT';
    } else {
      dom.btnLaserAd.classList.remove('laser-active');
      dom.laserBtnLabel.textContent = '🎯 Long Aim Laser';
      dom.laserAdPill.textContent = 'AD';
    }
  }

  function updateScoreHUD() {
    var p0 = state.players[0];
    var p1 = state.players[1];
    if (!p0 || !p1) return;

    var p0Left = countRemaining(p0.discColor);
    var p1Left = countRemaining(p1.discColor);

    dom.p1Name.textContent = p0.name;
    dom.p1DiscGem.className = 'disc-token ' + p0.discColor;
    dom.p1DiscCount.textContent = String(p0Left);
    dom.p1Card.classList.toggle('active', state.currentPlayerIndex === 0 && !state.gameOver);
    dom.p1Role.textContent =
      (p0.discColor === 'white' ? 'White' : 'Black') +
      ' • ' +
      (state.currentPlayerIndex === 0 ? 'Shooting' : 'Standby');

    dom.p2Name.textContent = p1.name;
    dom.p2DiscGem.className = 'disc-token ' + p1.discColor;
    dom.p2DiscCount.textContent = String(p1Left);
    dom.p2Card.classList.toggle('active', state.currentPlayerIndex === 1 && !state.gameOver);
    dom.p2Role.textContent =
      (p1.discColor === 'white' ? 'White' : 'Black') +
      ' • ' +
      (state.currentPlayerIndex === 1 ? 'Shooting' : 'Standby');

    // Queen badges
    [0, 1].forEach(function (idx) {
      var badge = idx === 0 ? dom.p1QueenBadge : dom.p2QueenBadge;
      if (!badge) return;
      if (state.queenState === 'covered' && state.queenOwner === idx) {
        badge.classList.remove('hidden', 'pending');
        badge.textContent = '👑';
      } else if (state.queenState === 'pending' && state.queenHolder === idx) {
        badge.classList.remove('hidden');
        badge.classList.add('pending');
        badge.textContent = '👑?';
      } else {
        badge.classList.add('hidden');
        badge.classList.remove('pending');
      }
    });
  }

  function initProfileUI() {
    var user = initTelegram();
    state.tgUser = user;
    if (dom.tgUsername) dom.tgUsername.textContent = user.name;
    if (dom.lobbyUsername) dom.lobbyUsername.textContent = user.name;
    if (dom.pvpP1Name) dom.pvpP1Name.value = user.firstName || 'Player 1';
    if (dom.pvpP2Name && !dom.pvpP2Name.value.trim()) dom.pvpP2Name.value = 'Player 2';

    if (user.avatarUrl) {
      [
        [dom.tgAvatar, dom.tgAvatarFallback],
        [dom.lobbyAvatar, dom.lobbyAvatarFallback],
      ].forEach(function (pair) {
        if (pair[0] && pair[1]) {
          pair[0].src = user.avatarUrl;
          pair[0].classList.remove('hidden');
          pair[1].classList.add('hidden');
        }
      });
    } else {
      if (dom.tgAvatarFallback) dom.tgAvatarFallback.textContent = user.initials;
      if (dom.lobbyAvatarFallback) dom.lobbyAvatarFallback.textContent = user.initials;
    }
  }

  function resizeBoardWrap() {
    if (!dom.boardStage || !dom.boardWrap) return;
    var rect = dom.boardStage.getBoundingClientRect();
    var size = Math.floor(Math.min(rect.width, rect.height) - 4);
    if (size >= 60) {
      dom.boardWrap.style.width = size + 'px';
      dom.boardWrap.style.height = size + 'px';
    }
    state.canvasDpr = clamp(global.devicePixelRatio || 1, 1, 2.5);
  }

  /* ---------------- Match Initialization & Victory ---------------- */

  function resetBoardState() {
    if (state.botTimeout) clearTimeout(state.botTimeout);
    if (state.botAnimRaf) cancelAnimationFrame(state.botAnimRaf);
    stopConfetti();

    state.discs = createStandardRack();
    state.queenState = 'on_board';
    state.queenHolder = -1;
    state.queenOwner = -1;
    state.pocketAnims = [];
    state.popups = [];
    state.impactRings = [];
    state.pendingRemoteSync = null;
    state.gameOver = false;
    state.matchActive = true;
    state.matchStats = { shots: 0, pockets: 0, fouls: 0 };
  }

  function startMatch(mode, options) {
    audio.playClick();
    resetBoardState();
    state.mode = mode;
    state.gameMode = mode;
    state.waitingForOpponent = false;
    state.isRemoteTurn = false;

    if (mode === 'bot' || mode === 'local' || mode === 'tour') {
      // Ensure zero lingering PeerJS state or online waiting flags in local/bot/tour matches
      mp.leave();
    }

    if (mode === 'tour') {
      var tourUserColor = state.selectedLobbyDisc === 'black' ? 'black' : 'white';
      var tourBotColor = tourUserColor === 'white' ? 'black' : 'white';
      state.tourLevel = Math.max(1, (options && options.tourLevel) || state.tourLevel || 1);
      state.tourTimeLeft = Math.min(180, 90 + (state.tourLevel - 1) * 8);
      state.tourLastWholeSec = Math.ceil(state.tourTimeLeft);
      state.localSeatIndex = 0;
      state.players = [
        {
          name: state.tgUser.name || 'Player',
          discColor: tourUserColor,
          isBot: false,
          peerId: null,
          laserTurns: 0,
          duePenalty: 0,
        },
        {
          name: 'Tour Master Lv ' + state.tourLevel,
          discColor: tourBotColor,
          isBot: true,
          peerId: null,
          laserTurns: 0,
          duePenalty: 0,
        },
      ];
      if (state.tourLevel >= 2) {
        var shiftAngle = ((state.tourLevel * 37) % 360) * (Math.PI / 180);
        for (var td = 0; td < state.discs.length; td++) {
          var disc = state.discs[td];
          if (disc.type === 'queen') continue;
          var dx = disc.x - CENTER;
          var dy = disc.y - CENTER;
          disc.x = clamp(CENTER + dx * Math.cos(shiftAngle) - dy * Math.sin(shiftAngle), BOARD_PAD + 40, BOARD_SIZE - BOARD_PAD - 40);
          disc.y = clamp(CENTER + dx * Math.sin(shiftAngle) + dy * Math.cos(shiftAngle), BOARD_PAD + 40, BOARD_SIZE - BOARD_PAD - 40);
        }
      }
      if (dom.modeBadge) {
        var tm0 = Math.floor(state.tourTimeLeft / 60);
        var ts0 = Math.floor(state.tourTimeLeft % 60);
        dom.modeBadge.textContent =
          'Pro Tour Lv ' + state.tourLevel + ' • ⏱️ ' + String(tm0).padStart(2, '0') + ':' + String(ts0).padStart(2, '0');
      }
    } else if (mode === 'bot') {
      var userColor = state.selectedLobbyDisc === 'black' ? 'black' : 'white';
      var botColor = userColor === 'white' ? 'black' : 'white';
      state.localSeatIndex = 0;
      state.players = [
        {
          name: state.tgUser.name || 'Player',
          discColor: userColor,
          isBot: false,
          peerId: null,
          laserTurns: 0,
          duePenalty: 0,
        },
        {
          name: 'Master Kabir',
          discColor: botColor,
          isBot: true,
          peerId: null,
          laserTurns: 0,
          duePenalty: 0,
        },
      ];
      if (dom.modeBadge) dom.modeBadge.textContent = '1v1 vs Master Kabir';
    } else if (mode === 'local') {
      var opts = options || {};
      state.localSeatIndex = 0;
      state.players = [
        {
          name: opts.p1Name || 'Player 1',
          discColor: opts.p1Disc || 'white',
          isBot: false,
          peerId: null,
          laserTurns: 0,
          duePenalty: 0,
        },
        {
          name: opts.p2Name || 'Player 2',
          discColor: opts.p2Disc || 'black',
          isBot: false,
          peerId: null,
          laserTurns: 0,
          duePenalty: 0,
        },
      ];
      if (dom.modeBadge) dom.modeBadge.textContent = 'Pass & Play 2P';
    } else if (mode === 'online') {
      var plist = (options && options.players) || [];
      var p0 = plist[0] || { name: 'Host', discColor: 'white', peerId: '' };
      var p1 = plist[1] || { name: 'Challenger', discColor: 'black', peerId: '' };
      state.localSeatIndex = p1.peerId === mp.myPeerId ? 1 : 0;
      state.players = [
        {
          name: p0.name,
          discColor: p0.discColor || 'white',
          isBot: false,
          peerId: p0.peerId,
          laserTurns: 0,
          duePenalty: 0,
        },
        {
          name: p1.name,
          discColor: p1.discColor || 'black',
          isBot: false,
          peerId: p1.peerId,
          laserTurns: 0,
          duePenalty: 0,
        },
      ];
      if (dom.modeBadge) dom.modeBadge.textContent = 'Online 1v1 • ' + mp.roomCode;
    }

    state.isGamePaused = false;
    state.hasMadeFirstMove = false;
    document.getElementById('pauseModal')?.classList.add('hidden');
    document.getElementById('btnPauseGame')?.classList.remove('hidden');

    dom.startModal.classList.add('hidden');
    dom.passPlaySetupModal.classList.add('hidden');
    dom.waitingRoomModal.classList.add('hidden');
    dom.victoryModal.classList.add('hidden');

    resizeBoardWrap();
    prepareNextTurn(0, state.players[0].name + "'s Turn — Pull back to break!");
    renderMainBoard(0);
  }

  function handleVictory(winnerIdx) {
    if (state.gameOver) return;
    state.gameOver = true;
    state.phase = 'gameover';
    updateScoreHUD();
    syncSliderFromStriker();

    var winner = state.players[winnerIdx];
    var loser = state.players[(winnerIdx + 1) % 2];
    var oppRemaining = countRemaining(loser.discColor);
    var queenBonus = state.queenOwner === winnerIdx ? 3 : 0;
    var points = oppRemaining + queenBonus;

    var localWon = state.gameMode === 'online'
      ? (typeof mp !== 'undefined' && typeof mp.myPlayerIndex === 'number' ? winnerIdx === mp.myPlayerIndex : winnerIdx === 0)
      : Boolean(winner && !winner.isBot && winnerIdx === 0);
    if (localWon) {
      reportLiveWinner('Carrom Disc Pool', 'Match Win (+' + points + ' pts)', 'carrom_' + state.matchStats.shots + '_' + Date.now());
    }

    audio.playVictory();
    triggerHaptic('win');
    launchConfetti();

    setTurnBanner('🏆 ' + winner.name + ' wins the board (+' + points + ' pts)!', 'queen');

    if (state.gameMode === 'tour' && winnerIdx === 0) {
      state.tourLevel += 1;
      writeStorage('carrom_pro_tour_level_v1', String(state.tourLevel));
      if (dom.proTourLevelBadge) {
        dom.proTourLevelBadge.textContent = 'Level ' + state.tourLevel;
      }
    }

    if (dom.victoryTitle) {
      dom.victoryTitle.textContent = winner.isBot
        ? winner.name + ' Wins!'
        : state.gameMode === 'tour'
          ? 'Pro Tour Stage Cleared!'
          : 'Championship Victory!';
    }
    if (dom.victoryDesc) {
      dom.victoryDesc.textContent =
        winner.name +
        ' cleared all ' +
        winner.discColor +
        ' discs' +
        (queenBonus ? ' and covered the Queen!' : '!');
    }
    if (dom.victoryStats) {
      dom.victoryStats.innerHTML =
        '<div><strong>' +
        points +
        '</strong><br/>Score</div>' +
        '<div><strong>' +
        state.matchStats.shots +
        '</strong><br/>Shots</div>' +
        '<div><strong>' +
        state.matchStats.pockets +
        '</strong><br/>Pockets</div>' +
        '<div><strong>' +
        state.matchStats.fouls +
        '</strong><br/>Fouls</div>';
    }

    dom.victoryModal.classList.remove('hidden');
  }

  /* ---------------- Waiting Room & Online Events ---------------- */

  function renderWaitingRoom(info) {
    if (dom.waitingRoomCode) dom.waitingRoomCode.textContent = info.roomCode;
    if (dom.waitingPlayersList) {
      dom.waitingPlayersList.innerHTML = '';
      info.players.forEach(function (p) {
        var row = document.createElement('div');
        row.className = 'waiting-player-row';

        var left = document.createElement('div');
        left.className = 'waiting-player-left';

        var token = document.createElement('span');
        token.className = 'disc-token ' + (p.discColor === 'black' ? 'black' : 'white');

        var nameSpan = document.createElement('span');
        nameSpan.textContent = p.name + (p.peerId === mp.myPeerId ? ' (You)' : '');

        left.appendChild(token);
        left.appendChild(nameSpan);

        var tag = document.createElement('span');
        tag.className = 'waiting-player-tag';
        tag.textContent = p.isHost ? 'HOST' : 'READY';

        row.appendChild(left);
        row.appendChild(tag);
        dom.waitingPlayersList.appendChild(row);
      });
    }

    var count = info.players.length;
    if (info.isHost) {
      dom.btnStartOnline.classList.remove('hidden');
      dom.btnStartOnline.disabled = count < 2;
      dom.waitingStatusText.textContent =
        count < 2
          ? 'Share code ' + info.roomCode + ' or invite your friend on Telegram'
          : 'Opponent connected! Tap Start Match to begin.';
    } else {
      dom.btnStartOnline.classList.add('hidden');
      dom.waitingStatusText.textContent =
        'Connected to room ' + info.roomCode + ' — waiting for host to start...';
    }

    state.isGamePaused = false;
    state.hasMadeFirstMove = false;
    document.getElementById('pauseModal')?.classList.add('hidden');
    document.getElementById('btnPauseGame')?.classList.remove('hidden');

    dom.startModal.classList.add('hidden');
    dom.waitingRoomModal.classList.remove('hidden');
  }

  function bindMultiplayerEvents() {
    mp.on({
      roomReady: function (info) {
        renderWaitingRoom(info);
      },
      message: function (msg) {
        if (!msg || !msg.type) return;
        if (msg.type === 'start_match') {
          startMatch('online', { players: msg.players });
        } else if (msg.type === 'striker_pos') {
          if (
            state.mode === 'online' &&
            msg.playerIndex === state.currentPlayerIndex &&
            msg.playerIndex !== state.localSeatIndex &&
            state.phase === 'aim'
          ) {
            state.striker.x = clamp(Number(msg.x) || CENTER, BASELINE_X_MIN, BASELINE_X_MAX);
          }
        } else if (msg.type === 'shot_fire') {
          if (
            state.mode === 'online' &&
            msg.playerIndex === state.currentPlayerIndex &&
            msg.playerIndex !== state.localSeatIndex
          ) {
            fireShot(msg.sx, msg.sy, msg.vx, msg.vy, true);
          }
        } else if (msg.type === 'turn_sync') {
          if (state.mode !== 'online') return;
          if (state.phase === 'waiting_sync' || state.phase === 'aim') {
            applyRemoteTurnSync(msg);
          } else {
            state.pendingRemoteSync = msg;
          }
        } else if (msg.type === 'rematch') {
          startMatch('online', { players: mp.lobbyPlayers });
        }
      },
      peerLeft: function (info) {
        showToast((info && info.name ? info.name : 'Opponent') + ' disconnected');
        if (state.mode === 'online') {
          mp.leave();
          state.mode = null;
          state.matchActive = false;
          dom.waitingRoomModal.classList.add('hidden');
          dom.victoryModal.classList.add('hidden');
          dom.startModal.classList.remove('hidden');
        }
      },
      error: function (errMsg) {
        showToast(errMsg || 'Connection error');
        if (!mp.myPeerId) {
          dom.waitingRoomModal.classList.add('hidden');
        }
      },
    });
  }

  /* ---------------- UI Event Bindings ---------------- */

  function bindAllUI() {
    // Music & SFX independent mute toggles (HUD + Launcher)
    function handleToggleBgm() {
      audio.toggleBgm();
      updateAudioUI();
      showToast(audio.bgmMuted ? 'Music muted' : 'Music enabled');
    }

    function handleToggleSfx() {
      audio.toggleSfx();
      updateAudioUI();
      showToast(audio.sfxMuted ? 'Sound FX muted' : 'Sound FX enabled');
    }

    if (dom.btnMusicToggle) dom.btnMusicToggle.addEventListener('click', handleToggleBgm);
    if (dom.btnLobbyMusic) dom.btnLobbyMusic.addEventListener('click', handleToggleBgm);
    if (dom.btnSfxToggle) dom.btnSfxToggle.addEventListener('click', handleToggleSfx);
    if (dom.btnLobbySfx) dom.btnLobbySfx.addEventListener('click', handleToggleSfx);

    // Rules modal
    if (dom.btnLobbyHelp) {
      dom.btnLobbyHelp.addEventListener('click', function () {
        audio.playClick();
        dom.rulesModal.classList.remove('hidden');
      });
    }
    if (dom.btnCloseRules) {
      dom.btnCloseRules.addEventListener('click', function () {
        audio.playClick();
        dom.rulesModal.classList.add('hidden');
      });
    }

    // Menu button in HUD
    if (dom.btnMenu) {
      dom.btnMenu.addEventListener('click', function () {
        audio.playClick();
        if (dom.btnResume) {
          dom.btnResume.classList.toggle('hidden', !state.matchActive || state.gameOver);
        }
        dom.startModal.classList.remove('hidden');
      });
    }

    if (dom.btnResume) {
      dom.btnResume.addEventListener('click', function () {
        audio.playClick();
        state.isGamePaused = false;
    state.hasMadeFirstMove = false;
    document.getElementById('pauseModal')?.classList.add('hidden');
    document.getElementById('btnPauseGame')?.classList.remove('hidden');

    dom.startModal.classList.add('hidden');
      });
    }

    // Lobby Disc Selector Pills (Ivory White vs Obsidian Black)
    if (dom.lobbyDiscSwatches) {
      var lobbyBtns = dom.lobbyDiscSwatches.querySelectorAll('.disc-pill[data-disc]');
      lobbyBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          audio.playClick();
          state.selectedLobbyDisc = btn.dataset.disc === 'black' ? 'black' : 'white';
          lobbyBtns.forEach(function (other) {
            var act = other === btn;
            other.classList.toggle('active', act);
            other.setAttribute('aria-checked', String(act));
          });
        });
      });
    }

    // Quick Match vs Master Kabir
    if (dom.btnQuickBot) {
      dom.btnQuickBot.addEventListener('click', function () {
        startMatch('bot');
      });
    }

    if (dom.proTourLevelBadge) {
      dom.proTourLevelBadge.textContent = 'Level ' + state.tourLevel;
    }

    if (dom.btnProTour) {
      dom.btnProTour.addEventListener('click', function () {
        startMatch('tour', { tourLevel: state.tourLevel });
      });
    }

    // Online 1v1 Room Create / Join / Waiting Room
    if (dom.btnCreateRoom) {
      dom.btnCreateRoom.addEventListener('click', function () {
        audio.playClick();
        showToast('Creating room...');
        mp.createRoom({
          name: state.tgUser.name || 'Host',
          discColor: state.selectedLobbyDisc,
        });
      });
    }

    if (dom.inputRoomCode) {
      dom.inputRoomCode.addEventListener('input', function () {
        dom.inputRoomCode.value = sanitizeCode(dom.inputRoomCode.value);
      });
    }

    if (dom.btnJoinRoom) {
      dom.btnJoinRoom.addEventListener('click', function () {
        audio.playClick();
        var code = sanitizeCode(dom.inputRoomCode ? dom.inputRoomCode.value : '');
        if (code.length !== 5) {
          showToast('Enter a valid 5-character room code');
          return;
        }
        showToast('Joining room ' + code + '...');
        mp.joinRoom(code, { name: state.tgUser.name || 'Challenger' });
      });
    }

    if (dom.btnCopyRoom) {
      dom.btnCopyRoom.addEventListener('click', function () {
        audio.playClick();
        if (mp.roomCode && global.navigator && global.navigator.clipboard && global.navigator.clipboard.writeText) {
          global.navigator.clipboard.writeText(mp.roomCode).catch(function () {});
        }
        showToast('Room code ' + mp.roomCode + ' copied!');
      });
    }

    if (dom.btnInviteRoom) {
      dom.btnInviteRoom.addEventListener('click', function () {
        audio.playClick();
        shareOnTelegram(mp.roomCode, showToast);
      });
    }

    if (dom.btnStartOnline) {
      dom.btnStartOnline.addEventListener('click', function () {
        audio.playClick();
        mp.startOnlineMatch();
      });
    }

    if (dom.btnLeaveRoom) {
      dom.btnLeaveRoom.addEventListener('click', function () {
        audio.playClick();
        mp.leave();
        dom.waitingRoomModal.classList.add('hidden');
        dom.startModal.classList.remove('hidden');
      });
    }

    // Pass & Play (2P Local) Setup Modal
    if (dom.btnPassPlay) {
      dom.btnPassPlay.addEventListener('click', function () {
        audio.playClick();
        if (dom.pvpP1Name && !dom.pvpP1Name.value.trim()) {
          dom.pvpP1Name.value = state.tgUser.firstName || 'Player 1';
        }
        if (dom.pvpP2Name && !dom.pvpP2Name.value.trim()) {
          dom.pvpP2Name.value = 'Player 2';
        }
        state.isGamePaused = false;
    state.hasMadeFirstMove = false;
    document.getElementById('pauseModal')?.classList.add('hidden');
    document.getElementById('btnPauseGame')?.classList.remove('hidden');

    dom.startModal.classList.add('hidden');
        dom.passPlaySetupModal.classList.remove('hidden');
      });
    }

    if (dom.pvpDiscAssign) {
      var assignBtns = dom.pvpDiscAssign.querySelectorAll('.assign-pill[data-assign]');
      assignBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          audio.playClick();
          var p1Black = btn.dataset.assign === 'p1-black';
          state.pvpDiscs = p1Black ? ['black', 'white'] : ['white', 'black'];
          assignBtns.forEach(function (other) {
            var act = other === btn;
            other.classList.toggle('active', act);
            other.setAttribute('aria-checked', String(act));
          });
        });
      });
    }

    if (dom.btnPvpStart) {
      dom.btnPvpStart.addEventListener('click', function () {
        var defaultP1 = state.tgUser.firstName || 'Player 1';
        var p1Name = (dom.pvpP1Name && dom.pvpP1Name.value.trim()) || defaultP1;
        var p2Name = (dom.pvpP2Name && dom.pvpP2Name.value.trim()) || 'Player 2';
        startMatch('local', {
          p1Name: p1Name.slice(0, 16),
          p2Name: p2Name.slice(0, 16),
          p1Disc: state.pvpDiscs[0],
          p2Disc: state.pvpDiscs[1],
        });
      });
    }

    if (dom.btnPvpBack) {
      dom.btnPvpBack.addEventListener('click', function () {
        audio.playClick();
        dom.passPlaySetupModal.classList.add('hidden');
        dom.startModal.classList.remove('hidden');
      });
    }

    // Telegram Challenge / Invite buttons
    [dom.btnInviteLobby, dom.btnChallenge, dom.btnVictoryChallenge].forEach(function (btn) {
      if (!btn) return;
      btn.addEventListener('click', function () {
        audio.playClick();
        shareOnTelegram(state.mode === 'online' ? mp.roomCode : '', showToast);
      });
    });

    // Striker Baseline Slider (automatically avoids overlap with discs on baseline)
    if (dom.strikerSlider) {
      dom.strikerSlider.addEventListener('input', function () {
        if (!canLocalPlayerAct()) return;
        var y = getActiveBaselineY();
        state.striker.x = findBestValidBaselineX(sliderToWorldX(dom.strikerSlider.value), y);
        state.striker.y = y;
        broadcastStrikerPos();
      });
      dom.strikerSlider.addEventListener('change', function () {
        if (!canLocalPlayerAct()) return;
        syncSliderFromStriker();
      });
    }

    // Long Aim Laser (AdsGram Rewarded Ad)
    if (dom.btnLaserAd) {
      dom.btnLaserAd.addEventListener('click', function () {
        if (!state.matchActive || state.gameOver) {
          showToast('Start a match to activate Long Aim Laser!');
          return;
        }
        var targetIdx = state.gameMode === 'local' ? state.currentPlayerIndex : state.localSeatIndex;
        var player = state.players[targetIdx];
        if (!player || player.isBot) {
          showToast('Wait for your turn to activate Long Aim Laser!');
          return;
        }
        if (player.laserTurns > 0) {
          showToast('Long Aim Laser active (' + player.laserTurns + ' turns left)!');
          return;
        }

        audio.playClick();
        dom.btnLaserAd.disabled = true;
        showRewardedAd(
          function () {
            dom.btnLaserAd.disabled = false;
            player.laserTurns = 3;
            updateLaserButtonUI();
            audio.playQueenCover();
            triggerHaptic('pocket');
            showToast('🎯 Long Aim Laser active for 3 turns!');
          },
          function () {
            dom.btnLaserAd.disabled = false;
          },
          audio,
          showToast
        );
      });
    }

    function showLevelTransitionAd(onComplete) {
      if (state.transitionAdBusy) return;
      state.transitionAdBusy = true;
      state.matchActive = false;
      audio.adPaused = true;

      var finished = false;
      var fallbackTimer = null;
      function finishOnce() {
        if (finished) return;
        finished = true;
        if (fallbackTimer) clearTimeout(fallbackTimer);
        state.transitionAdBusy = false;
        audio.adPaused = false;
        onComplete();
      }

      if (window.__tzAdsgram) window.__tzAdsgram.hydrateHash();
      if ((window.__tzAdsgram && !window.__tzAdsgram.isInsideTelegram()) || !window.Adsgram || typeof window.Adsgram.init !== 'function') {
        finishOnce();
        return;
      }

      fallbackTimer = setTimeout(finishOnce, 5000);
      try {
        var adController = window.Adsgram.init({ blockId: getAdsgramBlockId() });
        if (adController && typeof adController.show === 'function') {
          adController.show()
            .then(finishOnce)
            .catch(finishOnce);
          return;
        }
      } catch (_) {}
      finishOnce();
    }

    // Pause Modal Controls
    function updatePauseSoundBtn() {
      var btn = document.getElementById('btnPauseSound');
      if (btn) btn.textContent = audio.sfxMuted && audio.bgmMuted ? '🔇 Sound: OFF' : '🔊 Sound: ON';
    }

    function pauseCarromGame() {
      if (!state.matchActive || state.isGamePaused || state.gameOver || state.transitionAdBusy) return;
      if (dom.startModal && !dom.startModal.classList.contains('hidden')) return;
      state.isGamePaused = true;
      updatePauseSoundBtn();
      document.getElementById('pauseModal')?.classList.remove('hidden');
    }

    function resumeCarromGame() {
      if (!state.isGamePaused) return;
      state.isGamePaused = false;
      document.getElementById('pauseModal')?.classList.add('hidden');
    }

    document.getElementById('btnPauseGame')?.addEventListener('click', function () {
      audio.playClick();
      pauseCarromGame();
    });
    document.getElementById('btnPauseResume')?.addEventListener('click', function () {
      audio.playClick();
      resumeCarromGame();
    });
    document.getElementById('btnPauseRestart')?.addEventListener('click', function () {
      audio.playClick();
      resumeCarromGame();
      if (state.gameMode === 'tour') startMatch('tour', { tourLevel: state.tourLevel });
      else if (state.gameMode === 'local') {
        startMatch('local', {
          p1Name: state.players[0].name,
          p2Name: state.players[1].name,
          p1Disc: state.players[0].discColor,
          p2Disc: state.players[1].discColor,
        });
      } else if (state.gameMode === 'bot') startMatch('bot');
    });
    document.getElementById('btnPauseSound')?.addEventListener('click', function () {
      var nextMute = !(audio.sfxMuted && audio.bgmMuted);
      audio.sfxMuted = nextMute;
      audio.bgmMuted = nextMute;
      writeStorage('carrom_sfx_muted_v1', nextMute ? '1' : '0');
      writeStorage('carrom_bgm_muted_v1', nextMute ? '1' : '0');
      updateAudioButtons();
      updatePauseSoundBtn();
      if (!nextMute) audio.playClick();
    });
    document.getElementById('btnPauseLobby')?.addEventListener('click', function () {
      audio.playClick();
      var lobbyUrl = 'https://tapzone-arcade-lobby.vercel.app';
      if (global.Telegram && global.Telegram.WebApp && typeof global.Telegram.WebApp.openLink === 'function') {
        try {
          global.Telegram.WebApp.openLink(lobbyUrl);
          return;
        } catch (_) {}
      }
      global.location.href = lobbyUrl;
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.matchActive) {
        if (state.isGamePaused) resumeCarromGame();
        else pauseCarromGame();
      }
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && state.matchActive) {
        pauseCarromGame();
      }
    });

    // Victory Actions (Play Again & Return to Launcher)
    if (dom.btnPlayAgain) {
      dom.btnPlayAgain.addEventListener('click', function () {
        audio.playClick();
        if (state.mode === 'online') {
          if (mp.isHost) {
            showLevelTransitionAd(function () {
              mp.send({ type: 'rematch' });
              startMatch('online', { players: mp.lobbyPlayers });
            });
          } else {
            showToast('Waiting for host to start rematch...');
          }
          return;
        }
        if (state.gameMode === 'local') {
          showLevelTransitionAd(function () {
            startMatch('local', {
              p1Name: state.players[0].name,
              p2Name: state.players[1].name,
              p1Disc: state.players[0].discColor,
              p2Disc: state.players[1].discColor,
            });
          });
          return;
        }
        if (state.gameMode === 'tour') {
          showLevelTransitionAd(function () {
            startMatch('tour', { tourLevel: state.tourLevel });
          });
          return;
        }
        showLevelTransitionAd(function () {
          startMatch('bot');
        });
      });
    }

    if (dom.btnVictoryMenu) {
      dom.btnVictoryMenu.addEventListener('click', function () {
        audio.playClick();
        stopConfetti();
        if (state.mode === 'online') {
          mp.leave();
        }
        state.mode = null;
        state.gameMode = null;
        state.matchActive = false;
        state.waitingForOpponent = false;
        state.isRemoteTurn = false;
        dom.victoryModal.classList.add('hidden');
        if (dom.btnResume) dom.btnResume.classList.add('hidden');
        dom.startModal.classList.remove('hidden');
      });
    }
  }

  /* ---------------- Auto-Join on Telegram startapp / Query Param ---------------- */

  function checkAutoJoinStartParam() {
    var autoCode = getStartRoomCode();
    if (!autoCode) return;
    if (dom.inputRoomCode) dom.inputRoomCode.value = autoCode;
    showToast('Joining room ' + autoCode + '...');

    var attempts = 0;
    function tryConnect() {
      if (mp.isAvailable()) {
        mp.joinRoom(autoCode, { name: state.tgUser.name || 'Challenger' });
      } else if (attempts < 20) {
        attempts += 1;
        setTimeout(tryConnect, 200);
      } else {
        showToast('Online P2P unavailable offline');
      }
    }
    tryConnect();
  }

  /* ---------------- Bootstrap ---------------- */

  function init() {
    cacheDom();
    initProfileUI();
    state.players[0].name = state.tgUser.name || 'Player 1';
    updateAudioUI();
    initAmbientBackground();
    initHeroPreviewCanvas();

    resizeBoardWrap();
    buildBoardCache(state.canvasDpr);
    requestAnimationFrame(resizeBoardWrap);
    global.addEventListener('resize', resizeBoardWrap);
    if (typeof global.ResizeObserver === 'function' && dom.boardStage) {
      new global.ResizeObserver(resizeBoardWrap).observe(dom.boardStage);
    }
    if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
      document.fonts.ready.then(resizeBoardWrap).catch(function () {});
    }

    // Pre-populate board rack visibly behind launcher modal
    state.discs = createStandardRack();
    state.striker = { x: CENTER, y: BASELINE_Y_BOTTOM, vx: 0, vy: 0, pocketed: false };
    updateScoreHUD();
    syncSliderFromStriker();
    updateLaserButtonUI();

    bindBoardInput();
    bindMultiplayerEvents();
    bindAllUI();

    renderMainBoard(0);
    state.mainRaf = requestAnimationFrame(mainLoop);
    checkAutoJoinStartParam();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
