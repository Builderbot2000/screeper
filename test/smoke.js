// Smoke test: runs the bot's loop against a tiny mock of the Screeps API.
// It checks that the code paths run without throwing and make sensible
// spawn/planning decisions. It is not a simulation of the game.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const _ = require('lodash');

const C = {
  OK: 0, ERR_NOT_IN_RANGE: -9,
  WORK: 'work', CARRY: 'carry', MOVE: 'move', ATTACK: 'attack', RANGED_ATTACK: 'ranged_attack',
  RESOURCE_ENERGY: 'energy', TERRAIN_MASK_WALL: 1,
  FIND_SOURCES: 'sources', FIND_SOURCES_ACTIVE: 'sourcesActive', FIND_MY_SPAWNS: 'mySpawns',
  FIND_MY_CONSTRUCTION_SITES: 'mySites', FIND_CONSTRUCTION_SITES: 'sites', FIND_STRUCTURES: 'structures',
  FIND_MY_STRUCTURES: 'myStructures', FIND_DROPPED_RESOURCES: 'dropped', FIND_TOMBSTONES: 'tombstones',
  FIND_RUINS: 'ruins', FIND_HOSTILE_CREEPS: 'hostiles', FIND_MY_CREEPS: 'myCreeps',
  LOOK_STRUCTURES: 'structure', LOOK_CONSTRUCTION_SITES: 'constructionSite', LOOK_SOURCES: 'source',
  LOOK_CREEPS: 'creep',
  STRUCTURE_SPAWN: 'spawn', STRUCTURE_EXTENSION: 'extension', STRUCTURE_TOWER: 'tower',
  STRUCTURE_CONTAINER: 'container', STRUCTURE_ROAD: 'road', STRUCTURE_STORAGE: 'storage',
  STRUCTURE_WALL: 'constructedWall', STRUCTURE_RAMPART: 'rampart',
  CONTROLLER_STRUCTURES: {
    extension: { 0: 0, 1: 0, 2: 5, 3: 10, 4: 20 },
    tower: { 0: 0, 1: 0, 2: 0, 3: 1, 4: 1 },
  },
};
const BODY_COST = { work: 100, carry: 50, move: 50 };

function makeWorld({ level, energy, capacity, containers = false, extensions = 0, creeps = [], time = 1000 }) {
  let nextId = 1;
  const id = () => `id${nextId++}`;
  const objects = [];
  const room = { name: 'W27S28' };

  class RoomPosition {
    constructor(x, y, roomName = room.name) { this.x = x; this.y = y; this.roomName = roomName; }
    getRangeTo(a, b) {
      const p = typeof a === 'number' ? { x: a, y: b } : (a.pos || a);
      return Math.max(Math.abs(p.x - this.x), Math.abs(p.y - this.y));
    }
    isEqualTo(o) { const p = o.pos || o; return p.x === this.x && p.y === this.y; }
    inRangeTo(o, r) { return this.getRangeTo(o) <= r; }
    findInRange(type, r, opts = {}) { return room.find(type, opts).filter(o => this.getRangeTo(o) <= r); }
    findClosestByRange(typeOrList, opts = {}) {
      const list = Array.isArray(typeOrList) ? typeOrList : room.find(typeOrList, opts);
      return _.min(list, o => this.getRangeTo(o)) === Infinity ? null : _.min(list, o => this.getRangeTo(o));
    }
    findClosestByPath(t, o) { return this.findClosestByRange(t, o); }
    lookFor(type) { return room.lookForAt(type, this.x, this.y); }
  }

  const store = (amount, cap) => {
    const s = { energy: amount };
    s.getFreeCapacity = () => cap - s.energy;
    s.getUsedCapacity = () => s.energy;
    return s;
  };
  const add = o => { o.id = o.id || id(); objects.push(o); return o; };

  const sources = [add({ kind: 'source', pos: new RoomPosition(24, 20), energy: 3000 }),
    add({ kind: 'source', pos: new RoomPosition(37, 23), energy: 3000 })];
  const controller = add({ kind: 'controller', pos: new RoomPosition(25, 19), my: true, level,
    safeModeAvailable: 1 });
  const spawning = [];
  const spawn = add({ kind: 'structure', structureType: 'spawn', my: true, name: 'Spawn1', hits: 5000, hitsMax: 5000,
    pos: new RoomPosition(30, 21), store: store(energy, 300), spawning: null,
    spawnCreep(body, name, { memory }) {
      const cost = body.reduce((a, p) => a + BODY_COST[p], 0);
      if (cost > room.energyAvailable) return -6;
      spawning.push({ body, name, memory });
      return 0;
    } });
  if (containers) {
    for (const [x, y] of [[25, 20], [36, 22]]) {
      add({ kind: 'structure', structureType: 'container', pos: new RoomPosition(x, y),
        store: store(500, 2000), hits: 250000, hitsMax: 250000 });
    }
  }

  for (let i = 0; i < extensions; i++) {
    add({ kind: 'structure', structureType: 'extension', my: true, pos: new RoomPosition(28 + 2 * i, 18),
      store: store(50, 50), hits: 1000, hitsMax: 1000 });
  }

  Object.assign(room, {
    controller, energyAvailable: energy, energyCapacityAvailable: capacity, storage: undefined,
    find(type, opts = {}) {
      const sel = {
        sources: o => o.kind === 'source', sourcesActive: o => o.kind === 'source' && o.energy > 0,
        mySpawns: o => o.structureType === 'spawn', structures: o => o.kind === 'structure',
        myStructures: o => o.kind === 'structure' && o.my, mySites: o => o.kind === 'site',
        sites: o => o.kind === 'site', myCreeps: o => o.kind === 'creep',
      }[type] || (() => false);
      let out = objects.filter(sel);
      if (typeof opts.filter === 'function') out = out.filter(opts.filter);
      else if (opts.filter) out = out.filter(o => _.every(opts.filter, (v, k) => o[k] === v));
      return out;
    },
    lookForAt(type, x, y) {
      const kind = { structure: 'structure', constructionSite: 'site', source: 'source', creep: 'creep' }[type];
      return objects.filter(o => o.kind === kind && o.pos.x === x && o.pos.y === y);
    },
    getTerrain: () => ({ get: (x, y) => (x === 0 || y === 0 || x === 49 || y === 49 ? 1 : 0) }),
    createConstructionSite(x, y, structureType) {
      if (objects.some(o => (o.kind === 'site' || o.kind === 'structure') && o.pos.x === x && o.pos.y === y)) return -7;
      add({ kind: 'site', structureType, pos: new RoomPosition(x, y), my: true });
      return 0;
    },
  });

  const Game = { time, rooms: { [room.name]: room }, creeps: {}, spawns: { Spawn1: spawn },
    getObjectById: i => objects.find(o => o.id === i) || null };
  const Memory = { creeps: {} };
  for (const [i, c] of creeps.entries()) {
    const name = `${c.role}_${i}`;
    const sourceId = c.source === undefined ? null : sources[c.source].id;
    Memory.creeps[name] = { role: c.role, room: room.name, sourceId, working: !!c.working };
    const creep = add({ kind: 'creep', name, my: true, room, pos: new RoomPosition(c.x || 28, c.y || 22),
      ticksToLive: c.ttl || 1500, spawning: false, hits: 100, hitsMax: 100,
      store: store(c.working ? 100 : 0, 100), get memory() { return Memory.creeps[name]; } });
    for (const m of ['harvest', 'transfer', 'withdraw', 'pickup', 'build', 'repair', 'upgradeController']) {
      creep[m] = () => C.ERR_NOT_IN_RANGE;
    }
    creep.moveTo = () => 0;
    Game.creeps[name] = creep;
  }

  class CostMatrix { constructor() { this.m = {}; } set(x, y, v) { this.m[`${x},${y}`] = v; } get(x, y) { return this.m[`${x},${y}`] || 0; } }
  const PathFinder = {
    CostMatrix,
    search(from, goal) {
      const path = [];
      let { x, y } = from;
      while (Math.max(Math.abs(goal.pos.x - x), Math.abs(goal.pos.y - y)) > goal.range) {
        x += Math.sign(goal.pos.x - x); y += Math.sign(goal.pos.y - y);
        path.push(new RoomPosition(x, y));
      }
      return { path, incomplete: false };
    },
  };

  const logs = [];
  const context = vm.createContext({ ...C, _, Game, Memory, PathFinder, RoomPosition, module: { exports: {} },
    console: { log: m => logs.push(m) } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8'), context);
  const tick = () => context.module.exports.loop();
  const sites = t => objects.filter(o => o.kind === 'site' && o.structureType === t);
  return { tick, spawning, sites, logs, Game };
}

const roleOf = w => JSON.parse(JSON.stringify(w.spawning.map(s => s.memory.role)));

// 1. fresh room: emergency harvester
let w = makeWorld({ level: 1, energy: 300, capacity: 300 });
w.tick();
assert.deepStrictEqual(roleOf(w), ['harvester']);

// 2. RCL1 with 4 harvesters: upgrader next
w = makeWorld({ level: 1, energy: 300, capacity: 300,
  creeps: [0, 1, 0, 1].map(s => ({ role: 'harvester', source: s })) });
w.tick();
assert.deepStrictEqual(roleOf(w), ['upgrader']);

// 3. reaching RCL2: containers and extensions get planned, roads wait for containers
w = makeWorld({ level: 2, energy: 300, capacity: 300, time: 1200,
  creeps: [0, 1, 0, 1].map(s => ({ role: 'harvester', source: s })) });
w.tick();
assert.strictEqual(w.sites('container').length, 2, 'one container per source');
assert.strictEqual(w.sites('extension').length, 5, 'five extensions at RCL2');
assert.strictEqual(w.sites('road').length, 0, 'no roads before containers exist');

// 4. containers built: a miner comes before anything else
w = makeWorld({ level: 2, energy: 550, capacity: 550, containers: true,
  creeps: [0, 1, 0, 1].map(s => ({ role: 'harvester', source: s })) });
w.tick();
assert.deepStrictEqual(roleOf(w), ['miner']);
assert.deepStrictEqual(JSON.parse(JSON.stringify(w.spawning[0].body)), ['work', 'work', 'work', 'work', 'work', 'move']);

// 5. both sources mined: haulers next, then harvesters are no longer wanted
w = makeWorld({ level: 2, energy: 550, capacity: 550, containers: true,
  creeps: [{ role: 'harvester', source: 0 }, { role: 'miner', source: 0 }, { role: 'miner', source: 1 }] });
w.tick();
assert.deepStrictEqual(roleOf(w), ['hauler']);
w = makeWorld({ level: 2, energy: 550, capacity: 550, containers: true,
  creeps: [{ role: 'miner', source: 0 }, { role: 'miner', source: 1 },
    { role: 'hauler', source: 0 }, { role: 'hauler', source: 1 }] });
w.tick();
assert.deepStrictEqual(roleOf(w), ['upgrader'], 'no harvesters once every source is mined');

// 6. dying miner gets replaced early
w = makeWorld({ level: 2, energy: 550, capacity: 550, containers: true,
  creeps: [{ role: 'miner', source: 0, ttl: 30 }, { role: 'miner', source: 1 },
    { role: 'hauler', source: 0 }, { role: 'hauler', source: 1 }] });
w.tick();
assert.deepStrictEqual(roleOf(w), ['miner']);

// 7. everything dead except miners: emergency hauler from container energy
w = makeWorld({ level: 2, energy: 200, capacity: 550, containers: true,
  creeps: [{ role: 'miner', source: 0 }, { role: 'miner', source: 1 }] });
w.tick();
assert.deepStrictEqual(roleOf(w), ['hauler']);

// 8. roads get planned on a road tick once containers exist; every role runs without throwing
w = makeWorld({ level: 2, energy: 550, capacity: 550, containers: true, time: 2000,
  creeps: [{ role: 'miner', source: 0 }, { role: 'miner', source: 1 },
    { role: 'hauler', source: 0 }, { role: 'hauler', source: 1, working: true },
    { role: 'upgrader', source: 0 }, { role: 'builder', source: 1, working: true },
    { role: 'harvester', source: 0, working: true }] });
// extensions already planned/built would block roads; simulate none pending by running on a tick
// where only roads can be placed: first tick places extensions, so clear them as if built
w.tick();
assert.ok(w.sites('extension').length === 5);
assert.strictEqual(w.sites('road').length, 0, 'roads wait for extension sites');
assert.strictEqual(w.logs.length, 0, `role errors: ${w.logs.join('\n')}`);

// 9. containers and extensions built: roads go to both containers and the controller
w = makeWorld({ level: 2, energy: 550, capacity: 550, containers: true, extensions: 5, time: 2000 });
w.tick();
const roads = w.sites('road');
assert.ok(roads.length > 5 && roads.length <= 30, `road count ${roads.length}`);
assert.ok(roads.some(r => r.pos.getRangeTo({ x: 25, y: 20 }) === 1), 'road reaches source 1 container');
assert.ok(roads.some(r => r.pos.getRangeTo({ x: 36, y: 22 }) === 1), 'road reaches source 2 container');
assert.strictEqual(new Set(roads.map(r => `${r.pos.x},${r.pos.y}`)).size, roads.length, 'no duplicate road sites');

w = makeWorld({ level: 1, energy: 300, capacity: 300, containers: true, time: 2000 });
// RCL1 never plans roads/containers
w.tick();
assert.strictEqual(w.sites('road').length + w.sites('container').length, 0);

console.log('smoke test: all checks passed');
