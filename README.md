# screeper

Colony bot for [Screeps: World](https://screeps.com), player **Builderbot**, room **shard3 / W27S28**.

## Layout

- `src/main.js` is the bot. Every `.js` file in `src/` is uploaded as a module with the same name, so `require('role.harvester')` works if you split it up later.
- `scripts/deploy.js` uploads `src/` to the Screeps API (no dependencies, Node 18+).
- `.github/workflows/deploy.yml` syntax-checks every push and PR, and deploys on every push to `main`.
- `docs/HANDOFF.md` has the colony notes and the plan.

## Deploying

**Automatic (recommended):** pushes to `main` deploy by themselves once the repo has a `SCREEPS_TOKEN` secret.

1. In Screeps, open Account → [Auth Tokens](https://screeps.com/a/#!/account/auth-tokens) and create a token with full access (or at least the `POST /api/user/code` endpoint).
2. In GitHub, open this repo's Settings → Secrets and variables → Actions → New repository secret. Name it `SCREEPS_TOKEN` and paste the token.
3. Push to `main`, or run the workflow by hand from the Actions tab.

Without the secret, the deploy step only prints a warning and skips.

**From your own machine:**

```sh
SCREEPS_TOKEN=... npm run deploy
```

Set `SCREEPS_BRANCH` to upload to a code branch other than `default`.

**By hand:** paste `src/main.js` into the `main` module in the in-game Script tab.
