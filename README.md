# Eclipse v1.2.0

**Orbit a dying star. Hop between rings, dodge comets, outrun its flares.**

A small, fast, hard orbital survival game for [Omarchy](https://omarchy.org)'s **Game Vibes**, built with three.js as a single HTML file. It takes on your desktop theme's colours, glowing with bloom in dark themes and staying crisp in light ones.

![Eclipse in dark mode](screenshot.png)

Light mode uses a sunlit star chart. Eclipse checks the desktop palette for contrasting colors and uses alternatives when several objects would look alike. The moon has a blue halo that turns teal during a phase.

![Eclipse in light mode](screenshot-light.png)

## Install

On Omarchy, open the menu and go to **Install › Gaming › Game Vibes**, then paste this repository's URL. Or use the terminal:

```bash
omarchy games vibes install https://github.com/DeV-433/omarchy-eclipse-game
```

Then launch **Game Vibes** from the app launcher (<kbd>Super</kbd> + <kbd>Space</kbd>) and choose **Eclipse**.

### Without Omarchy

It's a single `index.html` that loads three.js from `../three.min.js`, the copy Game Vibes keeps beside the games, so it plays offline. To run it elsewhere, put a `three.min.js` with the bloom passes (as Game Vibes ships) in the folder above it, then open it in any modern browser with WebGL:

```bash
git clone https://github.com/DeV-433/omarchy-eclipse-game
xdg-open omarchy-eclipse-game/index.html    # or open it in your browser
```

## How to play

Your moon circles a star on one of four rings and never stops moving. Stay alive as long as you can.

| Key | Action |
| --- | --- |
| <kbd>↑</kbd> / <kbd>W</kbd> | Hop out to the next ring |
| <kbd>↓</kbd> / <kbd>S</kbd> | Hop in to the next ring |
| <kbd>←</kbd> / <kbd>A</kbd> | Brake your orbit |
| <kbd>→</kbd> / <kbd>D</kbd> | Boost your orbit |
| <kbd>Space</kbd> | Phase through danger (uses a charge); start a round |
| <kbd>Esc</kbd> / <kbd>P</kbd> | Pause and resume; on the title screen, back to Game Vibes |
| <kbd>Q</kbd> | While paused, back to Game Vibes |
| <kbd>M</kbd> | Sound on or off |
| <kbd>?</kbd> | Show controls and pause an active round |

Switching windows or hiding the game pauses your round. After returning or closing in-game help, press <kbd>Esc</kbd> or <kbd>P</kbd> to resume.

### What's out there

- **Comets** (red) fly the opposite way along a ring. Hop out of their path. Clear a close pass without phasing to earn 25 points times your multiplier. A graze also resets an active combo timer to four seconds.
- **Comet walls** (level 2+) fill every ring but one. Find the gap.
- **Flares** (level 3+): a red lane flickers out from the star, aimed at **where you will be** when it fires. Brake, boost, or change rings to get out of it. Inner rings go around faster, outer ones slower.
- **Mines** (level 4+): a magenta warning ring appears, then a crystal arms on that spot.
- **Motes of light** (green): collect them for points. Collect another within four seconds to build a combo up to **x8**. The bar under the multiplier shows time left. Every 4 motes earns a **phase charge** (up to 3), which makes you briefly untouchable. The four segments under the charges track your progress.

One hit and the star is eclipsed. A new level starts every 15 seconds, and each one is faster and busier than the last. Your best score is saved.

## Files

- `index.html`: the whole game
- `icon.svg`: the tile shown in Game Vibes

## License

MIT

## Regression tests

Run these commands from the game folder on Omarchy with Chromium, npm and
Node.js installed. The test uses the shared `../three.min.js` and an isolated
browser profile. It never reads or changes your saved scores.

```bash
deps=$(mktemp -d)
npm install --prefix "$deps" --ignore-scripts --no-save playwright-core@1.56.1
NODE_PATH="$deps/node_modules" node tests/game.cjs
```

Set `CHROME` and `THREE_JS` to override the executable and renderer paths.
CI verifies the renderer checksum and runs the game in ultrawide and portrait
windows. It checks light theme contrast, menu layouts, HUD alignment, rapid taps at simulated 240 Hz, focus loss,
hazard timing, long frames, pause, restart and saved scores. Game versions use major.minor.patch in the page metadata.
