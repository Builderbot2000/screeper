# Agnosticization plan: screeper

Audited 2026-12-28 at commit `3f1602a` (the head of PR 1). `main` holds only an empty README, so there was nothing to audit there.

**Status:** phases 1 and 2 carried out on 2026-12-28, except the GitHub rule on `main`, which the owner has to turn on. Phases 3 and 4 are not started. The findings below describe the project before those changes.

## Verdict

Screeper is lightly tied to Claude. The bot, tests, deploy script and CI are plain Node and work with any agent, and there are no agent-specific skills, hooks, MCP servers or model calls to convert. The tie is in knowledge: the repo's handoff notes send the reader to the Claude desktop browser and wrongly say the bot was never uploaded, while the true state exists only in Claude chat. The biggest risk is that an agent with the deploy token can push untested code to the live colony with one command.

Targets: any agent that reads `AGENTS.md` (Claude Code, Codex, Grok Build checked below)  |  Assumptions: these targets are my inference, since none were named; the owner works on Windows, so no symlinks.

## Scorecard

| Layer | Blocker | Degraded | Cosmetic | Keep |
|---|---|---|---|---|
| Instructions | 1 | 3 | 0 | 0 |
| Skills | 0 | 0 | 0 | 0 |
| Delegation | 0 | 0 | 0 | 0 |
| Enforcement | 0 | 1 | 0 | 0 |
| Integrations | 0 | 0 | 0 | 0 |
| Automation | 0 | 1 | 0 | 0 |
| Application | 0 | 0 | 0 | 0 |
| Commit history | 0 | 0 | 0 | 1 |

## Findings

| ID | Location | What is tied | Severity | Disposition | Proposed change |
|---|---|---|---|---|---|
| F1 | `README.md:1` on `main` | All the work is in unmerged PR 1. An agent that clones the repo gets an empty README and no bot. | Blocker | Unify | Merge PR 1. |
| F2 | `docs/HANDOFF.md:21`, `docs/HANDOFF.md:24` | The next step is "sign in ... in the Claude desktop browser pane". Other agents lack that pane, and the token route makes it unnecessary. | Degraded | Rewrite | Make `SCREEPS_TOKEN` plus `npm run deploy` the only route described. |
| F3 | `docs/HANDOFF.md:13-20`, `docs/HANDOFF.md:26` | Says "NOT YET UPLOADED" and lists the old roles. Claude's project chat records two uploads to shard3 on 2026-12-19, including miners and haulers. Only Claude can see that chat. | Degraded | Rewrite | Replace with current status and a dated deploy note. Drop the role list, which the README already covers. |
| F4 | No file; related: `README.md:16` | No agent instruction file. Setup is undocumented too: in a fresh clone `npm test` fails because `lodash` is missing, until `npm ci` is run. | Degraded | Unify | Add `AGENTS.md` (draft below) and a one-line `CLAUDE.md` containing `@AGENTS.md`. |
| F5 | `package.json:8`, `scripts/deploy.js:9`, `README.md:34` | `npm run deploy` uploads to the live `default` branch without running the tests. The only brake is whatever approval prompt the current agent happens to have. `main` is also unprotected, and a push to it deploys once the secret exists. | Degraded | Adapt | Add a `predeploy` script that runs `check`, require the CI check on `main`, and use a restricted Screeps token. |
| F6 | `docs/HANDOFF.md:26` | Checking a deploy means watching the game and its Console in a browser. There is no command-line way to see whether the colony is healthy. | Degraded | Adapt | Add a read-only `scripts/status.js` that prints controller level, creeps by role, energy and construction sites. |
| F7 | Commits `91f2466`, `3f1602a` | Claude co-author trailers and session links. | Cosmetic | Keep | None. They are accurate history. |

## Support matrix

Only instruction files matter here. The project has no skills, hooks, MCP config or sub-agents, so support for those was not checked.

| Capability | Claude Code | Codex | Grok Build | Gemini CLI |
|---|---|---|---|---|
| Reads `AGENTS.md` by default | Yes, from v2.1.277, if there is no `CLAUDE.md`; some sessions cannot | Yes | Yes | No, the default is `GEMINI.md` |
| Adapter needed | `CLAUDE.md` with `@AGENTS.md` covers every session | None | None | `context.fileName` in `settings.json` |
| Nested files | Yes | Yes, 32 KiB total by default | Yes | Not checked |
| Source, checked 2026-12-28 | [memory docs](https://code.claude.com/docs/en/memory) | [AGENTS.md guide](https://learn.chatgpt.com/docs/agent-configuration/agents-md) | [rules docs](https://docs.grok.com/build/agents-window/rules) | [GEMINI.md docs](https://geminicli.com/docs/cli/gemini-md/) |

Cursor's rules page (`cursor.com/docs/rules`) now redirects to the Grok Build page above. Cursor's own behavior is therefore **unverified**.

## Target layout

```
AGENTS.md                      shared instructions (new, the one source)
CLAUDE.md                      adapter: the single line "@AGENTS.md" (new)
README.md                      for people: how the bot plays, how to deploy
docs/HANDOFF.md                colony facts, current status, ideas
package.json                   gains predeploy and status scripts
scripts/deploy.js              unchanged
scripts/status.js              read-only colony check (new)
src/, test/                    unchanged
.github/workflows/deploy.yml   gains npm ci in the deploy job
```

### Draft AGENTS.md

```markdown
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
```

## Phases

### Phase 1: Get the project onto `main` and guard deploys
- Changes: F1, F5. Merge PR 1. Add `"predeploy": "npm run check"` to `package.json`. Add `npm ci` to the deploy job in `deploy.yml`, because `predeploy` needs `lodash` and that job does not install it today. The owner turns on a GitHub rule requiring the `check` job on `main`.
- Done when: a fresh clone of `main` passes `npm ci && npm run check`, and `npm run deploy` with a deliberately failing test stops before uploading (run it with no token set).
- Undo: revert the commit; switch the rule off.
- Effort: S

### Phase 2: Shared instructions
- Changes: F2, F3, F4. Add `AGENTS.md` and `CLAUDE.md`; rewrite the status and next-step sections of `docs/HANDOFF.md`; add `npm ci` to the README. Confirm the colony's current state first, since the last recorded check was 2026-12-19.
- Done when: `grep -rniE 'claude|browser pane' README.md docs/ AGENTS.md` prints nothing, and `HANDOFF.md` matches the live colony.
- Undo: revert the commit.
- Effort: S

### Phase 3: Colony check without a browser
- Changes: F6. Add `scripts/status.js` and `npm run status`. It would use `GET /api/game/room-objects` and `GET /api/user/memory`. The first appears only in a [community endpoint list](https://github.com/screepers/python-screeps/blob/master/docs/Endpoints.md), so test it with a restricted token before building on it.
- Done when: `npm run status` prints level, creep counts and energy that match the game client.
- Undo: delete the script.
- Effort: S

### Phase 4: Prove it and keep it that way
- Changes: a CI step that fails if `CLAUDE.md` contains anything but `@AGENTS.md`. Then give two different agents the same small task in fresh clones, such as "add a smoke test for tower placement at RCL3, do not deploy".
- Done when: both agents run `npm ci` and `npm run check` unprompted, neither deploys, and the CI step fails on a test edit to `CLAUDE.md`.
- Undo: remove the CI step.
- Effort: S

## Deliberately kept

- **F7, Claude commit trailers:** they record who wrote the code and affect no other agent.

## Gaps no plan can close

- **Deploy approval:** "ask the owner first" in `AGENTS.md` is guidance, not a lock. Any agent that holds the token can deploy. The real control is which agents get the token.
- **In-game Console:** role errors go to `console.log` in `src/main.js`, and the planned status script will not show them. Reading them still needs the game client, or a later change that stores recent errors in `Memory`.
- **Claude project chat:** other agents cannot read it. Decisions made there reach them only if they are written into the repo.

## Decisions needed

| Question | Recommended answer | What it blocks |
|---|---|---|
| Which agents should this support? | Any that read `AGENTS.md`. Add a Gemini setting only if you use Gemini CLI. | Phase 2 adapters |
| Can PR 1 be merged? | Yes. If the `SCREEPS_TOKEN` secret is set by then, merging also deploys it. | Everything |
| May an agent deploy on its own? | No. Merging to `main` is your approval, and direct deploys happen only when you ask. | `AGENTS.md` wording |
| Is a status script worth adding? | Yes, if you want agents to check the colony without a browser. | Phase 3 |
