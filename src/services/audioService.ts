/** Procedural match audio (no recorded assets). */
let ctx: AudioContext | null = null;
let crowdGain: GainNode | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let source: AudioBufferSourceNode | null = null;

export function startAudio(enabled: boolean) {
  if (!enabled) return;
  try {
    ctx ||= new AudioContext();
    void ctx.resume();
    if (!noise) {
      noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
      const d = noise.getChannelData(0);
      let last = 0;
      for (let i = 0; i < d.length; i++) { last = (last + (Math.random() * 2 - 1) * 0.08) / 1.02; d[i] = last * 3; }
    }
    stopAudio();
    master = ctx.createGain();
    master.connect(ctx.destination);
    crowdGain = ctx.createGain();
    crowdGain.gain.value = 0.12;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 620;
    filter.Q.value = 0.5;
    source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    source.connect(filter).connect(crowdGain).connect(master);
    source.start();
  } catch { /* audio unavailable */ }
}

export function crowdLevel(x: number) {
  if (ctx && crowdGain) crowdGain.gain.setTargetAtTime(0.08 + x * 0.55, ctx.currentTime, 0.25);
}
export function setMuted(m: boolean) {
  if (ctx && master) master.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.05);
}

function tone(freq: number, dur: number, vol: number, type: OscillatorType, delay = 0, to?: number) {
  if (!ctx || !master) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + delay;
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur);
}
export const whistle = (times = 1) => { for (let i = 0; i < times; i++) { tone(2350, 0.28, 0.07, "square", i * 0.34); tone(2410, 0.28, 0.05, "square", i * 0.34); } };
export const thump = () => tone(170, 0.11, 0.35, "sine", 0, 55);
export const clank = () => tone(520, 0.4, 0.2, "triangle", 0, 480);

export function stopAudio() {
  try { source?.stop(); } catch { /* already stopped */ }
  source = null;
  master?.disconnect();
  master = null;
}
