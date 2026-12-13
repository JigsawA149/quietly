// snow.js — gentle falling snow for Quietly

// ⭐ SETTINGS — play with these numbers!
const FLAKE_COUNT = 120;   // how many snowflakes
const MAX_SIZE = 3.5;       // biggest flake size (pixels)
const SPEED = 0.3;        // how fast they fall
const COLOR = 'rgba(255, 255, 255, 0.7)'; // white, 70% visible

let canvas = null;     // the snow layer (null = no snow right now)
let animationId = null;
let flakes = [];

function resize() {
  if (!canvas) return;
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}

// ▶️ START the snow
export function startSnow() {
  if (canvas) return; // already snowing? do nothing

  canvas = document.createElement('canvas');
  canvas.style.cssText =
    'position:fixed; inset:0; pointer-events:none; z-index:9999;';
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  resize();
  window.addEventListener('resize', resize);

  flakes = [];
  for (let i = 0; i < FLAKE_COUNT; i++) {
    flakes.push({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      size: Math.random() * MAX_SIZE + 1,
      speed: Math.random() * SPEED + 0.3,
      drift: Math.random() * 1 - 0.5, // little sideways sway
    });
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = COLOR;
    for (const f of flakes) {
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.size, 0, Math.PI * 2);
      ctx.fill();
      f.y += f.speed;
      f.x += f.drift;
      if (f.y > canvas.height) { f.y = -5; f.x = Math.random() * canvas.width; }
      if (f.x > canvas.width) f.x = 0;
      if (f.x < 0) f.x = canvas.width;
    }
    animationId = requestAnimationFrame(draw);
  }
  draw();
}

// ⏹️ STOP the snow
export function stopSnow() {
  if (!canvas) return; // no snow? nothing to stop
  cancelAnimationFrame(animationId);
  window.removeEventListener('resize', resize);
  canvas.remove();
  canvas = null;
}