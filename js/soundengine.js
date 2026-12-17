/* ============================================================================
   VUELA AUDIO ENGINE — Diseño Sonoro 100% Procedural (Web Audio API)
   ----------------------------------------------------------------------------
   Sin archivos MP3/WAV externos: toda la sintesis se genera en tiempo real.
   1) playGameStart()   : Arpegio calido Maj9 al arrancar partida
   2) playJump()        : Puff aereo + toque sutil no invasivo al subir nave
   3) playWigPop()      : Pop jugueton + campanita pentatonica al volar peluca
   4) playPoliceHit()   : Golpe grave disonante + buzz al chocar policia
   5) playPowerup(type) : Firma sonora unica para Escudo/Vida/Slowmo/Iman/Bomba
   6) Musica ambiente   : Pad analogico + bajo suave + arpegios chill en F Maj9
   ============================================================================ */

(function () {
    'use strict';

    // Escala F Mayor pentatonica / Maj9 para que todos los SFX armonicen con la musica
    const PENTA_HIGH = [698.46, 783.99, 880.0, 1046.5, 1174.66, 1396.91]; // F5 G5 A5 C6 D6 F6
    const MELODY_POOL = [349.23, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99]; // F4..G5

    // Progresion chill de 4 acordes: Fmaj9 -> Dm9 -> Bbmaj7 -> C6/9
    const CHORDS = [
        { bass: 87.31,  notes: [174.61, 220.0, 261.63, 329.63, 392.0] },  // Fmaj9
        { bass: 73.42,  notes: [146.83, 220.0, 261.63, 329.63, 349.23] }, // Dm9
        { bass: 116.54, notes: [174.61, 220.0, 233.08, 293.66, 349.23] }, // Bbmaj7
        { bass: 65.41,  notes: [164.81, 196.0, 220.0, 293.66, 329.63] }   // C6/9
    ];

    class VuelaAudioEngine {
        constructor() {
            this.ctx = null;
            this.masterGain = null;
            this.compressor = null;
            this.sfxGain = null;
            this.musicGain = null;
            this.musicFilter = null;
            this.delayNode = null;
            this.delayFeedback = null;
            this.delayWet = null;
            this.noiseBuffer = null;

            this.unlocked = false;
            this.musicTimer = null;
            this.stepIndex = 0;
            this.chordIndex = 0;
            this.wigStreak = 0;
            this.lastWigTime = 0;
            this.lastWigSoundMs = 0;
            this.slowmoFilterActive = false;

            this.bindUnlockListeners();
        }

        getConfig() {
            if (window.vuelaBgEngine && window.vuelaBgEngine.config && window.vuelaBgEngine.config.audio) {
                return window.vuelaBgEngine.config.audio;
            }
            return {
                enabled: true,
                masterVolume: 0.78,
                sfxVolume: 0.82,
                musicVolume: 0.42
            };
        }

        bindUnlockListeners() {
            const unlock = () => {
                this.ensureContext();
                if (this.ctx && this.ctx.state === 'suspended') {
                    this.ctx.resume().then(() => {
                        this.unlocked = true;
                        this.startAmbientMusic();
                    }).catch(() => {});
                } else if (this.ctx) {
                    this.unlocked = true;
                    this.startAmbientMusic();
                }
            };
            ['pointerdown', 'keydown', 'touchstart'].forEach(ev => {
                window.addEventListener(ev, unlock, { passive: true, capture: true });
            });
        }

        ensureContext() {
            if (this.ctx) return this.ctx;
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return null;

            const ctx = new AC();
            this.ctx = ctx;

            // Compresor suave master para evitar saturacion con bomba + pelucas + musica
            this.compressor = ctx.createDynamicsCompressor();
            this.compressor.threshold.value = -14;
            this.compressor.knee.value = 18;
            this.compressor.ratio.value = 4;
            this.compressor.attack.value = 0.008;
            this.compressor.release.value = 0.2;

            this.masterGain = ctx.createGain();
            this.sfxGain = ctx.createGain();
            this.musicGain = ctx.createGain();

            // Filtro calido para la musica ambiente (baja frecuencia en Slowmode!)
            this.musicFilter = ctx.createBiquadFilter();
            this.musicFilter.type = 'lowpass';
            this.musicFilter.frequency.value = 1150;
            this.musicFilter.Q.value = 0.7;

            // Eco/delay estilo cinta muy suave para darle espacio a los pads y campanitas
            this.delayNode = ctx.createDelay(1.0);
            this.delayNode.delayTime.value = 0.39;
            this.delayFeedback = ctx.createGain();
            this.delayFeedback.gain.value = 0.28;
            this.delayWet = ctx.createGain();
            this.delayWet.gain.value = 0.26;
            const delayFilter = ctx.createBiquadFilter();
            delayFilter.type = 'lowpass';
            delayFilter.frequency.value = 1600;

            this.delayNode.connect(delayFilter);
            delayFilter.connect(this.delayFeedback);
            this.delayFeedback.connect(this.delayNode);
            delayFilter.connect(this.delayWet);
            this.delayWet.connect(this.masterGain);

            this.sfxGain.connect(this.masterGain);
            this.musicFilter.connect(this.musicGain);
            this.musicGain.connect(this.masterGain);
            this.musicGain.connect(this.delayNode);

            this.masterGain.connect(this.compressor);
            this.compressor.connect(ctx.destination);

            // Buffer de ruido blanco reutilizable (2s)
            const len = ctx.sampleRate * 2;
            const buf = ctx.createBuffer(1, len, ctx.sampleRate);
            const data = buf.getChannelData(0);
            for (let i = 0; i < len; i++) {
                data[i] = Math.random() * 2 - 1;
            }
            this.noiseBuffer = buf;

            this.applyVolumes();
            return ctx;
        }

        applyVolumes() {
            if (!this.ctx) return;
            const cfg = this.getConfig();
            const now = this.ctx.currentTime;
            const master = cfg.enabled === false ? 0 : Math.max(0, Math.min(1, cfg.masterVolume ?? 0.78));
            const sfx = Math.max(0, Math.min(1, cfg.sfxVolume ?? 0.82));
            const music = Math.max(0, Math.min(1, cfg.musicVolume ?? 0.42));

            this.masterGain.gain.setTargetAtTime(master, now, 0.04);
            this.sfxGain.gain.setTargetAtTime(sfx, now, 0.04);
            this.musicGain.gain.setTargetAtTime(music, now, 0.08);
        }

        // Modula el filtro de la musica en Slowmode o Pausa para ambiente mas hipnotico
        setAmbientMood(isSlowmode, isPaused) {
            if (!this.ctx || !this.musicFilter) return;
            this.applyVolumes();
            const now = this.ctx.currentTime;
            let targetFreq = 1200;
            if (isSlowmode) targetFreq = 420;
            else if (isPaused) targetFreq = 620;
            this.musicFilter.frequency.setTargetAtTime(targetFreq, now, 0.25);
        }

        canPlaySfx() {
            const cfg = this.getConfig();
            if (cfg.enabled === false) return false;
            const ctx = this.ensureContext();
            if (!ctx) return false;
            if (ctx.state === 'suspended') {
                ctx.resume().catch(() => {});
            }
            this.applyVolumes();
            return true;
        }

        // ====================================================================
        // 1) ARRANCAR EL JUEGO — Arpegio calido Maj9 ascendente con brillo
        // ====================================================================
        playGameStart() {
            if (!this.canPlaySfx()) return;
            const ctx = this.ctx;
            const now = ctx.currentTime;
            const notes = [349.23, 440.0, 523.25, 659.25, 783.99]; // F4 A4 C5 E5 G5

            notes.forEach((freq, idx) => {
                const t = now + idx * 0.055;
                const osc = ctx.createOscillator();
                const osc2 = ctx.createOscillator();
                const gain = ctx.createGain();
                const filt = ctx.createBiquadFilter();

                osc.type = 'triangle';
                osc.frequency.setValueAtTime(freq, t);
                osc2.type = 'sine';
                osc2.frequency.setValueAtTime(freq * 2, t);

                filt.type = 'lowpass';
                filt.frequency.setValueAtTime(2400, t);
                filt.frequency.exponentialRampToValueAtTime(900, t + 0.45);

                const g2 = ctx.createGain();
                g2.gain.value = 0.22;

                gain.gain.setValueAtTime(0.0001, t);
                gain.gain.linearRampToValueAtTime(0.16, t + 0.015);
                gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.48);

                osc.connect(filt);
                osc2.connect(g2);
                g2.connect(filt);
                filt.connect(gain);
                gain.connect(this.sfxGain);
                gain.connect(this.delayNode);

                osc.start(t);
                osc2.start(t);
                osc.stop(t + 0.52);
                osc2.stop(t + 0.52);
            });
        }

        // ====================================================================
        // 2) SUBIR LA NAVE — Muy sutil, aereo, tactil y cero invasivo
        // ====================================================================
        playJump() {
            if (!this.canPlaySfx()) return;
            const ctx = this.ctx;
            const now = ctx.currentTime;
            const pitchJitter = 0.95 + Math.random() * 0.1;

            // Pulso tonal suave tipo burbuja/impulso tibio
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(235 * pitchJitter, now);
            osc.frequency.exponentialRampToValueAtTime(340 * pitchJitter, now + 0.068);

            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.linearRampToValueAtTime(0.085, now + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.085);

            osc.connect(gain);
            gain.connect(this.sfxGain);
            osc.start(now);
            osc.stop(now + 0.09);

            // Micro-puff de aire suave (bandpass noise)
            if (this.noiseBuffer) {
                const src = ctx.createBufferSource();
                src.buffer = this.noiseBuffer;
                const filt = ctx.createBiquadFilter();
                filt.type = 'bandpass';
                filt.frequency.setValueAtTime(1350 * pitchJitter, now);
                filt.Q.value = 2.2;

                const ng = ctx.createGain();
                ng.gain.setValueAtTime(0.0001, now);
                ng.gain.linearRampToValueAtTime(0.028, now + 0.008);
                ng.gain.exponentialRampToValueAtTime(0.0006, now + 0.055);

                src.connect(filt);
                filt.connect(ng);
                ng.connect(this.sfxGain);
                src.start(now, Math.random() * 1.2, 0.06);
            }
        }

        // ====================================================================
        // 3) VOLAR PELUCA — Pop comico suave + campanita pentatonica melodica
        // ====================================================================
        playWigPop() {
            if (!this.canPlaySfx()) return;
            const perfNow = performance.now();
            // Evita apilamiento exacto si la Bomba vuela 10 pelucas en el mismo frame
            if (perfNow - this.lastWigSoundMs < 38) return;
            this.lastWigSoundMs = perfNow;

            const ctx = this.ctx;
            const now = ctx.currentTime;

            if (perfNow - this.lastWigTime < 1400) {
                this.wigStreak = Math.min(this.wigStreak + 1, PENTA_HIGH.length - 1);
            } else {
                this.wigStreak = 0;
            }
            this.lastWigTime = perfNow;

            // 1) "Plop" ascendente comico cuando despega la peluca
            const popOsc = ctx.createOscillator();
            const popGain = ctx.createGain();
            popOsc.type = 'sine';
            popOsc.frequency.setValueAtTime(320, now);
            popOsc.frequency.exponentialRampToValueAtTime(860, now + 0.085);

            popGain.gain.setValueAtTime(0.0001, now);
            popGain.gain.linearRampToValueAtTime(0.14, now + 0.01);
            popGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.11);

            popOsc.connect(popGain);
            popGain.connect(this.sfxGain);
            popOsc.start(now);
            popOsc.stop(now + 0.12);

            // 2) Nota brillante pentatonica (sube en escalera si haces racha)
            const chimeFreq = PENTA_HIGH[this.wigStreak];
            const bell = ctx.createOscillator();
            const bellGain = ctx.createGain();
            bell.type = 'triangle';
            bell.frequency.setValueAtTime(chimeFreq, now + 0.025);

            bellGain.gain.setValueAtTime(0.0001, now + 0.025);
            bellGain.gain.linearRampToValueAtTime(0.11, now + 0.038);
            bellGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.32);

            bell.connect(bellGain);
            bellGain.connect(this.sfxGain);
            bellGain.connect(this.delayNode);
            bell.start(now + 0.025);
            bell.stop(now + 0.34);
        }

        // ====================================================================
        // 4) PEGARLE A UN POLICIA — Sonido malo (golpe grave + buzz disonante)
        // ====================================================================
        playPoliceHit() {
            if (!this.canPlaySfx()) return;
            const ctx = this.ctx;
            const now = ctx.currentTime;

            // Sub golpe grave hacia abajo
            const sub = ctx.createOscillator();
            const subG = ctx.createGain();
            sub.type = 'triangle';
            sub.frequency.setValueAtTime(165, now);
            sub.frequency.exponentialRampToValueAtTime(42, now + 0.24);
            subG.gain.setValueAtTime(0.0001, now);
            subG.gain.linearRampToValueAtTime(0.28, now + 0.01);
            subG.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
            sub.connect(subG);
            subG.connect(this.sfxGain);
            sub.start(now);
            sub.stop(now + 0.30);

            // Buzz disonante de error/choque (dos dientes de sierra en 2da menor)
            const filt = ctx.createBiquadFilter();
            filt.type = 'lowpass';
            filt.frequency.setValueAtTime(980, now);
            filt.frequency.exponentialRampToValueAtTime(140, now + 0.26);
            filt.Q.value = 3.2;

            const buzzG = ctx.createGain();
            buzzG.gain.setValueAtTime(0.0001, now);
            buzzG.gain.linearRampToValueAtTime(0.16, now + 0.012);
            buzzG.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

            [116.54, 123.47].forEach(f => {
                const o = ctx.createOscillator();
                o.type = 'sawtooth';
                o.frequency.setValueAtTime(f, now);
                o.frequency.linearRampToValueAtTime(f * 0.72, now + 0.26);
                o.connect(filt);
                o.start(now);
                o.stop(now + 0.29);
            });
            filt.connect(buzzG);
            buzzG.connect(this.sfxGain);

            // Crunch breve de ruido filtrado
            if (this.noiseBuffer) {
                const nSrc = ctx.createBufferSource();
                nSrc.buffer = this.noiseBuffer;
                const nFilt = ctx.createBiquadFilter();
                nFilt.type = 'bandpass';
                nFilt.frequency.value = 520;
                nFilt.Q.value = 1.1;
                const nG = ctx.createGain();
                nG.gain.setValueAtTime(0.18, now);
                nG.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
                nSrc.connect(nFilt);
                nFilt.connect(nG);
                nG.connect(this.sfxGain);
                nSrc.start(now, Math.random(), 0.12);
            }
        }

        // Rebote cristalino cuando el ESCUDO frena a un policia
        playShieldBlock() {
            if (!this.canPlaySfx()) return;
            const ctx = this.ctx;
            const now = ctx.currentTime;
            [523.25, 783.99, 1046.5].forEach((f, i) => {
                const o = ctx.createOscillator();
                const g = ctx.createGain();
                o.type = 'sine';
                o.frequency.setValueAtTime(f, now + i * 0.02);
                o.frequency.exponentialRampToValueAtTime(f * 1.18, now + 0.2);
                g.gain.setValueAtTime(0.0001, now + i * 0.02);
                g.gain.linearRampToValueAtTime(0.11, now + i * 0.02 + 0.01);
                g.gain.exponentialRampToValueAtTime(0.0008, now + 0.28);
                o.connect(g);
                g.connect(this.sfxGain);
                g.connect(this.delayNode);
                o.start(now + i * 0.02);
                o.stop(now + 0.30);
            });
        }

        // Cadencia descendente suave en Game Over
        playGameOver() {
            if (!this.canPlaySfx()) return;
            const ctx = this.ctx;
            const now = ctx.currentTime;
            [392.0, 349.23, 293.66, 220.0].forEach((f, idx) => {
                const t = now + idx * 0.13;
                const o = ctx.createOscillator();
                const g = ctx.createGain();
                o.type = 'triangle';
                o.frequency.setValueAtTime(f, t);
                o.frequency.exponentialRampToValueAtTime(f * 0.94, t + 0.35);
                g.gain.setValueAtTime(0.0001, t);
                g.gain.linearRampToValueAtTime(0.14, t + 0.02);
                g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
                o.connect(g);
                g.connect(this.sfxGain);
                o.start(t);
                o.stop(t + 0.45);
            });
        }

        // ====================================================================
        // 5) AGARRAR UN POWER-UP — Firma musical propia segun la mejora
        // ====================================================================
        playPowerup(type) {
            if (!this.canPlaySfx()) return;
            const ctx = this.ctx;
            const now = ctx.currentTime;

            if (type === 'bomba') {
                // Explosion profunda + onda expansiva + destello de festejo
                const boom = ctx.createOscillator();
                const boomG = ctx.createGain();
                boom.type = 'sine';
                boom.frequency.setValueAtTime(115, now);
                boom.frequency.exponentialRampToValueAtTime(26, now + 0.55);
                boomG.gain.setValueAtTime(0.0001, now);
                boomG.gain.linearRampToValueAtTime(0.36, now + 0.012);
                boomG.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
                boom.connect(boomG);
                boomG.connect(this.sfxGain);
                boom.start(now);
                boom.stop(now + 0.68);

                if (this.noiseBuffer) {
                    const n = ctx.createBufferSource();
                    n.buffer = this.noiseBuffer;
                    const f = ctx.createBiquadFilter();
                    f.type = 'lowpass';
                    f.frequency.setValueAtTime(1800, now);
                    f.frequency.exponentialRampToValueAtTime(140, now + 0.62);
                    const ng = ctx.createGain();
                    ng.gain.setValueAtTime(0.28, now);
                    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
                    n.connect(f);
                    f.connect(ng);
                    ng.connect(this.sfxGain);
                    n.start(now, Math.random() * 0.5, 0.7);
                }

                // Brillo celebratorio post-explosion
                [523.25, 698.46, 880.0, 1046.5].forEach((fr, i) => {
                    const t = now + 0.08 + i * 0.04;
                    const o = ctx.createOscillator();
                    const g = ctx.createGain();
                    o.type = 'triangle';
                    o.frequency.setValueAtTime(fr, t);
                    g.gain.setValueAtTime(0.0001, t);
                    g.gain.linearRampToValueAtTime(0.11, t + 0.015);
                    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.42);
                    o.connect(g);
                    g.connect(this.sfxGain);
                    g.connect(this.delayNode);
                    o.start(t);
                    o.stop(t + 0.45);
                });
                return;
            }

            if (type === 'slowmode') {
                // Efecto tape-slowdown psicodelico relajado hacia abajo
                const notes = [659.25, 587.33, 440.0];
                notes.forEach((fr, i) => {
                    const t = now + i * 0.075;
                    const o = ctx.createOscillator();
                    const f = ctx.createBiquadFilter();
                    const g = ctx.createGain();
                    o.type = 'triangle';
                    o.frequency.setValueAtTime(fr, t);
                    o.frequency.exponentialRampToValueAtTime(fr * 0.72, t + 0.45);
                    f.type = 'lowpass';
                    f.frequency.setValueAtTime(1800, t);
                    f.frequency.exponentialRampToValueAtTime(380, t + 0.45);
                    g.gain.setValueAtTime(0.0001, t);
                    g.gain.linearRampToValueAtTime(0.14, t + 0.025);
                    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.52);
                    o.connect(f);
                    f.connect(g);
                    g.connect(this.sfxGain);
                    g.connect(this.delayNode);
                    o.start(t);
                    o.stop(t + 0.55);
                });
                return;
            }

            if (type === 'vida') {
                // Chime calido ascendente +1 VIDA + soplo de fuego suave
                [523.25, 659.25, 783.99, 1046.5].forEach((fr, i) => {
                    const t = now + i * 0.06;
                    const o = ctx.createOscillator();
                    const g = ctx.createGain();
                    o.type = 'triangle';
                    o.frequency.setValueAtTime(fr, t);
                    g.gain.setValueAtTime(0.0001, t);
                    g.gain.linearRampToValueAtTime(0.15, t + 0.012);
                    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.36);
                    o.connect(g);
                    g.connect(this.sfxGain);
                    g.connect(this.delayNode);
                    o.start(t);
                    o.stop(t + 0.38);
                });
                if (this.noiseBuffer) {
                    const n = ctx.createBufferSource();
                    n.buffer = this.noiseBuffer;
                    const f = ctx.createBiquadFilter();
                    f.type = 'bandpass';
                    f.frequency.setValueAtTime(420, now);
                    f.frequency.exponentialRampToValueAtTime(1600, now + 0.25);
                    f.Q.value = 1.6;
                    const ng = ctx.createGain();
                    ng.gain.setValueAtTime(0.0001, now);
                    ng.gain.linearRampToValueAtTime(0.12, now + 0.04);
                    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
                    n.connect(f);
                    f.connect(ng);
                    ng.connect(this.sfxGain);
                    n.start(now, Math.random(), 0.38);
                }
                return;
            }

            if (type === 'escudo') {
                // Acorde cristalino energetico de campo hexagonal
                [440.0, 523.25, 659.25, 987.77].forEach((fr, i) => {
                    const t = now + i * 0.045;
                    const o = ctx.createOscillator();
                    const g = ctx.createGain();
                    o.type = 'sine';
                    o.frequency.setValueAtTime(fr, t);
                    o.frequency.exponentialRampToValueAtTime(fr * 1.03, t + 0.4);
                    g.gain.setValueAtTime(0.0001, t);
                    g.gain.linearRampToValueAtTime(0.13, t + 0.02);
                    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.48);
                    o.connect(g);
                    g.connect(this.sfxGain);
                    g.connect(this.delayNode);
                    o.start(t);
                    o.stop(t + 0.50);
                });
                return;
            }

            // IMAN (y default): zip magnetico vibrante ascendente
            [392.0, 523.25, 783.99, 1174.66].forEach((fr, i) => {
                const t = now + i * 0.045;
                const o = ctx.createOscillator();
                const g = ctx.createGain();
                o.type = 'sine';
                o.frequency.setValueAtTime(fr * 0.92, t);
                o.frequency.exponentialRampToValueAtTime(fr, t + 0.14);
                g.gain.setValueAtTime(0.0001, t);
                g.gain.linearRampToValueAtTime(0.13, t + 0.012);
                g.gain.exponentialRampToValueAtTime(0.0008, t + 0.34);
                o.connect(g);
                g.connect(this.sfxGain);
                g.connect(this.delayNode);
                o.start(t);
                o.stop(t + 0.36);
            });
        }

        // ====================================================================
        // 6) MUSIQUITA DE AMBIENTE CHILL Y NO INVASIVA (Generativa 74 BPM)
        // ====================================================================
        startAmbientMusic() {
            if (this.musicTimer) return;
            if (!this.ctx) return;

            const stepMs = 405; // ~74 BPM corchea relajada
            this.playAmbientStep();
            this.musicTimer = setInterval(() => this.playAmbientStep(), stepMs);
        }

        playAmbientStep() {
            if (!this.ctx || this.ctx.state !== 'running') return;
            const cfg = this.getConfig();
            if (cfg.enabled === false || (cfg.musicVolume ?? 0.42) <= 0.001) return;

            const ctx = this.ctx;
            const now = ctx.currentTime;
            const stepInBar = this.stepIndex % 16; // 16 corcheas = 2 compases por acorde

            // Cada 16 pasos cambia el acorde chill del pad + bajo tibio
            if (stepInBar === 0) {
                const chord = CHORDS[this.chordIndex % CHORDS.length];
                this.chordIndex++;

                // Pad analogico calido (5 voces suaves)
                chord.notes.forEach((freq, idx) => {
                    const o = ctx.createOscillator();
                    const g = ctx.createGain();
                    o.type = idx % 2 === 0 ? 'triangle' : 'sine';
                    // Leve desafinacion organica estilo sinte analogico lo-fi
                    o.frequency.setValueAtTime(freq * (1 + (idx - 2) * 0.0014), now);

                    const peak = 0.042;
                    g.gain.setValueAtTime(0.0001, now);
                    g.gain.linearRampToValueAtTime(peak, now + 0.9);
                    g.gain.setValueAtTime(peak * 0.85, now + 4.4);
                    g.gain.exponentialRampToValueAtTime(0.0006, now + 6.6);

                    o.connect(g);
                    g.connect(this.musicFilter);
                    o.start(now);
                    o.stop(now + 6.7);
                });

                // Bajo sub redondo y tibio en el tiempo 1
                const bass = ctx.createOscillator();
                const bg = ctx.createGain();
                bass.type = 'sine';
                bass.frequency.setValueAtTime(chord.bass, now);
                bg.gain.setValueAtTime(0.0001, now);
                bg.gain.linearRampToValueAtTime(0.11, now + 0.14);
                bg.gain.exponentialRampToValueAtTime(0.0008, now + 4.8);
                bass.connect(bg);
                bg.connect(this.musicFilter);
                bass.start(now);
                bass.stop(now + 4.9);
            }

            // Pulso sutil de teclado Rhodes / campanita chill generativa (espaciada y no invasiva)
            if (stepInBar === 3 || stepInBar === 6 || stepInBar === 10 || stepInBar === 13) {
                if (Math.random() < 0.62) {
                    const freq = MELODY_POOL[Math.floor(Math.random() * MELODY_POOL.length)];
                    const o = ctx.createOscillator();
                    const g = ctx.createGain();
                    o.type = 'sine';
                    o.frequency.setValueAtTime(freq, now);

                    const vel = 0.032 + Math.random() * 0.028;
                    g.gain.setValueAtTime(0.0001, now);
                    g.gain.linearRampToValueAtTime(vel, now + 0.025);
                    g.gain.exponentialRampToValueAtTime(0.0007, now + 1.45);

                    o.connect(g);
                    g.connect(this.musicFilter);
                    o.start(now);
                    o.stop(now + 1.5);
                }
            }

            this.stepIndex++;
        }
    }

    window.vuelaAudio = new VuelaAudioEngine();
})();
