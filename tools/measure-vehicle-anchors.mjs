/**
 * Measure driver anchors from the licensed vehicle GLBs.
 *
 * The far meshes (the only ones LOW loads) have no interior, so the
 * steering wheel, fork and door positions are measured once from the close
 * meshes and stored in src/vehicles/vehicleAnchors.json.
 *
 * Output space = the vehicle instance group in CityVehicles: forward +Z,
 * +X is the vehicle's left, y = 0 on the ground. It reproduces
 * buildCarPrototype (face −Z, lift to the ground) and VehicleModel's
 * 180° yaw.
 *
 * Usage: node tools/measure-vehicle-anchors.mjs
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { writeFileSync } from "node:fs";

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });

const FILES = {
  concept: "concept-car.glb", taxi: "taxi.glb", police: "police.glb", delivery: "delivery.glb",
  suv: "suv.glb", van: "van.glb", truck: "truck.glb", sedan: "sedan.glb", motorcycle: "motorcycle.glb",
};

function apply(m, [x, y, z]) {
  return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
}
function emptyBox() { return { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }; }
function grow(b, p) { for (let i = 0; i < 3; i++) { b.min[i] = Math.min(b.min[i], p[i]); b.max[i] = Math.max(b.max[i], p[i]); } }
function boxOfNode(node, into = emptyBox()) {
  node.traverse((n) => {
    const mesh = n.getMesh();
    if (!mesh) return;
    const m = n.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute("POSITION");
      if (!pos) continue;
      const lo = pos.getMinNormalized([]), hi = pos.getMaxNormalized([]);
      for (let i = 0; i < 8; i++) grow(into, apply(m, [i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]]));
    }
  });
  return into;
}
const center = (b) => b.min.map((v, i) => (v + b.max[i]) / 2);

/** Every triangle of the model in group space (after `xf`), as flat [x,y,z]×3 arrays. */
function trianglesOf(scenes, xf) {
  const tris = [];
  for (const s of scenes) for (const root of s.listChildren()) root.traverse((n) => {
    const mesh = n.getMesh();
    if (!mesh) return;
    const m = n.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute("POSITION");
      if (!pos || (prim.getMode() ?? 4) !== 4) continue;
      const idx = prim.getIndices();
      const count = idx ? idx.getCount() : pos.getCount();
      const at = (k) => xf(apply(m, pos.getElement(idx ? idx.getScalar(k) : k, [])));
      for (let k = 0; k + 2 < count; k += 3) tris.push([at(k), at(k + 1), at(k + 2)]);
    }
  });
  return tris;
}

/** Height of the topmost surface straight above (x, z): a downward ray; -Infinity if it misses. */
function topAt(tris, x, z) {
  let top = -Infinity;
  for (const [a, b, c] of tris) {
    const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (Math.abs(d) < 1e-12) continue;
    const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d;
    const v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
    if (u < 0 || v < 0 || u + v > 1) continue;
    const y = u * a[1] + v * b[1] + (1 - u - v) * c[1];
    if (y > top) top = y;
  }
  return top;
}
const r3 = (p) => p.map((v) => +v.toFixed(3));

const out = {};
for (const [id, file] of Object.entries(FILES)) {
  const doc = await io.read(`public/models/vehicles/${file}`);
  const nodes = doc.getRoot().listNodes();
  const byName = (re) => nodes.filter((n) => re.test(n.getName()));
  const scenes = doc.getRoot().listScenes();
  const all = emptyBox();
  for (const s of scenes) for (const n of s.listChildren()) boxOfNode(n, all);
  const frontNode = byName(/^(WheelFrontL|WheelFrontC|BodyHeadlights)$/)[0];
  const front = frontNode ? center(boxOfNode(frontNode)) : null;
  const mid = center(all);
  const alreadyPlusZ = front && front[2] > mid[2];
  // Net transform to instance-group space.
  const xf = ([x, y, z]) => (alreadyPlusZ ? [x, y - all.min[1], z] : [-x, y - all.min[1], -z]);
  const xfBox = (b) => {
    const a = xf(b.min), c = xf(b.max);
    return { min: a.map((v, i) => Math.min(v, c[i])), max: a.map((v, i) => Math.max(v, c[i])) };
  };
  const size = all.max.map((v, i) => v - all.min[i]);
  const entry = { length: +Math.max(size[0], size[2]).toFixed(3), width: +Math.min(size[0], size[2]).toFixed(3), height: +size[1].toFixed(3) };

  // Body width for collision: the outer faces of the wheels (mirrors and
  // loose parts excluded), else the whole model.
  const wheels = byName(/^Wheel/i);
  if (wheels.length >= 2) {
    const wb = emptyBox();
    for (const w of wheels) boxOfNode(w, wb);
    entry.track = +Math.min(wb.max[0] - wb.min[0], wb.max[2] - wb.min[2]).toFixed(3);
  }

  if (id === "motorcycle") {
    const fork = xfBox(boxOfNode(byName(/^Fork$/)[0]));
    const hull = xfBox(boxOfNode(byName(/^Hull$/)[0]));
    const rear = xfBox(boxOfNode(byName(/^WheelRearC$/)[0]));
    const gripY = fork.max[1] - 0.03;
    const gripZ = fork.min[2] + 0.06;
    const half = Math.max(0.24, (fork.max[0] - fork.min[0]) / 2 - 0.03);
    entry.kind = "bike";
    entry.gripL = r3([half, gripY, gripZ]);
    entry.gripR = r3([-half, gripY, gripZ]);
    // Seat: over the rear of the tank, the hull's top behind the fork.
    // 0.5 m behind the grips: at 0.62 m the shoulders were 0.67 m from the
    // grips with a 0.525 m arm (measured in the browser); the seat pose
    // also leans further forward as needed (PersonAvatar applySeatPose).
    entry.hip = r3([0, hull.max[1] - 0.12, gripZ - 0.5]);
    const pegY = (rear.max[1] - rear.min[1]) * 0.42;
    entry.footL = r3([0.19, pegY, entry.hip[2] + 0.16]);
    entry.footR = r3([-0.19, pegY, entry.hip[2] + 0.16]);
    entry.mount = r3([0.9, 0, entry.hip[2]]);
  } else {
    const wheelNodes = byName(/^(Steering_Wheel|InteriorSteeringWheel0[1-4])$/);
    const steer = emptyBox();
    for (const n of wheelNodes) boxOfNode(n, steer);
    const s = xfBox(steer);
    const c = center(s);
    const radius = Math.max(s.max[0] - s.min[0], s.max[1] - s.min[1]) / 2;
    // Driver door: the front door on the steering wheel's side.
    const doors = byName(/^(Door_FL|Door_FR|Door_L|Door_R|BodyDoorLColor1|BodyDoorRColor1)$/).map((n) => ({ name: n.getName(), box: xfBox(boxOfNode(n)) }));
    const door = doors.filter((d) => Math.sign(center(d.box)[0]) === Math.sign(c[0]) || Math.abs(c[0]) < 0.05)
      .sort((a, b) => center(b.box)[2] - center(a.box)[2])[0];
    entry.kind = "car";
    entry.steering = r3(c);
    entry.steeringRadius = +radius.toFixed(3);
    // Seated H-point behind and below the wheel rim; feet on the pedals.
    // The concept car has real seat meshes: use the driver's seat cushion.
    const seatNodes = byName(/^InteriorSeatsColor1$/);
    const seat = seatNodes.length ? xfBox(boxOfNode(seatNodes[0])) : null;
    if (seat) entry.seatBox = { min: r3(seat.min), max: r3(seat.max) };
    // Sports-car H-point sits about 10 cm above the cushion's underside.
    // 0.45 m behind the wheel centre: at 0.5 m the shoulders were 0.61 m from
    // the rim with a 0.525 m arm (measured in the browser).
    const hip = seat ? [c[0], seat.min[1] + 0.1, c[2] - 0.45] : [c[0], c[1] - 0.33, c[2] - 0.45];
    entry.hip = r3(hip);
    entry.footL = r3([c[0] + 0.12, Math.max(0.15, hip[1] - 0.38), c[2] + 0.3]);
    entry.footR = r3([c[0] - 0.12, Math.max(0.15, hip[1] - 0.38), c[2] + 0.3]);
    // Hood camera, on the centre line. Walking forward from the wheel, the
    // body top falls down the windscreen; the bonnet starts where it is
    // within 0.25 m of the wheel's height (measured: taxi 0.97 m at z 1.06,
    // SUV 1.12 m at z 1.15). The lens sits 0.3 m above the bonnet there. A
    // cab-over front (delivery truck: 2.26 m at its nose) has no bonnet, so
    // the lens goes just outside the windscreen at eye height. The old
    // fixed rig (1.22 m, 0.35 m ahead of the centre) was inside the SUV,
    // police car and delivery truck bodies.
    const body = xfBox(all);
    const tris = trianglesOf(scenes, xf);
    let bonnet = null;
    for (let z = c[2]; z <= body.max[2] - 0.3 && !bonnet; z += 0.05) {
      const top = Math.max(topAt(tris, 0, z), topAt(tris, 0.2, z), topAt(tris, -0.2, z));
      if (top > -Infinity && top <= c[1] + 0.25) bonnet = { z, top };
    }
    entry.hood = bonnet
      ? { eye: r3([0, bonnet.top + 0.3, bonnet.z + 0.1]), bonnet: r3([0, bonnet.top, bonnet.z]) }
      : { eye: r3([0, c[1] + 0.45, body.max[2] + 0.12]), bonnet: null };
    if (door) {
      const side = Math.sign(center(door.box)[0]) || 1;
      entry.door = { name: door.name, hinge: r3([side > 0 ? door.box.max[0] : door.box.min[0], door.box.min[1], door.box.max[2]]), length: +(door.box.max[2] - door.box.min[2]).toFixed(3), side };
      entry.mount = r3([c[0] + side * 0.95, 0, c[2] - 0.45]);
    } else {
      entry.mount = r3([c[0] + Math.sign(c[0] || 1) * 0.95, 0, c[2] - 0.45]);
    }
  }
  out[id] = entry;
  console.log(id, JSON.stringify(entry));
}
writeFileSync("src/vehicles/vehicleAnchors.json", JSON.stringify(out, null, 2) + "\n");
