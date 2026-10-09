/**
 * Генератор PNG-иконок PWA (SPEC, этап 4).
 *
 * Manifest должен отдавать raster-иконки 192/512 — SVG принимают не все
 * лаунчеры и магазины. Геометрия повторяет `public/icons/icon.svg` и
 * `icon-maskable.svg` (фигуры описаны теми же координатами в системе viewBox
 * 512×512), поэтому оба формата выглядят одинаково.
 *
 * Растеризация — по полю расстояния до скруглённого прямоугольника с
 * аналитическим сглаживанием, кодирование PNG — вручную поверх zlib.
 *
 * Запуск: `npm run icons:gen`.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { deflateSync } from "node:zlib";

type Rgba = [number, number, number, number];

type Box = {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
  fill: Rgba;
  /** Обводка шириной `width`, проведённая по центру контура фигуры. */
  stroke?: { color: Rgba; width: number };
};

/** Поле viewBox обеих SVG-иконок. */
const VIEW = 512;

function hex(color: string): Rgba {
  const value = color.replace("#", "");
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
    255,
  ];
}

const BACKDROP = hex("#0b0f17");

/** Карточка задачи с обводкой — центр композиции. */
const CARD: Box = {
  x: 72,
  y: 72,
  w: 368,
  h: 368,
  r: 64,
  fill: hex("#111827"),
  stroke: { color: hex("#1f2937"), width: 8 },
};

/** Три строки списка: квадрат-чекбокс + текстовая полоса. */
const ROWS: Box[] = [
  { x: 128, y: 150, w: 36, h: 36, r: 10, fill: hex("#22c55e") },
  { x: 184, y: 158, w: 200, h: 20, r: 10, fill: hex("#e5e7eb") },
  { x: 128, y: 238, w: 36, h: 36, r: 10, fill: hex("#6366f1") },
  { x: 184, y: 246, w: 160, h: 20, r: 10, fill: hex("#9ca3af") },
  { x: 128, y: 326, w: 36, h: 36, r: 10, fill: hex("#374151") },
  { x: 184, y: 334, w: 120, h: 20, r: 10, fill: hex("#6b7280") },
];

/** Масштабирование относительно центра — то же, что `transform` в maskable SVG. */
function scaled(boxes: Box[], scale: number): Box[] {
  const center = VIEW / 2;
  return boxes.map((box) => ({
    ...box,
    x: center + (box.x - center) * scale,
    y: center + (box.y - center) * scale,
    w: box.w * scale,
    h: box.h * scale,
    r: box.r * scale,
    stroke: box.stroke
      ? { color: box.stroke.color, width: box.stroke.width * scale }
      : undefined,
  }));
}

function iconShapes(maskable: boolean): Box[] {
  if (maskable) {
    // У maskable сплошной фон по всему квадрату, контент — в зоне безопасности.
    return [{ x: 0, y: 0, w: VIEW, h: VIEW, r: 0, fill: BACKDROP }, ...scaled([CARD, ...ROWS], 0.62)];
  }
  return [{ x: 0, y: 0, w: VIEW, h: VIEW, r: 96, fill: BACKDROP }, CARD, ...ROWS];
}

/** Расстояние до скруглённого прямоугольника: < 0 — внутри фигуры. */
function sdRoundBox(px: number, py: number, box: Box): number {
  const halfW = box.w / 2;
  const halfH = box.h / 2;
  const r = Math.min(box.r, halfW, halfH);
  const qx = Math.abs(px - (box.x + halfW)) - halfW + r;
  const qy = Math.abs(py - (box.y + halfH)) - halfH + r;
  const ax = Math.max(qx, 0);
  const ay = Math.max(qy, 0);
  return Math.sqrt(ax * ax + ay * ay) + Math.min(Math.max(qx, qy), 0) - r;
}

/** Покрытие пикселя фигурой: обводка — кольцо вокруг контура, заливка — внутри. */
function coverage(px: number, py: number, box: Box, pixelSize: number): number {
  const distance = sdRoundBox(px, py, box);
  const signed = box.stroke ? Math.abs(distance) - box.stroke.width / 2 : distance;
  const value = 0.5 - signed / pixelSize;
  return value <= 0 ? 0 : value >= 1 ? 1 : value;
}

/**
 * Растеризация в RGBA: композитинг premultiplied source-over, затем
 * перевод к straight-каналам, которых ждёт PNG.
 */
function render(size: number, shapes: Box[]): Buffer {
  const pixelSize = VIEW / size;
  const rgba = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const px = (x + 0.5) * pixelSize;
      const py = (y + 0.5) * pixelSize;

      let alpha = 0;
      let red = 0;
      let green = 0;
      let blue = 0;

      for (const box of shapes) {
        // Пропускаем фигуры, чей охват пикселя не может быть ненулевым:
        // обводка выходит за пределы прямоугольника на половину своей ширины.
        const pad = (box.stroke ? box.stroke.width / 2 : 0) + 1;
        if (
          px < box.x - pad ||
          px > box.x + box.w + pad ||
          py < box.y - pad ||
          py > box.y + box.h + pad
        ) {
          continue;
        }
        const cov = coverage(px, py, box, pixelSize);
        if (cov <= 0) continue;
        const rest = 1 - cov;
        alpha = cov + alpha * rest;
        red = box.fill[0] * cov + red * rest;
        green = box.fill[1] * cov + green * rest;
        blue = box.fill[2] * cov + blue * rest;
      }

      const offset = (y * size + x) * 4;
      if (alpha > 0) {
        rgba[offset] = Math.min(255, Math.round(red / alpha));
        rgba[offset + 1] = Math.min(255, Math.round(green / alpha));
        rgba[offset + 2] = Math.min(255, Math.round(blue / alpha));
      }
      rgba[offset + 3] = Math.round(alpha * 255);
    }
  }

  return rgba;
}

// ---------- PNG ----------

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let value = n;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[n] = value >>> 0;
  }
  return table;
})();

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const header = Buffer.alloc(4);
  header.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([header, typeBuffer, data, crc]);
}

function encodePng(size: number, rgba: Buffer): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.writeUInt8(8, 8); // bit depth
  header.writeUInt8(6, 9); // RGBA
  header.writeUInt8(0, 10); // deflate
  header.writeUInt8(0, 11); // adaptive filtering
  header.writeUInt8(0, 12); // no interlace

  // Каждая строка: байт фильтра (0 = none) + пиксели.
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  return Buffer.concat([
    PNG_SIGNATURE,
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const TARGETS: { file: string; size: number; maskable: boolean }[] = [
  { file: "icon-192.png", size: 192, maskable: false },
  { file: "icon-512.png", size: 512, maskable: false },
  { file: "icon-maskable-192.png", size: 192, maskable: true },
  { file: "icon-maskable-512.png", size: 512, maskable: true },
  // Apple touch: 180×180, сплошной фон (iOS сам скругляет), как maskable.
  { file: "apple-touch-icon.png", size: 180, maskable: true },
];

const outDir = path.resolve(process.cwd(), "public", "icons");
mkdirSync(outDir, { recursive: true });

for (const target of TARGETS) {
  const targetPath = path.resolve(outDir, target.file);
  const png = encodePng(target.size, render(target.size, iconShapes(target.maskable)));
  writeFileSync(targetPath, png);
  console.log(`[icons:gen] ${path.relative(process.cwd(), targetPath)} — ${(png.length / 1024).toFixed(1)} КБ`);
}
