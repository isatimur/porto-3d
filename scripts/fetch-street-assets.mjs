import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const OUT = join(ROOT, 'public/street');
const CACHE = resolve(process.argv[2] ?? join(ROOT, 'data/.cache/street'));
const API = 'https://api.polyhaven.com/files/';

const TEXTURES = {
  ashlar: { id: 'medieval_blocks_03', size: '2k', quality: 82 },
  paving: { id: 'large_grey_tiles', size: '2k', quality: 82 },
  granite: { id: 'granite_tile_03', size: '1k', quality: 80 },
  setts: { id: 'square_cobblestone', size: '1k', quality: 82 },
  roof: { id: 'clay_roof_tiles_02', size: '1k', quality: 82 },
  slate: { id: 'roof_slates_03', size: '1k', quality: 80 },
  plaster: { id: 'painted_plaster_wall', size: '1k', quality: 80 },
  metal: { id: 'box_profile_metal_sheet', size: '1k', quality: 80 },
  wood: { id: 'weathered_planks', size: '1k', quality: 80 },
  linen: { id: 'rough_linen', size: '1k', quality: 75 },
};

const MODELS = {
  table: { id: 'outdoor_table_chair_set_01', ratio: 0.2 },
  chair: { id: 'plastic_monobloc_chair_01', ratio: 0.2 },
  lantern: { id: 'street_lamp_02', ratio: 0.25 },
  plant: { id: 'potted_plant_01', ratio: 0.1 },
  barrel: { id: 'wine_barrel_01', ratio: 0.12 },
  board: { id: 'standing_chalkboard_01', ratio: 1 },
  lifebuoy: { id: 'lifebuoy', ratio: 0.3 },
};

const SKY = { id: 'kloofendal_48d_partly_cloudy_puresky', size: '2k' };

async function download(url, file) {
  if (existsSync(file)) return file;
  const reply = await fetch(url, { headers: { 'user-agent': 'street-assets/1.0' } });
  if (!reply.ok) throw new Error(`${reply.status} ${url}`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.from(await reply.arrayBuffer()));
  return file;
}

const filesOf = async (id) => (await fetch(API + id, { headers: { 'user-agent': 'street-assets/1.0' } })).json();

async function texture(name, { id, size, quality }) {
  const files = await filesOf(id);
  for (const [map, key] of [['color', 'Diffuse'], ['normal', 'nor_gl'], ['arm', 'arm']]) {
    const png = files[key][size].jpg;
    const source = await download(png.url, join(CACHE, 'tex', `${name}-${map}.jpg`));
    execFileSync('cwebp', ['-quiet', '-q', String(map === 'normal' ? 90 : quality), source, '-o', join(OUT, 'tex', `${name}-${map}.webp`)]);
  }
}

async function model(name, { id, ratio }) {
  const pack = (await filesOf(id)).gltf['1k'].gltf;
  const folder = join(CACHE, 'models', name);
  const main = await download(pack.url, join(folder, `${name}.gltf`));
  await Promise.all(Object.entries(pack.include).map(([path, file]) => {
    const target = resolve(folder, path);
    if (!target.startsWith(folder + '/')) throw new Error(`outside the model folder: ${path}`);
    return download(file.url, target);
  }));
  const args = ['-y', '@gltf-transform/cli@4', 'optimize', main, join(OUT, 'models', `${name}.glb`), '--compress', 'meshopt', '--texture-compress', 'webp', '--texture-size', '512'];
  if (ratio < 1) args.push('--simplify-ratio', String(ratio), '--simplify-error', '0.012');
  execFileSync('npx', args, { stdio: 'pipe', cwd: CACHE });
}

mkdirSync(join(OUT, 'tex'), { recursive: true });
mkdirSync(join(OUT, 'models'), { recursive: true });
await Promise.all(Object.entries(TEXTURES).map(([name, spec]) => texture(name, spec)));
for (const [name, spec] of Object.entries(MODELS)) {
  await model(name, spec);
  console.log(name, Math.round(readFileSync(join(OUT, 'models', `${name}.glb`)).length / 1024), 'KB');
}
const sky = (await filesOf(SKY.id)).hdri[SKY.size].hdr;
writeFileSync(join(OUT, 'sky.hdr'), readFileSync(await download(sky.url, join(CACHE, 'sky.hdr'))));
