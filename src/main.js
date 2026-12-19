// Starter colony bot for Screeps: World (shard3, 20 CPU).
// Roles: harvester (fills spawn/extensions/towers), upgrader, builder.
// Also: body scaling, source balancing, extension/tower auto-placement,
// tower defense/repair, emergency recovery and auto safe mode.

const TARGETS = { harvester: 4, upgrader: 3, builder: 2 };

function bodyFor(role, energy, emergency) {
  if (emergency) return [WORK, CARRY, MOVE];
  const unit = [WORK, CARRY, MOVE]; // 200 energy
  const n = Math.max(1, Math.min(Math.floor(energy / 200), role === 'harvester' ? 4 : 5));
  const body = [];
  for (let i = 0; i < n; i++) body.push(...unit);
  return body;
}

// ---------- spawning ----------
function runSpawning(room) {
  const spawn = room.find(FIND_MY_SPAWNS).find(s => !s.spawning);
  if (!spawn) return;
  const creeps = _.filter(Game.creeps, c => c.memory.room === room.name);
  const count = r => creeps.filter(c => c.memory.role === r).length;
  const sites = room.find(FIND_MY_CONSTRUCTION_SITES).length;

  let role = null;
  if (count('harvester') < TARGETS.harvester) role = 'harvester';
  else if (count('upgrader') < TARGETS.upgrader) role = 'upgrader';
  else if (sites > 0 && count('builder') < TARGETS.builder) role = 'builder';
  if (!role) return;

  const emergency = role === 'harvester' && count('harvester') === 0;
  const energy = emergency ? room.energyAvailable : room.energyCapacityAvailable;
  // wait for full energy unless it's an emergency
  if (!emergency && room.energyAvailable < Math.min(energy, 1000)) return;
  const body = bodyFor(role, Math.min(energy, 1000), emergency && room.energyAvailable < 400);
  spawn.spawnCreep(body, `${role}_${Game.time}`, {
    memory: { role, room: room.name, sourceId: pickSource(room, creeps) },
  });
}

function pickSource(room, creeps) {
  const sources = room.find(FIND_SOURCES);
  let best = null, bestLoad = Infinity;
  for (const s of sources) {
    const load = creeps.filter(c => c.memory.sourceId === s.id).length;
    if (load < bestLoad) { best = s; bestLoad = load; }
  }
  return best && best.id;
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
};

// ---------- base planning ----------
function planBase(room) {
  if (Game.time % 50 !== 0) return;
  const spawn = room.find(FIND_MY_SPAWNS)[0];
  if (!spawn) return;
  const level = room.controller.level;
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
    if (fn) fn(creep);
  }

};
