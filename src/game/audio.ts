import type { LaneIndex, SongEntry } from './types';

/**
 * Sample-accurate dual-track audio engine + procedural Web Audio synth for demo songs.
 * Falls back cleanly to a monotonic clock if audio is unavailable or suspended.
 */
export class RhythmAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;

  // Decoded buffer playback (sample-accurate for imported songs)
  private instBuffer: AudioBuffer | null = null;
  private voicesBuffer: AudioBuffer | null = null;
  private instSource: AudioBufferSourceNode | null = null;
  private voicesSource: AudioBufferSourceNode | null = null;
  private voicesGain: GainNode | null = null;

  // Fallback HTMLAudioElement playback if decodeAudioData fails
  private fallbackInst: HTMLAudioElement | null = null;
  private fallbackVoices: HTMLAudioElement | null = null;
  private fallbackInstUrl: string | null = null;
  private fallbackVoicesUrl: string | null = null;
  private usingFallbackHtml = false;

  // Clock tracking (ms)
  private playing = false;
  private paused = false;
  private startCtxTimeSec = 0;
  private startPerfMs = 0;
  private pausedOffsetMs = 0;
  private activeSongDurationMs = 30000;
  private isDemoSong = false;
  private demoMode: 'chill' | 'hyper' = 'chill';
  private demoBpm = 124;
  private demoSchedulerTimer: number | null = null;
  private demoNextBeatIndex = 0;
  private demoNoteCursor = 0;
  private currentSong: SongEntry | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private playbackRate = 1.0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.85;
        this.masterGain.connect(this.ctx.destination);
      } catch {
        return null;
      }
    }
    return this.ctx;
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.85, this.ctx.currentTime, 0.015);
    }
    if (this.fallbackInst) this.fallbackInst.muted = muted;
    if (this.fallbackVoices) this.fallbackVoices.muted = muted;
  }

  public setPlaybackRate(rate: number): void {
    const safe = Math.max(0.5, Math.min(2.0, Number.isFinite(rate) ? rate : 1.0));
    if (Math.abs(safe - this.playbackRate) < 0.001) return;

    // Preserve exact song timestamp seamlessly when rate changes mid-song
    const currentSongMs = this.playing ? this.getTimeMs() : this.pausedOffsetMs;
    this.playbackRate = safe;
    this.pausedOffsetMs = currentSongMs;

    if (this.playing) {
      this.startPerfMs = performance.now();
      if (this.ctx) {
        this.startCtxTimeSec = this.ctx.currentTime;
      }
      if (this.instSource) {
        try {
          this.instSource.playbackRate.value = safe;
        } catch {
          // Ignore
        }
      }
      if (this.voicesSource) {
        try {
          this.voicesSource.playbackRate.value = safe;
        } catch {
          // Ignore
        }
      }
      if (this.fallbackInst) this.fallbackInst.playbackRate = safe;
      if (this.fallbackVoices) this.fallbackVoices.playbackRate = safe;
    }
  }

  public async loadSong(song: SongEntry): Promise<void> {
    this.stop();
    this.cleanupBlobs();
    this.currentSong = song;
    this.activeSongDurationMs = song.chart.durationMs;
    this.isDemoSong = song.isDemo;
    this.instBuffer = null;
    this.voicesBuffer = null;
    this.usingFallbackHtml = false;

    if (song.isDemo) {
      this.demoMode = song.demoPattern === 'hyper' ? 'hyper' : 'chill';
      this.demoBpm = song.bpm;
      return;
    }

    if (!song.instBlob) {
      return;
    }

    const ctx = this.ensureContext();
    if (ctx) {
      try {
        const instArr = await song.instBlob.arrayBuffer();
        this.instBuffer = await ctx.decodeAudioData(instArr.slice(0));
        if (this.instBuffer.duration * 1000 + 800 > this.activeSongDurationMs) {
          this.activeSongDurationMs = this.instBuffer.duration * 1000 + 800;
        }
        if (song.needsVoices && song.voicesBlob) {
          try {
            const vocArr = await song.voicesBlob.arrayBuffer();
            this.voicesBuffer = await ctx.decodeAudioData(vocArr.slice(0));
          } catch {
            this.voicesBuffer = null;
          }
        }
        return;
      } catch {
        // Fall through to HTMLAudioElement fallback
      }
    }

    // Fallback path using HTMLAudioElement
    this.usingFallbackHtml = true;
    this.fallbackInstUrl = URL.createObjectURL(song.instBlob);
    this.fallbackInst = new Audio(this.fallbackInstUrl);
    this.fallbackInst.preload = 'auto';
    this.fallbackInst.muted = this.muted;

    if (song.needsVoices && song.voicesBlob) {
      this.fallbackVoicesUrl = URL.createObjectURL(song.voicesBlob);
      this.fallbackVoices = new Audio(this.fallbackVoicesUrl);
      this.fallbackVoices.preload = 'auto';
      this.fallbackVoices.muted = this.muted;
    }
  }

  public start(offsetMs = 0): void {
    this.stopSourcesOnly();
    this.pausedOffsetMs = Math.max(0, offsetMs);
    this.playing = true;
    this.paused = false;

    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    this.startPerfMs = performance.now();
    if (ctx) {
      this.startCtxTimeSec = ctx.currentTime;
    }

    if (this.isDemoSong) {
      this.demoNextBeatIndex = 0;
      this.demoNoteCursor = 0;
      this.startDemoScheduler();
      return;
    }

    if (this.usingFallbackHtml && this.fallbackInst) {
      const targetSec = this.pausedOffsetMs / 1000;
      this.fallbackInst.playbackRate = this.playbackRate;
      try {
        this.fallbackInst.currentTime = targetSec;
      } catch {
        // Ignore seek error before load
      }
      this.fallbackInst.play().catch(() => {});
      if (this.fallbackVoices) {
        this.fallbackVoices.playbackRate = this.playbackRate;
        try {
          this.fallbackVoices.currentTime = targetSec;
        } catch {
          // Ignore
        }
        this.fallbackVoices.play().catch(() => {});
      }
      return;
    }

    if (ctx && this.masterGain && this.instBuffer) {
      const offsetSec = Math.max(0, this.pausedOffsetMs / 1000);
      const startAt = ctx.currentTime + 0.02;
      this.startCtxTimeSec = startAt;

      if (offsetSec < this.instBuffer.duration) {
        const instSrc = ctx.createBufferSource();
        instSrc.buffer = this.instBuffer;
        instSrc.playbackRate.value = this.playbackRate;
        instSrc.connect(this.masterGain);
        instSrc.start(startAt, offsetSec);
        this.instSource = instSrc;
      }

      if (this.voicesBuffer && offsetSec < this.voicesBuffer.duration) {
        const vGain = ctx.createGain();
        vGain.gain.value = 1;
        vGain.connect(this.masterGain);
        const vocSrc = ctx.createBufferSource();
        vocSrc.buffer = this.voicesBuffer;
        vocSrc.playbackRate.value = this.playbackRate;
        vocSrc.connect(vGain);
        vocSrc.start(startAt, offsetSec);
        this.voicesGain = vGain;
        this.voicesSource = vocSrc;
      }
    }
  }

  public pause(): void {
    if (!this.playing || this.paused) return;
    this.pausedOffsetMs = this.getTimeMs();
    this.paused = true;
    this.playing = false;
    this.stopSourcesOnly();
  }

  public resume(): void {
    if (!this.paused) return;
    this.start(this.pausedOffsetMs);
  }

  public stop(): void {
    this.playing = false;
    this.paused = false;
    this.pausedOffsetMs = 0;
    this.stopSourcesOnly();
  }

  public dispose(): void {
    this.stop();
    this.cleanupBlobs();
  }

  public getTimeMs(): number {
    if (!this.playing) return this.pausedOffsetMs;

    if (this.usingFallbackHtml && this.fallbackInst && !this.fallbackInst.paused) {
      const htmlMs = this.fallbackInst.currentTime * 1000;
      if (Number.isFinite(htmlMs) && htmlMs >= 0) {
        return htmlMs;
      }
    }

    if (this.ctx && this.ctx.state === 'running' && (this.instSource || this.isDemoSong)) {
      const elapsedSec = Math.max(0, this.ctx.currentTime - this.startCtxTimeSec);
      return this.pausedOffsetMs + elapsedSec * 1000 * this.playbackRate;
    }

    const elapsedMs = Math.max(0, performance.now() - this.startPerfMs);
    return this.pausedOffsetMs + elapsedMs * this.playbackRate;
  }

  public getDurationMs(): number {
    return this.activeSongDurationMs;
  }

  public setVoicesVolume(vol: number): void {
    const clamped = Math.max(0, Math.min(1, vol));
    if (this.voicesGain && this.ctx) {
      this.voicesGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.02);
    }
    if (this.fallbackVoices) {
      this.fallbackVoices.volume = clamped;
    }
  }

  public playUiTick(strong = false): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(strong ? 520 : 340, now);
    osc.frequency.exponentialRampToValueAtTime(strong ? 260 : 180, now + 0.045);
    gain.gain.setValueAtTime(strong ? 0.09 : 0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playHitSound(lane: LaneIndex): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const freqs = [293.66, 349.23, 440, 523.25];
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freqs[lane], now);
    osc.frequency.exponentialRampToValueAtTime(freqs[lane] * 0.85, now + 0.045);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playMissSound(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.09);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.105);
  }

  private stopSourcesOnly(): void {
    if (this.demoSchedulerTimer !== null) {
      window.clearInterval(this.demoSchedulerTimer);
      this.demoSchedulerTimer = null;
    }

    if (this.instSource) {
      try {
        this.instSource.stop();
        this.instSource.disconnect();
      } catch {
        // Already stopped
      }
      this.instSource = null;
    }
    if (this.voicesSource) {
      try {
        this.voicesSource.stop();
        this.voicesSource.disconnect();
      } catch {
        // Already stopped
      }
      this.voicesSource = null;
    }
    this.voicesGain = null;

    if (this.fallbackInst) {
      this.fallbackInst.pause();
    }
    if (this.fallbackVoices) {
      this.fallbackVoices.pause();
    }
  }

  private cleanupBlobs(): void {
    if (this.fallbackInst) {
      this.fallbackInst.pause();
      this.fallbackInst.src = '';
      this.fallbackInst = null;
    }
    if (this.fallbackVoices) {
      this.fallbackVoices.pause();
      this.fallbackVoices.src = '';
      this.fallbackVoices = null;
    }
    if (this.fallbackInstUrl) {
      URL.revokeObjectURL(this.fallbackInstUrl);
      this.fallbackInstUrl = null;
    }
    if (this.fallbackVoicesUrl) {
      URL.revokeObjectURL(this.fallbackVoicesUrl);
      this.fallbackVoicesUrl = null;
    }
  }

  private startDemoScheduler(): void {
    if (this.demoSchedulerTimer !== null) {
      window.clearInterval(this.demoSchedulerTimer);
    }

    const beatSec = 60 / this.demoBpm;
    const lookaheadSec = 0.16;
    const isHyper = this.demoMode === 'hyper';
    const bassFreqs = isHyper
      ? [73.42, 73.42, 87.31, 65.41, 73.42, 73.42, 98.0, 87.31]
      : [65.41, 65.41, 73.42, 82.41, 55.0, 55.0, 73.42, 65.41];
    const laneFreqs = isHyper
      ? [293.66, 349.23, 440.0, 523.25]
      : [261.63, 329.63, 392.0, 523.25];

    const startOffsetBeat = Math.max(0, Math.floor((this.pausedOffsetMs / 1000) / beatSec));
    this.demoNextBeatIndex = startOffsetBeat;

    const tick = () => {
      if (!this.playing || !this.isDemoSong) return;
      const ctx = this.ctx;
      const out = this.masterGain;
      if (!ctx || !out || ctx.state !== 'running') return;

      const songTimeSec = this.getTimeMs() / 1000;
      const maxTimeSec = this.activeSongDurationMs / 1000;
      const rate = Math.max(0.5, this.playbackRate);

      // Schedule beats & bass scaled to playbackRate
      while (this.demoNextBeatIndex * beatSec < songTimeSec + lookaheadSec * rate) {
        const beatIdx = this.demoNextBeatIndex;
        const beatSongSec = beatIdx * beatSec;
        if (beatSongSec >= maxTimeSec - 0.5) break;
        const deltaWallSec = (beatSongSec - songTimeSec) / rate;
        const when = ctx.currentTime + deltaWallSec;
        if (when >= ctx.currentTime - 0.02) {
          const safeWhen = Math.max(ctx.currentTime, when);
          this.scheduleKick(ctx, out, safeWhen, isHyper ? 0.24 : 0.22);
          if (beatIdx % 2 === 1) {
            this.scheduleSnare(ctx, out, safeWhen, isHyper ? 0.12 : 0.09);
          }
          this.scheduleHat(ctx, out, safeWhen + (beatSec * 0.5) / rate, 0.045);
          const bassFreq = bassFreqs[beatIdx % bassFreqs.length];
          this.scheduleBass(ctx, out, safeWhen, bassFreq, (beatSec * 0.72) / rate);
        }
        this.demoNextBeatIndex += 1;
      }

      // Schedule synth lead tones in O(1) amortized time using sliding cursor
      const notes = this.currentSong?.chart.notes;
      if (notes) {
        const windowEndMs = (songTimeSec + lookaheadSec * rate) * 1000;
        const windowStartMs = (songTimeSec - 0.04 * rate) * 1000;
        while (this.demoNoteCursor < notes.length) {
          const n = notes[this.demoNoteCursor];
          if (n.strumTime > windowEndMs) break;
          this.demoNoteCursor += 1;
          if (!n.isPlayer || n.strumTime < windowStartMs) continue;

          const deltaWallSec = (n.strumTime / 1000 - songTimeSec) / rate;
          const when = Math.max(ctx.currentTime, ctx.currentTime + deltaWallSec);
          const durSec = Math.max(0.08, Math.min(0.65, (n.sustainLength / 1000 || 0.12) / rate));
          this.scheduleLead(ctx, out, when, laneFreqs[n.lane], durSec, isHyper ? 0.095 : 0.085);
        }
      }
    };

    tick();
    this.demoSchedulerTimer = window.setInterval(tick, 28);
  }

  private scheduleKick(ctx: AudioContext, out: GainNode, when: number, volume: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, when);
    osc.frequency.exponentialRampToValueAtTime(42, when + 0.13);
    gain.gain.setValueAtTime(volume, when);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.18);
    osc.connect(gain);
    gain.connect(out);
    osc.start(when);
    osc.stop(when + 0.19);
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const bufferSize = Math.floor(ctx.sampleRate * 0.12);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private scheduleSnare(ctx: AudioContext, out: GainNode, when: number, volume: number): void {
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1400;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, when);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.085);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    noise.start(when);
    noise.stop(when + 0.09);
  }

  private scheduleHat(ctx: AudioContext, out: GainNode, when: number, volume: number): void {
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 6500;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, when);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.032);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    noise.start(when);
    noise.stop(when + 0.036);
  }

  private scheduleBass(
    ctx: AudioContext,
    out: GainNode,
    when: number,
    freq: number,
    dur: number,
  ): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, when);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(280, when);
    filter.frequency.exponentialRampToValueAtTime(120, when + dur);
    gain.gain.setValueAtTime(0.09, when);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(when);
    osc.stop(when + dur + 0.02);
  }

  private scheduleLead(
    ctx: AudioContext,
    out: GainNode,
    when: number,
    freq: number,
    dur: number,
    volume: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, when);
    gain.gain.setValueAtTime(0.001, when);
    gain.gain.linearRampToValueAtTime(volume, when + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(gain);
    gain.connect(out);
    osc.start(when);
    osc.stop(when + dur + 0.02);
  }
}
