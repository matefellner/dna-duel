# DNA Duel

Turn-based shooter on a DNA strand — single-player against 3 bots, or multiplayer (2–4 players).

**Play (single-player):** https://matefellner.github.io/dna-duel/

For the Hungarian version of this document see [README.hu.md](README.hu.md).

## Quick Rules

The in-game tutorial covers everything — click **Rules** in the header (it opens automatically on first visit).

- You + up to 3 bots (or other players), everyone against everyone. Last one standing wins.
- Each turn you roll a die: that many **actions** to spend. Leftovers are lost.
- **Move:** 1 action per bond. You can pass through occupied nodes but can't stop on them.
- **Shoot:** 2 actions, range 3 bonds (measured along the strand). Hits when roll + attack bonus > distance + defence bonus; a 6 always hits within range. Deals 1 damage; everyone starts with 4 HP.
- **Bases** (rooms connecting the two strands). Bonus applies only while you stand on the base:
  - **A**denine — **Armor**: defence +1 (harder to hit)
  - **T**hymine — **Telescope**: range +1 (shoot one bond further)
  - **C**ytosine — **Crosshair**: attack +1 (easier to hit)
  - **G**uanine — **Gunpowder**: damage +1 (deal 2 instead of 1)
- Everyone starts on a phosphate (P). Items spawn on oxygen nodes; walk onto one to pick it up for free.

## Items

| Item | Effect |
|-|-|
| Heal (+1 HP) | Restore 1 HP, up to 4. |
| Weapon | +1 range. Only one at a time. |
| Burst | +3 ammo (max 9). Each shot costs one charge; with ammo deals double damage. |
| Speed | +1 free move per turn for 5 of your turns. Stacks. Free moves can only be used to move. |
| Shield | Absorbs the next hit, then breaks. While held: −1 action per turn (min 1). |

## Bot Personalities

| Profile | Behaviour |
|-|-|
| Sniper | Prioritises the target with the best hit chance. |
| Rusher | Moves aggressively toward the nearest opponent. |
| Cautious | Avoids low-HP situations; prefers cover. |
| Hunter | Chases the weakest opponent. |

## Single-player

Open `index.html` directly in a browser — no server needed.

## Multiplayer

The multiplayer client lives in `web/` and requires the Node.js server in `server/`.

```bash
# Install dependencies
npm install

# Start the server (default port 8080)
npm start          # or: node server/hub.js

# Open the client
open http://localhost:8080
```

The UI supports **HU / EN** language switching (button in the header on every screen).

## Local development

```bash
npm install
npm start          # server on :8080 with static file serving
cd web && npx vite # hot-reload dev server on :5173 (proxies WS to :8080)
npm test           # run all tests
npm run build      # production build of the web client
```
