// snow.js — gentle falling snow for Quietly

// ⭐ SETTINGS — play with these numbers!
const FLAKE_COUNT = 80;   // how many snowflakes
const MAX_SIZE = 3;       // biggest flake size (pixels)
const SPEED = 0.3;        // how fast they fall
const COLOR = 'rgba(255, 255, 255, 0.8)'; // white, 80% visible

// 1. Make a see-through "canvas" to draw on, covering the whole screen
const canvas = document.createElement('canvas');
canvas.style.cssText =
  'position:fixed; inset:0; pointer-events:none; z-index:9999;';
document.body.appendChild(canvas);
const ctx = canvas.getContext('2d');

// 2. Keep the canvas the same size as the window
function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
resize();
window.addEventListener('resize', resize);

// 3. Create the snowflakes, each with a random position, size and speed
const flakes = [];
for (let i = 0; i < FLAKE_COUNT; i++) {
  flakes.push({
    x: Math.random() * canvas.width,
    y: Math.random() * canvas.height,
    size: Math.random() * MAX_SIZE + 1,
    speed: Math.random() * SPEED + 0.3,
    drift: Math.random() * 1 - 0.5, // little sideways sway
  });
}

// 4. Draw every flake, move it a tiny bit, then repeat — forever
function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = COLOR;

  for (const f of flakes) {
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.size, 0, Math.PI * 2);
    ctx.fill();

    f.y += f.speed;
    f.x += f.drift;

    // fell off the bottom? start again at the top
    if (f.y > canvas.height) {
      f.y = -5;
      f.x = Math.random() * canvas.width;
    }
    // drifted off a side? come back on the other side
    if (f.x > canvas.width) f.x = 0;
    if (f.x < 0) f.x = canvas.width;
  }

  requestAnimationFrame(draw); // "do this again on the next frame"
}
draw();