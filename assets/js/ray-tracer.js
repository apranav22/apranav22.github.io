// Global variables
let gl;
let canvas;
let shaderProgram;
let vertexBuffer;
let lightPosition = 0.0;
let currentRenderMode = 3; // 0: Phong, 1: Phong+Reflection, 2: Phong+Shadow, 3: Phong+Shadow+Reflection

// Vertex shader - creates a full-screen quad
const vertexShaderSource = `#version 300 es
in vec2 aPosition;
out vec2 vUV;
void main() {
    gl_Position = vec4(aPosition, 0.0, 1.0);
    vUV = aPosition * 0.5 + 0.5;
}
`;

// Fragment shader - implements the entire ray tracer
const fragmentShaderSource = `#version 300 es
precision highp float;

in vec2 vUV;
out vec4 outColor;

// Uniforms
uniform float uLightPosition;
uniform int uRenderMode;
uniform vec2 uResolution;
uniform float uAmbientStrength;
uniform float uSpecularStrength;
uniform vec3 uLightColor;

// Constants
const int MAX_SPHERES = 7;
const int MAX_BOUNCES = 3;
const float EPSILON = 0.001;
const float MAX_DIST = 1000.0;

// Camera
const vec3 cameraPos = vec3(0.0, 3.0, 10.0);
const vec3 cameraTarget = vec3(0.0, 0.0, 0.0);
const vec3 cameraUp = vec3(0.0, 1.0, 0.0);
const float fov = 45.0;

uniform vec3  sphereCenter[MAX_SPHERES];
uniform float sphereRadius[MAX_SPHERES];
uniform vec3  sphereColor[MAX_SPHERES];
uniform float sphereShininess[MAX_SPHERES];
uniform float sphereReflectivity[MAX_SPHERES];

struct Ray { vec3 origin; vec3 direction; };
struct HitInfo { bool hit; float t; vec3 point; vec3 normal; int i; };

bool raySphereIntersect(Ray r, int si, out float t) {
  vec3 oc = r.origin - sphereCenter[si];
  float a = dot(r.direction, r.direction);
  float b = 2.0 * dot(oc, r.direction);
  float c = dot(oc, oc) - sphereRadius[si] * sphereRadius[si];
  float d = b*b - 4.0*a*c;
  if (d < 0.0) return false;
  float s = sqrt(d);
  float t0 = (-b - s) / (2.0*a);
  float t1 = (-b + s) / (2.0*a);
  if (t0 > EPSILON) { t = t0; return true; }
  if (t1 > EPSILON) { t = t1; return true; }
  return false;
}

HitInfo findClosestIntersection(Ray r) {
  HitInfo h; h.hit = false; h.t = MAX_DIST; h.i = -1;
  for (int i = 0; i < MAX_SPHERES; i++) {
    float t;
    if (raySphereIntersect(r, i, t) && t < h.t) {
      h.hit = true; h.t = t; h.i = i;
      h.point = r.origin + t * r.direction;
      h.normal = normalize(h.point - sphereCenter[i]);
    }
  }
  return h;
}

bool isInShadow(vec3 p, vec3 L, vec3 lightPos) {
  Ray sRay;
  sRay.origin = p + EPSILON * L;
  sRay.direction = L;
  float maxDist = length(lightPos - p);
  for (int i = 0; i < MAX_SPHERES; i++) {
    float t;
    if (raySphereIntersect(sRay, i, t) && t < maxDist) return true;
  }
  return false;
}

vec3 shade(HitInfo h, vec3 viewDir, vec3 lightPos, bool useShadow) {
  vec3 base = sphereColor[h.i];
  vec3 color = uAmbientStrength * base;
  vec3 L = normalize(lightPos - h.point);
  float diff = max(dot(h.normal, L), 0.0);
  color += diff * base * uLightColor;
  if (useShadow && isInShadow(h.point, L, lightPos)) {
    return color;
  }
  float NdotL = max(dot(h.normal, L), 0.0);
  if (NdotL > 0.0) {
    vec3 R = reflect(-L, h.normal);
    float specAngle = max(dot(viewDir, R), 0.0);
    float spec = pow(specAngle, sphereShininess[h.i]);
    vec3 specular = uSpecularStrength * spec * uLightColor;
    color += specular;
  }
  return color;
}

vec3 trace(Ray r, int depth, bool refl, bool sh) {
  vec3 col = vec3(0.0);
  vec3 fac = vec3(1.0);
  vec3 lightPos = vec3(uLightPosition, 10.0, 5.0);
  for (int bounce = 0; bounce < depth; bounce++) {
    HitInfo h = findClosestIntersection(r);
    if (!h.hit) break;
    vec3 viewDir = normalize(-r.direction);
    vec3 ph = shade(h, viewDir, lightPos, sh);
    float reflAmt = sphereReflectivity[h.i];
    if (refl && bounce < depth - 1 && reflAmt > 0.0) {
      col += fac * (1.0 - reflAmt) * ph;
      fac *= reflAmt;
      r.origin = h.point + EPSILON * h.normal;
      r.direction = reflect(r.direction, h.normal);
    } else {
      col += fac * ph;
      break;
    }
  }
  return col;
}

void main() {
  float aspect = uResolution.x / uResolution.y;
  float scale = tan(radians(fov*0.5));
  vec2 ndc = vUV * 2.0 - 1.0;
  vec3 f = normalize(cameraTarget - cameraPos);
  vec3 r = normalize(cross(f, cameraUp));
  vec3 u = cross(r, f);
  Ray ray;
  ray.origin = cameraPos;
  ray.direction = normalize(ndc.x * scale * aspect * r + ndc.y * scale * u + f);
  bool refl = (uRenderMode == 1 || uRenderMode == 3);
  bool sh   = (uRenderMode == 2 || uRenderMode == 3);
  int depth = refl ? MAX_BOUNCES : 1;
  vec3 col = trace(ray, depth, refl, sh);
  outColor = vec4(col, 1.0);
}`;

function setSphere(i, center, radius, color, shininess, reflectivity) {
  gl.uniform3fv(gl.getUniformLocation(shaderProgram, `sphereCenter[${i}]`), center);
  gl.uniform1f(gl.getUniformLocation(shaderProgram, `sphereRadius[${i}]`), radius);
  gl.uniform3fv(gl.getUniformLocation(shaderProgram, `sphereColor[${i}]`), color);
  gl.uniform1f(gl.getUniformLocation(shaderProgram, `sphereShininess[${i}]`), shininess);
  gl.uniform1f(gl.getUniformLocation(shaderProgram, `sphereReflectivity[${i}]`), reflectivity);
}

function initGL(c) {
  try {
    gl = c.getContext("webgl2", { preserveDrawingBuffer: true });
    gl.viewportWidth = c.width;
    gl.viewportHeight = c.height;
  } catch (e) {}
  if (!gl) alert("WebGL2 not supported in this browser.");
}

function createShader(g, source, type) {
  const shader = g.createShader(type);
  g.shaderSource(shader, source);
  g.compileShader(shader);
  if (!g.getShaderParameter(shader, g.COMPILE_STATUS)) {
    console.error("Shader error:", g.getShaderInfoLog(shader));
    g.deleteShader(shader);
    return null;
  }
  return shader;
}

function initShaders() {
  shaderProgram = gl.createProgram();
  const vs = createShader(gl, vertexShaderSource, gl.VERTEX_SHADER);
  const fs = createShader(gl, fragmentShaderSource, gl.FRAGMENT_SHADER);
  gl.attachShader(shaderProgram, vs);
  gl.attachShader(shaderProgram, fs);
  gl.bindAttribLocation(shaderProgram, 0, "aPosition");
  gl.linkProgram(shaderProgram);
  if (!gl.getProgramParameter(shaderProgram, gl.LINK_STATUS)) {
    console.error("Could not link shader program.");
    return null;
  }
  gl.useProgram(shaderProgram);

  setSphere(0, [-1.0,  0.0, -1.0], 1.0, [0.53, 0.15, 0.57], 64.0, 0.3);
  setSphere(1, [ 0.0,  2.5, -0.5], 1.0, [0.2,  0.2,  1.0 ],  8.0, 0.3);
  setSphere(2, [ 1.5,  2.2,  0.8], 1.0, [0.2,  0.4,  0.8 ],  6.0, 0.3);
  setSphere(3, [-1.5,  1.5, -0.5], 1.0, [0.32, 0.12, 0.55],  6.0, 0.2);
  setSphere(4, [ 2.0,  0.5,  1.5], 1.0, [0.3,  0.8,  0.8 ], 16.0, 0.3);
  setSphere(5, [-1.0, -1.0,  2.0], 1.0, [0.2,  0.95, 0.2 ],  6.0, 0.25);
  setSphere(6, [ 0.8, -1.0,  1.8], 1.0, [0.1,  0.5,  0.2 ],  6.0, 0.35);

  gl.uniform2f(gl.getUniformLocation(shaderProgram, "uResolution"), canvas.width, canvas.height);
  gl.uniform1f(gl.getUniformLocation(shaderProgram, "uLightPosition"), 0.0);
  gl.uniform1i(gl.getUniformLocation(shaderProgram, "uRenderMode"), 3);
  gl.uniform1f(gl.getUniformLocation(shaderProgram, "uAmbientStrength"), 0.3);
  gl.uniform1f(gl.getUniformLocation(shaderProgram, "uSpecularStrength"), 1.0);
  gl.uniform3fv(gl.getUniformLocation(shaderProgram, "uLightColor"), [1.0, 1.0, 1.0]);

  shaderProgram.aPositionLocation    = gl.getAttribLocation(shaderProgram, "aPosition");
  shaderProgram.uLightPositionLocation = gl.getUniformLocation(shaderProgram, "uLightPosition");
  shaderProgram.uRenderModeLocation  = gl.getUniformLocation(shaderProgram, "uRenderMode");
  return shaderProgram;
}

function initBuffers() {
  vertexBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
  const vertices = new Float32Array([-1,-1, 1,-1, -1,1, -1,1, 1,-1, 1,1]);
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(shaderProgram, "aPosition");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
}

function drawScene() {
  gl.viewport(0, 0, gl.viewportWidth, gl.viewportHeight);
  gl.clearColor(0.9, 0.9, 0.9, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
  gl.vertexAttribPointer(shaderProgram.aPositionLocation, 2, gl.FLOAT, false, 0, 0);
  gl.enableVertexAttribArray(shaderProgram.aPositionLocation);
  gl.uniform1f(shaderProgram.uLightPositionLocation, lightPosition);
  gl.uniform1i(shaderProgram.uRenderModeLocation, currentRenderMode);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
}

function initButtonHandlers() {
  // Scoped to the ray-tracer widget only — avoids colliding with Jekyll nav buttons
  const container = document.getElementById("rt-mode-controls");
  if (!container) return;
  const buttons = container.querySelectorAll("button");
  const modes = [
    { mode: 0 }, { mode: 1 }, { mode: 2 }, { mode: 3 },
  ];
  buttons.forEach((button, index) => {
    const mode = modes[index].mode;
    button.addEventListener("click", () => {
      currentRenderMode = mode;
      buttons.forEach((btn, idx) => {
        btn.classList.toggle("rt-btn-active", idx === mode);
      });
      drawScene();
    });
    if (mode === currentRenderMode) button.classList.add("rt-btn-active");
  });

  const lightSlider = document.getElementById("rt-light-slider");
  if (lightSlider) {
    lightSlider.addEventListener("input", (e) => {
      lightPosition = parseFloat(e.target.value);
      document.getElementById("rt-light-val").textContent = parseFloat(lightPosition).toFixed(1);
      drawScene();
    });
  }
}

function webGLStart() {
  canvas = document.getElementById("rayTracerCanvas");
  if (!canvas) return;
  initGL(canvas);
  if (!gl) return;
  shaderProgram = initShaders();
  if (!shaderProgram) return;
  initBuffers();
  initButtonHandlers();
  currentRenderMode = 3;
  drawScene();
}

window.webGLStart = webGLStart;
