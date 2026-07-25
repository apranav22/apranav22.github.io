---
title: "Custom Built Ray Tracer"
excerpt: "WebGL2 ray tracer written entirely in GLSL — Phong shading, recursive mirror reflections (3 bounces), hard shadows, and a live interactive scene with 7 spheres. <br/><img src='/images/output.gif' style='width:100%'>"
collection: portfolio
---

<style>
.rt-wrap        { display: flex; flex-direction: column; gap: 0.8rem; margin: 1.5rem 0; }
.rt-canvas-wrap canvas {
  width: 100%; max-width: 560px; display: block;
  border-radius: 6px; border: 1px solid #e0e0e0;
}
.rt-controls    { display: flex; flex-direction: column; gap: 0.6rem; max-width: 560px; }
.rt-mode-row    { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.rt-btn {
  padding: 0.35rem 0.85rem; font-size: 0.82rem;
  border: 1px solid #2a7ae2; border-radius: 4px;
  background: #fff; color: #2a7ae2; cursor: pointer;
  transition: background 0.15s, color 0.15s;
}
.rt-btn:hover        { background: #e8f0fc; }
.rt-btn.rt-btn-active { background: #2a7ae2; color: #fff; }

.rt-slider-row  { display: flex; align-items: center; gap: 0.6rem; }
.rt-slider-row label { font-size: 0.82rem; color: #555; white-space: nowrap; }
.rt-slider-row input[type=range] {
  -webkit-appearance: none; appearance: none;
  flex: 1; height: 4px; background: #ddd; border-radius: 2px;
  outline: none; cursor: pointer;
}
.rt-slider-row input[type=range]::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 16px; height: 16px; border-radius: 50%;
  background: #2a7ae2; border: 2px solid #fff;
  box-shadow: 0 0 0 1px #2a7ae2; cursor: pointer;
}
.rt-slider-row input[type=range]::-moz-range-thumb {
  width: 14px; height: 14px; border-radius: 50%;
  background: #2a7ae2; border: 2px solid #fff; cursor: pointer;
}
.rt-light-val   { font-size: 0.78rem; font-family: monospace; color: #888; min-width: 2.5rem; }
</style>

WebGL2 ray tracer built from scratch as a **single GLSL fragment shader** — no external rendering libraries. Every pixel is computed by casting a ray from the camera through the scene, testing it against 7 analytical spheres, and recursively tracing mirror reflections up to 3 bounces deep.

The interactive widget below runs fully in your browser via WebGL2. Toggle shading modes and drag the light to see shadows and reflections update in real time.

[View on GitHub](https://github.com/apranav22/CS360){: .btn .btn--inverse}

<div class="rt-wrap">
  <div class="rt-canvas-wrap">
    <canvas id="rayTracerCanvas" width="560" height="560"></canvas>
  </div>
  <div class="rt-controls">
    <div class="rt-mode-row" id="rt-mode-controls">
      <button class="rt-btn">Phong</button>
      <button class="rt-btn">Phong + Reflection</button>
      <button class="rt-btn">Phong + Shadow</button>
      <button class="rt-btn">Phong + Shadow + Reflection</button>
    </div>
    <div class="rt-slider-row">
      <label>Light position</label>
      <input type="range" id="rt-light-slider" min="-15" max="15" step="0.1" value="0">
      <span class="rt-light-val" id="rt-light-val">0.0</span>
    </div>
  </div>
</div>

## How it works

- **Rendering:** Full-screen quad drawn via WebGL2; fragment shader runs once per pixel
- **Ray–sphere intersection:** Analytic quadratic solve — exact, no approximation
- **Shading:** Phong model — ambient + Lambertian diffuse + Blinn-Phong specular; per-sphere shininess and base colour
- **Shadows:** Shadow ray cast from each hit point toward the light; occlusion by any sphere drops the contribution to ambient only
- **Reflections:** Iterative loop (avoids GLSL recursion limits) — up to 3 mirror bounces weighted by per-sphere reflectivity
- **Camera:** Perspective projection with a 45° FOV, manually constructed view matrix in the shader

<script src="/assets/js/ray-tracer.js"></script>
<script>
  document.addEventListener("DOMContentLoaded", webGLStart);
</script>
