#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { dataPath } from './city-lib.mjs';
import { packFine, unpackFine } from '../src/terrain-fine.js';

const RIVER_SURFACE_M = 1;
const RIVER_BELOW_M = 1.6;

const [mode, file] = process.argv.slice(2);
const target = dataPath('terrain-fine.bin.gz');
const fine = unpackFine(gunzipSync(readFileSync(target)));

if (mode === '--grid' && file) {
  writeFileSync(file, JSON.stringify({ bbox: fine.bbox, cols: fine.cols, rows: fine.rows }));
  console.log(`wrote ${file}: ${fine.cols} x ${fine.rows}`);
} else if (mode === '--merge' && file) {
  const { nodes, heights, weights } = JSON.parse(readFileSync(file, 'utf8'));
  let moved = 0;
  nodes.forEach((node, i) => {
    const measured = heights[i] < RIVER_BELOW_M ? RIVER_SURFACE_M : heights[i];
    const before = fine.heights[node];
    fine.heights[node] = before + (measured - before) * weights[i];
    moved += Math.abs(fine.heights[node] - before);
  });
  const packed = gzipSync(packFine(fine), { level: 9 });
  writeFileSync(target, packed);
  console.log(`merged ${nodes.length} nodes, mean move ${(moved / nodes.length).toFixed(1)} m, ${packed.length} B gzip`);
} else {
  console.error('usage: merge-lidar.mjs --grid GRID.json | --merge SAMPLES.json');
  process.exit(1);
}
