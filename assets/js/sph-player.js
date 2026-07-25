/**
 * SPH Dam Break — pre-computed cache player
 * Additive Gaussian splatting + fire colormap + Reinhard tonemapping + HiDPI
 */

// 5×5 Gaussian kernel weights (unnormalised, centre = 16)
const GAUSS = [
  [1,  2,  3,  2,  1],
  [2,  5,  8,  5,  2],
  [3,  8, 16,  8,  3],
  [2,  5,  8,  5,  2],
  [1,  2,  3,  2,  1],
];

class SPHPlayer {
  constructor(container, baseUrl) {
    this.baseUrl    = baseUrl;
    this.sim        = null;
    this.frameIdx   = 0;
    this.playing    = false;
    this.rafId      = null;
    this.lastTs     = null;
    this.msPerFrame = 1000 / 24;
    this._accum     = null;   // pre-allocated Float32 accumulation buffer
    this._imgData   = null;   // pre-allocated ImageData
    this._simTime   = 0;      // ms elapsed within current physics frame (for sub-frame interp)

    this._build(container);
    this._resize();
    this._load(0.10);
  }

  // -------------------------------------------------------------------------
  // UI
  // -------------------------------------------------------------------------
  _build(el) {
    el.innerHTML = `
      <div class="sph-player">
        <div class="sph-top-row">
          <div class="sph-dx-wrap">
            <div class="sph-dx-meta">
              <span>Coarse ← Resolution → Fine</span>
              <strong id="sph-dx-display">dx = 0.10 · ~5 000 particles</strong>
            </div>
            <input type="range" id="sph-dx-sel" min="0" max="2" step="1" value="2">
          </div>
          <button class="sph-btn" id="sph-play-btn" disabled>Play</button>
          <span class="sph-status" id="sph-status">Loading…</span>
        </div>
        <div class="sph-canvas-wrap">
          <canvas id="sph-canvas"></canvas>
        </div>
        <div class="sph-scrub-row">
          <span class="sph-time" id="sph-time">0.0 s</span>
          <input type="range" id="sph-scrub" min="0" value="0" step="1" disabled>
          <span class="sph-time" id="sph-dur">6.0 s</span>
        </div>
      </div>`;

    this.canvas    = el.querySelector('#sph-canvas');
    this.ctx       = this.canvas.getContext('2d');
    this.dxSel     = el.querySelector('#sph-dx-sel');
    this.dxDisplay = el.querySelector('#sph-dx-display');
    this.playBtn   = el.querySelector('#sph-play-btn');
    this.statusEl  = el.querySelector('#sph-status');
    this.scrub     = el.querySelector('#sph-scrub');
    this.timeEl    = el.querySelector('#sph-time');
    this.durEl     = el.querySelector('#sph-dur');

    this._dxSteps = [
      { dx: 0.20, label: 'dx = 0.20 · ~1 250 particles' },
      { dx: 0.15, label: 'dx = 0.15 · ~2 200 particles' },
      { dx: 0.10, label: 'dx = 0.10 · ~5 000 particles' },
    ];

    this.dxSel.addEventListener('input', () => {
      this.dxDisplay.textContent = this._dxSteps[parseInt(this.dxSel.value)].label;
    });
    this.dxSel.addEventListener('change', () => {
      this._load(this._dxSteps[parseInt(this.dxSel.value)].dx);
    });
    this.playBtn.addEventListener('click', () => this.playing ? this._pause() : this._play());
    this.scrub.addEventListener('input', () => {
      this.frameIdx = parseInt(this.scrub.value);
      this._render(this.frameIdx);
      this._updateTime();
    });
    window.addEventListener('resize', () => this._resize());
  }

  _resize() {
    const wrap = this.canvas.parentElement;
    const dpr  = window.devicePixelRatio || 1;
    const cssW = wrap.clientWidth || 720;
    const cssH = Math.round(cssW * (15 / 20));

    // Physical pixels for ImageData; CSS size for layout
    this.canvas.style.width  = cssW + 'px';
    this.canvas.style.height = cssH + 'px';
    this.canvas.width  = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);

    // Reallocate buffers
    const W = this.canvas.width, H = this.canvas.height;
    this._accum   = new Float32Array(W * H * 3);
    this._imgData = this.ctx.createImageData(W, H);

    if (this.sim) this._render(this.frameIdx);
    else          this._drawPlaceholder();
  }

  _setStatus(msg, color) {
    this.statusEl.textContent = msg;
    this.statusEl.style.color = color || '#888';
  }

  _updateTime() {
    if (!this.sim) return;
    const t = (this.frameIdx / (this.sim.frames.length - 1)) * 6.0;
    this.timeEl.textContent = t.toFixed(1) + ' s';
    this.scrub.value = this.frameIdx;
  }

  // -------------------------------------------------------------------------
  // Fetch + decompress + parse
  // -------------------------------------------------------------------------
  async _load(dx) {
    this._pause();
    this.sim = null;
    this.playBtn.disabled = true;
    this.scrub.disabled   = true;
    this._drawPlaceholder();

    const tag = String(Math.round(dx * 100)).padStart(3, '0');
    const url = `${this.baseUrl}sph_dx${tag}.bin.gz`;

    this._setStatus('Fetching…', '#2a7ae2');
    let response;
    try {
      response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    } catch (e) {
      this._setStatus(`Failed to fetch: ${e.message}`, '#e25252');
      return;
    }

    this._setStatus('Decompressing…', '#2a7ae2');
    let buffer;
    try {
      buffer = await this._decompress(response);
    } catch (e) {
      this._setStatus(`Decompression failed: ${e.message}`, '#e25252');
      return;
    }

    this._setStatus('Parsing…', '#2a7ae2');
    this.sim      = this._parse(buffer);
    this.frameIdx = 0;

    this.scrub.max      = this.sim.frames.length - 1;
    this.scrub.value    = 0;
    this.scrub.disabled = false;
    this.playBtn.disabled = false;
    this.durEl.textContent = '6.0 s';

    this._render(0);
    this._setStatus(
      `${this.sim.N.toLocaleString()} particles · ${this.sim.frames.length} frames · 24 fps`,
      '#27ae60'
    );
    this._play();
  }

  async _decompress(response) {
    const ds     = new DecompressionStream('gzip');
    const piped  = response.body.pipeThrough(ds);
    const reader = piped.getReader();
    const chunks = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
    }
    const total  = chunks.reduce((s, c) => s + c.length, 0);
    const result = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) { result.set(c, off); off += c.length; }
    return result.buffer;
  }

  _parse(buffer) {
    const view     = new DataView(buffer);
    const N        = view.getUint32(0, true);
    const Lx       = view.getFloat32(4, true);
    const Ly       = view.getFloat32(8, true);
    const maxSpeed = view.getFloat32(12, true);

    const frameBytes = 3 * N * 2;
    const frames     = [];
    let off = 16;
    while (off + frameBytes <= buffer.byteLength) {
      const x = new Uint16Array(buffer, off,         N);
      const y = new Uint16Array(buffer, off + N * 2, N);
      const s = new Uint16Array(buffer, off + N * 4, N);
      frames.push({ x, y, s });
      off += frameBytes;
    }
    return { N, Lx, Ly, maxSpeed, frames };
  }

  // -------------------------------------------------------------------------
  // Colormap — fire: deep blue → purple → red → orange → yellow
  // -------------------------------------------------------------------------
  _fire(t) {
    t = Math.max(0, Math.min(1, t));
    // Subtraction-from-white rendering means we must use complement colors.
    // complement of blue  (30,  80, 220) = (225, 175,  35)  → renders blue on white
    // complement of purple(120,  0, 180) = (135, 255,  75)  → renders purple on white
    // complement of red  (220,  30,  20) = ( 35, 225, 235)  → renders red on white
    const stops = [
      [225, 175,  35],
      [135, 255,  75],
      [ 35, 225, 235],
    ];
    const seg  = t * (stops.length - 1);
    const lo   = Math.floor(seg);
    const hi   = Math.min(lo + 1, stops.length - 1);
    const f    = seg - lo;
    const a    = stops[lo], b = stops[hi];
    return [
      Math.round(a[0] + f * (b[0] - a[0])),
      Math.round(a[1] + f * (b[1] - a[1])),
      Math.round(a[2] + f * (b[2] - a[2])),
    ];
  }

  // -------------------------------------------------------------------------
  // Render — sub-frame interpolation + temporal decay + Gaussian splat + tonemap
  // alpha: 0 = pure frame idx, 1 = pure frame idx+1
  // -------------------------------------------------------------------------
  _render(idx, alpha = 0) {
    const { N, frames } = this.sim;
    const f0 = frames[idx];
    const f1 = frames[(idx + 1) % frames.length];
    const W  = this.canvas.width;
    const H  = this.canvas.height;
    const accum = this._accum;

    // Temporal decay — bleed 15% of previous frame so trails fade gently
    for (let i = 0; i < accum.length; i++) accum[i] *= 0.15;

    const brightness = Math.max(0.8, 6000 / N);

    for (let i = 0; i < N; i++) {
      // Lerp position and speed between physics frames
      const xi = f0.x[i] + alpha * (f1.x[i] - f0.x[i]);
      const yi = f0.y[i] + alpha * (f1.y[i] - f0.y[i]);
      const si = f0.s[i] + alpha * (f1.s[i] - f0.s[i]);

      const px = (xi / 65535) * W;
      const py = (1 - yi / 65535) * H;
      const t  = si / 65535;
      const [r, g, b] = this._fire(t);
      const amp = brightness * (0.5 + 0.5 * t);

      const cx0 = Math.round(px);
      const cy0 = Math.round(py);

      for (let dy = -2; dy <= 2; dy++) {
        const cy = cy0 + dy;
        if (cy < 0 || cy >= H) continue;
        for (let dx = -2; dx <= 2; dx++) {
          const cx = cx0 + dx;
          if (cx < 0 || cx >= W) continue;
          const w = GAUSS[dy + 2][dx + 2] * amp;
          const k = (cy * W + cx) * 3;
          accum[k]     += r * w;
          accum[k + 1] += g * w;
          accum[k + 2] += b * w;
        }
      }
    }

    // Tonemap + write to ImageData (white background)
    const data  = this._imgData.data;
    const scale = 1 / 800;
    for (let i = 0; i < W * H; i++) {
      const k = i * 3, j = i * 4;
      const vr = accum[k]     * scale;
      const vg = accum[k + 1] * scale;
      const vb = accum[k + 2] * scale;
      data[j]     = Math.round(255 * (1 - vr / (1 + vr)));
      data[j + 1] = Math.round(255 * (1 - vg / (1 + vg)));
      data[j + 2] = Math.round(255 * (1 - vb / (1 + vb)));
      data[j + 3] = 255;
    }
    this.ctx.putImageData(this._imgData, 0, 0);
  }

  _drawPlaceholder() {
    const W = this.canvas.width, H = this.canvas.height;
    this.ctx.fillStyle = '#f8f8f8';
    this.ctx.fillRect(0, 0, W, H);
    this.ctx.fillStyle = 'rgba(0,0,0,0.2)';
    this.ctx.font = `${Math.round(W / 50)}px monospace`;
    this.ctx.textAlign = 'center';
    this.ctx.fillText('Loading simulation…', W / 2, H / 2);
    this.ctx.textAlign = 'left';
  }

  // -------------------------------------------------------------------------
  // Playback
  // -------------------------------------------------------------------------
  _play() {
    if (!this.sim || this.playing) return;
    this.playing  = true;
    this.lastTs   = null;
    this._simTime = 0;
    this.playBtn.textContent = 'Pause';
    this.rafId = requestAnimationFrame(ts => this._tick(ts));
  }

  _pause() {
    this.playing = false;
    this.playBtn.textContent = 'Play';
    if (this.rafId) { cancelAnimationFrame(this.rafId); this.rafId = null; }
  }

  _tick(ts) {
    if (!this.playing) return;
    if (!this.lastTs) this.lastTs = ts;

    const wall = ts - this.lastTs;
    this.lastTs = ts;
    this._simTime += wall;

    // Advance physics frame index
    while (this._simTime >= this.msPerFrame) {
      this.frameIdx = (this.frameIdx + 1) % this.sim.frames.length;
      this._simTime -= this.msPerFrame;
      this._updateTime();
    }

    // Sub-frame alpha: how far we are between frame N and N+1
    const alpha = this._simTime / this.msPerFrame;
    this._render(this.frameIdx, alpha);

    this.rafId = requestAnimationFrame(t => this._tick(t));
  }
}
