# Sleigh Bells Over Baghdad

A first-person browser game built with Three.js. Fly Santa's sleigh from the North Pole across the Bifrost to Baghdad, Fallujah, and Tel Aviv. Deliver presents through glowing rings to win each city, and transform threats into Christmas cheer instead of wreckage.

## Play

The game deploys to GitHub Pages from the `main` branch:

https://ajs1597.github.io/sleigh-bells-over-baghdad/

Desktop browsers with a mouse and keyboard are the primary target. Touch controls appear only on coarse-pointer devices: a left stick steers, buttons fire, and a vertical throttle slider on the right sets throttle from 0.00 (bottom) to 1.00 (top).

## How it works

- **Hangar briefing (first entry to Baghdad):** The first flight into Baghdad opens in first person inside a quiet North Pole hangar beside the runway, with Santa alone in a chair facing a projector screen and the elf on the radio. The slideshow follows the briefing: the projector warms up for a simple slide of Baghdad, Fallujah, and Tel Aviv, and each flag and city name pops in as the elf names it; then slides of the gift train on the mountain incline, a present ring over a Baghdad house, and a homing missile over Fallujah with its launcher below. When the elf signs off, the projector turns off, Santa stands, runs out of the door onto the runway, and the takeoff cutscene and Bifrost follow. The radio script is split into short subtitled segments rather than one block of text.
- **Finale (after Tel Aviv):** Winning Tel Aviv saves the result and plays the campaign finale. Baghdad, Fallujah, and Tel Aviv appear as flags in the night sky, fade to black, slide together, and merge into the Middle Pole flag: a blue field with one white snowflake. A Bah Humbug cloud gathers over the flag and breaks into a Christmas star; the star lights the three dark skylines, raises Middle Pole flags, and brings snow. Rainbow Bifrost ribbons then wrap the star's beam as the sleigh climbs into the dawn. The view cuts back to the hangar, where the projector shows a black "FIN" slide in an old-style serif, and the game fades out to the main menu. The elf's final resupply sentence ("Resupply got here before you did.") plays only if you have beaten at least one train drifting run.
- **Campaign:** Baghdad (14 houses, 27 threats) → Fallujah (14 houses, 28 threats) → Tel Aviv (16 houses, 33 threats). Delivering every present wins the city; transforming threats is optional. Winning a city unlocks the next one, and progress is saved in the browser.
- **Delivery:** Each undelivered house has a wide vertical ring just above its roof. The ring always turns its glowing face to the player. Fly through the ring to drop a present automatically. Presents are unlimited.
- **Sleighdar:** A small diegetic radar sits on the sleigh dash: a green scope in a silver compass bezel, with a rotating sweep line and present dots around a center sleigh marker. Up is your forward. Dots brighten as the sweep passes and fade until the next pass, and delivered presents disappear. It uses no text or numbers.
- **Threats:** Fighters, RPG teams, mortar crews, drones, anti-air guns, missile trucks, and Iron Dome batteries take multiple hits. Drones have no guns: they fly slower, dive at a living reindeer, and turn into spinning tops on impact. A drone that hits the sleigh or the ground also turns into a spinning top and always counts toward the Threat total. Transformed threats become Christmas objects and release a pickup that restores 15 sleigh health and adds 1 flare dust.
- **Reindeer:** All nine reindeer have individual health. Losing one removes it from the formation, lowers speed or steering for the rest of the city, and marks its HUD row "Lost." Eight reindeer fly in a 2 by 4 grid behind Rudolph, the front-center lead. Rudolph's nose and light are brighter; losing him also reduces lock-on range, cone, and speed.
- **Night and fog:** Cities are moonlit and hazy. Fog banks drift over parts of the map. Rudolph's light (H) clears the fog where you fly and lights the way ahead.
- **Weapons:** The blaster fires 10 shots per second with a heat ring on the reticle. Present rockets require a lock and cannot be resupplied in a city. Flare dust diverts inbound homing missiles within 150 m. Missiles can also be shaken by good flying: flying below 30 m weakens their turning, hard break turns make them lose the lock, and they crash into buildings, the ground, and tunnel walls. The red missile arc turns gray and fades when a tracker is lost or destroyed.
- **Fail states:** The city fails if all reindeer are lost, sleigh health reaches zero, or the sleigh touches the ground, a building, or tunnel geometry. The HUD shows no timer, score, or minimap during flight.
- **Tel Aviv finale:** Three Iron Dome batteries fire homing interceptors. A solid riveted iron dome covers the second island while any battery is live. Transforming all three ends the shimmer with an aurora and snowfall and opens a tunnel. In normal play the action pauses for a short cutscene: the camera orbits the dome while its shell rattles and glows, bursts into flying plates and confetti, and reveals the open iron cage beneath. The elf then calls on the radio: "You've done it Santa, the Iron Dome is down! Push through the tunnel from Palestine to Israel and finish the night!" The tunnel is still the only way to the second island. Flying through the tunnel reveals the final district and its last wave. Winning starts a five-second victory flight and completes the campaign.
- **Title secret:** On the title screen, enter the Konami code (up, up, down, down, left, right, left, right, B, A). The first full code unlocks all levels. A second full code on the title screen starts the Bifrost straight to Tel Aviv. The landing turns the three Iron Dome batteries, opens the tunnel, and places the sleigh 80 m before the tunnel gate facing it. Carol of the Bells is guaranteed for the Bifrost and Tel Aviv music on this route. Enter the whole code in reverse (A, B, right, left, right, left, down, down, up, up) on the title screen to play the finale cutscene for testing; it returns to the title screen after FIN.
- **Train run between stages:** After winning Baghdad or Fallujah, choose Continue on the result screen. Santa flies off in his sleigh, then the scene cuts to the gift train racing down a track on a snowy, foggy mountain with a thick pine forest while the elf calls on the radio. The camera moves behind the train as it barrels down the track, counts 3, 2, 1, Go, and reaches the frozen lake at the bottom of the hill, where the ice drift begins at once. There is no intro, retry, or win screen. Dying or finishing slowly keeps the normal 4 present rockets for the next city. A normal finish adds 2 rockets; a really fast finish adds 4 before Fallujah and 6 before Tel Aviv. The first run has fewer ice holes than the second. Steer with A and D or the arrow keys and hold Space or Shift for the handbrake. On touch devices the keyboard hint is hidden and two on-screen controls appear: a round steering wheel at the lower left that you turn like a real wheel, and a handbrake lever at the lower right that you pull down toward you and hold. The lake banks bulge outward in big rounded, squished snow bays on both sides of the straight drivable lane, with a few pine-topped snow islands in the bays, so the lake reads much wider than the lane you play. The ice is slick, with a slight drift assist, a chasing crack behind, and open-water holes that end the run. The finish opens onto the North Pole village. The run only changes the next city's starting rockets. The swapped Konami dev code (last two inputs A, B) starts the train run at once from the title; the standard B, A code keeps its unlock and Tel Aviv secret.

## Controls

| Input | Action |
| --- | --- |
| Mouse | Yaw and pitch |
| W / S | Throttle up / down |
| A / D | Roll |
| Left click | Blaster |
| Space | Present rocket (when locked) |
| Ctrl | Flare dust |
| V | Toggle Reins view / Aim view |
| H | Toggle Rudolph's light |
| Esc or P | Pause |
| A / D or left / right arrows (ice drift) | Steer the train |
| Space or Shift (ice drift) | Handbrake drift |
| Tab / Enter / arrows | Menu and settings navigation |

## Run locally

Requires Node.js 20.19+ or 22.12+ (developed on Node 22).

```bash
npm install
npm run dev
```

Open the printed local URL in a desktop browser.

```bash
npm run build
npm run preview
```

The production build is written to `dist/`.

## Deployment

`.github/workflows/deploy.yml` runs on every push to `main` and on manual dispatch. It installs dependencies with `npm ci`, builds with `npm run build`, and deploys `dist/` to GitHub Pages using the official Pages actions. In the repository settings, the Pages source must be set to **GitHub Actions**.

`vite.config.js` uses a relative `base`, so the build works from a project subpath or a custom domain.

## Tech and assets

- Three.js for rendering and Vite for the dev server and build.
- Rendering pipeline (`src/render.js`): procedural HDR sky environment lighting (PMREM), physically based materials with generated normal and roughness maps, moon shadow maps, screen-space contact shadows and ambient occlusion, aerial perspective with fog pockets and moon scattering, ACES filmic tone mapping, subtle bloom, temporal anti-aliasing with motion jitter, velocity-based motion blur, FXAA, and a light film grade. Internal resolution scales down automatically when frame time stays high.
- No backend, accounts, analytics, ads, telemetry, or network calls during play.
- All models, textures, environment maps, flags, UI, and sound effects are generated in code. Music is synthesized from public-domain carols. Each looping cue picks a carol at random: 40% Carol of the Bells, 20% Jingle Bells, and 40% across Deck the Halls, Joy to the World, Angels We Have Heard on High, God Rest Ye Merry Gentlemen, Hark! The Herald Angels Sing, and O Come, All Ye Faithful. No copyrighted recordings, lyrics, or South Park content are used.
- Radio is a single Elf Dispatch line with code-generated gibberish voice and auto-fading subtitles. It never repeats a number already shown on the HUD.
- Save data uses `localStorage` under `sleigh-bells-save-v1` and stores unlocked cities, best score and stars per city, campaign completion, launch-seen state, and settings (volume, sensitivity, invert Y).
- The approved design and UI rules live in `sleigh-bells-over-baghdad-spec.md`.

## Project structure

```
.github/workflows/deploy.yml   GitHub Pages build and deploy workflow
index.html                     Page shell and canvas
src/
  main.js                      Entry point
  config.js                    Cities, enemies, weapons, scoring, radio copy
  game.js                      Flight, combat, AI, waves, tunnel, campaign, save, debug hooks
  world.js                     Hangar briefing, finale, North Pole, Bifrost, ice drift, city builders, tunnel, snowfall
  assets/slides/               Projector slide screenshots for the hangar briefing (train, ring, missile)
  models.js                    Procedural models, flags, pickups, snow globes, PBR helpers
  render.js                    HDRI environment, PBR texture maps, post-processing pipeline
  audio.js                     Synthesized carol music (weighted random picks), effects, radio voice
  ui.js                        Menus, HUD, tooltips, touch controls
  style.css                    UI and HUD styling
vite.config.js                 Vite config with relative base for Pages
```
