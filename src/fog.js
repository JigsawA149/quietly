// fog.js — a soft fog on the window, for Quietly

// ⭐ SETTINGS — play with these numbers!
const FOG_COLOR = 'rgba(225, 230, 236, 0.97)'; // pale grey-blue; the last number is how thick it gets at the very end
const WIPE_SIZE = 150;       // how wide your cursor's wipe is (pixels)
const WIPE_STRENGTH = 0.06; // how much each pass clears (1 = all at once)
const IDLE_SECONDS = 300;  // 5 minutes of stillness before the fog starts
const FADE_SECONDS = 180;  // then it thickens slowly over 3 minutes
const ACTIVITY_EVENTS = ['mousemove', 'keydown', 'mousedown', 'touchstart'];
const FAST_SPEED = 2.5;     // how fast is "fast" (pixels per millisecond)
const FAST_DISTANCE = 3000; // how much fast movement clears everything (pixels)

let canvas = null; // the fog layer (null = no fog right now)
let lastX = null; // where the cursor was a moment ago
let lastY = null;
let idleTimer = null; // counts how long you've been still
let fastTravel = 0; // running total of fast movement
let lastTime = 0;   // when the cursor last moved
let paused = false; // true while clock mode or the focus screen is open

function resize() {
  if (!canvas) return;
  // keep a copy of the fog as it is now (with your wiping)
  const old = document.createElement('canvas');
  old.width = canvas.width;
  old.height = canvas.height;
  old.getContext('2d').drawImage(canvas, 0, 0);
  // resize, then put the copy back, stretched to fit
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  canvas.getContext('2d').drawImage(old, 0, 0, canvas.width, canvas.height);
}

function paint() {
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = FOG_COLOR;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

// Fresh fog, fading in slowly
function showFog() {
  if (!canvas || paused) return;
  canvas.style.transition = 'none';
  canvas.style.opacity = '0';
  paint();
  canvas.offsetHeight; // (a little trick so the browser notices the reset)
  canvas.style.transition = 'opacity ' + FADE_SECONDS + 's ease';
  canvas.style.opacity = '1';
}

// You did something, so restart the countdown
function activity() {
  if (paused) return;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(showFog, IDLE_SECONDS * 1000);
}

// Whole fog melts away
function clearAll() {
  canvas.style.transition = 'opacity 1.5s ease';
  canvas.style.opacity = '0';
}

// Clock mode and the focus screen call this: pause = hide the fog and stop the countdown
export function setFogPaused(value) {
  paused = value;
  lastX = null;      // forget the old cursor spot, so no long streak on return
  lastY = null;
  fastTravel = 0;
  if (!canvas) return;
  canvas.style.visibility = paused ? 'hidden' : 'visible';
  if (paused) clearTimeout(idleTimer);
  else activity();
}

function wipe(e) {
  if (!canvas || paused) return;
  if (lastX === null) {       // first move ever: just remember where we are
    lastX = e.clientX;
    lastY = e.clientY;
    lastTime = performance.now();
    return;
  }
  const x0 = lastX ?? e.clientX;
  const y0 = lastY ?? e.clientY;
  const dx = e.clientX - x0;
  const dy = e.clientY - y0;
  const dist = Math.hypot(dx, dy);
  const radius = WIPE_SIZE / 2;
  const gap = radius / 12;           // how far apart the soft stamps are
  if (dist < gap) return;           // barely moved? do nothing yet

  const now = performance.now();
  const speed = dist / (now - lastTime);
  lastTime = now;
  if (speed > FAST_SPEED) fastTravel += dist;
  else fastTravel = Math.max(0, fastTravel - dist);
  if (fastTravel > FAST_DISTANCE) {
    clearAll();
    fastTravel = 0;
  }

  const ctx = canvas.getContext('2d');
  ctx.globalCompositeOperation = 'destination-out'; // "erase" mode
  const stamps = Math.floor(dist / gap);
  for (let i = 1; i <= stamps; i++) {
    const x = x0 + (dx * i) / stamps;
    const y = y0 + (dy * i) / stamps;
    const soft = ctx.createRadialGradient(x, y, 0, x, y, radius);
    soft.addColorStop(0, 'rgba(0, 0, 0, 0.25)');   // gentle fingertip
    soft.addColorStop(0.25, 'rgba(0, 0, 0, ' + WIPE_STRENGTH * 2 + ')');
    soft.addColorStop(0.6, 'rgba(0, 0, 0, ' + WIPE_STRENGTH * 0.5 + ')');
    soft.addColorStop(1, 'rgba(0, 0, 0, 0)');      // fades to nothing at the edge
    ctx.fillStyle = soft;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  ctx.globalCompositeOperation = 'source-over'; // back to normal drawing
  lastX = e.clientX;
  lastY = e.clientY;
}

// ▶️ START the fog
export function startFog() {
  if (canvas) return;
  canvas = document.createElement('canvas');
  canvas.style.cssText =
    'position:fixed; inset:0; pointer-events:none; z-index:1; opacity:0';
  canvas.style.visibility = paused ? 'hidden' : 'visible';
  document.body.appendChild(canvas);
  window.addEventListener('resize', resize);
  resize();
  window.addEventListener('mousemove', wipe);
  for (const ev of ACTIVITY_EVENTS) window.addEventListener(ev, activity);
  activity();
}

// ⏹️ STOP the fog
export function stopFog() {
  if (!canvas) return;
  window.removeEventListener('resize', resize);
  window.removeEventListener('mousemove', wipe);
  clearTimeout(idleTimer);
  for (const ev of ACTIVITY_EVENTS) window.removeEventListener(ev, activity);
  canvas.remove();
  canvas = null;
}