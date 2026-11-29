// ファビコンとアプリアイコン (docs/icons/*.png) を作る補助スクリプト。
// 図柄は記事詳細の「済」の朱印 (style.css の .seal) と同じ二重の丸に「霞」の字を入れたもの。
// 字を手元のフォント (ヒラギノ明朝) で描くため、macOS の Quick Look (qlmanage) で SVG を PNG にする。
// 図柄を変えたときだけ macOS で実行し、できた PNG をコミットする。
//
//   node scripts/make-icons.mjs
//
// 大きく描いてから sips で縮める (縮めたほうが小さいサイズの字がなめらかになるため) 。
// Quick Look は地を白で塗るため、ファビコンは丸の外を透明にしてから縮める。
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { deflateSync, inflateSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'docs', 'icons');

const SEAL = '#c0392b';
const PAPER = '#ffffff';
const FONT = `"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif`;

// アプリアイコン: 白地に朱色の二重の丸と「霞」。.seal と同じく少し傾ける。
// 丸の外周 (半径 198) は、Android のマスカブルアイコンの安全域 (半径 204.8) に収める
const appIcon = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="${PAPER}"/>
  <g transform="rotate(-12 256 256)">
    <circle cx="256" cy="256" r="189" fill="none" stroke="${SEAL}" stroke-width="18"/>
    <circle cx="256" cy="256" r="156" fill="none" stroke="${SEAL}" stroke-width="12"/>
    <text x="256" y="256" fill="${SEAL}" font-family='${FONT}' font-weight="700" font-size="196"
      text-anchor="middle" dominant-baseline="central">霞</text>
  </g>
</svg>`;

// ファビコン: タブの小さな枠でも読めるよう、朱色で塗った丸に白い「霞」を抜く。地は透明
const favicon = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <circle cx="256" cy="256" r="256" fill="${SEAL}"/>
  <text x="256" y="262" fill="${PAPER}" font-family='${FONT}' font-weight="700" font-size="360"
    text-anchor="middle" dominant-baseline="central">霞</text>
</svg>`;

const RENDER = 1024;
const OUTPUTS = [
  { svg: appIcon, file: 'apple-touch-icon.png', size: 180 },
  { svg: appIcon, file: 'icon-192.png', size: 192 },
  { svg: appIcon, file: 'icon-512.png', size: 512 },
  { svg: favicon, file: 'favicon-32.png', size: 32, round: true },
  { svg: favicon, file: 'favicon-16.png', size: 16, round: true },
];

function render(svg, name, work) {
  const file = join(work, `${name}.svg`);
  writeFileSync(file, svg.replace('<svg ', `<svg width="${RENDER}" height="${RENDER}" `));
  execFileSync('qlmanage', ['-t', '-s', String(RENDER), '-o', work, file], { stdio: 'ignore' });
  const png = `${file}.png`;
  if (!existsSync(png)) throw new Error(`${name}.svg を PNG にできませんでした`);
  return png;
}

/** 8ビット RGBA、インターレースなしの PNG を読む。Quick Look が書き出す形式だけを扱う */
function readPng(file) {
  const buf = readFileSync(file);
  const idat = [];
  let width, height;
  for (let i = 8; i < buf.length;) {
    const length = buf.readUInt32BE(i);
    const type = buf.toString('ascii', i + 4, i + 8);
    const data = buf.subarray(i + 8, i + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8 || data[9] !== 6 || data[12] !== 0) throw new Error(`${file} は 8ビット RGBA の PNG ではありません`);
    }
    if (type === 'IDAT') idat.push(data);
    i += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? pixels[y * stride + x - 4] : 0;
      const b = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      const c = x >= 4 && y > 0 ? pixels[(y - 1) * stride + x - 4] : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const predictor = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
      pixels[y * stride + x] = (line[x] + predictor) & 0xff;
    }
  }
  return { width, height, pixels };
}

function writePng(file, { width, height, pixels }) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes) => {
    let c = 0xffffffff;
    for (const byte of bytes) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  writeFileSync(file, Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]));
}

/** 画像いっぱいの丸の外を透明にする。縁は 4×4 の点で覆う割合を求め、朱色の半透明にする */
function cutCircle(file) {
  const image = readPng(file);
  const { width, pixels } = image;
  const r = width / 2;
  const seal = [1, 3, 5].map((i) => parseInt(SEAL.slice(i, i + 2), 16));
  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) {
      const d = Math.hypot(x + 0.5 - r, y + 0.5 - r);
      if (d < r - 1) continue;
      let inside = 0;
      for (let sy = 0; sy < 4; sy++) {
        for (let sx = 0; sx < 4; sx++) if (Math.hypot(x + (sx + 0.5) / 4 - r, y + (sy + 0.5) / 4 - r) <= r) inside++;
      }
      const i = (y * width + x) * 4;
      pixels.set([...seal, Math.round((inside / 16) * 255)], i);
    }
  }
  writePng(file, image);
}

function main() {
  const work = mkdtempSync(join(tmpdir(), 'kd-icons-'));
  mkdirSync(OUT, { recursive: true });
  try {
    const big = new Map();
    for (const { svg, round } of OUTPUTS) {
      if (big.has(svg)) continue;
      const png = render(svg, `big-${big.size}`, work);
      if (round) cutCircle(png);
      big.set(svg, png);
    }
    for (const { svg, file, size } of OUTPUTS) {
      execFileSync('sips', ['-z', String(size), String(size), big.get(svg), '--out', join(OUT, file)], { stdio: 'ignore' });
      console.log(`docs/icons/${file} (${size}×${size})`);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

main();
