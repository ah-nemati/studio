/**
 * Built-in demo lyrics, procedural ambient WAV synthesizer, and studio backdrop generator
 * so users can immediately preview, scrub, drag boxes, and export a synced video out of the box.
 */

export const DEMO_ORIGINAL_SRT = `1
00:00:00,600 --> 00:00:04,800
Under midnight skies, we chase the fading light

2
00:00:05,200 --> 00:00:09,600
Every melody carries what words cannot say

3
00:00:12,000 --> 00:00:16,400
Do you hear the echo across the quiet sea?

4
00:00:17,000 --> 00:00:21,600
Hold this golden moment before the dawn arrives`;

export const DEMO_TRANSLATION_SRT = `1
00:00:00,600 --> 00:00:04,800
زیر آسمان نیمه‌شب، در پی نور رو به خاموشی می‌دویم

2
00:00:05,200 --> 00:00:09,600
هر ملودی، رازهایی را می‌گوید که در واژه‌ها نمی‌گنجد

3
00:00:12,000 --> 00:00:16,400
آیا پژواک صدا را آن‌سوی دریای آرام می‌شنوی؟

4
00:00:17,000 --> 00:00:21,600
این لحظه طلایی را پیش از طلوع سپیده نگه دار!`;

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

/**
 * Synthesizes a lush 24-second stereo ambient chill synth progression as a standard WAV Blob.
 * Produces rich frequency harmonics so the audio visualizer bars respond dynamically.
 */
export function createDemoAudioBlob(durationSeconds = 24): Blob {
  const sampleRate = 44100;
  const numChannels = 2;
  const numSamples = Math.floor(sampleRate * durationSeconds);
  const bytesPerSample = 2;
  const dataSize = numSamples * numChannels * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  // RIFF/WAVE header
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  // Warm ambient minor-9th chord progression (6s per chord: Am9 -> Fmaj7 -> Dm9 -> E7sus4)
  const chords = [
    [110.0, 220.0, 261.63, 329.63, 392.0, 493.88],
    [87.31, 174.61, 220.0, 261.63, 329.63, 440.0],
    [73.42, 146.83, 220.0, 261.63, 329.63, 349.23],
    [82.41, 164.81, 220.0, 246.94, 329.63, 392.0],
  ];

  const arpNotes = [
    [440.0, 523.25, 659.25, 493.88],
    [349.23, 440.0, 523.25, 659.25],
    [293.66, 349.23, 440.0, 523.25],
    [329.63, 392.0, 493.88, 659.25],
  ];

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const chordIdx = Math.min(chords.length - 1, Math.floor(t / 6));
    const chordLocalT = t - chordIdx * 6;
    const chord = chords[chordIdx];

    // Global fade-in & fade-out envelope
    const globalEnv =
      Math.min(1, t / 0.8) * Math.min(1, Math.max(0, (durationSeconds - t) / 1.5));

    // Gentle chord swell envelope
    const chordEnv = Math.min(1, chordLocalT / 0.35) * Math.min(1, (6 - chordLocalT) / 0.35 + 0.3);

    // Warm analog pad
    let padL = 0;
    let padR = 0;
    for (let n = 0; n < chord.length; n++) {
      const freq = chord[n];
      const detune = n % 2 === 0 ? 1.0025 : 0.9975;
      const weight = n === 0 ? 0.24 : 0.12;
      padL += Math.sin(2 * Math.PI * freq * t) * weight;
      padR += Math.sin(2 * Math.PI * freq * detune * t + 0.4) * weight;
    }

    // Soft rhythmic pulse (100 BPM = 0.6s per beat) for lively visualizer response
    const beatPos = t % 0.6;
    const kickEnv = Math.exp(-beatPos * 12);
    const kickFreq = 55 + 75 * Math.exp(-beatPos * 28);
    const kick = Math.sin(2 * Math.PI * kickFreq * beatPos) * kickEnv * 0.28;

    // Gentle plucked arpeggio (0.3s steps)
    const stepIndex = Math.floor(t / 0.3);
    const stepLocalT = t % 0.3;
    const arpFreq = arpNotes[chordIdx][stepIndex % 4];
    const arpEnv = Math.exp(-stepLocalT * 7.5) * 0.14;
    const arp =
      (Math.sin(2 * Math.PI * arpFreq * t) + 0.35 * Math.sin(4 * Math.PI * arpFreq * t)) * arpEnv;
    const pan = stepIndex % 2 === 0 ? 0.65 : 0.35;

    const sampleL = Math.tanh((padL * chordEnv + kick + arp * pan) * globalEnv * 0.85);
    const sampleR = Math.tanh((padR * chordEnv + kick + arp * (1 - pan)) * globalEnv * 0.85);

    view.setInt16(offset, Math.round(sampleL * 32767), true);
    view.setInt16(offset + 2, Math.round(sampleR * 32767), true);
    offset += 4;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Generates a high-resolution cinematic midnight gradient & starfield background image
 * as an HTMLImageElement so Ken Burns, blur, and dim controls can be previewed immediately.
 */
export function createDemoBackgroundDataUrl(): string {
  const W = 2560;
  const H = 1440;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Deep atmospheric indigo/slate twilight gradient
  const baseGrad = ctx.createLinearGradient(0, 0, W, H);
  baseGrad.addColorStop(0, '#090d1f');
  baseGrad.addColorStop(0.45, '#131836');
  baseGrad.addColorStop(0.78, '#1e1638');
  baseGrad.addColorStop(1, '#0c0f1d');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, W, H);

  // Soft glowing nebula orbs
  const orbs = [
    { x: W * 0.22, y: H * 0.28, r: W * 0.3, color: 'rgba(56, 189, 248, 0.22)' },
    { x: W * 0.76, y: H * 0.31, r: W * 0.33, color: 'rgba(168, 85, 247, 0.20)' },
    { x: W * 0.5, y: H * 0.76, r: W * 0.36, color: 'rgba(245, 158, 11, 0.14)' },
    { x: W * 0.53, y: H * 0.39, r: W * 0.22, color: 'rgba(99, 102, 241, 0.18)' },
  ];

  for (const orb of orbs) {
    const g = ctx.createRadialGradient(orb.x, orb.y, 0, orb.x, orb.y, orb.r);
    g.addColorStop(0, orb.color);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // Deterministic subtle starfield & bokeh dust
  let seed = 4219;
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 200; i++) {
    const x = nextRand() * W;
    const y = nextRand() * H;
    const radius = nextRand() * 2.6 + 0.6;
    const alpha = nextRand() * 0.55 + 0.15;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
    ctx.fill();
  }

  // Subtle horizon glow silhouette
  const horizonGrad = ctx.createLinearGradient(0, H * 0.66, 0, H);
  horizonGrad.addColorStop(0, 'rgba(9, 9, 11, 0)');
  horizonGrad.addColorStop(1, 'rgba(9, 9, 11, 0.65)');
  ctx.fillStyle = horizonGrad;
  ctx.fillRect(0, H * 0.66, W, H * 0.34);

  return canvas.toDataURL('image/png');
}
