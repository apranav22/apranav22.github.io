---
title: "SPH Fluid Simulation"
excerpt: "GPU-accelerated 2D fluid simulation (WCSPH) built from scratch in Python with NVIDIA Warp — 1914× speedup, 500k particles, 8.95 TFLOPS on RTX 6000 Blackwell. <br/><video src='/images/dam_break_0.05dx.mp4' autoplay loop muted playsinline style='width:100%'></video>"
collection: portfolio
---

<style>
.sph-player      { display: flex; flex-direction: column; gap: 0.7rem; margin: 1.5rem 0; }
.sph-top-row     { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; }
.sph-dx-wrap     { display: flex; flex-direction: column; gap: 0.25rem; flex: 1; min-width: 200px; }
.sph-dx-meta     { display: flex; justify-content: space-between; font-size: 0.78rem; color: #666; }
.sph-dx-meta strong { color: #222; font-weight: 600; }

/* Slider reset + style */
.sph-dx-wrap input[type=range] {
  -webkit-appearance: none; appearance: none;
  width: 100%; height: 4px;
  background: #ddd; border-radius: 2px; outline: none; cursor: pointer;
}
.sph-dx-wrap input[type=range]::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 16px; height: 16px; border-radius: 50%;
  background: #2a7ae2; border: 2px solid #fff;
  box-shadow: 0 0 0 1px #2a7ae2; cursor: pointer;
}
.sph-dx-wrap input[type=range]::-moz-range-thumb {
  width: 14px; height: 14px; border-radius: 50%;
  background: #2a7ae2; border: 2px solid #fff; cursor: pointer;
}

.sph-btn         { padding: 0.35rem 1rem; font-size: 0.85rem; border: none; border-radius: 4px;
                   background: #2a7ae2; color: #fff; cursor: pointer; white-space: nowrap; }
.sph-btn:disabled { background: #aaa; cursor: default; }
.sph-status      { font-size: 0.78rem; font-family: monospace; color: #888; }
.sph-canvas-wrap canvas { width: 100%; display: block; border-radius: 4px; border: 1px solid #e0e0e0; }
.sph-scrub-row   { display: flex; align-items: center; gap: 0.5rem; }
.sph-scrub-row input[type=range] {
  -webkit-appearance: none; appearance: none;
  flex: 1; height: 3px; background: #ddd; border-radius: 2px; outline: none; cursor: pointer;
}
.sph-scrub-row input[type=range]::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 12px; height: 12px; border-radius: 50%;
  background: #555; cursor: pointer;
}
.sph-time        { font-size: 0.75rem; font-family: monospace; color: #888; min-width: 3rem; }
</style>

GPU-accelerated 2D fluid simulation (WCSPH) built from scratch in Python with [NVIDIA Warp](https://github.com/NVIDIA/warp) — achieving a **1914× speedup** over a CPU baseline via spatial hashing, fused RK4 integration kernels, and JIT-compiled CUDA. Scales to **500k particles** at 8.95 TFLOPS sustained throughput with 83.5% SM utilisation on an RTX 6000 Blackwell.

The widget below plays pre-computed frames (6 seconds, 24 fps) at four resolution levels. Colour encodes speed: blue = slow → red = fast.

<div id="sph-widget"></div>

## How it works

- **Kernel:** quintic spline, support radius 2h
- **Pressure:** Tait equation of state (γ = 7)
- **Integrator:** fused 4-stage Runge–Kutta on GPU
- **Neighbour search:** spatial hash grid — O(N) vs naïve O(N²)
- **Boundary:** mirror reflection with velocity damping

<script src="/assets/js/sph-player.js"></script>
<script>
  new SPHPlayer(document.getElementById('sph-widget'), '/assets/sph_cache/');
</script>
