# Screeps handoff (2026-12-19)

## Account
- Screeps username: **Builderbot** (signed in with GitHub; Steam linked)
- CPU: **20** (Screeps: World base game, bought on Steam). No lifetime CPU unlock, so play on **shard3** only.

## Colony
- Shard/room: **shard3 / W27S28**
- Spawn: **Spawn1 at (30, 21)**, placed 2026-12-19. World status: `normal`. Safe mode is on (new room).
- Room layout: controller at (25,19); sources at (24,20), right next to the controller, and (37,23). Mineral: O. Open plains terrain.
- Neighbours: no owned rooms within 2 rooms. W26S29, W28S29 and W24S29 nearby are free 2-source rooms, good later expansion targets.

## Code status
- Bot written and syntax-checked: `main.js` (single module, ~9.6 KB).
  - Roles: harvester ×4 (fills spawn, extensions and towers, then builds or upgrades), upgrader ×3, builder ×2 (only spawned while construction sites exist).
  - Bodies scale with energy capacity: up to 5× [WORK,CARRY,MOVE], capped at 1000 energy. An emergency 200-energy harvester spawns if all harvesters die.
  - Source load balancing; picks up dropped energy, tombstones and ruins.
  - Base planner runs every 50 ticks: checkerboard extensions plus towers around the spawn, kept 2 tiles clear of sources and the controller.
  - Towers attack, then heal, then repair (repair only above 500 energy). Safe mode turns on automatically if armed hostiles damage the spawn or towers, or if there are no towers.
- **NOT YET UPLOADED.** The room has a spawn but no running code.
  - The upload via `POST /api/user/code` (branch `default`) failed with `unauthorized`: the browser-pane session was logged out after Steam was linked.

## Blockers / next steps
1. **Sign in to screeps.com again** in the Claude desktop browser pane (GitHub or Steam button). GitHub OAuth opens an Authorize screen; if the pane lands on a blank callback page, wait or go back to https://screeps.com/a/.
2. **GitHub repo:** done. The code lives in `Builderbot2000/screeper`; see the README for deploying (GitHub Action with a `SCREEPS_TOKEN` secret the user creates, or `npm run deploy`).
3. After uploading, watch the first creeps spawn, check the Console for errors, and confirm extensions get placed at RCL2.

## Later ideas
- ~~Static miners plus containers at sources, haulers, and roads~~: done, kicks in at RCL2.
- Controller container or link so upgraders stop drawing from source containers.
- Storage at RCL4; links.
- Remote mining W26S29 / W28S29; claim a second room when GCL allows.
