/** A few small noises, made on the spot. Nothing plays unless the visitor did something. */

export class Sound {
  on = true;
  #context: AudioContext | undefined;
  #noise: AudioBuffer | undefined;

  /** Starting takes a moment. The first click is a better time for that than the first noise. */
  wake(): void {
    try {
      this.#context ??= new AudioContext();
      this.#noise ??= whiteNoise(this.#context);
    } catch {
      // This browser makes no sound. The visit goes on without.
    }
  }

  /** The bell on the counter. */
  ding(): void {
    // The parts of a small brass dome are not in tune with each other.
    for (const [pitch, loud, long] of [
      [2093, 0.16, 1.9],
      [4310, 0.07, 1.1],
      [6890, 0.03, 0.6],
    ] as const) {
      this.#tone(pitch, loud, long);
    }
    this.#hiss(3200, 0.05, 0.02);
  }

  /** A key goes into a lock. */
  insert(): void {
    for (let i = 0; i < 4; i++) this.#hiss(2600 + i * 350, 0.05, 0.018, i * 0.028);
  }

  /** It does not turn. */
  stuck(): void {
    for (let i = 0; i < 3; i++) this.#hiss(900 + i * 130, 0.09, 0.03, i * 0.07);
  }

  /** It turns. */
  turn(): void {
    this.#hiss(700, 0.2, 0.05);
    this.#tone(190, 0.12, 0.09, 0.02, 'triangle');
    this.#hiss(1500, 0.12, 0.03, 0.09);
  }

  /** An old hinge, and a door that hits its stop. */
  creak(): void {
    for (let i = 0; i < 6; i++) {
      this.#tone(270 + i * 24 + Math.random() * 30, 0.012, 0.07, i * 0.09, 'sawtooth');
    }
    this.#hiss(170, 0.3, 0.09, 0.76);
  }

  /** Brass falls on a mat. */
  fall(): void {
    for (const [i, after] of [0, 0.13, 0.2].entries()) {
      this.#tone(3100 - i * 420, 0.045 / (i + 1), 0.09, after);
      this.#hiss(420, 0.12 / (i + 1), 0.04, after);
    }
  }

  /** Coins, one after the other. */
  coins(count: number): void {
    for (let i = 0; i < count; i++) {
      this.#tone(2700 + Math.random() * 1700, 0.035, 0.16, i * 0.045 + Math.random() * 0.02);
    }
  }

  /** A neon sign starts. */
  buzz(): void {
    for (const after of [0, 0.12, 0.31]) this.#tone(120, 0.03, 0.05, after, 'sawtooth');
    this.#tone(120, 0.018, 0.7, 0.45, 'sawtooth');
  }

  #tone(pitch: number, loud: number, long: number, after = 0, type: OscillatorType = 'sine'): void {
    this.#play(loud, long, after, (context) => {
      const tone = context.createOscillator();
      tone.type = type;
      tone.frequency.value = pitch;
      return tone;
    });
  }

  #hiss(pitch: number, loud: number, long: number, after = 0): void {
    this.#play(
      loud,
      long,
      after,
      (context) => {
        const hiss = context.createBufferSource();
        hiss.buffer = this.#noise!;
        return hiss;
      },
      pitch,
    );
  }

  #play(
    loud: number,
    long: number,
    after: number,
    make: (context: AudioContext) => AudioScheduledSourceNode,
    band?: number,
  ): void {
    if (!this.on) return;
    this.wake();
    const context = this.#context;
    if (!context) return;
    // Browsers keep it quiet until the first click.
    if (context.state !== 'running') context.resume().catch(() => {});
    const start = context.currentTime + after;
    const source = make(context);
    const volume = context.createGain();
    volume.gain.setValueAtTime(loud, start);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + long);
    if (band) {
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = band;
      filter.Q.value = 1.4;
      source.connect(filter).connect(volume);
    } else {
      source.connect(volume);
    }
    volume.connect(context.destination);
    source.start(start);
    source.stop(start + long);
  }
}

function whiteNoise(context: AudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, context.sampleRate / 4, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  return buffer;
}
