// Records up to 30 seconds of audio with the MediaRecorder API and
// measures loudness while recording, so the app can draw a waveform.
// Every change is reported through onChange(recorder).

const TYPES = [
  "audio/webm;codecs=opus",
  "audio/mp4",
  "audio/webm",
  "audio/ogg",
];
const SAMPLE_EVERY_MS = 150;

export class Recorder {
  constructor(maxMs, onChange) {
    this.maxMs = maxMs;
    this.onChange = onChange;
    this.status = "idle"; // idle | recording | done | blocked | unsupported
    this.elapsed = 0;
    this.result = null; // { blob, url, durationMs, levels }
    this.parts = null;
  }

  notify() {
    this.onChange(this);
  }

  async start() {
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices) {
      this.status = "unsupported";
      this.notify();
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      this.status = "blocked";
      this.notify();
      return;
    }
    const mimeType = TYPES.find((type) => MediaRecorder.isTypeSupported(type));
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : {});
    const chunks = [];
    const levels = [];
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const context = new AudioCtx();
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    const startedAt = Date.now();

    recorder.addEventListener("dataavailable", (event) => {
      if (event.data.size) chunks.push(event.data);
    });
    recorder.addEventListener("stop", () => {
      // After "Redo" the status is already idle: throw this recording away.
      if (this.status !== "recording") return;
      const durationMs = Math.min(Date.now() - startedAt, this.maxMs);
      const blob = new Blob(chunks, {
        type: recorder.mimeType || mimeType || "audio/webm",
      });
      this.cleanup();
      this.result = {
        blob,
        url: URL.createObjectURL(blob),
        durationMs,
        levels,
      };
      this.status = "done";
      this.notify();
    });

    // Every 150 ms: measure loudness (root mean square) and update the timer.
    const timer = setInterval(() => {
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (let i = 0; i < samples.length; i += 1) {
        sum += ((samples[i] - 128) / 128) ** 2;
      }
      levels.push(Math.min(1, Math.sqrt(sum / samples.length) * 4));
      this.elapsed = Math.min(Date.now() - startedAt, this.maxMs);
      if (this.elapsed >= this.maxMs && recorder.state === "recording") {
        recorder.stop();
      }
      this.notify();
    }, SAMPLE_EVERY_MS);

    this.parts = { recorder, stream, context, timer };
    this.result = null;
    this.elapsed = 0;
    recorder.start();
    this.status = "recording";
    this.notify();
  }

  stop() {
    if (this.parts && this.parts.recorder.state === "recording") {
      this.parts.recorder.stop();
    }
  }

  redo() {
    this.stop();
    this.cleanup();
    this.result = null;
    this.elapsed = 0;
    this.status = "idle";
    this.notify();
  }

  // Turn off the microphone and the timer.
  cleanup() {
    if (!this.parts) return;
    clearInterval(this.parts.timer);
    this.parts.stream.getTracks().forEach((track) => track.stop());
    this.parts.context.close().catch(() => {});
    this.parts = null;
  }
}
