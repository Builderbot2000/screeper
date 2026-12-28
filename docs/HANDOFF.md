# Screeps handoff

## Account
- Screeps username: **Builderbot** (signed in with GitHub; Steam linked)
- CPU: **20** (Screeps: World base game, bought on Steam). No lifetime CPU unlock, so play on **shard3** only.

## Colony
- Shard/room: **shard3 / W27S28**
- Spawn: **Spawn1 at (30, 21)**, placed 2026-12-19.
- Room layout: controller at (25,19); sources at (24,20), right next to the controller, and (37,23). Mineral: O. Open plains terrain.
- Neighbours: no owned rooms within 2 rooms. W26S29, W28S29 and W24S29 nearby are free 2-source rooms, good later expansion targets.

## Status
- **Live on shard3 since 2026-12-19**, uploaded to the `default` code branch. The RCL2 economy (containers, static miners, haulers, roads) went up the same day.
- When last checked, on 2026-12-19, the room was still RCL1 and spawning harvesters. Nobody has recorded the colony's state since.
- README.md describes the current roles and base planning.

## Next steps
1. Add the `SCREEPS_TOKEN` Actions secret (not set as of 2026-12-28; steps in README.md), so merges to `main` deploy.
2. Check the room in the game client: controller level, errors in the Console, and whether containers and extensions were placed at RCL2.

## Later ideas
- ~~Static miners plus containers at sources, haulers, and roads~~: done, kicks in at RCL2.
- Controller container or link so upgraders stop drawing from source containers.
- Storage at RCL4; links.
- Remote mining W26S29 / W28S29; claim a second room when GCL allows.
