import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const rawDir = path.join(root, 'src', 'data', 'raw');
const imgDir = path.join(root, 'public', 'images');

const dataFiles = [
  'pilots.json',
  'upgrades.json',
  'conditions.json',
  'reference-cards.json',
  'damage-deck-core.json',
  'damage-deck-core-tfa.json',
  'damage-deck-rebel-transport.json',
  'sources.json',
];

let missing = [];
let checked = 0;

for (const file of dataFiles) {
  const full = path.join(rawDir, file);
  const records = JSON.parse(fs.readFileSync(full, 'utf8'));
  for (const item of records) {
    for (const key of ['image', 'thumb']) {
      if (item[key]) {
        checked += 1;
        const resolvedImgDir = path.resolve(imgDir);
        const target = path.resolve(imgDir, item[key]);
        if (!target.startsWith(resolvedImgDir + path.sep)) {
          missing.push(`${file} -> path traversal rejected: ${item[key]}`);
          continue;
        }
        if (!fs.existsSync(target)) {
          missing.push(`${file} -> ${item.name ?? item.title ?? item.id}: ${item[key]}`);
        }
      }
    }
  }
}

const obstaclesDir = path.join(imgDir, 'obstacles');
const obstacleCount = fs.existsSync(obstaclesDir)
  ? fs.readdirSync(obstaclesDir).filter((f) => f.endsWith('.png')).length
  : 0;

if (obstacleCount !== 18) {
  missing.push(`Expected 18 obstacle PNGs in public/images/obstacles, found ${obstacleCount}`);
}

if (missing.length > 0) {
  console.error(`Asset verification failed (${missing.length} issues):`);
  for (const m of missing.slice(0, 25)) {
    console.error(`  - ${m}`);
  }
  process.exit(1);
}

console.log(`Asset verification passed: ${checked} image references + ${obstacleCount} obstacles verified.`);
