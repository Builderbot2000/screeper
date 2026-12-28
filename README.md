# screeper

Colony bot for [Screeps: World](https://screeps.com), player **Builderbot**, room **shard3 / W27S28**.

## How the bot plays

- **RCL1:** generalist harvesters (2 per source) fill the spawn, then build or upgrade. 3 upgraders.
- **RCL2+:** a container goes next to each source. Once a container is built, a static miner (up to 5 WORK) parks on it, and a hauler per container carries the energy to spawn, extensions and towers. Harvesters are phased out source by source. Miners are replaced 60 ticks before they die.
- **Roads** from the spawn to both containers and the controller, planned every 200 ticks once the containers exist and no other construction is pending (at most 30 road sites at a time).
- Extensions and towers are auto-placed in a checkerboard around the spawn. Towers attack, heal, then repair. Safe mode triggers automatically under attack.
- If every harvester and hauler dies, the spawn makes a cheap one from whatever energy is left.

## Layout

- `src/main.js` is the bot. Every `.js` file in `src/` is uploaded as a module with the same name, so `require('role.harvester')` works if you split it up later.
- `test/smoke.js` runs the loop against a small mock of the game API (`npm test`, after `npm ci`). It catches crashes and bad spawn or planning decisions, not gameplay balance.
- `scripts/deploy.js` uploads `src/` to the Screeps API (Node 18+).
- `.github/workflows/deploy.yml` runs `npm run check` on every pull request and push to `main`, and deploys on every push to `main`.
- `docs/HANDOFF.md` has the colony notes, current status and next ideas.
- `AGENTS.md` has the instructions for coding agents. `CLAUDE.md` only imports it.

## Deploying

**Automatic (recommended):** pushes to `main` deploy by themselves once the repo has a `SCREEPS_TOKEN` secret.

1. In Screeps, open Account → [Auth Tokens](https://screeps.com/a/#!/account/auth-tokens) and create a token with full access (or at least the `POST /api/user/code` endpoint).
2. In GitHub, open this repo's Settings → Secrets and variables → Actions → New repository secret. Name it `SCREEPS_TOKEN` and paste the token.
3. Push to `main`, or run the workflow by hand from the Actions tab.

Without the secret, the deploy step only prints a warning and skips.

**From your own machine:**

```sh
npm ci
SCREEPS_TOKEN=... npm run deploy
```

This runs `npm run check` first and uploads nothing if it fails.

Set `SCREEPS_BRANCH` to upload to a code branch other than `default`.

**By hand:** paste `src/main.js` into the `main` module in the in-game Script tab.
