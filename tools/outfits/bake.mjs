// Headless (muted) bake: node tools/outfits/bake.mjs [devServerUrl]
// Needs puppeteer-core and Google Chrome; writes the outfit WebPs into
// public/assets/characters/outfits/ (and _regions.png, a debug map, next to this script).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import puppeteer from 'puppeteer-core';
const here = path.dirname(fileURLToPath(import.meta.url));
const url = (process.argv[2] || 'http://localhost:5174') + '/tools/outfits/bake.html';
const outDir = path.resolve(here, '../../public/assets/characters/outfits');
fs.mkdirSync(outDir, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new',
  args: ['--mute-audio'],
});
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('pageerror:', e.message));
await page.goto(url);
await page.waitForFunction(() => window.bakeResult, { timeout: 120000 });
const res = await page.evaluate(() => window.bakeResult);
console.log('size', res.size, 'texel classes', res.counts);
for (const [name, dataUrl] of Object.entries(res.files)) {
  const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
  const file = name.startsWith('_') ? path.join(here, name) : path.join(outDir, name);
  fs.writeFileSync(file, buf);
  console.log(path.relative(process.cwd(), file), buf.length);
}
await browser.close();
