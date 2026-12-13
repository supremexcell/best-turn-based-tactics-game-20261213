# ASHEN BANNER: 5 Classes, 6 Maps, Terrain & Initiative Turns

[![make.fun](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/supremexcell/best-turn-based-tactics-game-20261213/rank.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600/leaderboard)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/supremexcell/best-turn-based-tactics-game-20261213/reward.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600/leaderboard)

Lead five heroes — Knight, Archer, Mage, Cleric and Scout — against
the ashen host in a complete turn-based tactics game that plays
offline in a desktop browser from its own files: no network, no build
step, no external assets. Units act one by one in speed order on a
14×11 grid where forest cover, high ground, mountains, rivers and
fort walls all change the math of every fight.

## How it plays

- **Initiative turns.** Every unit, yours and the enemy's, acts in
  SPD order. The turn-order strip at the top always shows who is
  next; the gold ring marks who is acting now.
- **Move, then strike.** Click a blue tile to move along the dotted
  path; red tiles are in weapon range. Before any attack lands, the
  forecast panel shows damage, hit chance, crit chance and the
  counterattack you would eat — confirm with FIGHT or back out.
- **Five classes, five specials.** Knight's Power Strike, Archer's
  Volley (two shots at range 2–3), Mage's 3×3 Fireball, Cleric's
  Mend, Scout's Dash — each on its own cooldown.
- **Terrain is tactics.** Forests cost 2 to enter and shave 20 off
  enemy hit chance; high ground adds damage and accuracy; mountains
  are slow but sturdy; forts heal 4 HP a round; water blocks the way.
- **Six campaign maps, four objectives.** Rout the host, seize the
  banner fort, survive six rounds, and bring down the Ashen Warlord —
  plus seeded skirmishes between battles. Heroes earn XP, level up
  with real stat growths, and rest at camp between maps.
- **Deterministic battles.** Every roll comes from a seeded RNG:
  `?seed=N` replays the same fight, and the headless playtest proves
  it. Progress saves in your browser; Continue picks the campaign up.
- **Normal or Hard.** Hard fields tougher enemies for a sterner test.

## Controls

- Mouse: click tiles, targets and buttons; right-click cancels.
- Keyboard: arrows move the cursor, Enter confirms, A attacks,
  S uses the special, Space waits, Esc cancels, M mutes.

## Run it

```
node serve.ts          # then open http://localhost:8080
node playtest.mjs      # headless verification of the whole engine
MAKEFUN_OUTPUT_DIR=out node main.ts   # build the hand-in dossier
```

## Structure

- `game/src/data.js` — terrain rules, classes, enemies, 6 maps, skirmish generator
- `game/src/sim.js` — DOM-free engine: movement, combat, AI, XP, campaign
- `game/src/render.js` — canvas battlefield, HUD, forecast and camp screens
- `game/src/main.js` — input, screens, animation queue, saves, shot staging
- `game/src/audio.js` — WebAudio synth hits, blasts and fanfares
- `game/src/random.js` — mulberry32 seeded RNG and value noise
