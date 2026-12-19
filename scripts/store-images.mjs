#!/usr/bin/env node
// App Store images: captures the iOS app in the simulator through its screenshot mode
// (apps/web/src/screenshot.tsx), then composes the store screenshots, the contact
// sheets, and the link preview from apps/web/resources/store/template.html in headless
// Chrome. How to run it: apps/web/resources/store/README.md.
//
// Usage: node scripts/store-images.mjs [capture|compose|all] [light|dark]
//   capture  list the licensed cards to leave out, build the debug app, and capture every
//            shot on a fresh iPhone and iPad simulator (needs the network)
//   compose  turn the captures into the store images (no simulator needed)
//   all      both (the default)
// Mac only for capture (Xcode and its simulators); compose needs Chrome or Edge.

import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STORE = path.join(ROOT, 'apps/web/resources/store');
const RAW = path.join(STORE, 'raw');
const BUNDLE_ID = 'com.badc0ffe.bulkbrew';
/** The demo bulk list screenshot mode loads (apps/web/src/screenshot.tsx imports the same file). */
const DEMO_LIST = path.join(ROOT, 'eval/pools/elf-tribe.txt');
/** The card data the iOS build bundles, which screenshot mode keeps. */
const PACK = path.join(ROOT, 'apps/web/public/data/cards.json');
/** Demo cards whose default image comes from a licensed product; screenshot mode leaves them out. */
const LICENSED = path.join(STORE, 'licensed-cards.txt');

const stage = process.argv[2] ?? 'all';
const appearance = process.argv[3] ?? 'light';
if (!['capture', 'compose', 'all'].includes(stage) || !['light', 'dark'].includes(appearance)) {
  console.error('usage: node scripts/store-images.mjs [capture|compose|all] [light|dark]');
  process.exit(2);
}

/**
 * Simulators to capture on: the 6.9-inch iPhone and 13-inch iPad slots. The iPad uses the
 * 125% Text size, so its screens read at the size the store shows them.
 */
const DEVICES = [
  // island: the middle of the Dynamic Island in a capture, which is blank unless a system
  // event draws the island over the status bar for a moment.
  {
    id: 'iphone',
    type: 'com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro-Max',
    island: [660, 95],
    textSize: '100',
  },
  {
    id: 'ipad',
    type: 'com.apple.CoreSimulator.SimDeviceType.iPad-Pro-13-inch-M5-12GB',
    textSize: '125',
  },
];

/**
 * The six images, from the JSON block in template.html, which is their one home. Each names
 * the capture it shows (a shot screenshot.tsx knows), optionally another on the iPad.
 */
const PANELS = JSON.parse(
  /<script type="application\/json" id="panels">([\s\S]*?)<\/script>/.exec(
    readFileSync(path.join(STORE, 'template.html'), 'utf8'),
  )[1],
);
/** The shots a device captures, in store order. Card art is on in every one. */
const shotsFor = (device) => [...new Set(PANELS.map((p) => p[device.id] ?? p.shot))];
/** A capture's file in raw/, as template.html names it. */
const rawFile = (device, shot) => path.join(RAW, `${device.id}-${appearance}-${shot}.png`);

/** The status bar clock: 9:41 local time on a fixed day, since the iPad shows the date. */
const CLOCK = new Date(2027, 0, 12, 9, 41).toISOString();

const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], ...opts });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- capture

async function capture() {
  await listLicensed();
  console.log('building the web app for iOS');
  run('npm', ['run', 'ios'], { cwd: ROOT, stdio: 'inherit' });
  const derived = path.join(tmpdir(), 'bulk-brew-store-build');
  console.log('building the debug app for the simulator');
  run(
    'xcodebuild',
    [
      'build',
      '-quiet',
      '-scheme',
      'App',
      '-configuration',
      'Debug',
      '-destination',
      'generic/platform=iOS Simulator',
      '-derivedDataPath',
      derived,
      'CODE_SIGNING_ALLOWED=NO',
    ],
    { cwd: path.join(ROOT, 'apps/web/ios/App'), stdio: 'inherit' },
  );
  const app = path.join(derived, 'Build/Products/Debug-iphonesimulator/App.app');
  mkdirSync(RAW, { recursive: true });
  for (const device of DEVICES) await captureOn(device, app);
}

/** A new simulator of this type on the newest runtime that has it; deleted afterwards. */
function createSimulator(device) {
  const runtimes = JSON.parse(run('xcrun', ['simctl', 'list', 'runtimes', '-j']))
    .runtimes.filter((r) => r.isAvailable && r.platform === 'iOS')
    .map((r) => r.identifier)
    .reverse();
  for (const runtime of runtimes) {
    try {
      return run(
        'xcrun',
        ['simctl', 'create', `Bulk Brew Store ${device.id}`, device.type, runtime],
        { stdio: ['ignore', 'pipe', 'ignore'] },
      ).trim();
    } catch {
      // This runtime does not run this device; try the next.
    }
  }
  throw new Error(`no runtime can run ${device.type}`);
}

async function captureOn(device, app) {
  const udid = createSimulator(device);
  console.log(`${device.id}: simulator ${udid}`);
  try {
    run('xcrun', ['simctl', 'boot', udid]);
    run('xcrun', ['simctl', 'bootstatus', udid, '-b']);
    // Full-screen apps on the iPad (no window grip, no app name in the status bar) and no
    // battery percentage; SpringBoard reads these at boot, so boot again.
    for (const [key, value] of [
      ['SBMedusaMultitaskingEnabled', 'NO'],
      ['SBChamoisWindowingEnabled', 'NO'],
      ['SBShowBatteryPercentage', 'NO'],
    ]) {
      run('xcrun', [
        'simctl',
        'spawn',
        udid,
        'defaults',
        'write',
        'com.apple.springboard',
        key,
        '-bool',
        value,
      ]);
    }
    run('xcrun', ['simctl', 'shutdown', udid]);
    run('xcrun', ['simctl', 'boot', udid]);
    run('xcrun', ['simctl', 'bootstatus', udid, '-b']);
    run('xcrun', ['simctl', 'ui', udid, 'appearance', appearance]);
    run('xcrun', [
      'simctl',
      'status_bar',
      udid,
      'override',
      '--time',
      CLOCK,
      '--batteryState',
      'discharging',
      '--batteryLevel',
      '100',
      '--wifiMode',
      'active',
      '--wifiBars',
      '3',
      '--cellularMode',
      device.id === 'iphone' ? 'active' : 'notSupported',
      '--cellularBars',
      '4',
      '--dataNetwork',
      'wifi',
      '--operatorName',
      '',
    ]);
    run('xcrun', ['simctl', 'install', udid, app]);
    // The first launch fills the WebView's caches, so every capture after it starts alike.
    await shoot(udid, device, 'pool', undefined);
    for (const shot of shotsFor(device)) {
      const file = rawFile(device, shot);
      for (let attempt = 1; ; attempt++) {
        await shoot(udid, device, shot, file);
        if (!device.island || !islandShowing(file, device.island)) break;
        if (attempt === 3)
          throw new Error(`${device.id}: ${shot}: the Dynamic Island kept showing`);
        console.log(`${device.id}: ${shot}: the Dynamic Island showed a system event; again`);
      }
      console.log(`${device.id}: ${path.relative(ROOT, file)}`);
    }
  } finally {
    run('xcrun', ['simctl', 'shutdown', udid], { stdio: 'ignore' });
    run('xcrun', ['simctl', 'delete', udid], { stdio: 'ignore' });
  }
}

/** Whether a capture shows the Dynamic Island: pure black around its middle. */
function islandShowing(file, [cx, cy]) {
  const { w, channels, pixels } = decodePng(readFileSync(file));
  for (const dx of [-40, 0, 40])
    for (const dy of [-15, 0, 15]) {
      const at = ((cy + dy) * w + cx + dx) * channels;
      if (pixels[at] > 8 || pixels[at + 1] > 8 || pixels[at + 2] > 8) return false;
    }
  return true;
}

/**
 * Launch the app on one shot, wait for the page to log that it is ready, and capture
 * the screen. The launch stays attached to the app's console until then; closing it
 * ends the app, which is what the next launch wants anyway. Ready means every card image
 * on screen has loaded (screenshot.tsx), so a capture never shows a blank card.
 */
async function shoot(udid, device, shot, file) {
  const child = spawn(
    'xcrun',
    [
      'simctl',
      'launch',
      '--console-pty',
      '--terminate-running-process',
      udid,
      BUNDLE_ID,
      '-screenshot',
      shot,
      '-screenshotAppearance',
      appearance,
      '-screenshotArt',
      'on',
      '-screenshotTextSize',
      device.textSize,
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  try {
    const end = Date.now() + 180_000;
    for (;;) {
      if (out.includes(`screenshot ready: ${shot}`)) break;
      const failed = /screenshot failed: .*/.exec(out);
      if (failed) throw new Error(`${device.id}: ${failed[0]}`);
      if (Date.now() > end) throw new Error(`${device.id}: ${shot} never said it was ready`);
      await sleep(250);
    }
    if (file) run('xcrun', ['simctl', 'io', udid, 'screenshot', '--type=png', file]);
  } finally {
    child.kill();
    await sleep(1000);
  }
}

/**
 * Writes licensed-cards.txt: the demo list's cards whose default image, the one the app
 * shows, comes from a Universes Beyond product (another company's characters or world),
 * as Scryfall marks it. Screenshot mode leaves them out, so no store image shows one.
 * Default images change with the card data, so this runs before every capture.
 */
async function listLicensed() {
  const pack = JSON.parse(readFileSync(PACK, 'utf8'));
  const byName = new Map();
  for (const c of pack.cards) {
    byName.set(c.name.toLowerCase(), c);
    if (c.name.includes(' // ')) byName.set(c.name.split(' // ')[0].toLowerCase(), c);
  }
  const names = readFileSync(DEMO_LIST, 'utf8')
    .split('\n')
    .map((line) => /^\d+\s+(.+)$/.exec(line.trim())?.[1])
    .filter(Boolean);
  const byImage = new Map();
  for (const name of names) {
    const card = byName.get(name.toLowerCase());
    if (!card)
      throw new Error(`${name} (${path.relative(ROOT, DEMO_LIST)}) is not in the card data`);
    if (card.img) byImage.set(card.img, name);
  }
  const ids = [...byImage.keys()];
  const licensed = [];
  // Scryfall's collection lookup takes 75 cards a request and asks for a pause between them.
  for (let i = 0; i < ids.length; i += 75) {
    const res = await fetch('https://api.scryfall.com/cards/collection', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'BulkBrewStoreImages/1.0',
      },
      body: JSON.stringify({ identifiers: ids.slice(i, i + 75).map((id) => ({ id })) }),
    });
    if (!res.ok) throw new Error(`Scryfall answered ${res.status} to the collection lookup`);
    const json = await res.json();
    if (json.not_found?.length)
      throw new Error(`Scryfall does not know ${JSON.stringify(json.not_found)}`);
    for (const card of json.data)
      if (card.promo_types?.includes('universesbeyond') || card.security_stamp === 'triangle')
        licensed.push(byImage.get(card.id));
    await sleep(150);
  }
  licensed.sort((a, b) => a.localeCompare(b, 'en'));
  writeFileSync(
    LICENSED,
    [
      '// Written by scripts/store-images.mjs before each capture: demo list cards whose default',
      '// image comes from a licensed (Universes Beyond) product. Screenshot mode leaves them out.',
      ...licensed,
      '',
    ].join('\n'),
  );
  console.log(`${licensed.length} licensed cards left out of the demo list`);
}

// ---------------------------------------------------------------- compose

/**
 * Store image sets at the sizes App Store Connect accepts, as Apple's "Screenshot
 * specifications" page lists them (checked 2026-12-18): 1320 x 2868 for the iPhone with
 * Dynamic Island (large display, 6.9-inch), 1206 x 2622 for the medium display (6.3-inch,
 * the iPhone size the page names as required), and 2064 x 2752 for the 13-inch iPad.
 * The template holds the same sizes; images must have no alpha channel.
 */
const SETS = [
  { name: 'iphone-6.9', w: 1320, h: 2868 },
  { name: 'iphone-6.3', w: 1206, h: 2622 },
  { name: 'ipad-13', w: 2064, h: 2752 },
];
/** Contact sheets for review: the six images in a row, as the store lists them. */
const SHEETS = [
  { set: 'iphone-6.9', file: 'contact-sheet-iphone.png', h: 600 },
  { set: 'ipad-13', file: 'contact-sheet-ipad.png', h: 440 },
];
const SHEET_PAD = 40;
const SHEET_GAP = 20;
/** DevTools port for the browser; smoke-web.mjs uses 9333. */
const CDP_PORT = 9345;

const BROWSERS = [
  process.env.BULK_BREW_BROWSER,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean);

async function compose() {
  const browser = await startBrowser();
  const template = pathToFileURL(path.join(STORE, 'template.html')).href;
  const render = async (query, w, h, out) => {
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, await browser.shot(`${template}?${query}`, w, h));
    const info = run('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', '-g', 'hasAlpha', out]);
    const got = (key) => /:\s*(\S+)/.exec(info.split('\n').find((l) => l.includes(key)) ?? '')?.[1];
    if (
      got('pixelWidth') !== String(w) ||
      got('pixelHeight') !== String(h) ||
      got('hasAlpha') !== 'no'
    )
      throw new Error(`${out}: expected ${w} x ${h} with no alpha, got ${info}`);
    console.log(path.relative(ROOT, out));
  };
  // The dark set goes beside the light one, which is the set the store gets.
  const suffix = appearance === 'dark' ? '-dark' : '';
  try {
    for (const set of SETS)
      for (let n = 1; n <= 6; n++)
        await render(
          `set=${set.name}&n=${n}&mode=${appearance}`,
          set.w,
          set.h,
          path.join(STORE, 'screenshots', set.name + suffix, `0${n}.png`),
        );
    for (const sheet of SHEETS) {
      const set = SETS.find((s) => s.name === sheet.set);
      const w = Math.round(2 * SHEET_PAD + 6 * ((sheet.h * set.w) / set.h) + 5 * SHEET_GAP);
      await render(
        `sheet=${sheet.set}&h=${sheet.h}&pad=${SHEET_PAD}&gap=${SHEET_GAP}&mode=${appearance}`,
        w,
        sheet.h + 2 * SHEET_PAD,
        path.join(STORE, sheet.file.replace('.png', `${suffix}.png`)),
      );
    }
    if (!suffix)
      await render(
        'preview=1&mode=light',
        1200,
        630,
        path.join(ROOT, 'apps/web/public/social-preview.png'),
      );
  } finally {
    await browser.close();
  }
}

/**
 * Headless Chrome or Edge over the DevTools protocol, as scripts/smoke-web.mjs drives it
 * (its --screenshot flag crashes on the headless Mac). shot() renders a page at exactly
 * w by h pixels and returns the PNG, once the page has set its title to "ready".
 */
async function startBrowser() {
  const exe = BROWSERS.find((p) => existsSync(p));
  if (!exe) throw new Error('No Chrome or Edge found. Set BULK_BREW_BROWSER to its executable.');
  const profile = mkdtempSync(path.join(tmpdir(), 'bulk-brew-store-'));
  const proc = spawn(
    exe,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--no-first-run',
      '--allow-file-access-from-files',
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${profile}`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  let target;
  for (let i = 0; i < 80 && !target; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
      target = list.find((t) => t.type === 'page');
    } catch {
      // still starting
    }
    if (!target) await sleep(250);
  }
  if (!target) throw new Error('the browser did not start');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let nextId = 1;
  const pending = new Map();
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    if (msg.error) p.reject(new Error(msg.error.message));
    else p.resolve(msg.result);
  };
  const send = (method, params = {}) => {
    const id = nextId++;
    ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
  };
  const title = async () =>
    (await send('Runtime.evaluate', { expression: 'document.title', returnByValue: true })).result
      .value;
  return {
    async shot(url, w, h) {
      await send('Emulation.setDeviceMetricsOverride', {
        width: w,
        height: h,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await send('Page.navigate', { url });
      for (let i = 0; ; i++) {
        await sleep(100);
        const t = await title().catch(() => '');
        if (t === 'ready') break;
        if (t === 'failed' || i > 300) throw new Error(`${url} did not render (${t})`);
      }
      // A beat for the last paint after the images decoded.
      await sleep(300);
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      return dropAlpha(Buffer.from(data, 'base64'));
    },
    async close() {
      ws.close();
      const exited = new Promise((r) => (proc.exitCode === null ? proc.once('exit', r) : r()));
      proc.kill();
      await exited;
      rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}

/**
 * The PNG as 8-bit RGB. Chrome's screenshots carry an alpha channel, which App Store
 * Connect refuses; every pixel here is opaque, so dropping it changes nothing on screen.
 */
function dropAlpha(png) {
  const { w, h, channels, pixels, ihdr } = decodePng(png);
  if (channels === 3) return png;
  const rgbStride = w * 3;
  const out = Buffer.alloc(h * (1 + rgbStride));
  let prevRgb = Buffer.alloc(rgbStride);
  let rgb = Buffer.alloc(rgbStride);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) pixels.copy(rgb, x * 3, (y * w + x) * 4, (y * w + x) * 4 + 3);
    // Written with the Up filter, which suits flat interface pictures.
    const o = y * (1 + rgbStride);
    out[o] = 2;
    for (let x = 0; x < rgbStride; x++) out[o + 1 + x] = (rgb[x] - prevRgb[x]) & 255;
    [prevRgb, rgb] = [rgb, prevRgb];
  }
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
    return Buffer.concat([head, data, crc]);
  };
  const header = Buffer.from(ihdr);
  header[9] = 2;
  return Buffer.concat([
    png.subarray(0, 8),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(out, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** The pixels of an 8-bit, non-interlaced RGB or RGBA PNG, row after row, unfiltered. */
function decodePng(png) {
  let ihdr;
  const idat = [];
  for (let off = 8; off < png.length;) {
    const len = png.readUInt32BE(off);
    const type = png.toString('ascii', off + 4, off + 8);
    const data = png.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') ihdr = data;
    else if (type === 'IDAT') idat.push(data);
    off += 12 + len;
  }
  const [w, h] = [ihdr.readUInt32BE(0), ihdr.readUInt32BE(4)];
  const [depth, color, interlace] = [ihdr[8], ihdr[9], ihdr[12]];
  const channels = { 2: 3, 6: 4 }[color];
  if (!channels || depth !== 8 || interlace !== 0)
    throw new Error(`unexpected PNG: color type ${color}, depth ${depth}, interlace ${interlace}`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * channels;
  const pixels = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    // Undo the row's filter (PNG specification, section 9).
    const at = y * (stride + 1);
    const filter = raw[at];
    const row = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? pixels[row + x - channels] : 0;
      const b = y ? pixels[row - stride + x] : 0;
      const c = y && x >= channels ? pixels[row - stride + x - channels] : 0;
      let v = raw[at + 1 + x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      pixels[row + x] = v & 255;
    }
  }
  return { w, h, channels, pixels, ihdr };
}

if (stage !== 'compose') await capture();
if (stage !== 'capture') await compose();
