import type { Input } from '@starlight/party-sim';
import type { Playable } from './playable';

/** A wandering "player" for filming: holds a direction for a moment, heads back to the middle near the rim, shoves now and then. */
export function wanderInput(game: Playable): () => Input {
  let until = 0;
  let cur: Input = { mx: 0, mz: 0, shove: false, dash: false };
  return () => {
    const me = game.bodies.find((b) => b.mine);
    const r = me ? Math.hypot(me.x, me.z) : 0;
    const now = performance.now();
    if (me && r > 5.5) {
      cur = { mx: -me.x / r, mz: -me.z / r, shove: false, dash: false };
      until = now + 300;
    } else if (now >= until) {
      until = now + 200 + Math.random() * 400;
      const a = Math.random() * Math.PI * 2;
      cur = { mx: Math.sin(a), mz: Math.cos(a), shove: false, dash: false };
    }
    return { ...cur, shove: Math.random() < 0.04 };
  };
}

/**
 * Films the game canvas (cropped to 16:9, 640x360) for a few seconds once the round is on, then posts the clip to the dev
 * server, which saves it as the game's launcher preview. Dev tool: only the vite dev server accepts the upload.
 */
export class PreviewRecorder {
  private readonly out = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private rec: MediaRecorder | null = null;
  private startedAt = 0;
  private done = false;
  private readonly chunks: Blob[] = [];

  constructor(
    private readonly source: HTMLCanvasElement,
    private readonly gameId: string,
    private readonly seconds: number,
    private readonly say: (text: string) => void,
  ) {
    this.out.width = 640;
    this.out.height = 360;
    this.ctx = this.out.getContext('2d')!;
  }

  /** Call right after the scene has been drawn (the canvas content is only valid then). */
  frame(playing: boolean): void {
    if (this.done) return;
    if (!this.rec) {
      if (!playing) return;
      const stream = this.out.captureStream(30);
      this.rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 1_400_000 });
      this.rec.ondataavailable = (e) => e.data.size > 0 && this.chunks.push(e.data);
      this.rec.onstop = () => void this.upload();
      this.rec.start(500);
      this.startedAt = performance.now();
      this.say('Đang quay…');
    }
    const w = this.source.width;
    const h = Math.round((w * 9) / 16);
    this.ctx.drawImage(this.source, 0, Math.max(0, Math.round((this.source.height - h) / 2)), w, Math.min(h, this.source.height), 0, 0, 640, 360);
    // A round that is over early ends the clip: the podium does not belong in it.
    if (!playing || performance.now() - this.startedAt > this.seconds * 1000) {
      this.done = true;
      this.rec.stop();
    }
  }

  private async upload(): Promise<void> {
    const blob = new Blob(this.chunks, { type: 'video/webm' });
    const res = await fetch(`/__preview/${this.gameId}`, { method: 'POST', body: blob });
    this.say(res.ok ? `Đã lưu ${this.gameId}.webm (${Math.round(blob.size / 1024)} KB)` : `Lưu lỗi: ${res.status}`);
    document.title = res.ok ? 'recorded' : 'record failed';
  }
}
