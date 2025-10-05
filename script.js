// script.js
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

const hasStarEl = document.getElementById("hasStar");
const radiusEl = document.getElementById("radius");
const albedoEl = document.getElementById("albedo");
const aEl = document.getElementById("a");
const eEl = document.getElementById("e");
const intTempEl = document.getElementById("intTemp");

const radiusValue = document.getElementById("radiusValue");
const albedoValue = document.getElementById("albedoValue");
const aValue = document.getElementById("aValue");
const eValue = document.getElementById("eValue");
const intTempValue = document.getElementById("intTempValue");

const rogueRow = document.querySelector('.rogue-mode');
const starRows = document.querySelectorAll('.star-mode');
const caption = document.getElementById('caption');

// initial default values (mirror HTML defaults)
let params = {
  hasStar: hasStarEl.checked,
  radius: parseFloat(radiusEl.value),
  albedo: parseFloat(albedoEl.value),
  a: parseFloat(aEl.value),
  e: parseFloat(eEl.value),
  intTemp: intTempEl ? parseFloat(intTempEl.value) : 300,
};

// helper: map internal temperature to color (approximate thermal color)
function thermalColor(tempK) {
  // simple piecewise mapping: low->deep red, mid->orange, high->white
  // Normalize to 50..3000 K
  const t = Math.max(50, Math.min(3000, tempK));
  if (t < 300) {
    // very cold - dark red / maroon
    return `rgb(${60}, ${10}, ${10})`;
  } else if (t < 700) {
    // red -> orange
    const factor = (t - 300) / (700 - 300);
    const r = Math.round(120 + 135 * factor);
    const g = Math.round(30 + 110 * factor);
    const b = Math.round(20 + 50 * factor);
    return `rgb(${r},${g},${b})`;
  } else if (t < 1400) {
    // orange -> yellowish
    const factor = (t - 700) / (1400 - 700);
    const r = Math.round(200 + 55 * factor);
    const g = Math.round(140 + 95 * factor);
    const b = Math.round(60 + 40 * factor);
    return `rgb(${r},${g},${b})`;
  } else {
    // hot -> white-ish
    const factor = Math.min(1, (t - 1400) / (1600));
    const r = Math.round(240 + 15 * factor);
    const g = Math.round(200 + 55 * factor);
    const b = Math.round(180 + 75 * factor);
    return `rgb(${r},${g},${b})`;
  }
}

// helper: color for reflective planet (star present) based on albedo and radius
function reflectiveColor(albedo, radius) {
  // albedo controls brightness; radius slightly shifts hue (bigger -> slightly warmer)
  const base = Math.round(80 + albedo * 175); // green/blue component
  const red = Math.round(Math.max(40, base - radius * 4));
  const green = Math.round(Math.min(240, base + 10));
  const blue = Math.round(Math.min(255, 220 + albedo * 35));
  return `rgb(${red}, ${green}, ${blue})`;
}

// UI updates
function updateParamsFromUI() {
  params.hasStar = hasStarEl.checked;
  params.radius = parseFloat(radiusEl.value);
  params.albedo = parseFloat(albedoEl.value);
  params.a = parseFloat(aEl.value);
  params.e = parseFloat(eEl.value);
  if (intTempEl) params.intTemp = parseFloat(intTempEl.value);

  radiusValue.textContent = params.radius.toFixed(1);
  albedoValue.textContent = params.albedo.toFixed(2);
  aValue.textContent = params.a.toFixed(2);
  eValue.textContent = params.e.toFixed(2);
  if (intTempValue) intTempValue.textContent = params.intTemp.toFixed(0);

  // show/hide UI rows
  if (params.hasStar) {
    rogueRow.classList.add('hidden');
    starRows.forEach(r => r.classList.remove('hidden'));
    caption.textContent = "Host star: ON — orbiting system";
  } else {
    rogueRow.classList.remove('hidden');
    starRows.forEach(r => r.classList.add('hidden'));
    caption.textContent = "Host star: OFF — rogue / free-floating planet";
  }
}

// attach events
[hasStarEl, radiusEl, albedoEl, aEl, eEl].forEach(el => {
  el.addEventListener('input', updateParamsFromUI);
});
if (intTempEl) intTempEl.addEventListener('input', updateParamsFromUI);

// initial UI setup
updateParamsFromUI();

// animation variables
let t = 0;
let driftOffset = 0;

// main draw loop
function draw() {
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  // subtle starfield background (static-ish)
  // small stars (few)
  ctx.fillStyle = "rgba(255,255,255,0.03)";
  for (let i = 0; i < 30; i++) {
    const x = (i * 137) % W;
    const y = (i * 97) % H;
    ctx.fillRect(x, y, 1, 1);
  }

  // center coords
  const cx = W / 2;
  const cy = H / 2;

  if (params.hasStar) {
    // draw host star
    const starRadius = 26;
    const starGradient = ctx.createRadialGradient(cx, cy, 3, cx, cy, starRadius * 1.6);
    starGradient.addColorStop(0, "#fffadf");
    starGradient.addColorStop(0.4, "#ffe07a");
    starGradient.addColorStop(1, "rgba(255,170,60,0.06)");
    ctx.beginPath();
    ctx.fillStyle = starGradient;
    ctx.arc(cx, cy, starRadius, 0, Math.PI * 2);
    ctx.fill();

    // compute orbit ellipse
    const a_vis = params.a * 150; // scale factor
    const b_vis = a_vis * (1 - params.e);
    // draw ellipse (orbit)
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(8, a_vis), Math.max(8, b_vis), 0, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // planet angular speed roughly inverse with sqrt(a^3) (Kepler) -> approximate
    const speed = 0.008 / Math.sqrt(Math.max(0.01, params.a)); // tweak constant for good visuals
    t += speed;

    // planet position on ellipse
    const px = cx + a_vis * Math.cos(t);
    const py = cy + b_vis * Math.sin(t);

    // planet visual size
    const planetPx = Math.max(4, Math.min(200, 5 + params.radius * 5));

    // color (reflective)
    const baseColor = reflectiveColor(params.albedo, params.radius);

    // phase shading: compute simple phase factor from star direction
    // vector from planet to star:
    const vx = cx - px;
    const vy = cy - py;
    const vlen = Math.hypot(vx, vy) || 1;
    // observer direction assumed at +y (towards top of canvas)
    const ox = 0, oy = -1;
    // angle between star->planet and observer roughly dot product
    const dot = (vx / vlen) * ox + (vy / vlen) * oy; // in [-1,1]
    const phase = (dot + 1) / 2; // 0..1 (0 = new, 1 = full)

    // draw planet with lit side + terminator
    // lit color brighter by phase
    const litFactor = 0.35 + 0.65 * phase; // lit intensity
    const litColor = colorMultiply(baseColor, 1 + litFactor * params.albedo);

    // radial gradient for planet (lit center -> terminator)
    const grad = ctx.createRadialGradient(px - planetPx * 0.35, py - planetPx * 0.35, planetPx * 0.2, px, py, planetPx);
    grad.addColorStop(0, '#fff'); // specular highlight
    grad.addColorStop(0.08, litColor);
    grad.addColorStop(0.55, baseColor);
    grad.addColorStop(1, shadeColor(baseColor, -0.45 * (1 - phase))); // shadow side
    ctx.beginPath();
    ctx.fillStyle = grad;
    ctx.arc(px, py, planetPx, 0, Math.PI * 2);
    ctx.fill();

    // subtle atmosphere / glow for high albedo
    if (params.albedo > 0.6) {
      ctx.beginPath();
      ctx.fillStyle = `rgba(200,230,255,${Math.min(0.35, params.albedo * 0.3)})`;
      ctx.arc(px, py, planetPx * 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

  } else {
    // ROGUE MODE: no star, no orbit
    // darker background vignette for dramatic effect
    const vg = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(cx, cy));
    vg.addColorStop(0, "rgba(0,0,0,0.0)");
    vg.addColorStop(1, "rgba(0,0,0,0.6)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);

    // planet slowly drifts across frame (parallax)
    driftOffset += 0.25;
    const driftX = (Math.sin(driftOffset * 0.002) + 1) / 2; // 0..1
    const driftY = (Math.cos(driftOffset * 0.0015) + 1) / 2;
    const px = 80 + driftX * (W - 160);
    const py = 80 + driftY * (H - 160);

    // visual size
    const planetPx = Math.max(6, Math.min(220, 6 + params.radius * 5));

    // thermal color from internal temperature
    const tColor = thermalColor(params.intTemp);
    // glow intensity based on T
    const glow = Math.min(0.9, Math.max(0.05, (params.intTemp - 50) / 3000));

    // main disc
    const g = ctx.createRadialGradient(px - planetPx / 4, py - planetPx / 4, planetPx / 10, px, py, planetPx);
    g.addColorStop(0, "#fff");
    g.addColorStop(0.06, tColor);
    g.addColorStop(0.5, shadeColor(tColor, -0.15));
    g.addColorStop(1, shadeColor(tColor, -0.45));
    ctx.beginPath();
    ctx.fillStyle = g;
    ctx.arc(px, py, planetPx, 0, Math.PI * 2);
    ctx.fill();

    // extended thermal halo
    ctx.beginPath();
    ctx.fillStyle = gapColor(tColor, glow * 0.7); // soft halo
    ctx.arc(px, py, planetPx * (1.8 + glow * 2.0), 0, Math.PI * 2);
    ctx.fill();
  }

  requestAnimationFrame(draw);
}

// small helpers to manipulate color strings "rgb(r,g,b)"
function parseRGB(rgb) {
  const m = rgb.match(/(\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return [200, 200, 200];
  return [parseInt(m[1]), parseInt(m[2]), parseInt(m[3])];
}
function colorMultiply(rgbStr, factor) {
  const [r, g, b] = parseRGB(rgbStr);
  const nr = Math.min(255, Math.round(r * factor));
  const ng = Math.min(255, Math.round(g * factor));
  const nb = Math.min(255, Math.round(b * factor));
  return `rgb(${nr},${ng},${nb})`;
}
function shadeColor(rgbStr, shade) {
  // shade in [-1,1], negative -> darker, positive -> lighter
  const [r, g, b] = parseRGB(rgbStr);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v * (1 + shade))));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
function gapColor(rgbStr, alpha) {
  const [r, g, b] = parseRGB(rgbStr);
  return `rgba(${r},${g},${b},${alpha})`;
}

// initial call
draw();

// ensure UI updates push changes to params (already handled by update function)
updateListeners();

function updateListeners() {
  // When sliders change, call updateParamsFromUI that mirrors to `params`
  const inputs = [radiusEl, albedoEl, aEl, eEl];
  inputs.forEach(inp => inp.addEventListener('input', () => {
    params.radius = parseFloat(radiusEl.value);
    params.albedo = parseFloat(albedoEl.value);
    params.a = parseFloat(aEl.value);
    params.e = parseFloat(eEl.value);
    radiusValue.textContent = params.radius.toFixed(1);
    albedoValue.textContent = params.albedo.toFixed(2);
    aValue.textContent = params.a.toFixed(2);
    eValue.textContent = params.e.toFixed(2);
  }));
  if (intTempEl) intTempEl.addEventListener('input', () => {
    params.intTemp = parseFloat(intTempEl.value);
    intTempValue.textContent = params.intTemp.toFixed(0);
  });
  hasStarEl.addEventListener('input', () => {
    params.hasStar = hasStarEl.checked;
    // show/hide UI parts for star / rogue mode
    if (params.hasStar) {
      document.querySelectorAll('.star-mode').forEach(n => n.classList.remove('hidden'));
      document.querySelector('.rogue-mode').classList.add('hidden');
      caption.textContent = "Host star: ON — orbiting system";
    } else {
      document.querySelectorAll('.star-mode').forEach(n => n.classList.add('hidden'));
      document.querySelector('.rogue-mode').classList.remove('hidden');
      caption.textContent = "Host star: OFF — rogue / free-floating planet";
    }
  });
}

