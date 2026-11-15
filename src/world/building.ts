import * as THREE from 'three';
import { M, LIT, LIT_VARIANTS, POOL } from '../render/materials';
import { Batcher, mtx } from './batch';
import { groundH, hash } from './terrain';
import { world } from './colliders';

export interface BuildingOpts {
  x: number; z: number; ry: number; w: number; floors: number; wall: THREE.Material;
  lit?: number; shop?: boolean; door?: number; roof?: 'gable' | 'flat' | 'none'; seed?: number;
  redDoor?: boolean; sign?: string | null; depth?: number;
  hollow?: boolean; fdn?: number; holes?: { f: number; x0: number; x1: number; z0: number; z1: number }[]; backDoor?: number; // local lx of an extra door in the back wall
  floorMat?: THREE.Material;
}
export function signMesh(text: string, w: number, h: number) {
  const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w); const g = c.getContext('2d')!;
  g.fillStyle = '#1a1714'; g.fillRect(0, 0, c.width, c.height); g.strokeStyle = '#8a7a5a'; g.lineWidth = 6; g.strokeRect(6, 6, c.width - 12, c.height - 12);
  g.fillStyle = '#d8c9a0'; g.font = `bold ${Math.round(c.height * 0.5)}px Georgia,serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, c.width / 2, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 })); m.castShadow = true; return m;
}
const UP = new THREE.Vector3(0, 1, 0);
/** Procedural facade generator. Facade faces local +z. */
export interface BuildingInfo { x: number; z: number; ry: number; w: number; depth: number; H: number; floors: number; base: number; door: { x: number; z: number; ry: number }; hollow?: boolean; dcx?: number; toWorld?: (lx: number, ly: number, lz: number) => [number, number, number]; floorY?: (f: number) => number; backDoorLx?: number; }
export function building(bt: Batcher, scene: THREE.Scene, o: BuildingOpts): BuildingInfo {
  const { x, z, ry, w, floors, wall, lit = 0.25, shop = false, door = 0.5, roof = 'gable', seed = 1, redDoor = false, sign = null, depth = 9 } = o;
  const R = (a: number) => hash(seed * 13.1, a * 7.7);
  const FH = 3.1, H = floors * FH + 0.6, base = groundH(x, z) - 0.3;
  const P = (lx: number, ly: number, lz: number): [number, number, number] => { const v = new THREE.Vector3(lx, ly, lz).applyAxisAngle(UP, ry); return [x + v.x, base + ly, z + v.z]; };
  const box = (mat: THREE.Material, w_: number, h_: number, d_: number, lx: number, ly: number, lz: number, tile?: number) => { const [X, Y, Z] = P(lx, ly, lz); bt.box(mat, w_, h_, d_, mtx(X, Y, Z, ry), tile); };
  /** a lit window pane: its own 0..1 UVs into one of the atlas variants (shop = 4..5), never the world-tiled wall UVs */
  /** warm light the window throws on the wet pavement: a soft additive quad, merged into one mesh (POOL) */
  const pool = (lx: number, w_: number, strength: number) => { const g = new THREE.PlaneGeometry(w_ + 1.6, 2.2); g.rotateX(-Math.PI / 2); const uv = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.98 + 0.01); const col = new Float32Array(g.attributes.position.count * 3).fill(strength); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); const [X, Y, Z] = P(lx, 0, 1.25); void Y; g.applyMatrix4(mtx(X, base + 0.3 + 0.02, Z, ry)); bt.geo(POOL, g); };
  const win = (w_: number, h_: number, lx: number, ly: number, lz: number, variant: number, side = 0) => { const g = new THREE.BoxGeometry(side ? 0.02 : w_, h_, side ? w_ : 0.02); const uv = g.attributes.uv as THREE.BufferAttribute; const v = variant % LIT_VARIANTS; for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) + v) / LIT_VARIANTS); const [X, Y, Z] = P(lx, ly, lz); g.applyMatrix4(mtx(X, Y, Z, ry)); bt.geo(LIT, g); };
  const bays = Math.max(2, Math.round(w / 2.3)), bw = w / bays;
  const dbay = Math.floor(bays * door), dcx = -w / 2 + bw * (dbay + 0.5);
  const FD = o.fdn ?? 1.5;
  if (!o.hollow) {
    box(wall, w, H + FD, depth, 0, H / 2 - FD / 2, -depth / 2);
    const [X, , Z] = P(0, 0, -depth / 2); world.add(X, Z, w / 2, depth / 2, ry, base - FD, base + H + 0.2, 'building');
  } else {
    const T = 0.3, DW = 1.3, y0 = 0.35, wallBox = (w_: number, h_: number, d_: number, lx: number, ly: number, lz: number, tile = 1.8, mat: THREE.Material = wall) => {
      box(mat, w_, h_, d_, lx, ly, lz, tile); const [X, , Z] = P(lx, 0, lz); world.add(X, Z, w_ / 2, d_ / 2, ry, base + ly - h_ / 2, base + ly + h_ / 2, 'building'); };
    const floorM = o.floorMat ?? M.wood;
    // front wall with the door opening
    wallBox(dcx - DW / 2 + w / 2, H + FD, T, (-w / 2 + dcx - DW / 2) / 2, H / 2 - FD / 2, -T / 2);
    wallBox(w / 2 - dcx - DW / 2, H + FD, T, (dcx + DW / 2 + w / 2) / 2, H / 2 - FD / 2, -T / 2);
    wallBox(DW, H - (y0 + 2.3), T, dcx, (H + y0 + 2.3) / 2, -T / 2);
    // side + back walls
    wallBox(T, H + FD, depth - T, -w / 2 + T / 2, H / 2 - FD / 2, -(depth + T) / 2);
    wallBox(T, H + FD, depth - T, w / 2 - T / 2, H / 2 - FD / 2, -(depth + T) / 2);
    if (o.backDoor !== undefined) {
      const bx = o.backDoor, l0 = -w / 2 + T, l1 = bx - DW / 2, r0 = bx + DW / 2, r1 = w / 2 - T;
      wallBox(l1 - l0, H + FD, T, (l0 + l1) / 2, H / 2 - FD / 2, -depth + T / 2); wallBox(r1 - r0, H + FD, T, (r0 + r1) / 2, H / 2 - FD / 2, -depth + T / 2);
      wallBox(DW, H - (y0 + 2.3), T, bx, (H + y0 + 2.3) / 2, -depth + T / 2);
    } else wallBox(w - 2 * T, H + FD, T, 0, H / 2 - FD / 2, -depth + T / 2);
    // ground slab (fills the foundation) and the upper floors with stair holes, then the ceiling
    const iw = w - 2 * T, id = depth - 2 * T, icz = -depth / 2;
    wallBox(iw, FD + y0, id, 0, (y0 - FD) / 2, icz, 1.4, floorM);
    for (let f = 1; f <= floors; f++) {
      const top = f === floors ? H : f * FH + 0.35, th = 0.3, holes = (o.holes ?? []).filter(h => h.f === f);
      // carve holes by splitting the slab into strips along z
      let cuts: [number, number][] = [[-id / 2, id / 2]]; // local z offsets from icz
      if (!holes.length) wallBox(iw, th, id, 0, top - th / 2, icz, 1.4, f === floors ? M.dark : floorM);
      else {
        const hz = holes.map(h => [h.z0 - icz, h.z1 - icz] as [number, number]).sort((a, b) => a[0] - b[0]); let c = -id / 2;
        const strips: { z0: number; z1: number; hole?: typeof holes[0] }[] = [];
        for (const h of holes.sort((a, b) => a.z0 - b.z0)) { if (h.z0 - icz > c) strips.push({ z0: c, z1: h.z0 - icz }); strips.push({ z0: h.z0 - icz, z1: h.z1 - icz, hole: h }); c = h.z1 - icz; }
        if (c < id / 2) strips.push({ z0: c, z1: id / 2 });
        for (const st of strips) {
          const l = st.z1 - st.z0, cz = icz + (st.z0 + st.z1) / 2;
          if (!st.hole) wallBox(iw, th, l, 0, top - th / 2, cz, 1.4, f === floors ? M.dark : floorM);
          else { const lxa = -iw / 2, lxb = st.hole.x0, lxc = st.hole.x1, lxd = iw / 2; if (lxb - lxa > 0.05) wallBox(lxb - lxa, th, l, (lxa + lxb) / 2, top - th / 2, cz, 1.4, floorM); if (lxd - lxc > 0.05) wallBox(lxd - lxc, th, l, (lxc + lxd) / 2, top - th / 2, cz, 1.4, floorM); }
        }
      }
      void cuts;
      if (f === floors) break;
    }
    // footprint marker (underground, no blocking) so ground cells and house-fit tests know the building is here
    const [FX, , FZ] = P(0, 0, -depth / 2); world.add(FX, FZ, w / 2, depth / 2, ry, base - 40, base - 39, 'building');
  }
  box(M.stone, w + 0.04, 1.25, 0.14, 0, 0.62, 0.06, 1.6); for (let q = 0; q < 3; q++) box(M.dark, w + 0.06, 0.02, 0.15, 0, 0.3 + q * 0.32, 0.07, 1);  // plinth with joint lines
  for (const sx of [-1, 1]) for (let q = 0; q < Math.floor(H / 0.62); q++) if (q % 2 === 0) box(M.cornice, 0.5, 0.58, 0.07, sx * (w / 2 - 0.25), 0.33 + q * 0.62, 0.035, 1.2);  // quoins at the corners
  for (let f = 1; f < floors; f++) box(M.cornice, w + 0.1, 0.16, 0.22, 0, f * FH + 0.35, 0.08, 1.2);
  box(M.cornice, w + 0.3, 0.32, 0.5, 0, H - 0.1, 0.2, 1.2); box(M.cornice, w + 0.36, 0.12, 0.6, 0, H + 0.12, 0.26, 1.2);
  for (let f = 0; f < floors; f++) for (let b = 0; b < bays; b++) {
    const cx = -w / 2 + bw * (b + 0.5), y0 = f * FH + 0.35;
    const isDoor = f === 0 && b === Math.floor(bays * door);
    if (f === 0 && shop && !isDoor) {
      const ww = bw * 0.82, wh = 2.2; box(M.frame, ww + 0.16, wh + 0.16, 0.08, cx, y0 + 0.55 + wh / 2, 0.04); const lt = R(b + 9) < 0.6;
      if (lt) { win(ww, wh, cx, y0 + 0.55 + wh / 2, 0.09, 4 + (b % 2)); pool(cx, ww, 0.55); } else box(M.glass, ww, wh, 0.02, cx, y0 + 0.55 + wh / 2, 0.09); box(M.frame, 0.05, wh, 0.06, cx, y0 + 0.55 + wh / 2, 0.11); continue;
    }
    if (isDoor) {
      const dw = 1.15, dh = 2.35;
      if (o.hollow) { for (const sx of [-1, 1]) box(M.stone, 0.28, dh + 0.35, 0.16, cx + sx * (dw / 2 + 0.2), y0 + (dh + 0.35) / 2 - 0.05, 0.06, 1.2); box(M.stone, dw + 0.68, 0.3, 0.16, cx, y0 + dh + 0.1, 0.06, 1.2); }
      else box(M.stone, dw + 0.5, dh + 0.35, 0.16, cx, y0 + (dh + 0.35) / 2 - 0.05, 0.06, 1.2);
      if (!o.hollow) { box(M.dark, dw, dh, 0.05, cx, y0 + dh / 2, 0.1);
      box(redDoor ? M.RED : M.wood, dw - 0.08, dh - 0.55, 0.06, cx, y0 + (dh - 0.55) / 2, 0.13, 1.0); }
      box(M.lit2, dw - 0.14, 0.38, 0.02, cx, y0 + dh - 0.25, 0.12); box(M.frame, dw + 0.1, 0.06, 0.1, cx, y0 + dh - 0.47, 0.14);
      box(M.stone, dw + 0.7, 0.16, 0.7, cx, y0 - 0.27, 0.35, 1.2); continue;
    }
    if (f === 0 && !shop && R(b) < 0.15) continue;
    const ww = Math.min(1.05, bw * 0.48), wh = f === 0 ? 1.6 : 1.75, wy = y0 + 1.0 + wh / 2; const L_ = R(f * 10 + b) < lit;
    const D = o.hollow ? 0.06 : 0.22; // recess depth: solid houses get real reveals (the wall box is behind), hollow ones stay shallow (interiors)
    // reveals: two jambs, a head and a sill forming the opening, in stone a shade lighter than the wall
    box(M.cornice, 0.12, wh + 0.24, D + 0.04, cx - ww / 2 - 0.06, wy, -D / 2 + 0.02, 1.2); box(M.cornice, 0.12, wh + 0.24, D + 0.04, cx + ww / 2 + 0.06, wy, -D / 2 + 0.02, 1.2);
    box(M.cornice, ww + 0.24, 0.12, D + 0.04, cx, wy + wh / 2 + 0.06, -D / 2 + 0.02, 1.2);
    box(M.cornice, ww + 0.44, 0.1, D + 0.3, cx, wy - wh / 2 - 0.1, -D / 2 + 0.15, 1.2);          // sill ledge sticking out
    box(M.frame, ww + 0.1, wh + 0.1, 0.05, cx, wy, -D + 0.03);
    if (L_) { win(ww, wh, cx, wy, -D + 0.065, Math.floor(R(f * 17 + b * 5 + 2) * 4)); if (f === 0) pool(cx, ww, 0.35); } else { box(M.glass, ww, wh, 0.02, cx, wy, -D + 0.065); box(M.frame, ww, 0.05, 0.05, cx, wy + wh * 0.18, -D + 0.08); box(M.frame, 0.05, wh, 0.05, cx, wy, -D + 0.08); }
    if (f >= 1 && R(f * 4 + b * 9) < 0.5) box(M.cornice, ww + 0.5, 0.16, 0.14, cx, wy + wh / 2 + 0.28, 0.07, 1.2);  // a pediment band over some upper windows
    if (R(f + b * 5) < 0.35 && !L_) { box(M.wood, ww * 0.55, wh + 0.1, 0.04, cx - ww * 0.8, wy, 0.08, 1); box(M.wood, ww * 0.55, wh + 0.1, 0.04, cx + ww * 0.8, wy, 0.08, 1); }
    if (f >= 1 && R(f * 3 + b) < 0.12) { box(M.stone, ww + 0.9, 0.12, 0.8, cx, y0 + 0.95, 0.4, 1.2); for (let k = 0; k < 7; k++) box(M.iron, 0.025, 0.85, 0.025, cx - (ww + 0.8) / 2 + k * (ww + 0.8) / 6, y0 + 1.42, 0.78); box(M.iron, ww + 0.9, 0.04, 0.04, cx, y0 + 1.85, 0.78); }
  }
  // G1(г): the side walls get windows, a drainpipe and a painted firewall advert now and then, so no big blank plane
  if (!o.hollow) for (const sd of [-1, 1]) {
    if (R(40 + sd) < 0.25) continue; const fx = sd * (w / 2 + 0.03), n = Math.max(1, Math.floor((depth - 1.5) / 3));
    for (let f = 0; f < floors; f++) for (let k = 0; k < n; k++) { if (R(f * 7 + k * 3 + sd * 11) < 0.35) continue; const lz = -1.6 - k * ((depth - 2.4) / Math.max(1, n - 1 || 1)), y = f * FH + 0.35 + 1.0 + 0.85, L_ = R(f + k * 13 + sd) < lit * 0.8;
      box(M.frame, 0.06, 1.85, 1.1, fx, y, lz); if (L_) win(0.86, 1.6, fx + sd * 0.035, y, lz, Math.floor(R(f * 5 + k * 3 + 1) * 4), 1); else box(M.glass, 0.02, 1.6, 0.86, fx + sd * 0.035, y, lz); box(M.cornice, 0.2, 0.08, 1.3, fx, y - 0.95, lz, 1.2); }
    if (R(50 + sd) < 0.5) box(M.iron, 0.09, H, 0.09, fx + sd * 0.05, H / 2, -depth + 0.4);
    if (floors >= 3 && R(60 + sd) < 0.18) { const ad = signMesh(['МЫЛО «СВЕТ»', 'ТАБАК · ГИЛЬЗЫ', 'ШВЕЙНЫЕ МАШИНЫ', 'ПИВО «ЯКОРНОЕ»'][Math.floor(R(61) * 4)], Math.min(depth - 2, 5), 1.6); const [X, Y, Z] = P(fx + sd * 0.06, H * 0.62, -depth / 2); ad.position.set(X, Y, Z); ad.rotation.y = ry + sd * Math.PI / 2; scene.add(ad); }
  }
  if (sign) { const sg = signMesh(sign, Math.min(w * 0.7, 5), 0.6); const [X, Y, Z] = P(0, 3.25, 0.18); sg.position.set(X, Y, Z); sg.rotation.y = ry; scene.add(sg); }
  if (sign && shop) { // a bracket sign hanging out over the pavement, readable along the street
    const short = sign.replace(/[«»]/g, '').split(/[\s·]+/)[0]; const bs = signMesh(short, 1.1, 0.45); const [X, Y, Z] = P(-w / 2 + 0.75, 3.75, 0.62); bs.position.set(X, Y, Z); bs.rotation.y = ry + Math.PI / 2; scene.add(bs);
    box(M.iron, 0.05, 0.05, 1.1, -w / 2 + 0.75, 4.05, 0.55); box(M.iron, 0.05, 0.5, 0.05, -w / 2 + 0.75, 3.8, 1.08); }
  box(M.iron, 0.09, H, 0.09, w / 2 - 0.25, H / 2, 0.12); box(M.iron, 0.09, H * 0.5, 0.09, -w / 2 + 0.25, H * 0.75, 0.12); box(M.iron, w + 0.2, 0.1, 0.12, 0, H + 0.3, 0.34, 1);  // downpipes and the gutter
  if (roof === 'gable') {
    const hw = w / 2 + 0.25, rh = 2.6 + R(2) * 1.2, d0 = 0.5, d1 = -depth - 0.3, pos: number[] = [];
    const qd = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    const A1 = [-hw, 0, d0], B1 = [hw, 0, d0], C1 = [hw, rh, (d0 + d1) / 2], D1 = [-hw, rh, (d0 + d1) / 2], A2 = [hw, 0, d1], B2 = [-hw, 0, d1];
    qd(A1, B1, C1, D1); qd(A2, B2, D1, C1);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    const uv: number[] = []; for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] / 2.2, (pos[i + 1] + Math.abs(pos[i + 2])) / 2.2);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.applyMatrix4(mtx(...P(0, H + 0.15, 0), ry)); bt.geo(M.roof, g);
    for (let c = 0; c < 1 + (w > 7 ? 1 : 0); c++) box(M.brickD, 0.7, 1.6, 0.6, -w / 4 + c * w / 2, H + rh * 0.6, -depth / 2 + 0.8, 1.8);
  } else if (roof === 'flat') { box(wall, w, 0.9, 0.25, 0, H + 0.45, 0.05); box(M.brickD, 0.8, 1.3, 0.7, w / 3, H + 0.65, -depth / 2, 1.8); }
  const [DX, , DZ] = P(dcx, 0, 0.8);
  return { x, z, ry, w, depth, H, floors, base, door: { x: DX, z: DZ, ry }, hollow: o.hollow, dcx, backDoorLx: o.backDoor, toWorld: (lx, ly, lz) => { const [X, Y, Z] = P(lx, ly, lz); return [X, Y, Z]; }, floorY: f => base + f * FH + 0.35 };
}
