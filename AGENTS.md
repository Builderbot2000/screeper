# Screeper

Colony bot for Screeps: World. Read README.md for how it plays and
docs/HANDOFF.md for the colony's layout, status and next ideas.

- Run `npm ci` once, then `npm run check` before every commit.
- The bot runs in the game's own runtime: no Node APIs or npm packages in
  `src/`. The game supplies `_` (lodash 3).
- Every `.js` file in `src/` uploads as a module. `main.js` must export `loop`.
- CPU is limited to 20 on shard3. Avoid repeated `find` and path searches.
- The smoke test mocks the game. Passing means no crash, not good play. Add a
  case when you change spawning or planning.
- `npm run deploy` and pushes to `main` change the live colony. Do either only
  when the owner has asked for it.
- The token comes from the `SCREEPS_TOKEN` environment variable. Never commit
  or print it.
- After a deploy, update the status section of docs/HANDOFF.md.
