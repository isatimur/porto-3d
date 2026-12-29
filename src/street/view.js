import * as THREE from 'three/webgpu';
import { convertToTexture, float, mix, mrt, normalView, output, packNormalToRGB, pass, sample, screenUV, unpackRGBToNormal, vec3, vec4, velocity } from 'three/tsl';
import { ao } from 'three/examples/jsm/tsl/display/GTAONode.js';
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js';
import { traa } from 'three/examples/jsm/tsl/display/TRAANode.js';
import { CSMShadowNode } from 'three/examples/jsm/csm/CSMShadowNode.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

const SUN_AZIMUTH = Math.atan2(0.78, -0.62);
const SKY_CEILING = 6;
const TARGET_MS = 17.4;

export async function createRenderer(canvas, { small }) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  await renderer.init();
  return renderer;
}

function findSun({ data, width, height }) {
  let best = 0;
  let at = 0;
  for (let i = 0; i < width * height; i++) {
    const v = data[i * 4 + 1];
    if (v > best) {
      best = v;
      at = i;
    }
  }
  return { column: at % width, elevation: (0.5 - Math.floor(at / width) / height) * Math.PI };
}

function turnedSky(image, columns, ceiling) {
  const { data, width, height } = image;
  const out = new Float32Array(data.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const from = (y * width + ((x - columns + width * 2) % width)) * 4;
    const to = (y * width + x) * 4;
    for (let k = 0; k < 3; k++) out[to + k] = Math.min(ceiling, data[from + k]);
    out[to + 3] = 1;
  }
  const map = new THREE.DataTexture(out, width, height, THREE.RGBAFormat, THREE.FloatType);
  map.mapping = THREE.EquirectangularReflectionMapping;
  map.colorSpace = THREE.LinearSRGBColorSpace;
  map.flipY = true;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.wrapS = THREE.RepeatWrapping;
  map.needsUpdate = true;
  return map;
}

export async function addSky(scene, url) {
  const hdr = await new HDRLoader().setDataType(THREE.FloatType).loadAsync(url);
  const { column, elevation } = findSun(hdr.image);
  const { width } = hdr.image;
  const wanted = (SUN_AZIMUTH / (Math.PI * 2) + 0.5) * width;
  const map = turnedSky(hdr.image, Math.round(wanted - column), SKY_CEILING);
  hdr.dispose();
  scene.background = map;
  scene.environment = map;
  scene.environmentIntensity = 0.95;
  scene.fog = new THREE.Fog(0xb9cbdc, 180, 2600);
  const flat = Math.cos(elevation);
  return new THREE.Vector3(Math.cos(SUN_AZIMUTH) * flat, Math.sin(elevation), Math.sin(SUN_AZIMUTH) * flat);
}

export function addSun(scene, direction, { small }) {
  const sun = new THREE.DirectionalLight(0xfff0da, 4.6);
  sun.position.copy(direction).multiplyScalar(120);
  sun.castShadow = true;
  const size = small ? 1024 : 2048;
  sun.shadow.mapSize.set(size, size);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 420;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  sun.shadow.shadowNode = new CSMShadowNode(sun, { cascades: small ? 2 : 3, maxFar: small ? 70 : 160, mode: 'practical', lightMargin: 120 });
  scene.add(sun, sun.target);
  return sun;
}

export function createPicture(renderer, scene, camera, { small }) {
  const pipeline = new THREE.RenderPipeline(renderer);
  if (small) {
    pipeline.outputNode = pass(scene, camera, { samples: 4 });
    return pipeline;
  }
  const scenePass = pass(scene, camera);
  scenePass.setMRT(mrt({ output, normal: packNormalToRGB(normalView), velocity }));
  scenePass.getTexture('normal').type = THREE.UnsignedByteType;
  const color = scenePass.getTextureNode('output');
  const depth = scenePass.getTextureNode('depth');
  const packed = scenePass.getTextureNode('normal');
  const normal = sample((at) => unpackRGBToNormal(packed.sample(at)));
  const shadeNode = ao(depth, normal, camera);
  shadeNode.resolutionScale = 0.5;
  shadeNode.radius.value = 0.9;
  shadeNode.thickness.value = 1;
  shadeNode.scale.value = 1.25;
  const soft = mix(vec3(0.2, 0.17, 0.16), vec3(1), shadeNode.getTextureNode().sample(screenUV).r);
  const lit = convertToTexture(vec4(color.rgb.mul(soft), color.a));
  const steady = traa(lit, depth, scenePass.getTextureNode('velocity'), camera);
  const glow = bloom(steady, 0.12, 0.5, 1.1);
  const corner = screenUV.sub(0.5).length();
  pipeline.outputNode = steady.add(glow).mul(float(1.04).sub(corner.mul(corner).mul(0.42)));
  return pipeline;
}

export function createPacer(renderer, camera, { small }) {
  const device = Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.5);
  const floor = Math.min(device, small ? 0.75 : 0.8);
  let ratio = Math.min(device, small ? 1.1 : 1.25);
  let slow = 0;
  let quick = 0;
  const apply = () => {
    renderer.setPixelRatio(ratio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.fov = camera.aspect < 1 ? 74 : 64;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', apply);
  apply();
  return {
    get ratio() {
      return ratio;
    },
    frame(ms) {
      if (ms > 250) return;
      slow = ms > TARGET_MS * 1.18 ? slow + 1 : Math.max(0, slow - 0.5);
      quick = ms < TARGET_MS ? quick + 1 : 0;
      if (slow > 45 && ratio > floor) {
        ratio = Math.max(floor, ratio - 0.15);
        slow = quick = 0;
        apply();
      } else if (quick > 900 && ratio < device) {
        ratio = Math.min(device, ratio + 0.1);
        quick = 0;
        apply();
      }
    },
  };
}
