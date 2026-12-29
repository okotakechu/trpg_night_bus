import { Injectable, NgZone, OnDestroy } from '@angular/core';

export type BgmTrack =
  | 'none'
  | 'night_city'
  | 'night_bus'
  | 'loop_tension'
  | 'crisis_horror'
  | 'dawn_true'
  | 'epilogue_melancholy';

export type SeType =
  | 'click'
  | 'dice_tick'
  | 'dice_success'
  | 'dice_fail'
  | 'ic_ok'
  | 'ic_error'
  | 'item_get'
  | 'phone_notify'
  | 'glitch'
  | 'shock'
  | 'chime';

export interface AudioSettings {
  muted: boolean;
  bgmVolume: number; // 0..1
  seVolume: number;  // 0..1
}

const AUDIO_STORAGE_KEY = 'scenario-player-audio-settings';

const DEFAULT_SETTINGS: AudioSettings = {
  muted: false,
  bgmVolume: 0.45,
  seVolume: 0.6,
};

/** MIDIノート番号を周波数(Hz)に変換 */
function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

interface BgmThemeSpec {
  stepMs: number;
  chords: number[][];
  melody: (number | null)[];
  bass: (number | null)[];
  padGain: number;
  melodyGain: number;
  padCutoff: number;
  melodyCutoff: number;
  cabinHum?: boolean;
  clockTick?: boolean;
  heartbeat?: boolean;
  horrorDrone?: boolean;
}

const BGM_THEMES: Record<Exclude<BgmTrack, 'none'>, BgmThemeSpec> = {
  // 新宿・深夜の導入・バスセンター（都会の冷たい冬の夜）
  night_city: {
    stepMs: 760,
    chords: [
      [48, 55, 58, 62, 63], // Cm9
      [44, 51, 55, 58, 60], // AbMaj7
      [41, 48, 51, 55, 56], // Fm9
      [43, 48, 53, 55, 58], // G7sus4
    ],
    melody: [
      72, null, 70, 67, null, 63, null, null,
      68, null, 67, 63, null, 60, null, null,
      65, null, 67, 68, null, 67, 63, null,
      62, null, 65, 67, null, null, null, null,
    ],
    bass: [
      36, null, null, null, null, null, null, null,
      32, null, null, null, null, null, null, null,
      29, null, null, null, null, null, null, null,
      31, null, null, null, null, null, null, null,
    ],
    padGain: 0.085,
    melodyGain: 0.08,
    padCutoff: 950,
    melodyCutoff: 2400,
  },

  // 深夜高速バス車内・浜松SA 1〜2周目（静かな走行音＋淡い違和感）
  night_bus: {
    stepMs: 900,
    chords: [
      [50, 57, 60, 64, 65], // Dm9
      [46, 53, 57, 60, 62], // BbMaj7
      [43, 50, 53, 57, 58], // Gm9
      [45, 50, 55, 57, 60], // A7sus4
    ],
    melody: [
      69, null, null, 72, null, null, 65, null,
      69, null, null, 67, null, null, 62, null,
      65, null, null, 69, null, null, 67, null,
      64, null, null, 62, null, null, null, null,
    ],
    bass: [
      38, null, null, null, null, null, null, null,
      34, null, null, null, null, null, null, null,
      31, null, null, null, null, null, null, null,
      33, null, null, null, null, null, null, null,
    ],
    padGain: 0.09,
    melodyGain: 0.065,
    padCutoff: 780,
    melodyCutoff: 1950,
    cabinHum: true,
  },

  // ループ3〜4周目・コンソール／貨物室探索（切迫感・秒針の鼓動）
  loop_tension: {
    stepMs: 560,
    chords: [
      [50, 53, 57, 61], // Dm(maj7)
      [46, 50, 53, 57], // BbMaj7
      [43, 46, 50, 54], // Gm(maj7)
      [45, 49, 52, 55], // A7
    ],
    melody: [
      74, null, 73, null, 69, null, null, null,
      70, null, 69, null, 65, null, null, null,
      67, null, 69, null, 70, null, 69, null,
      64, null, 61, null, 64, null, null, null,
    ],
    bass: [
      38, null, 38, null, 38, null, 38, null,
      34, null, 34, null, 34, null, 34, null,
      31, null, 31, null, 31, null, 31, null,
      33, null, 33, null, 33, null, 37, null,
    ],
    padGain: 0.08,
    melodyGain: 0.07,
    padCutoff: 880,
    melodyCutoff: 2200,
    clockTick: true,
  },

  // 5周目・暴走・伊良湖港・海没・イス人出現・狂気（CoCホラー＆切迫）
  crisis_horror: {
    stepMs: 480,
    chords: [
      [38, 44, 50, 51], // D + Ab tritone + Eb dissonance
      [37, 43, 49, 50], // C# + G tritone + D
      [36, 42, 48, 51], // C + F# + Eb
      [38, 45, 51, 56], // D + A + Eb + Ab
    ],
    melody: [
      75, null, null, null, 74, null, null, null,
      null, null, 80, null, null, null, 79, null,
      74, null, null, 75, null, null, null, null,
      null, null, 68, null, null, null, null, null,
    ],
    bass: [
      26, null, null, null, 27, null, null, null,
      26, null, null, null, 25, null, null, null,
      26, null, null, null, 29, null, null, null,
      26, null, null, null, 24, null, null, null,
    ],
    padGain: 0.11,
    melodyGain: 0.055,
    padCutoff: 620,
    melodyCutoff: 1800,
    heartbeat: true,
    horrorDrone: true,
  },

  // TRUE END — 夜明けの和歌山（温かい朝の光と解放感）
  dawn_true: {
    stepMs: 740,
    chords: [
      [53, 57, 60, 64, 67], // Fmaj9
      [55, 59, 62, 64, 69], // G6(9)
      [52, 55, 59, 62, 67], // Em7
      [48, 52, 55, 59, 62], // Cmaj9
    ],
    melody: [
      72, null, 74, 76, null, 79, null, null,
      76, null, 74, 72, null, 74, null, null,
      71, null, 72, 74, null, 76, 79, null,
      76, null, 74, 72, null, null, null, null,
    ],
    bass: [
      41, null, null, null, null, null, null, null,
      43, null, null, null, null, null, null, null,
      40, null, null, null, null, null, null, null,
      36, null, null, null, null, null, null, null,
    ],
    padGain: 0.1,
    melodyGain: 0.095,
    padCutoff: 1450,
    melodyCutoff: 3200,
  },

  // NORMAL / BITTER / ANOTHER END（静かで切ない余韻）
  epilogue_melancholy: {
    stepMs: 880,
    chords: [
      [45, 52, 55, 59, 60], // Am9
      [41, 48, 52, 55, 57], // Fmaj9
      [50, 53, 57, 60, 64], // Dm9
      [40, 47, 50, 55, 57], // E7sus4
    ],
    melody: [
      72, null, null, 71, null, 69, null, null,
      67, null, null, 69, null, 64, null, null,
      65, null, null, 67, null, 69, null, null,
      64, null, null, null, 59, null, null, null,
    ],
    bass: [
      33, null, null, null, null, null, null, null,
      29, null, null, null, null, null, null, null,
      38, null, null, null, null, null, null, null,
      28, null, null, null, null, null, null, null,
    ],
    padGain: 0.085,
    melodyGain: 0.08,
    padCutoff: 1050,
    melodyCutoff: 2300,
  },
};

/**
 * Web Audio API を用いた完全オリジナル・著作権フリーの BGM / SE エンジン。
 * 外部音源ファイル不要で GitHub Pages 上でも安全に再配布・即時再生でき、
 * シーンに応じた滑らかなBGMクロスフェードと控えめな効果音を提供する。
 */
@Injectable({
  providedIn: 'root',
})
export class AudioService implements OnDestroy {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmBus: GainNode | null = null;
  private seBus: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbWet: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private settings: AudioSettings = this.loadSettings();
  private unlocked = false;
  private currentTrack: BgmTrack = 'none';
  private desiredTrack: BgmTrack = 'none';

  // アクティブなBGMループ制御
  private bgmTimer: ReturnType<typeof setInterval> | null = null;
  private bgmStep = 0;
  private activeTrackGain: GainNode | null = null;
  private ambientNodes: AudioNode[] = [];

  private unlockHandler = () => this.unlock();
  private visibilityHandler = () => this.handleVisibilityChange();

  constructor(private ngZone: NgZone) {
    if (typeof window !== 'undefined') {
      // Angularの変更検知（NgZone）の外で登録し、pointerdownやBGMタイマーがDOM再生成を引き起こさないようにする
      this.ngZone.runOutsideAngular(() => {
        window.addEventListener('pointerdown', this.unlockHandler, { passive: true });
        window.addEventListener('keydown', this.unlockHandler, { passive: true });
        document.addEventListener('visibilitychange', this.visibilityHandler);
      });
    }
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.unlockHandler);
      window.removeEventListener('keydown', this.unlockHandler);
      document.removeEventListener('visibilitychange', this.visibilityHandler);
    }
    this.stopCurrentBgmImmediate();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }

  get muted(): boolean {
    return this.settings.muted;
  }

  get bgmVolume(): number {
    return this.settings.bgmVolume;
  }

  get seVolume(): number {
    return this.settings.seVolume;
  }

  get activeBgm(): BgmTrack {
    return this.currentTrack;
  }

  toggleMute(): void {
    this.settings.muted = !this.settings.muted;
    this.saveSettings();
    this.applyGainSettings();
    if (!this.settings.muted) {
      this.unlock();
      if (this.desiredTrack !== 'none' && this.currentTrack !== this.desiredTrack) {
        this.startTrack(this.desiredTrack);
      }
    }
  }

  setBgmVolume(val: number): void {
    this.settings.bgmVolume = Math.max(0, Math.min(1, val));
    if (this.settings.bgmVolume > 0 && this.settings.muted) {
      this.settings.muted = false;
    }
    this.saveSettings();
    this.applyGainSettings();
    this.unlock();
  }

  setSeVolume(val: number): void {
    this.settings.seVolume = Math.max(0, Math.min(1, val));
    if (this.settings.seVolume > 0 && this.settings.muted) {
      this.settings.muted = false;
    }
    this.saveSettings();
    this.applyGainSettings();
    this.unlock();
  }

  /** シーンに合わせてBGMを切り替え（同じ曲ならそのまま継続） */
  playBgm(track: BgmTrack): void {
    this.desiredTrack = track;
    if (track === 'none') {
      this.stopBgm();
      return;
    }
    if (!this.unlocked) {
      // ユーザー操作後に自動開始されるよう記憶しておく
      return;
    }
    if (this.currentTrack === track && this.bgmTimer) {
      return;
    }
    this.startTrack(track);
  }

  stopBgm(): void {
    this.desiredTrack = 'none';
    this.fadeOutActiveTrack(0.8);
    this.currentTrack = 'none';
  }

  /** 効果音を再生 */
  playSe(type: SeType): void {
    if (this.settings.muted || this.settings.seVolume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.seBus) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    switch (type) {
      case 'click':
        this.seClick(ctx, now);
        break;
      case 'dice_tick':
        this.seDiceTick(ctx, now);
        break;
      case 'dice_success':
        this.seDiceSuccess(ctx, now);
        break;
      case 'dice_fail':
        this.seDiceFail(ctx, now);
        break;
      case 'ic_ok':
        this.seIcOk(ctx, now);
        break;
      case 'ic_error':
        this.seIcError(ctx, now);
        break;
      case 'item_get':
        this.seItemGet(ctx, now);
        break;
      case 'phone_notify':
        this.sePhoneNotify(ctx, now);
        break;
      case 'glitch':
        this.seGlitch(ctx, now);
        break;
      case 'shock':
        this.seShock(ctx, now);
        break;
      case 'chime':
        this.seChime(ctx, now);
        break;
    }
  }

  // ===== AudioContext 初期化・管理 =====

  private unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (!this.unlocked) {
      this.unlocked = true;
      if (typeof window !== 'undefined') {
        window.removeEventListener('pointerdown', this.unlockHandler);
        window.removeEventListener('keydown', this.unlockHandler);
      }
      if (this.desiredTrack !== 'none' && this.currentTrack !== this.desiredTrack) {
        this.startTrack(this.desiredTrack);
      }
    }
  }

  private handleVisibilityChange(): void {
    if (!this.ctx) return;
    if (document.hidden) {
      this.ctx.suspend().catch(() => {});
    } else if (this.unlocked && !this.settings.muted) {
      this.ctx.resume().catch(() => {});
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) return this.ctx;

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      this.masterGain = ctx.createGain();
      this.masterGain.connect(ctx.destination);

      this.bgmBus = ctx.createGain();
      this.seBus = ctx.createGain();

      // 温かい空間感を作る簡易ステレオリバーブ
      this.reverbNode = ctx.createConvolver();
      this.reverbNode.buffer = this.createReverbImpulse(ctx, 2.1, 2.8);
      this.reverbWet = ctx.createGain();
      this.reverbWet.gain.value = 0.38;

      this.bgmBus.connect(this.masterGain);
      this.bgmBus.connect(this.reverbNode);
      this.reverbNode.connect(this.reverbWet);
      this.reverbWet.connect(this.masterGain);

      this.seBus.connect(this.masterGain);
      this.noiseBuffer = this.createNoiseBuffer(ctx, 2.0);

      this.applyGainSettings();
      return ctx;
    } catch {
      return null;
    }
  }

  private applyGainSettings(): void {
    if (!this.ctx || !this.masterGain || !this.bgmBus || !this.seBus) return;
    const now = this.ctx.currentTime;
    const master = this.settings.muted ? 0 : 1;
    this.masterGain.gain.setTargetAtTime(master, now, 0.04);
    this.bgmBus.gain.setTargetAtTime(this.settings.bgmVolume, now, 0.06);
    this.seBus.gain.setTargetAtTime(this.settings.seVolume, now, 0.03);
  }

  private createReverbImpulse(ctx: AudioContext, duration: number, decay: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        const white = Math.random() * 2 - 1;
        // 柔らかい高域減衰（暗い空間の残響）
        lp = lp * 0.72 + white * 0.28;
        data[i] = lp * env;
      }
    }
    return buffer;
  }

  private createNoiseBuffer(ctx: AudioContext, duration: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.14;
    }
    return buffer;
  }

  // ===== BGM シーケンサ＆シンセ =====

  private startTrack(track: Exclude<BgmTrack, 'none'>): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.bgmBus) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    this.fadeOutActiveTrack(1.0);

    const spec = BGM_THEMES[track];
    const trackGain = ctx.createGain();
    const now = ctx.currentTime;
    trackGain.gain.setValueAtTime(0.0001, now);
    trackGain.gain.exponentialRampToValueAtTime(1.0, now + 1.1);
    trackGain.connect(this.bgmBus);

    this.activeTrackGain = trackGain;
    this.currentTrack = track;
    this.bgmStep = 0;

    // 持続環境レイヤー（夜行バスの微かな走行音／ホラードローン）
    if (spec.cabinHum) {
      this.startCabinHum(ctx, trackGain);
    }
    if (spec.horrorDrone) {
      this.startHorrorDrone(ctx, trackGain);
    }

    // 即時に1ステップ目を鳴らしてループ開始（NgZone外で回して無駄な変更検知を防ぐ）
    this.playBgmStep(ctx, trackGain, spec);
    this.ngZone.runOutsideAngular(() => {
      this.bgmTimer = setInterval(() => {
        if (!this.ctx || !this.activeTrackGain || this.ctx.state !== 'running') return;
        this.playBgmStep(this.ctx, this.activeTrackGain, spec);
      }, spec.stepMs);
    });
  }

  private fadeOutActiveTrack(fadeSec: number): void {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    const oldGain = this.activeTrackGain;
    const oldAmbients = this.ambientNodes;
    this.activeTrackGain = null;
    this.ambientNodes = [];

    if (oldGain && this.ctx) {
      const now = this.ctx.currentTime;
      try {
        oldGain.gain.cancelScheduledValues(now);
        oldGain.gain.setValueAtTime(Math.max(0.0001, oldGain.gain.value), now);
        oldGain.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
      } catch {
        // ignore
      }
      this.ngZone.runOutsideAngular(() => {
        setTimeout(() => {
          oldAmbients.forEach((n) => {
            try {
              if ('stop' in n && typeof (n as OscillatorNode).stop === 'function') {
                (n as OscillatorNode).stop();
              }
              n.disconnect();
            } catch {
              // ignore
            }
          });
          try {
            oldGain.disconnect();
          } catch {
            // ignore
          }
        }, Math.ceil(fadeSec * 1000) + 120);
      });
    }
  }

  private stopCurrentBgmImmediate(): void {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    this.ambientNodes.forEach((n) => {
      try {
        if ('stop' in n && typeof (n as OscillatorNode).stop === 'function') {
          (n as OscillatorNode).stop();
        }
        n.disconnect();
      } catch {
        // ignore
      }
    });
    this.ambientNodes = [];
    if (this.activeTrackGain) {
      try {
        this.activeTrackGain.disconnect();
      } catch {
        // ignore
      }
      this.activeTrackGain = null;
    }
  }

  private startCabinHum(ctx: AudioContext, dest: GainNode): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 135;

    const gain = ctx.createGain();
    gain.gain.value = 0.085;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start();

    this.ambientNodes.push(src, filter, gain);
  }

  private startHorrorDrone(ctx: AudioContext, dest: GainNode): void {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.value = midiToFreq(26); // D1 (36.7 Hz)
    osc2.frequency.value = midiToFreq(27) * 0.995; // Eb1 との不協和なうなり

    filter.type = 'lowpass';
    filter.frequency.value = 190;
    filter.Q.value = 3.2;

    lfo.type = 'sine';
    lfo.frequency.value = 0.17;
    lfoGain.gain.value = 75;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    gain.gain.value = 0.085;

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc1.start();
    osc2.start();
    lfo.start();

    this.ambientNodes.push(osc1, osc2, lfo, lfoGain, filter, gain);
  }

  private playBgmStep(ctx: AudioContext, dest: GainNode, spec: BgmThemeSpec): void {
    const now = ctx.currentTime + 0.02;
    const step = this.bgmStep;
    const totalSteps = spec.melody.length;
    const stepInLoop = step % totalSteps;

    // 8ステップごとにコードパッドを鳴らす
    if (stepInLoop % 8 === 0) {
      const chordIdx = Math.floor(stepInLoop / 8) % spec.chords.length;
      const durSec = (spec.stepMs * 8) / 1000;
      this.playPadChord(ctx, dest, spec.chords[chordIdx], now, durSec, spec.padGain, spec.padCutoff);
    }

    // ベース音
    const bassNote = spec.bass[stepInLoop % spec.bass.length];
    if (bassNote !== null) {
      const bassDur = spec.clockTick ? (spec.stepMs * 1.6) / 1000 : (spec.stepMs * 6.5) / 1000;
      this.playWarmBass(ctx, dest, bassNote, now, bassDur, spec.padGain * 1.15);
    }

    // エレピ／ベル風メロディ
    const melNote = spec.melody[stepInLoop];
    if (melNote !== null) {
      const melDur = (spec.stepMs * 3.4) / 1000;
      this.playPianoNote(ctx, dest, melNote, now, melDur, spec.melodyGain, spec.melodyCutoff);
    }

    // 緊張ループ用の控えめな時計の刻み音
    if (spec.clockTick) {
      this.playSoftTick(ctx, dest, now, stepInLoop % 2 === 0 ? 0.028 : 0.015);
    }

    // 危機ホラー用の心拍パルス
    if (spec.heartbeat && stepInLoop % 4 === 0) {
      this.playHeartbeat(ctx, dest, now);
    }

    this.bgmStep++;
  }

  private playPadChord(
    ctx: AudioContext,
    dest: GainNode,
    notes: number[],
    start: number,
    duration: number,
    peakGain: number,
    cutoff: number
  ): void {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff * 0.7, start);
    filter.frequency.linearRampToValueAtTime(cutoff, start + duration * 0.45);
    filter.frequency.linearRampToValueAtTime(cutoff * 0.75, start + duration);

    const env = ctx.createGain();
    const perNoteGain = peakGain / Math.max(1, notes.length * 0.85);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(perNoteGain, start + Math.min(1.2, duration * 0.3));
    env.gain.setValueAtTime(perNoteGain * 0.9, start + duration * 0.72);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration + 0.9);

    filter.connect(env);
    env.connect(dest);

    notes.forEach((midi, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      const detune = idx % 2 === 0 ? -4 : 4;
      osc.frequency.setValueAtTime(midiToFreq(midi), start);
      osc.detune.setValueAtTime(detune, start);
      osc.connect(filter);
      osc.start(start);
      osc.stop(start + duration + 1.0);
    });
  }

  private playPianoNote(
    ctx: AudioContext,
    dest: GainNode,
    midi: number,
    start: number,
    duration: number,
    peakGain: number,
    cutoff: number
  ): void {
    const freq = midiToFreq(midi);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(420, cutoff * 0.38), start + duration);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(peakGain, start + 0.018);
    env.gain.exponentialRampToValueAtTime(peakGain * 0.32, start + duration * 0.35);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration + 0.4);

    // 基音 + 柔らかな2倍音でローズピアノ風
    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, start);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, start);
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.setValueAtTime(0.2, start);
    osc2Gain.gain.exponentialRampToValueAtTime(0.02, start + duration * 0.5);

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(env);
    env.connect(dest);

    osc1.start(start);
    osc2.start(start);
    osc1.stop(start + duration + 0.45);
    osc2.stop(start + duration + 0.45);
  }

  private playWarmBass(
    ctx: AudioContext,
    dest: GainNode,
    midi: number,
    start: number,
    duration: number,
    peakGain: number
  ): void {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(midiToFreq(midi), start);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(peakGain, start + 0.05);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(env);
    env.connect(dest);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  private playSoftTick(ctx: AudioContext, dest: GainNode, start: number, peak: number): void {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1650, start);
    osc.frequency.exponentialRampToValueAtTime(480, start + 0.025);

    const env = ctx.createGain();
    env.gain.setValueAtTime(peak, start);
    env.gain.exponentialRampToValueAtTime(0.0001, start + 0.03);

    osc.connect(env);
    env.connect(dest);
    osc.start(start);
    osc.stop(start + 0.035);
  }

  private playHeartbeat(ctx: AudioContext, dest: GainNode, start: number): void {
    [0, 0.24].forEach((offset, idx) => {
      const t = start + offset;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx === 0 ? 78 : 66, t);
      osc.frequency.exponentialRampToValueAtTime(34, t + 0.16);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(idx === 0 ? 0.16 : 0.11, t + 0.015);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);

      osc.connect(env);
      env.connect(dest);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  // ===== SE 各種 =====

  private seClick(ctx: AudioContext, now: number): void {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.035);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.09, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);

    osc.connect(env);
    env.connect(this.seBus!);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  private seDiceTick(ctx: AudioContext, now: number): void {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    const base = 780 + Math.random() * 260;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.028);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.11, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

    osc.connect(env);
    env.connect(this.seBus!);
    osc.start(now);
    osc.stop(now + 0.036);
  }

  private seDiceSuccess(ctx: AudioContext, now: number): void {
    const notes = [659.25, 880]; // E5 -> A5
    notes.forEach((freq, i) => {
      const t = now + i * 0.075;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.16, t + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);

      osc.connect(env);
      env.connect(this.seBus!);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  private seDiceFail(ctx: AudioContext, now: number): void {
    const notes = [293.66, 220]; // D4 -> A3
    notes.forEach((freq, i) => {
      const t = now + i * 0.095;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.16, t + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

      osc.connect(env);
      env.connect(this.seBus!);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  private seIcOk(ctx: AudioContext, now: number): void {
    // 交通系ICカード認証音「ピピッ」
    [0, 0.085].forEach((offset) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2093, t); // C7

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.14, t + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);

      osc.connect(env);
      env.connect(this.seBus!);
      osc.start(t);
      osc.stop(t + 0.08);
    });
  }

  private seIcError(ctx: AudioContext, now: number): void {
    // ICカードエラー音「ブブーッ」
    [0, 0.14].forEach((offset) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(190, t);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 650;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.14, t + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);

      osc.connect(filter);
      filter.connect(env);
      env.connect(this.seBus!);
      osc.start(t);
      osc.stop(t + 0.12);
    });
  }

  private seItemGet(ctx: AudioContext, now: number): void {
    // アイテム入手の澄んだ3音アルペジオ
    const notes = [587.33, 739.99, 1174.66]; // D5 - F#5 - D6
    notes.forEach((freq, i) => {
      const t = now + i * 0.07;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.14, t + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);

      osc.connect(env);
      env.connect(this.seBus!);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  }

  private sePhoneNotify(ctx: AudioContext, now: number): void {
    const notes = [783.99, 1046.5]; // G5 -> C6
    notes.forEach((freq, i) => {
      const t = now + i * 0.085;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.11, t + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);

      osc.connect(env);
      env.connect(this.seBus!);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  private seGlitch(ctx: AudioContext, now: number): void {
    // 短時間のデジタルノイズ＋ピッチ下降歪み
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1900, now);
      bp.frequency.exponentialRampToValueAtTime(320, now + 0.26);
      bp.Q.value = 1.8;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.26, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

      noise.connect(bp);
      bp.connect(env);
      env.connect(this.seBus!);
      noise.start(now);
      noise.stop(now + 0.3);
    }

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.25);

    const oscEnv = ctx.createGain();
    oscEnv.gain.setValueAtTime(0.12, now);
    oscEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);

    osc.connect(oscEnv);
    oscEnv.connect(this.seBus!);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  private seShock(ctx: AudioContext, now: number): void {
    // 低音インパクト＋不穏な余韻
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115, now);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.42);

    const subEnv = ctx.createGain();
    subEnv.gain.setValueAtTime(0.32, now);
    subEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.46);

    sub.connect(subEnv);
    subEnv.connect(this.seBus!);
    sub.start(now);
    sub.stop(now + 0.48);

    // 控えめな高域スティング
    const sting = ctx.createOscillator();
    sting.type = 'triangle';
    sting.frequency.setValueAtTime(311.13, now); // Eb4
    const stingEnv = ctx.createGain();
    stingEnv.gain.setValueAtTime(0.07, now);
    stingEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);

    sting.connect(stingEnv);
    stingEnv.connect(this.seBus!);
    sting.start(now);
    sting.stop(now + 0.58);
  }

  private seChime(ctx: AudioContext, now: number): void {
    // バス車内アナウンス風の柔らかな2音チャイム
    const notes = [659.25, 523.25]; // E5 -> C5
    notes.forEach((freq, i) => {
      const t = now + i * 0.24;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.11, t + 0.015);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);

      osc.connect(env);
      env.connect(this.seBus!);
      osc.start(t);
      osc.stop(t + 0.58);
    });
  }

  // ===== 設定永続化 =====

  private loadSettings(): AudioSettings {
    if (typeof window === 'undefined') return { ...DEFAULT_SETTINGS };
    try {
      const raw = localStorage.getItem(AUDIO_STORAGE_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw);
      return {
        muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_SETTINGS.muted,
        bgmVolume:
          typeof parsed.bgmVolume === 'number'
            ? Math.max(0, Math.min(1, parsed.bgmVolume))
            : DEFAULT_SETTINGS.bgmVolume,
        seVolume:
          typeof parsed.seVolume === 'number'
            ? Math.max(0, Math.min(1, parsed.seVolume))
            : DEFAULT_SETTINGS.seVolume,
      };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  private saveSettings(): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // ignore
    }
  }
}
