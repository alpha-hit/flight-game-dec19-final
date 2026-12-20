# flight-game-dec19-final

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/alpha-hit/flight-game-dec19-final/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/alpha-hit/flight-game-dec19-final/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**RIVERPOST 12 — 12 parcels, 90 seconds, 3 airstrips.** A bright daytime courier
flight game: pilot the little red post-plane RP-12 in chase view over the
winding Larkspur River, patchwork fields and the coast, thread 12 glowing
numbered delivery rings, then land slow on the Coastal Post airstrip before
the clock and fuel run out. Centre hits and combos build the score; a stall,
a ditch in the fields or an empty tank ends the round.

- Keyboard + mouse: mouse or ←/→ bank, ↑/↓ pitch, W/S throttle (wheel too),
  1/2/3 difficulty (Easy 125 s, Normal 90 s, Hard 75 s + wind), R restart,
  P pause, M sound. Every on-screen button works.
- Lit HUD: altitude, airspeed, heading gauges, compass tape, fuel and
  throttle bars, parcel pips, score, clock, and a valley minimap with the
  dashed route, numbered rings, airstrips and your plane.
- Complete loop: deliveries, combo/centre-hit scoring, fuel, timer, stall
  warning, gentle-touchdown win with grade, crash and timeout losses.
- Offline static files, no libraries, no network requests. Tiny synth engine
  hum and delivery chimes via WebAudio.

## Run it

Open `game/index.html` in a desktop browser, or serve the folder:

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080
```

Hand the entry in (copies `game/` + `screenshots/` and writes `dossier.json`
with the vendored make.fun library):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots are real renders of the game's own code (`game/index.html?shot=1..4`:
live flight, threading a ring, the winning touchdown, the crash).
`game/index.html?autotest=1` runs a scripted autopilot round, a crash dive and
a clock expiry, and reports the results in the page title.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
