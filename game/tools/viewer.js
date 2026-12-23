// Development aid: every baked vehicle in a row, to check scale, direction and materials.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadVehicle } from '../src/world/vehicles.js';
const q = new URLSearchParams(location.search);
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(innerWidth, innerHeight); document.body.append(r.domElement);
r.toneMapping = THREE.AgXToneMapping;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x9aa3aa);
scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.03).texture;
const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(4, 8, 5); scene.add(sun);
const names = (q.get('v') ?? 'swift,duster,tucson,logan,van,townbus,coach,tata,scooter1,scooter2,pack0,pack1,pack2,pack3,pack4,pack5,pack6,pack7,pack8').split(',');
const cols = +(q.get('cols') ?? 5), gap = +(q.get('gap') ?? 7);
await Promise.all(names.map(async (n, i) => {
  const v = await loadVehicle(n), g = v.preview(+(q.get('lod') ?? 0), q.get('paint') ?? '#c9ccd0');
  g.position.set((i % cols) * gap, 0, Math.floor(i / cols) * gap * 0.75); scene.add(g);
}));
const rows = Math.ceil(names.length / cols), c = new THREE.Vector3((cols - 1) * gap / 2, 0.5, (rows - 1) * gap * 0.375);
const cam = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.1, 500), d = +(q.get('d') ?? Math.max(cols * gap * 1.05, rows * gap * 1.5));
const a = +(q.get('a') ?? 0.5); cam.position.set(c.x + Math.sin(a) * d * 0.8, d * 0.5, c.z + Math.cos(a) * d * 0.8); cam.lookAt(c);
r.render(scene, cam); document.title = 'ready';
