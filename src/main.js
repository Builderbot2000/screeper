// Colony bot for Screeps: World (shard3, 20 CPU).
// Early game (RCL1): generalist harvesters fill the spawn and upgrade.
// From RCL2: a container next to each source, one static miner per container,
// haulers carry container energy to spawn/extensions/towers, and roads link
// spawn, sources and controller. Harvesters phase out once every source is mined.
// Also: body scaling, extension/tower auto-placement, tower defense/repair,
// emergency recovery and auto safe mode.

const TARGETS = { upgrader: 3, builder: 2, harvestersPerUnminedSource: 2 };
const MAX_SPAWN_ENERGY = 1000;
const MINER_PRESPAWN_TTL = 60; // replace a miner this many ticks before it dies
const ROAD_SITE_CAP = 30; // max road construction sites at once

// ---------- per-tick cache ----------
let cacheTick = -1;
let cache = {};
function cached(key, fn) {
  if (cacheTick !== Game.time) { cacheTick = Game.time; cache = {}; }
  if (!(key in cache)) cache[key] = fn();
  return cache[key];
}

// For each source: its container (if built) and container site (if planned).
function sourceInfo(room) {
  return cached(`src:${room.name}`, () => room.find(FIND_SOURCES).map(source => ({
    source,
    container: source.pos.findInRange(FIND_STRUCTURES, 1, {
      filter: s => s.structureType === STRUCTURE_CONTAINER,
    })[0] || null,
    site: source.pos.findInRange(FIND_CONSTRUCTION_SITES, 1, {
      filter: s => s.structureType === STRUCTURE_CONTAINER,
    })[0] || null,
  })));
}

function containerFor(sourceId, room) {
  const info = sourceInfo(room).find(i => i.source.id === sourceId);
  return info ? info.container : null;
}

// ---------- bodies ----------
function repeatBody(unit, n) {
  const body = [];
  for (let i = 0; i < n; i++) body.push(...unit);
  return body;
}

function bodyFor(role, energy, emergency) {
  if (role === 'miner') {
    // 5 WORK fully drains a 3000-energy source every 300-tick regen cycle
    const work = Math.max(2, Math.min(5, Math.floor((energy - 50) / 100)));
    const move = Math.max(1, Math.min(3, Math.floor((energy - work * 100) / 50)));
    return [...Array(work).fill(WORK), ...Array(move).fill(MOVE)];
  }
  if (role === 'hauler') {
    return repeatBody([CARRY, CARRY, MOVE], Math.max(1, Math.min(6, Math.floor(energy / 150))));
  }
  if (emergency) return [WORK, CARRY, MOVE];
  const n = Math.max(1, Math.min(Math.floor(energy / 200), role === 'harvester' ? 4 : 5));
  return repeatBody([WORK, CARRY, MOVE], n); // 200 energy per set
}

// ---------- spawning ----------
function runSpawning(room) {
  const spawn = room.find(FIND_MY_SPAWNS).find(s => !s.spawning);
  if (!spawn) return;
  const creeps = _.filter(Game.creeps, c => c.memory.room === room.name);
  const count = r => creeps.filter(c => c.memory.role === r).length;
  const sites = room.find(FIND_MY_CONSTRUCTION_SITES).length;
  const sources = sourceInfo(room);

  const liveMiner = s => creeps.some(c => c.memory.role === 'miner' && c.memory.sourceId === s.source.id
    && (c.spawning || c.ticksToLive > MINER_PRESPAWN_TTL));
  const withContainer = sources.filter(s => s.container);
  const mined = withContainer.filter(liveMiner);
  const unmined = sources.length - mined.length;

  const harvesters = count('harvester');
  const haulers = count('hauler');
  const miners = count('miner');

  let role = null;
  let emergency = false;
  let sourceId = null;

  if (harvesters === 0 && haulers === 0) {
    // nothing is feeding the spawn: get a cheap feeder out now
    const stocked = withContainer.some(s => s.container.store[RESOURCE_ENERGY] >= 100);
    role = miners > 0 && stocked ? 'hauler' : 'harvester';
    emergency = true;
  } else if (withContainer.length > mined.length) {
    role = 'miner';
    sourceId = withContainer.find(s => !liveMiner(s)).source.id;
  } else if (haulers < mined.length) {
    role = 'hauler';
  } else if (harvesters < unmined * TARGETS.harvestersPerUnminedSource) {
    role = 'harvester';
  } else if (count('upgrader') < TARGETS.upgrader) {
    role = 'upgrader';
  } else if (count('builder') < (sites > 0 ? TARGETS.builder : needsRepair(room) ? 1 : 0)) {
    role = 'builder';
  }
  if (!role) return;

  const cap = Math.min(room.energyCapacityAvailable, MAX_SPAWN_ENERGY);
  // wait for full energy unless it's an emergency
  if (!emergency && room.energyAvailable < cap) return;
  const energy = emergency ? room.energyAvailable : cap;
  if (emergency && energy < 150) return;
  const body = bodyFor(role, energy, emergency && role === 'harvester' && energy < 400);
  if (!sourceId) sourceId = pickSource(room, creeps, role);
  spawn.spawnCreep(body, `${role}_${Game.time}`, {
    memory: { role, room: room.name, sourceId },
  });
}

// Least-loaded source for this role. Haulers only pick sources with a container.
function pickSource(room, creeps, role) {
  let candidates = sourceInfo(room);
  if (role === 'hauler') {
    const withContainer = candidates.filter(s => s.container);
    if (withContainer.length) candidates = withContainer;
  }
  let best = null, bestLoad = Infinity;
  for (const { source } of candidates) {
    const load = creeps.filter(c => c.memory.sourceId === source.id
      && (role === 'hauler' ? c.memory.role === 'hauler' : c.memory.role !== 'hauler')).length;
    if (load < bestLoad) { best = source; bestLoad = load; }
  }
  return best && best.id;
}

function needsRepair(room) {
  return cached(`repair:${room.name}`, () => room.find(FIND_STRUCTURES, {
    filter: s => (s.structureType === STRUCTURE_ROAD || s.structureType === STRUCTURE_CONTAINER)
      && s.hits < s.hitsMax * 0.5,
  }).length > 0);
}

// ---------- creep helpers ----------
function updateWorking(creep) {
  if (creep.memory.working && creep.store[RESOURCE_ENERGY] === 0) creep.memory.working = false;
  if (!creep.memory.working && creep.store.getFreeCapacity() === 0) creep.memory.working = true;
  return creep.memory.working;
}

function gatherEnergy(creep) {
  // pick up dropped energy / tombstones / ruins nearby first
  const dropped = creep.pos.findClosestByRange(FIND_DROPPED_RESOURCES, {
    filter: r => r.resourceType === RESOURCE_ENERGY && r.amount >= 50,
  });
  if (dropped && creep.pos.getRangeTo(dropped) <= 5) {
    if (creep.pickup(dropped) === ERR_NOT_IN_RANGE) creep.moveTo(dropped, { reusePath: 10 });
    return;
  }
  const loot = creep.pos.findClosestByRange([...creep.room.find(FIND_TOMBSTONES), ...creep.room.find(FIND_RUINS)]
    .filter(t => t.store[RESOURCE_ENERGY] > 0));
  if (loot && creep.pos.getRangeTo(loot) <= 8) {
    if (creep.withdraw(loot, RESOURCE_ENERGY) === ERR_NOT_IN_RANGE) creep.moveTo(loot, { reusePath: 10 });
    return;
  }
  // non-harvesters may draw from storage/containers if they exist
  if (creep.memory.role !== 'harvester') {
    const store = creep.pos.findClosestByPath(FIND_STRUCTURES, {
      filter: s => (s.structureType === STRUCTURE_STORAGE || s.structureType === STRUCTURE_CONTAINER)
        && s.store[RESOURCE_ENERGY] >= 100,
    });
    if (store) {
      if (creep.withdraw(store, RESOURCE_ENERGY) === ERR_NOT_IN_RANGE) creep.moveTo(store, { reusePath: 10 });
      return;
    }
  }
  let source = Game.getObjectById(creep.memory.sourceId);
  if (!source || source.energy === 0) {
    source = creep.pos.findClosestByPath(FIND_SOURCES_ACTIVE) || source;
  }
  if (source && creep.harvest(source) === ERR_NOT_IN_RANGE) {
    creep.moveTo(source, { reusePath: 10, visualizePathStyle: { stroke: '#ffaa00' } });
  }
}

function deliverEnergy(creep) {
  const target = creep.pos.findClosestByPath(FIND_MY_STRUCTURES, {
    filter: s => (s.structureType === STRUCTURE_SPAWN || s.structureType === STRUCTURE_EXTENSION)
      && s.store.getFreeCapacity(RESOURCE_ENERGY) > 0,
  }) || creep.pos.findClosestByPath(FIND_MY_STRUCTURES, {
    filter: s => s.structureType === STRUCTURE_TOWER && s.store.getFreeCapacity(RESOURCE_ENERGY) > 200,
  }) || creep.room.storage;
  if (target && target.store.getFreeCapacity(RESOURCE_ENERGY) > 0) {
    if (creep.transfer(target, RESOURCE_ENERGY) === ERR_NOT_IN_RANGE) {
      creep.moveTo(target, { reusePath: 10, visualizePathStyle: { stroke: '#ffffff' } });
    }
    return true;
  }
  return false;
}

function build(creep) {
  const site = creep.pos.findClosestByPath(FIND_MY_CONSTRUCTION_SITES);
  if (site) {
    if (creep.build(site) === ERR_NOT_IN_RANGE) creep.moveTo(site, { reusePath: 10 });
    return true;
  }
  return false;
}

function repair(creep) {
  const target = creep.pos.findClosestByPath(FIND_STRUCTURES, {
    filter: s => s.hits < s.hitsMax * 0.5 && s.structureType !== STRUCTURE_WALL
      && s.structureType !== STRUCTURE_RAMPART,
  });
  if (target) {
    if (creep.repair(target) === ERR_NOT_IN_RANGE) creep.moveTo(target, { reusePath: 10 });
    return true;
  }
  return false;
}

function upgrade(creep) {
  const ctrl = creep.room.controller;
  if (creep.upgradeController(ctrl) === ERR_NOT_IN_RANGE) {
    creep.moveTo(ctrl, { reusePath: 10, visualizePathStyle: { stroke: '#33ff66' } });
  }
}

// ---------- roles ----------
const roles = {
  harvester(creep) {
    if (!updateWorking(creep)) return gatherEnergy(creep);
    if (deliverEnergy(creep)) return;
    if (build(creep)) return;
    upgrade(creep);
  },
  upgrader(creep) {
    if (!updateWorking(creep)) return gatherEnergy(creep);
    upgrade(creep);
  },
  builder(creep) {
    if (!updateWorking(creep)) return gatherEnergy(creep);
    if (build(creep)) return;
    if (repair(creep)) return;
    upgrade(creep);
  },

  // Sits on its source's container and harvests forever; energy falls into the container.
  miner(creep) {
    const source = Game.getObjectById(creep.memory.sourceId);
    if (!source) return;
    const container = containerFor(source.id, creep.room);
    if (container && !creep.pos.isEqualTo(container.pos)) {
      // step onto the container unless another creep is parked there
      const blocker = container.pos.lookFor(LOOK_CREEPS)[0];
      if (!blocker || !blocker.my || blocker.memory.role !== 'miner') {
        creep.moveTo(container, { reusePath: 20, visualizePathStyle: { stroke: '#ffaa00' } });
        return;
      }
    }
    if (creep.harvest(source) === ERR_NOT_IN_RANGE) creep.moveTo(source, { reusePath: 20 });
  },

  // Carries energy from its source container (and spills around it) to spawn, extensions, towers, storage.
  hauler(creep) {
    if (updateWorking(creep)) {
      if (!deliverEnergy(creep)) {
        // everything is full: wait near the spawn instead of blocking the container
        const spawn = creep.pos.findClosestByRange(FIND_MY_SPAWNS);
        if (spawn && creep.pos.getRangeTo(spawn) > 3) creep.moveTo(spawn, { reusePath: 20, range: 3 });
      }
      return;
    }
    let container = containerFor(creep.memory.sourceId, creep.room);
    if (!container || container.store[RESOURCE_ENERGY] < 50) {
      // own container is dry or gone: help with the fullest one
      const all = sourceInfo(creep.room).map(i => i.container).filter(c => c);
      const fullest = _.max(all, c => c.store[RESOURCE_ENERGY]);
      if (fullest && fullest !== -Infinity && fullest.store[RESOURCE_ENERGY] >= 50) container = fullest;
    }
    const anchor = container ? container.pos : creep.pos;
    const spill = anchor.findInRange(FIND_DROPPED_RESOURCES, 3, {
      filter: r => r.resourceType === RESOURCE_ENERGY && r.amount >= 25,
    })[0];
    if (spill) {
      if (creep.pickup(spill) === ERR_NOT_IN_RANGE) creep.moveTo(spill, { reusePath: 10 });
      return;
    }
    if (container) {
      if (container.store[RESOURCE_ENERGY] === 0 && creep.store[RESOURCE_ENERGY] > 0) {
        creep.memory.working = true; // deliver the partial load instead of idling
        return;
      }
      const res = creep.withdraw(container, RESOURCE_ENERGY);
      if (res === ERR_NOT_IN_RANGE) creep.moveTo(container, { reusePath: 20, range: 1 });
      return;
    }
    gatherEnergy(creep); // no containers left at all: behave like an upgrader on pickup
  },
};

// ---------- base planning ----------
function planBase(room) {
  if (Game.time % 50 !== 0) return;
  const spawn = room.find(FIND_MY_SPAWNS)[0];
  if (!spawn) return;
  const level = room.controller.level;
  planContainers(room, spawn);
  planExtensionsAndTowers(room, spawn, level);
  if (Game.time % 200 === 0) planRoads(room, spawn);
}

function planContainers(room, spawn) {
  if (room.controller.level < 2) return;
  const terrain = room.getTerrain();
  for (const info of sourceInfo(room)) {
    if (info.container || info.site) continue;
    // free tile next to the source, closest to the spawn
    let best = null, bestRange = Infinity;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        if (!dx && !dy) continue;
        const x = info.source.pos.x + dx, y = info.source.pos.y + dy;
        if (x < 1 || x > 48 || y < 1 || y > 48) continue;
        if (terrain.get(x, y) === TERRAIN_MASK_WALL) continue;
        if (room.lookForAt(LOOK_STRUCTURES, x, y).some(s => s.structureType !== STRUCTURE_ROAD)) continue;
        if (room.lookForAt(LOOK_CONSTRUCTION_SITES, x, y).length) continue;
        const range = spawn.pos.getRangeTo(x, y);
        if (range < bestRange) { best = { x, y }; bestRange = range; }
      }
    }
    if (best) room.createConstructionSite(best.x, best.y, STRUCTURE_CONTAINER);
  }
}

function planExtensionsAndTowers(room, spawn, level) {
  const terrain = room.getTerrain();
  const want = {
    [STRUCTURE_EXTENSION]: CONTROLLER_STRUCTURES[STRUCTURE_EXTENSION][level],
    [STRUCTURE_TOWER]: CONTROLLER_STRUCTURES[STRUCTURE_TOWER][level],
  };
  const busy = (x, y) => terrain.get(x, y) === TERRAIN_MASK_WALL
    || room.lookForAt(LOOK_STRUCTURES, x, y).length > 0
    || room.lookForAt(LOOK_CONSTRUCTION_SITES, x, y).length > 0
    || room.lookForAt(LOOK_SOURCES, x, y).length > 0;
  const nearKeyPoint = (x, y) => [...room.find(FIND_SOURCES), room.controller]
    .some(o => Math.max(Math.abs(o.pos.x - x), Math.abs(o.pos.y - y)) <= 2);

  for (const type of [STRUCTURE_TOWER, STRUCTURE_EXTENSION]) {
    const have = room.find(FIND_MY_STRUCTURES, { filter: { structureType: type } }).length
      + room.find(FIND_MY_CONSTRUCTION_SITES, { filter: { structureType: type } }).length;
    let missing = want[type] - have;
    // checkerboard rings around the spawn leave walkable lanes between structures
    for (let r = 2; r <= 8 && missing > 0; r++) {
      for (let dx = -r; dx <= r && missing > 0; dx++) {
        for (let dy = -r; dy <= r && missing > 0; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if ((dx + dy) % 2 !== 0) continue;
          const x = spawn.pos.x + dx, y = spawn.pos.y + dy;
          if (x < 3 || x > 46 || y < 3 || y > 46) continue;
          if (busy(x, y) || nearKeyPoint(x, y)) continue;
          if (room.createConstructionSite(x, y, type) === OK) missing--;
        }
      }
    }
  }
}

// Roads from the spawn to each source container and to the controller.
// Waits until containers are built and other construction is done, so
// extensions and containers always get builders first.
function planRoads(room, spawn) {
  if (room.controller.level < 2) return;
  const sources = sourceInfo(room);
  if (sources.some(s => !s.container)) return;
  const sites = room.find(FIND_MY_CONSTRUCTION_SITES);
  if (sites.some(s => s.structureType !== STRUCTURE_ROAD)) return;
  let budget = ROAD_SITE_CAP - sites.length;
  if (budget <= 0) return;

  const costs = new PathFinder.CostMatrix();
  for (const s of room.find(FIND_STRUCTURES)) {
    if (s.structureType === STRUCTURE_ROAD) costs.set(s.pos.x, s.pos.y, 1);
    else if (s.structureType !== STRUCTURE_CONTAINER && s.structureType !== STRUCTURE_RAMPART) {
      costs.set(s.pos.x, s.pos.y, 255);
    }
  }
  for (const s of sites) {
    if (s.structureType === STRUCTURE_ROAD) costs.set(s.pos.x, s.pos.y, 1);
  }
  for (const s of room.find(FIND_SOURCES)) costs.set(s.pos.x, s.pos.y, 255);

  const goals = [
    ...sources.map(s => ({ pos: s.container.pos, range: 1 })),
    { pos: room.controller.pos, range: 3 },
  ];
  for (const goal of goals) {
    const result = PathFinder.search(spawn.pos, goal, {
      plainCost: 2, swampCost: 10, maxRooms: 1,
      roomCallback: name => (name === room.name ? costs : false),
    });
    for (const step of result.path) {
      if (budget <= 0) return;
      if (step.roomName !== room.name) continue;
      if (room.lookForAt(LOOK_STRUCTURES, step.x, step.y).length) continue;
      if (room.lookForAt(LOOK_CONSTRUCTION_SITES, step.x, step.y).length) continue;
      if (room.createConstructionSite(step.x, step.y, STRUCTURE_ROAD) === OK) {
        costs.set(step.x, step.y, 1); // later paths reuse this road
        budget--;
      }
    }
  }
}

// ---------- defense ----------
function runDefense(room) {
  const hostiles = room.find(FIND_HOSTILE_CREEPS);
  const towers = room.find(FIND_MY_STRUCTURES, { filter: { structureType: STRUCTURE_TOWER } });
  for (const tower of towers) {
    const enemy = tower.pos.findClosestByRange(hostiles);
    if (enemy) { tower.attack(enemy); continue; }
    const hurt = tower.pos.findClosestByRange(FIND_MY_CREEPS, { filter: c => c.hits < c.hitsMax });
    if (hurt) { tower.heal(hurt); continue; }
    if (tower.store[RESOURCE_ENERGY] > 500) {
      const broken = tower.pos.findClosestByRange(FIND_STRUCTURES, {
        filter: s => s.hits < s.hitsMax * 0.6 && s.structureType !== STRUCTURE_WALL
          && s.structureType !== STRUCTURE_RAMPART,
      });
      if (broken) tower.repair(broken);
    }
  }
  // auto safe mode if armed hostiles are hurting us and towers can't cope
  const ctrl = room.controller;
  const armed = hostiles.filter(h => h.getActiveBodyparts(ATTACK) + h.getActiveBodyparts(RANGED_ATTACK)
    + h.getActiveBodyparts(WORK) > 0);
  if (armed.length && !ctrl.safeMode && ctrl.safeModeAvailable > 0 && !ctrl.safeModeCooldown) {
    const damaged = room.find(FIND_MY_STRUCTURES, {
      filter: s => (s.structureType === STRUCTURE_SPAWN || s.structureType === STRUCTURE_TOWER) && s.hits < s.hitsMax,
    });
    if (damaged.length || towers.length === 0) ctrl.activateSafeMode();
  }
}

// ---------- main loop ----------
module.exports.loop = function () {
  for (const name in Memory.creeps) if (!Game.creeps[name]) delete Memory.creeps[name];

  for (const room of Object.values(Game.rooms)) {
    if (!room.controller || !room.controller.my) continue;
    runDefense(room);
    runSpawning(room);
    planBase(room);
  }

  for (const creep of Object.values(Game.creeps)) {
    if (creep.spawning) continue;
    const fn = roles[creep.memory.role];
    if (!fn) continue;
    try {
      fn(creep);
    } catch (err) {
      console.log(`${creep.name} (${creep.memory.role}): ${err.stack || err}`);
    }
  }
};
