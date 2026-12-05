import fs from 'node:fs';

export const PACING = JSON.parse(fs.readFileSync(new URL('../config/pacing.json', import.meta.url), 'utf8'));

export function between([min, max]) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

export const sleep = (ms) => new Promise(r => setTimeout(r, ms));
