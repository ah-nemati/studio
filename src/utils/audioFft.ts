/**
 * Lightweight 256-point Radix-2 FFT producing AnalyserNode-compatible
 * frequency bins (0..255 with -100dB..-30dB mapping and 0.8 temporal smoothing)
 * so the audio spectrum visualizer renders with frame-accurate sync during offline WebCodecs export.
 */

const FFT_SIZE = 256;
const HALF_SIZE = FFT_SIZE / 2;

const HANN_WINDOW = new Float32Array(FFT_SIZE);
for (let i = 0; i < FFT_SIZE; i++) {
  HANN_WINDOW[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
}

function radix2Fft(real: Float32Array, imag: Float32Array): void {
  const n = real.length;

  // Bit-reversal permutation
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;

    if (i < j) {
      const tr = real[i];
      real[i] = real[j];
      real[j] = tr;
      const ti = imag[i];
      imag[i] = imag[j];
      imag[j] = ti;
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const halfLen = len >> 1;
    const angle = (-2 * Math.PI) / len;
    const wStepR = Math.cos(angle);
    const wStepI = Math.sin(angle);

    for (let i = 0; i < n; i += len) {
      let wR = 1;
      let wI = 0;
      for (let j = 0; j < halfLen; j++) {
        const uIdx = i + j;
        const vIdx = uIdx + halfLen;
        const vr = real[vIdx] * wR - imag[vIdx] * wI;
        const vi = real[vIdx] * wI + imag[vIdx] * wR;

        real[vIdx] = real[uIdx] - vr;
        imag[vIdx] = imag[uIdx] - vi;
        real[uIdx] += vr;
        imag[uIdx] += vi;

        const nextWR = wR * wStepR - wI * wStepI;
        wI = wR * wStepI + wI * wStepR;
        wR = nextWR;
      }
    }
  }
}

export class OfflineSpectrumAnalyzer {
  private readonly mono: Float32Array;
  private readonly sampleRate: number;
  private readonly smoothed = new Float32Array(HALF_SIZE);
  private readonly output = new Uint8Array(HALF_SIZE);
  private readonly real = new Float32Array(FFT_SIZE);
  private readonly imag = new Float32Array(FFT_SIZE);

  constructor(buffer: AudioBuffer) {
    this.sampleRate = buffer.sampleRate;
    const length = buffer.length;
    this.mono = new Float32Array(length);

    if (buffer.numberOfChannels === 1) {
      this.mono.set(buffer.getChannelData(0));
    } else {
      const ch0 = buffer.getChannelData(0);
      const ch1 = buffer.getChannelData(1);
      for (let i = 0; i < length; i++) {
        this.mono[i] = (ch0[i] + ch1[i]) * 0.5;
      }
    }
  }

  /**
   * Computes AnalyserNode-equivalent Uint8Array frequency bins at `timeSec` inside the sliced AudioBuffer.
   */
  public getBinsAt(timeSec: number): Uint8Array {
    const startIdx = Math.max(0, Math.floor(timeSec * this.sampleRate) - HALF_SIZE);
    const maxLen = this.mono.length;

    for (let i = 0; i < FFT_SIZE; i++) {
      const sampleIdx = startIdx + i;
      const sample = sampleIdx < maxLen ? this.mono[sampleIdx] : 0;
      this.real[i] = sample * HANN_WINDOW[i];
      this.imag[i] = 0;
    }

    radix2Fft(this.real, this.imag);

    const minDb = -95;
    const maxDb = -25;
    const dbRange = maxDb - minDb;
    const smoothing = 0.78;

    for (let i = 0; i < HALF_SIZE; i++) {
      const mag = Math.hypot(this.real[i], this.imag[i]) / FFT_SIZE;
      const smoothedMag = smoothing * this.smoothed[i] + (1 - smoothing) * mag;
      this.smoothed[i] = smoothedMag;

      const db = smoothedMag > 1e-7 ? 20 * Math.log10(smoothedMag) : minDb;
      const norm = Math.max(0, Math.min(1, (db - minDb) / dbRange));
      this.output[i] = Math.round(norm * 255);
    }

    return this.output;
  }
}
