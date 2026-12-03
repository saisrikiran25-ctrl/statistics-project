// Opening sequence: statistics "digital rain" that settles into a map of India. Plays on every page load.
import { useEffect, useRef, useState } from 'react';
import { ISLANDS, MAINLAND } from './indiaOutline';

// Digits and statistical notation, in place of the film's katakana.
const GLYPHS = [...'0123456789012345678901234567890123456789ΣΠμσβαχρλθφΔ√∑∫∂±×÷≈≠≤≥∞%‰πηντεκγδωx=+-<>|:.*PNQRHZFnr²³½']; 
const END = 7900;
const TITLE_AT = 4500; // ms until the overlay starts to leave
const LEAVE = 700;
const CYAN = 0, WHITE = 1, RUST = 2, HEAD = 3;
const COLOURS = ['#38e0c8', '#eafffb', '#ff9a62', '#d9fffa']; // HEAD glows

const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t); };
const easeIn = (v: number) => { const t = clamp(v); return t * t * t; };

// Longitude is narrowed by cos(latitude) so the country keeps its familiar shape.
const K = Math.cos((22 * Math.PI) / 180);
const XS = MAINLAND.map(([lon]) => lon * K);
const YS = MAINLAND.map(([, lat]) => lat);
const BOX = { left: Math.min(...XS), right: Math.max(...XS), top: Math.max(...YS), bottom: 6.8 };

interface Cell { x: number; y: number; start: number; land: number; glyph: number; colour: number; phase: number }
interface Drop { x: number; speed: number; offset: number; length: number; depth: number; column: number }

/** Repeatable scatter, so each square of the screen keeps its own symbol until it flickers. */
const hash = (a: number, b: number, c: number) => (((a * 73856093) ^ (b * 19349663) ^ (c * 83492791)) >>> 0) % GLYPHS.length;

function build(width: number, height: number, ratio: number) {
  const mapHeight = Math.min(height * 0.72, (width * 0.9 * (BOX.top - BOX.bottom)) / (BOX.right - BOX.left));
  const unit = mapHeight / (BOX.top - BOX.bottom);
  const left = (width - (BOX.right - BOX.left) * unit) / 2;
  const top = height * 0.46 - mapHeight / 2;
  const project = ([lon, lat]: [number, number]): [number, number] =>
    [left + (lon * K - BOX.left) * unit, top + (BOX.top - lat) * unit];

  const outline = new Path2D();
  MAINLAND.forEach((p, i) => { const [x, y] = project(p); if (i) outline.lineTo(x, y); else outline.moveTo(x, y); });
  outline.closePath();
  const points = MAINLAND.map(project);
  const perimeter = points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length];
    return sum + Math.hypot(q[0] - p[0], q[1] - p[1]);
  }, 0);

  // One glyph per grid square inside the outline; the south settles first, so the map builds upwards.
  const size = Math.max(6, Math.round(mapHeight / 70));
  const probe = document.createElement('canvas').getContext('2d')!;
  const cells: Cell[] = [];
  const add = (x: number, y: number) => {
    const rise = clamp(1 - (y - top) / mapHeight);
    const land = 2300 + rise * 1900 + Math.random() * 500;
    const roll = Math.random();
    cells.push({
      x, y, land, start: land - 700 - Math.random() * 600, glyph: (Math.random() * GLYPHS.length) | 0,
      colour: roll > 0.96 ? RUST : roll > 0.88 ? WHITE : CYAN, phase: Math.random() * Math.PI * 2,
    });
  };
  for (let y = top; y <= top + mapHeight; y += size)
    for (let x = left; x <= left + (BOX.right - BOX.left) * unit; x += size)
      if (probe.isPointInPath(outline, x, y)) add(x, y);
  ISLANDS.forEach((p) => add(...project(p)));

  // Glyphs are drawn once and then copied, which keeps every frame cheap.
  const atlas = (px: number, mirrored = false) => {
    const box = Math.ceil(px * 2);
    const sheet = document.createElement('canvas');
    sheet.width = box * ratio * GLYPHS.length;
    sheet.height = box * ratio * COLOURS.length;
    const g = sheet.getContext('2d')!;
    g.scale(ratio, ratio);
    g.font = `600 ${px}px 'IBM Plex Mono', monospace`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    COLOURS.forEach((colour, row) => {
      g.fillStyle = colour;
      g.shadowColor = '#2be8ff';
      g.shadowBlur = row === HEAD ? px * 0.7 * ratio : 0;
      GLYPHS.forEach((ch, i) => {
        g.save();
        g.translate(i * box + box / 2, row * box + box / 2);
        if (mirrored && i % 3 === 0) g.scale(-1, 1); // some symbols run backwards, as in the film
        g.fillText(ch, 0, 0);
        g.restore();
      });
    });
    return (ctx: CanvasRenderingContext2D, glyph: number, colour: number, x: number, y: number, scale = 1) =>
      ctx.drawImage(sheet, glyph * box * ratio, colour * box * ratio, box * ratio, box * ratio,
        x - (box * scale) / 2, y - (box * scale) / 2, box * scale, box * scale);
  };

  const gap = width < 600 ? 13 : 16;
  const drops: Drop[] = [];
  for (let column = 0; column < Math.ceil(width / gap); column++)
    for (let n = 0; n < 2; n++) // two streams share a column
      drops.push({
        column, x: column * gap + gap / 2, speed: 0.16 + Math.random() * 0.42, offset: Math.random() * 6000,
        length: 12 + ((Math.random() * 22) | 0), depth: n ? 0.25 + Math.random() * 0.35 : 0.6 + Math.random() * 0.4,
      });

  return {
    width, height, gap, drops, cells, outline, perimeter, size, project,
    mapTop: top, mapHeight, rainGlyph: atlas(gap * 0.95, true), mapGlyph: atlas(size * 1.12),
  };
}

type Scene = ReturnType<typeof build>;

function draw(ctx: CanvasRenderingContext2D, s: Scene, t: number) {
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#04121a';
  ctx.fillRect(0, 0, s.width, s.height);

  // Digital rain: symbols stay put on a grid while a glowing head sweeps down and leaves a fading trail.
  const rain = smooth(t / 400) * (1 - 0.84 * smooth((t - 2800) / 2200));
  for (const d of s.drops) {
    const rows = Math.ceil(s.height / s.gap) + d.length;
    const head = Math.floor((t * d.speed + d.offset) / s.gap) % rows;
    for (let n = 0; n < d.length; n++) {
      const row = head - n;
      if (row < 0 || row * s.gap > s.height) continue;
      ctx.globalAlpha = rain * d.depth * (n === 0 ? 1 : Math.pow(1 - n / d.length, 1.4) * 0.9);
      // Each symbol changes now and then on its own beat; the head changes constantly.
      const beat = Math.floor(t / (n === 0 ? 70 : 260 + ((row * 37 + d.column * 91) % 900)));
      s.rainGlyph(ctx, hash(d.column, row, beat), n === 0 ? HEAD : n === 1 ? WHITE : CYAN, d.column * s.gap + s.gap / 2, row * s.gap);
    }
  }
  const tick = (t / 90) | 0;

  // A soft light gathers behind the country.
  const glow = smooth((t - 3200) / 1800);
  if (glow) {
    const cy = s.mapTop + s.mapHeight / 2;
    const light = ctx.createRadialGradient(s.width / 2, cy, 0, s.width / 2, cy, s.mapHeight * 0.7);
    light.addColorStop(0, 'rgba(0,150,135,.30)');
    light.addColorStop(1, 'rgba(0,150,135,0)');
    ctx.globalAlpha = glow;
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, s.width, s.height);
  }

  // Map glyphs fall into place, flash, then shimmer under a passing scan line.
  const scan = s.mapTop + s.mapHeight * (1.15 - 1.3 * clamp((t - 4900) / 1300));
  for (const c of s.cells) {
    if (t < c.start) continue;
    const p = (t - c.start) / (c.land - c.start);
    if (p < 1) {
      const from = -40 - (c.phase / 6.3) * s.height * 0.3;
      const y = from + (c.y - from) * easeIn(p);
      ctx.globalAlpha = 0.25 + 0.6 * p;
      s.mapGlyph(ctx, (c.glyph + tick) % GLYPHS.length, c.colour, c.x, y);
      continue;
    }
    const flash = 1 - clamp((t - c.land) / 450);
    const sweep = t > 4900 ? clamp(1 - Math.abs(c.y - scan) / (s.size * 6)) : 0;
    ctx.globalAlpha = clamp(0.62 + 0.18 * Math.sin(t / 380 + c.phase) + flash * 0.4 + sweep * 0.5);
    const glyph = (c.glyph + (((t / 700 + c.phase) | 0) % 5)) % GLYPHS.length;
    s.mapGlyph(ctx, glyph, flash > 0.45 || sweep > 0.6 ? HEAD : c.colour, c.x, c.y, 1 + flash * 0.5);
  }

  // The border draws itself around the finished shape.
  const line = smooth((t - 3900) / 1600);
  if (line) {
    ctx.setLineDash([s.perimeter * line, s.perimeter]);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#7dffe9';
    for (const [width, alpha] of [[9, 0.1], [4, 0.24], [1.4, 0.95]]) {
      ctx.globalAlpha = alpha;
      ctx.lineWidth = width;
      ctx.stroke(s.outline);
    }
    ctx.setLineDash([]);
  }
  ctx.globalAlpha = 1;
}

const TITLE = 'ADVANCED STATISTICS PROJECT';

/** The heading decodes left to right: each letter churns through symbols, then locks. */
function Title({ time }: { time: number }) {
  // Driven by the film's own clock, so it always finishes before the film does, however slow the machine.
  const shown = time >= TITLE_AT;
  const frame = Math.floor(time / 60);
  const locked = Math.floor((time - TITLE_AT - 250) / 55);
  let at = 0;
  return (
    <div className={shown ? 'intro-title shown' : 'intro-title'}>
      <p>
        <span className="sr">Advanced Statistics Project</span>
        {TITLE.split(' ').map((word) => {
          const from = at;
          at += word.length + 1;
          return (
            <span className="word" key={word} aria-hidden="true">
              {[...word].map((letter, i) => {
                const n = from + i;
                const done = n < locked;
                return (
                  <span key={n} className={done ? (n > locked - 3 && locked < TITLE.length ? 'fresh' : undefined) : 'churn'}>
                    {done ? letter : GLYPHS[(n * 29 + frame * 13) % GLYPHS.length]}
                  </span>
                );
              })}
            </span>
          );
        })}
        <span className="caret" aria-hidden="true" />
      </p>
    </div>
  );
}

export default function Intro({ reveal, done }: { reveal: () => void; done: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [leaving, setLeaving] = useState(false);
  const [time, setTime] = useState(0); // film clock, rounded to the title's beat

  useEffect(() => {
    document.getElementById('boot')?.remove();
    document.documentElement.classList.add('intro-open');
    const el = canvas.current!;
    const ctx = el.getContext('2d')!;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let scene: Scene;
    let frame = 0;
    let began = 0;
    let last = 0;
    let clock = still ? END : 0;

    const size = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      el.width = window.innerWidth * ratio;
      el.height = window.innerHeight * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      scene = build(window.innerWidth, window.innerHeight, ratio);
      if (still) draw(ctx, scene, END);
    };
    const step = (now: number) => {
      // Advance by capped steps, so a busy moment pauses the film instead of jumping ahead.
      clock += began ? Math.min(now - last, 50) : 0;
      began ||= now;
      last = now;
      draw(ctx, scene, clock);
      if (clock >= TITLE_AT) setTime(Math.floor(clock / 60) * 60);
      if (clock >= END) setLeaving(true);
      if (clock < END + LEAVE) frame = requestAnimationFrame(step);
    };

    let timer = 0;
    let cancelled = false;
    // Wait briefly for the bundled font so the first glyphs are crisp.
    Promise.race([
      document.fonts?.load("600 16px 'IBM Plex Mono'"),
      new Promise((r) => setTimeout(r, 400)),
    ]).finally(() => {
      if (cancelled) return;
      size();
      window.addEventListener('resize', size);
      if (still) {
        setTime(END);
        timer = window.setTimeout(() => setLeaving(true), 1600);
      } else frame = requestAnimationFrame(step);
    });
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setLeaving(true);
    window.addEventListener('keydown', key);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      window.removeEventListener('resize', size);
      window.removeEventListener('keydown', key);
      document.documentElement.classList.remove('intro-open');
    };
  }, []);

  useEffect(() => {
    if (!leaving) return;
    reveal(); // the app mounts only now, so nothing competes with the animation
    const timer = setTimeout(done, LEAVE);
    return () => clearTimeout(timer);
  }, [leaving, reveal, done]);

  return (
    <div className={leaving ? 'intro leaving' : 'intro'} role="dialog" aria-modal="true" aria-label="Introduction">
      <canvas ref={canvas} aria-hidden="true" />
      <Title time={time} />
      <button className="intro-skip" onClick={() => setLeaving(true)}>Skip intro</button>
    </div>
  );
}
