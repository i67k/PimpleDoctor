// Renders the patient cards, the app icons and the share picture from the running game.
// Usage: npm start, then: NODE_PATH=$(npm root -g) node tools/portraits.mjs http://localhost:8080 [ids...]
import { createRequire } from 'node:module'; import { mkdirSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright'), url = process.argv[2] || 'http://localhost:8080', ids = process.argv.slice(3), out = new URL('../img/patients/', import.meta.url); mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), page = await b.newPage({ viewport: { width: 640, height: 640 } });
page.on('pageerror', (e) => console.error(e.message)); page.on('console', (m) => m.type() === 'error' && console.error(m.text().slice(0, 300)));
await page.goto(url + '/tools/portrait.html');
for (const id of ids) { const data = await page.evaluate((i) => window.shot(i), id); writeFileSync(new URL(id + '.webp', out), Buffer.from(data.split(',')[1], 'base64')); }
await b.close();
