# Sleigh Bells Over Baghdad — Game Spec

Status: interview complete. This file records the agreed design. No code exists yet.

Working title: **Sleigh Bells Over Baghdad**.

Inspiration: the South Park episode "Red Sleigh Down" (Santa brings Christmas to Iraq and gets shot down). The game uses that premise only. It does not use South Park characters, artwork, voices, clips, logos, or copied lines.

## 1. Summary

A first-person 3D action game for the browser, built with Three.js. The player is Santa in his sleigh. Santa launches from the North Pole, flies through a Bifrost-style rainbow passage, and arrives over Baghdad, then Fallujah, then Tel Aviv.

In each city the player:

- Delivers a present to every house by flying through a wide ring above it. Delivery is automatic. There is no drop key.
- May transform threats by shooting them several times. Transforming threats is optional for the win. Threats never explode into wreckage. They turn into Christmas cheer and stay in the world: jets become flying reindeer, RPG teams become candy-cane arches, mortar crews become snow machines, anti-air trucks become wind-up toy cannons, missile trucks become giant nutcrackers, drones become spinning tops, and Iron Dome batteries become giant snow globes.
- Keeps the sleigh and its nine reindeer alive. Every reindeer has its own health. Lost reindeer reduce speed and steering for the rest of that city. Enemy fire also drains sleigh health.
- In Tel Aviv, brings down three Iron Dome batteries, dodges or decoys their interceptors, flies a service tunnel to the final district, and delivers the last houses.

Losing every reindeer, letting sleigh health reach zero, or touching the ground, a building, or the tunnel fails the city at once. A city is won when every present is delivered. Threats are optional.

The tone is irreverent holiday action-comedy in the spirit of the source episode. Real countries and cities are named plainly. Iraq's flag marks the Iraq levels and Israel's flag marks Tel Aviv. No ethnic or national stereotypes. No civilians are shown or harmed. No gore.

Visual target for now: bright, uplifting, stylized low-poly placeholder art that is quick to build and easy to replace later with higher-fidelity art. Gameplay comes first.

## 2. Locked decisions

| Area | Decision |
| --- | --- |
| Engine | Three.js in a desktop web browser. No Babylon unless a concrete blocker appears. No backend. |
| Platform | Desktop browser is the priority. Mouse and keyboard only on desktop. Best-effort basic touch controls are added only where they do not slow desktop work. No mobile performance, layout, or pointer-lock work. |
| Levels | Baghdad, then Fallujah, then Tel Aviv. |
| Launch | North Pole launch opens the campaign. Each city entry starts with a Bifrost flight into the city. Retry skips the launch and Bifrost. |
| Camera | First person, two views: Reins view (default) and Aim view. |
| Flight | Pointer-lock mouse flight. The mouse banks and pitches. A and D move the rudder. W and S set throttle. |
| Sleigh failure | Sleigh has health. It also fails when all nine reindeer are lost. Any contact with the ground, a building, or tunnel geometry fails the city at once. |
| Reindeer | Eight classic reindeer plus Rudolph. Rudolph leads in the center as the nose and lights. Individual health. Roles differ. Lost reindeer return at the next city. |
| Win rule | Deliver every present. Transforming threats is optional. Waves add fixed reinforcements. |
| Delivery | Wide ring floats just above each undelivered house. Pass through it at any speed to drop one present automatically. Presents are unlimited. |
| Blaster | One rapid candy-cane blaster. Unlimited ammo. Overheats. |
| Rockets | Limited present rockets. Lock-on only. Fire with Space or right click. No lock, no launch. |
| Countermeasure | Flare dust on Ctrl. |
| Enemy roster | Fighters, RPG teams, mortar crews, drones, anti-air gun trucks, homing missile launchers, Iron Dome batteries. All multi-hit. |
| Part damage | Fighters use per-part damage. A destroyed wing, engine, or tail transforms the jet at once. Ground units also have weak parts that stop them firing. |
| After transform | The unit stays as Christmas scenery and releases one cheer pickup. |
| Pickup effect | Restores 15 sleigh health and adds one flare dust charge. It does not heal reindeer. |
| Iron Dome | Three batteries. Interceptors home on Santa. After all three batteries transform, the dome stops firing and a service tunnel opens to the final district. |
| Tunnel | Service tunnel after the batteries. Wide entry, few gentle bends, tight exit doorway. Collision fails the city. |
| City layout | Open district with fixed starting enemies plus scheduled waves. No respawn loops. |
| City targets | 14 houses and 27–28 threats in Iraq, 16 houses and 33 threats in Tel Aviv, 6–8 minutes. Tel Aviv is larger. |
| Sleighdar | Diegetic radar on the sleigh dash: a green scope in a silver compass bezel, sweep line, center sleigh marker, and present dots. Up is forward. No text or numbers. |
| Flags | Iraq's flag appears in Baghdad and Fallujah. Israel's flag appears in Tel Aviv. Host buildings and enemy units in that city both carry the host flag. Red world markers and red squadron markings tell threats apart. |
| Menus and saving | Linear campaign, saved in the browser. City select unlocks after the first win. |
| Results | Three-star rating and numeric score based on reindeer kept, time, and accuracy. Best score and stars are saved. |
| Settings | Sound volume, mouse sensitivity, invert Y. |
| Radio | Elf Dispatch Radio only. Animal Crossing-style gibberish voice made in code, with short typed subtitles that fade by themselves. |
| Music and effects | Public-domain carols synthesized in code, including Carol of the Bells and Jingle Bells, plus generated sound effects. No copyrighted recordings. |
| Ending | After the Tel Aviv win, a finale cutscene merges the three city flags into the Middle Pole, breaks the Bah Humbug cloud into a Christmas star, and lifts the sleigh home. A FIN slide then fades back to the title screen. |

## 3. Campaign flow and screens

1. **Loading.** Short load of the title scene. Plain "Loading" text and one progress bar.
2. **Title.** Animated North Pole diorama is the visual anchor. One filled primary action: "Fly to Baghdad" for a new campaign, or "Continue to Fallujah" / "Continue to Tel Aviv" for the next unfinished city, or "Play from Baghdad" after the campaign is complete. Quiet rows: "Cities" (hidden until the first win) and "Settings".
3. **Cities.** Available after the first win. Lists unlocked cities only. Selecting a row and pressing the primary button "Fly to Baghdad", "Fly to Fallujah", or "Fly to Tel Aviv" opens that city's brief. A quiet "Back" row returns to the title.
4. **Mission brief.** Large flag is the anchor. Shows city name and a short literal objective. Shows two short control lines. Primary: "Fly to Baghdad" (or the chosen city). Quiet row: "Back" to the previous screen. The flag and name match the city:
   - Baghdad and Fallujah: Iraq flag.
   - Tel Aviv: Israel flag.
5. **Hangar briefing, launch, and Bifrost.**
   - First entry to Baghdad: first-person hangar briefing, then North Pole launch from the snowy workshop ramp, then flight into the Bifrost.
   - Later cities: shorter launch from the North Pole sky into the Bifrost. Retry and repeat Baghdad entries skip the hangar briefing.
   - Both are short, playable, and cannot fail. Pointer lock is active. The player can steer lightly and watch the rainbow passage.
   - Arrival fades into the city with the HUD visible. No pop-up.
6. **City play.** Open district, objectives in the HUD, radio callouts, pause on Esc.
7. **Pause.** Primary "Resume". Rows: "Restart [city]" and "Quit to title". Settings are not nested here.
8. **Win.** On the final delivery or transformation, remaining hostile fire stops, a short victory sting plays, and the result screen opens.
   - Baghdad result primary: "Continue to Fallujah" (plays the train cutscene and run first, then opens the Fallujah brief).
   - Fallujah result primary: "Continue to Tel Aviv" (plays the train cutscene and run first, then opens the Tel Aviv brief).
   - Tel Aviv: the win is saved, then the finale cutscene plays instead of the result screen. It ends on a black FIN slide and fades back to the title screen.
   - Every result screen also has a quiet "Back to title" row.
9. **Fail.** "Sleigh down" screen with one reason line. Primary: "Retry [city]" (starts the city directly from the air, skipping launch and Bifrost). Quiet row: "Quit to title".
10. **Save.** Unlocks, best stars, best scores, campaign completion, and settings persist in localStorage. Mid-city progress is not saved. Corrupt or missing save data falls back to a clean campaign.

### Hangar briefing (first entry to Baghdad)

- Setting: first person as Santa, alone in a timber hangar beside the runway at night. No other characters are inside. A projector on a cart faces a framed screen; a radio sits on a side table; string lights, a wreath, gifts, and a workbench dress the room. The sleigh and team wait outside on the runway, with the Bifrost at its far end.
- Flow: the camera sits facing the screen with slow breathing and head drift. The radio starts the briefing. The projector lamp warms up during the first line and shows a simple slide with the Iraq flag over Baghdad, Iraq flag over Fallujah, and Israel flag over Tel Aviv, equally spaced across the middle. Each flag and name pair pops in when the elf says that city in the next line. Later slides switch at the start of the line that follows each stage direction: gift train on the mountain incline, present ring over a Baghdad house, homing missile over Fallujah with its launcher. The projector turns off before the final goodbye line. After that line, Santa stands, turns to the door, and runs out onto the runway; the takeoff cutscene and Bifrost follow.
- Script: the briefing is stored as ordered short segments of 1–2 sentences (5 sentences maximum per segment), each with its own caption timing and optional slide change, so subtitles stay readable and never appear as one block of text.

### Campaign finale (after Tel Aviv)

- Trigger: winning Tel Aviv, or entering the reversed Konami code on the title screen for testing (A, B, right, left, right, left, down, down, up, up). The title trigger does not change the save.
- Setting: a night sky over three dark city skylines on the horizon (Baghdad, Fallujah, Tel Aviv), with Santa's sleigh and full team hovering near the camera.
- Flow: the elf's radio lines run one short caption at a time. The three city flags appear in the sky as the elf names each city. On "Stand by, Santa. Command is changing the map." the flags fade to black. The three black flags then slide toward the center and merge into one black flag. On the next line ("Finally... What we've been waiting for for Three Thousand years....") a flash transforms it into the Middle Pole flag: a blue field with one white six-point snowflake and the country name "Middle Pole".
- Cloud and star: a dark Bah Humbug cloud gathers over the flag while the sleigh climbs into it. The cloud bursts into snow and a bright Christmas star with a light beam. The star lights the three skylines in turn; their windows warm up, they raise Middle Pole flags, and snow falls on all three.
- Climb home: rainbow Bifrost ribbons spiral up around the star's beam, the sky turns from night to dawn, and the sleigh climbs into the light. The screen fades to white.
- FIN stinger: the view cuts back to the first-person hangar chair. The projector shows a black slide with "FIN" in an old-style serif. There is no radio line. After a short hold, the game fades out to the main menu.
- Conditional line: the last radio line is "Now come home, Santa. Christmas morning is waiting." The sentence "Resupply got here before you did." is spoken before it only if the player has beaten at least one train drifting run. This is saved as `trainWon`.
- Script: stored as ordered short segments in `FINALE.script`, with caption timing and total duration derived from the elf voice duration.

### Progression rules

- Baghdad is always unlocked.
- Winning Baghdad unlocks Fallujah. Winning Fallujah unlocks Tel Aviv.
- Winning Tel Aviv sets campaign complete.
- Replaying any unlocked city can improve its best score and stars. It does not remove unlocks.
- "Fly to Baghdad" / "Play from Baghdad" starts a fresh campaign run but keeps best scores and unlocked cities.
- If a level is replayed and lost, progress is unchanged.

### Train run between stages

- After winning Baghdad or Fallujah, choose Continue on the result screen. No other path inserts the run, and winning Tel Aviv does not play it.
- Cutscene: Santa flies off in his sleigh over the completed city. The scene cuts to the gift train racing down a track on a snowy, foggy mountain with a thick pine forest on both sides. The elf calls on the radio with the gibberish voice and subtitles:
  - Before Fallujah: "Santa is on his way back to the North Pole to restock on Christmas Cheer Raytheon homing missiles. The faster you get back, the more missiles he will have to spread the true meaning of Christmas. Go!"
  - Before Tel Aviv: "Santa just finished up in Fallujah, and he is preparing for what may be his hardest mission yet. Be quick. He will need it."
- Camera and countdown: the camera cuts from a front view to a side view of the train, then rises and pulls in to the chase view behind the train while the train keeps barreling down the track. A 3, 2, 1, Go countdown plays. The track ends at the bottom of the hill at the lake's edge, and the ice drift gameplay begins at once with the train already moving.
- No retry or win screen. Dying, or finishing slowly, opens the next city's brief with the normal start of 4 present rockets. A normal finish adds 2 rockets for the next city. A really fast finish adds 4 before Fallujah and 6 before Tel Aviv. The rocket bonus is the only effect on normal flight.
- Premise: the train carries wrapped gifts and elves to the North Pole to resupply Santa while he spreads Christmas cheer.
- Play: the train starts fast and crosses a wide frozen lake toward the North Pole. Every run generates a fresh random field of well-spaced open-water holes across the lake, with open lanes between them and no fixed lane gates. The first run before Fallujah has fewer holes than the second before Tel Aviv. A and D or left and right arrows steer. Space or Shift holds the handbrake; with the handbrake the train turns harder and slides without losing much speed, letting the player drift around open water. On touch devices the keyboard hint is hidden and the run uses a round steering wheel (turned around its hub like a real wheel, up to 150 degrees each way, self-centering on release) at the lower left and a pull-down handbrake lever at the lower right.
- Handling: weighty, GTA-style vehicle feel. Yaw builds and releases instead of snapping, the body rolls into turns and pitches under braking and throttle, and the chase camera lags on a spring, widens its field of view with speed, and tilts with the body. The ice is slick: low grip and low rolling drag make the train slide through turns and slides take time to settle. A slight drift assist pulls the heading toward the far shore and settles slides when the handbrake is off, so small mistakes do not snowball for weaker players.
- Setting: a snowy, foggy mountain track with a railway and a thick pine forest leads down to the lake. The lake banks bulge outward in big rounded, squished elliptical bays on both sides of the straight play lane, and a few pine-topped snow islands sit in the wide bays, so the lake reads much wider than the lane the train can drive. A low plowed snow ridge marks the straight edge of the cleared lane. Both banks of the lake are lined with billowing snow drifts and a dense, rolling snow-capped pine forest that frames the far end. The finish opens onto an expansive North Pole clearing with a grand workshop and clock tower, elf cottages along a candy-cane road, a toy factory, a candy tower, and a giant lit Christmas tree behind the village.
- Hazards: dark open-water holes across the ice. Any part of the train touching open water fails the run. A jagged broken-ice front chases from behind. If the train slows below 30 mph (13.4 m/s), stops, or moves backward, the crack closes the gap and fails the run.
- Finish: crossing the far shore finish line at the lit North Pole gate finishes the run and sets the rocket bonus from the crossing time. No enemies or flight stats are affected.
- Dev shortcut: entering the swapped Konami code on the title screen (up, up, down, down, left, right, left, right, A, B) starts the train run at once for testing. The standard B, A code keeps its existing behavior (first code unlocks levels, second code starts the secret Tel Aviv route).

## 4. Controls

### Desktop (primary)

| Input | Action |
| --- | --- |
| Mouse left / right | Bank left and right |
| Mouse up / down | Pitch down and up (invert Y option flips pitch) |
| W / S | Throttle up / down |
| A / D | Rudder left / right |
| Left click | Fire blaster |
| Space or right click | Launch a present rocket. Works only with a lock. |
| Ctrl | Release flare dust |
| V | Switch between Reins view and Aim view |
| Esc | Release pointer lock and pause |
| P | Pause (same as Esc) |
| A / D or left / right arrows (ice drift) | Steer the train |
| Space or Shift (ice drift) | Hold the handbrake to drift |

- Pointer lock starts when the player chooses a fly or resume action. If lock is lost during play, the game pauses.
- If pointer lock is refused, show a "Click to steer" prompt with primary "Resume". If pointer lock is unavailable in the browser, fall back to click-and-drag steering with the visible cursor.
- Menu actions use a normal cursor. Pointer lock is released whenever a menu or overlay opens.
- During the ~1.2 seconds of Bifrost arrival and the victory flight, steering is smoothly limited, then returned to the player.

### Touch fallback (best effort, hidden on desktop)

- Coarse-pointer devices only. Desktop HUD and layout do not change.
- Left virtual stick: bank and pitch.
- Auto throttle with small plus and minus buttons.
- Right-side buttons: "Fire", "Rocket", "Flare dust", "View", "Pause".
- Train run: the keyboard hint is hidden on touch devices. A round steering wheel sits at the lower left and is turned around its hub like a real wheel (up to 150 degrees each way). Letting go centers the wheel and steers straight. A handbrake lever sits at the lower right; pull its knob down toward you past half travel to hold the handbrake, and let go to release it and let the lever spring back.
- Touch layout is functional first. It is not polished or performance-tuned. A note in the spec, not the UI, records this limitation.

## 5. Flight model and views

All values are initial tuning targets. Units are meters and seconds. One world unit equals one meter.

### Flight basics

- Speed at full team: `lerp(30, 100, throttle) × max(0.25, SpeedFactor)` m/s. Throttle runs 0–100% and starts at 65%.
- Throttle is a target. Actual speed eases toward target at 45 m/s².
- Mouse X sets a target bank angle up to ±70°. The sleigh rolls toward it at up to 100°/s × TurnFactor.
- Lift turn: `sin(roll) × 45°/s × TurnFactor` added to yaw.
- Mouse Y commands pitch up to ±55°/s × TurnFactor. Pitch is clamped to ±65°.
- A and D add yaw up to ±30°/s × TurnFactor.
- When mouse X is near center, roll returns toward level at up to 40°/s × TurnFactor. Pitch holds its current angle.
- No stalls, no loops, no inverted flight beyond 70° of bank.
- Soft ceiling at 450 m above ground. The sleigh is gently capped there with no fail.
- Altitude is measured above ground. Contact with ground (altitude 0) or any building volume fails the city.
- Hitting another aircraft does not cause a crash and does not fail. Enemy aircraft have no collision damage with the sleigh. Only their weapons hurt.
- City edge: a soft circular boundary roughly 900 m from the city center. Leaving it shows the one-line cue "Turn back" and applies a gentle push and auto-turn back toward the city. It never fails the city. The boundary never pushes the sleigh into a building.
- In Tel Aviv the playable area includes the main city, the tunnel, and the final district.

### Mouse handling

- Pointer-lock delta feeds a virtual stick. The stick returns toward center when the mouse stops moving, so the sleigh holds a bank and pitch already reached.
- A small dead zone (4% of stick range) prevents drift.
- Sensitivity setting scales stick input from 0.4× to 2.0× (default 1.0×).
- Aim view uses 0.65× of the current sensitivity for finer aim.
- Aim view vertical field of view: 48°. Reins view: 72°.

### Reins view (default)

- Camera sits at Santa's eye point in the sleigh, behind the front rail.
- Visible: sleigh front and rails, Santa's gloved hands on the reins and blaster control, the nine reindeer in formation ahead, Rudolph centered slightly forward with his lit nose, and the city beyond.
- Camera rolls with the sleigh. A slight horizon lag sells the bank without hiding targets.
- The blaster fires from the lower right of the view toward the reticle.
- While Rudolph lives, his nose light shines forward and warms the view. Without him the reins view is slightly dimmer and cooler.

### Aim view

- Toggled with V. It is a clean forward camera above the sleigh.
- Hides hands, sleigh, and reindeer so they do not block targets.
- Zooms to 48° field of view. Steering stays the same. Sensitivity drops to 0.65×.
- HUD reticle and lock indicators are identical in both views.
- View choice is saved for the current session only. Every new city starts in Reins view.

### Low-poly flight feel checklist

- Sleigh banks visibly into turns; reindeer lean with the sleigh.
- Engine speed changes the sleigh-bell loop and wind noise.
- Reindeer legs and harnesses animate with throttle and pitch.
- Rudolph's nose pulses slowly and brightens with throttle.
- Harmless camera shake on hits and near-misses. Intensity drops or turns off for players who prefer reduced motion.

## 6. Reindeer team

Nine reindeer pull the sleigh: the eight classic reindeer plus Rudolph. Each has its own health, and each contributes to speed or steering.

### Formation and stats

Formation seen from Santa's seat, flying toward the top of the page:

```
                 Rudolph
        Dasher            Dancer
          Prancer        Vixen
           Comet          Cupid
         Donner          Blitzen
```

Rudolph is front-center and slightly ahead of the lead pair, acting as the nose of the team.

| Reindeer | Position | Health | Blaster hits to lose | Speed weight | Steering weight | Role |
| --- | --- | --- | --- | --- | --- | --- |
| Rudolph | Front center, lead | 150 | 6 | 3.00 | 4.50 | Nose light, aim help, biggest speed and turn share |
| Dasher | Front left | 100 | 4 | 1.00 | 1.50 | Lead steerer |
| Dancer | Front right | 100 | 4 | 1.00 | 1.50 | Lead steerer |
| Prancer | Second row left | 100 | 4 | 1.00 | 1.00 | Steering |
| Vixen | Second row right | 100 | 4 | 1.00 | 1.00 | Steering |
| Comet | Third row left | 100 | 4 | 1.00 | 0.75 | Light steering, pull |
| Cupid | Third row right | 100 | 4 | 1.00 | 0.75 | Light steering, pull |
| Donner | Rear left | 125 | 5 | 1.25 | 0.50 | Main puller |
| Blitzen | Rear right | 125 | 5 | 1.25 | 0.50 | Main puller |

Totals with the full team: speed weights 11.50, steering weights 12.00.

- `SpeedFactor = clamp(sum of living speed weights / 11.50, 0.25, 1.00)`.
- `TurnFactor = clamp(sum of living steering weights / 12.00, 0.25, 1.00)`.
- Blaster hits on reindeer use the same 25 damage as hits on threats. Enemy attacks list their reindeer damage below.
- A reindeer's health is clamped from 0 to its maximum.
- Reindeer are never healed during a city. Every lost reindeer returns at full health when the next city starts. Retrying the same city also starts with the full team.

### Effects of losing reindeer

- A lost reindeer stays lost for the rest of that city. Its harness goes slack, its body vanishes in a puff of snow with a single bell toll, and its slot in the formation is empty. No gore.
- Each living reindeer keeps flying and animating. Hurt reindeer look tired, trail faint sparkles, and sag slightly.
- The speed formula and steering formula apply immediately. Losing rear pullers slows the sleigh. Losing front steerers makes turns and rudder sluggish. Losing Rudolph hurts both the most.

### Rudolph

Rudolph is worth the most and is the player's main assist. Enemy fire does not specifically aim at him more than other reindeer.

While Rudolph lives:

- His red nose glows forward. In Reins view it lights the path and keeps the scene warm and bright.
- Aim help: the nearest threat within 10° of the reticle gets a subtle highlight and a small lead pip where the blaster should aim. The pip is part of the reticle, not a health bar.
- Present rocket lock: 5° lock cone, 800 m lock range, 0.7 s lock time.

When Rudolph is lost:

- His nose light goes out. Reins view becomes slightly darker and cooler.
- Lead pip and target highlight disappear.
- Present rocket lock degrades: 2.5° lock cone, 400 m lock range, 1.2 s lock time.
- SpeedFactor drops from 1.00 to 8.50 / 11.50 = 0.739 (about 26% slower at the same throttle).
- TurnFactor drops from 1.00 to 7.50 / 12.00 = 0.625 (about 37.5% less bank, pitch, lift-turn, and rudder authority).
- The team loses 500 end-of-city score instead of 250.

Example: if only Comet, Cupid, Donner, and Blitzen remain, SpeedFactor is 4.50 / 11.50 = 0.391 and TurnFactor is 2.50 / 12.00 = 0.208, raised to the 0.25 floor. Santa can still limp and fight, but slowly.

### Reindeer feedback

- HUD roster updates the moment a reindeer is hit.
- A hit flashes the screen edge in the hit direction, jolts the camera, and plays a short reindeer yelp and harness rattle. No gore.
- First loss of a non-Rudolph reindeer triggers one radio line naming the reindeer and noting the lost pull or steering. Rudolph's loss has its own priority line.
- Losing Rudolph triggers the line "Rudolph is lost. The nose light is out, and the sleigh will be slower and harder to turn."
- If all nine are lost, the city fails immediately. The sleigh drops out of view with a bell chord and the fail screen opens. No crash animation gore.

## 7. Sleigh health and resources

| Resource | Start each city | Max | Notes |
| --- | --- | --- | --- |
| Sleigh health | 100 | 100 | No regeneration. Cheer pickups restore 15. Zero fails the city. |
| Present rockets | 4, plus any train run bonus | 10 | No mid-city resupply. The train run before a city can add 2, 4, or 6 bonus rockets to that city's start. |
| Flare dust | 2 | 4 | Cheer pickups add 1. Each use costs 1. |
| Presents | Unlimited | — | One is used per house ring. No counter for stock. |

- Enemy fire is the only thing that reduces sleigh health. Collisions never reduce health; they fail the city at once.
- Sleigh health is separate from reindeer health. A hit can damage both when an attack states both.
- A single hit applies to either the sleigh or one reindeer, never several reindeer at once, unless an attack says otherwise.
- If a cheer pickup is collected while flare dust is at 4, sleigh health still restores; the dust charge is simply not added.
- Failure causes, with exact fail-screen reason lines:
  - All reindeer lost: "All reindeer are lost."
  - Sleigh health zero: "Sleigh health reached zero."
  - Ground contact: "Crashed into the ground."
  - Building contact: "Crashed into a building."
  - Tunnel contact: "Crashed in the tunnel."

## 8. Weapons and abilities

### Blaster

- Candy-cane blaster: unlimited ammo, rapid fire, alternating red and white tracer rounds.
- Fire rate: 10 shots per second while left click is held.
- Damage: 25 per hit to the first thing hit. No splash. No friendly fire.
- Projectile speed: 650 m/s. Tracers are visible so the player can lead moving targets.
- Heat: 0–100. Each shot adds 4.0. At 100 the blaster overheats and locks out until heat falls to 40. Heat cools at 22 per second after 0.35 seconds without firing.
- The heat ring sits around the reticle: white below 75, amber from 75 to 99, red at overheat. Color shows state, not decoration.
- At overheat the player hears a steam hiss and sees the ring flash red once. There is no text warning.
- Muzzle flash, candy-cane tracer, and a small spark and hit tick on impact.
- Only living, untransformed threats can be damaged. Houses, reindeer, transformed units, and pickups ignore blaster fire.

### Present rockets

- Four per city. Lock-on only. Firing with no lock does nothing except a soft dry click and a tiny reticle shake.
- Auto-lock: hold any threat within the lock cone around the reticle (see Rudolph section for cone, range, and time). The target nearest the reticle is chosen.
- Lock progress shows as a small bracket closing around the target and a thin progress ring near the reticle. A steady tone plays when locked. No text label is needed.
- Lock holds while the target stays within 9° of the reticle and in line of sight. If it leaves, lock is lost after 0.4 seconds.
- If the target transforms or leaves, the lock drops. Rockets already fired do not reacquire a new target.
- Fire with Space or right click while locked. The rocket launches from under the sleigh, arcs toward the target at 140 m/s, turns at up to 110°/s, and expires after 3.5 seconds.
- Damage: 125 to the struck part or hull. One rocket transforms a fighter through any part, all ground units when it hits hull, and an Iron Dome pod when it hits the pod. An Iron Dome battery takes two rockets to hull plus other damage (see enemy table).
- A rocket that hits a fighter's wing, tail, or engine counts as crippling that part and transforms the jet at once.
- Rockets may lock and destroy interceptors. No splash damage. No friendly fire.
- Rocket trail is a red, green, and gold ribbon with a gift-shaped warhead that bursts into confetti and snow on impact.

### Flare dust

- Starts at 2 charges, max 4. Ctrl uses one charge. One-second cooldown between uses.
- Effect: a 2.5-second cloud of sparkling reindeer dust around the sleigh. Any homing missile (missile launcher or Iron Dome) within 150 m that is tracking Santa switches to a dust point behind the sleigh and flies off to expire harmlessly.
- Missiles outside 150 m at the moment of use are not fooled. Flare dust stays limited. Good flying is the other defense: a hard break turn at close range out-turns the seeker, flying below 30 m reduces the missile's turn rate to 55%, and buildings, the ground, and tunnel walls block the seeker and crash the missile. A tracking missile loses its lock after 0.45 seconds without line of sight, or after 0.35 seconds with the sleigh more than 50° off its nose. A lost missile coasts for 0.9 seconds, then expires harmlessly.
- Dust does not damage or transform anything and does not stop blaster fire or RPGs.
- Incoming homing missile warning: a small red arc appears around the reticle, pointing toward the nearest inbound homing missile. When the tracked missile is lost (decoyed, out-turned, hidden, expired) or destroyed (shot down, crashed, or hit), the arc turns gray and fades out over 0.9 seconds. A new tracker turns the arc red again. No text.
- Visual: bright red, green, gold, and white glitter burst with a soft jingle. HUD dust count drops by one.

### Cheer pickup

- Every transformed enemy releases one cheer pickup: a gold-white snowflake star about 2.5 m across with a vertical light shaft.
- Pickups rise to a hover height between 35 m and 90 m above ground, roughly near Santa's then-current altitude, so ground targets remain collectible without crashing.
- They drift slowly, last 40 seconds, magnetize toward the sleigh within 28 m, and collect on contact.
- Each pickup restores 15 sleigh health (up to 100) and adds 1 flare dust (up to 4).
- Pickups do not heal reindeer. Pickups do not heal or add anything for interceptors, because interceptors never release pickups.
- Collection plays a bright chime and a brief gold sparkle at the screen edge. No pop-up text.

## 9. Enemies, damage, and transformations

### General rules

- Only threats take damage. Every threat takes several hits. Nothing hostile dies in one blaster hit.
- No enemy health bars are shown. Damage is read from the world: sparks, smoke, drooping or sparking parts, wobbling flight, and a hit marker at the reticle. This is the War Thunder-style part-damage feel.
- Part health: a part below 50% shows smoke and changes behavior. A part reduced to 0 is crippled. For fighters, any crippled wing, engine, or tail transforms the jet at once, even if hull health remains. For ground units, crippled weapons stop firing, but the unit must still be reduced to 0 hull to transform (except Iron Dome pods, where both pods down transforms the battery).
- A transforming enemy immediately stops being a threat, is removed from target and lock lists, counts toward the Threats total, plays its Christmas transformation effect, and releases one cheer pickup. A kamikaze drone that reaches a reindeer, the sleigh, or the ground also transforms and counts toward Threats, with no shot needed. This count happens even if the hit ends the run, so a drone can never leave the Threat total short.
- Transformed units stay in the world for the rest of the city as Christmas cheer scenery. They are not targets again.
- Every threat has a red world marker above it (a red diamond or angled chevron, visible through nothing, with no UI glow). Red shows it is a threat. Markers disappear on transform.
- Enemy units and host buildings both carry the host country's flag, as agreed. Threats are recognized by their red marker, their military model, and a small red-and-black checker band. No enemy national flag is used.
- No civilians appear anywhere. No enemy uses human shields or attacks houses. All combat takes place away from houses' rings and roofs.
- Waves: enemies listed as starting are spawned at level start. Wave triggers count threats transformed so far. If a trigger is met while another wave is spawning, the next wave queues. Waves enter from the map edge or rise from a base. Total threat counts are fixed and shown in the table below.

### Threat stats

Blaster damage is 25. Rocket damage is 125. "Hits" means direct blaster hits unless stated.

| Threat | Hull | Weak parts | Aircraft part-cripple rule | Base behavior | Attack damage | Transforms into |
| --- | --- | --- | --- | --- | --- | --- |
| Fighter jet | 100 (4 hits) | Each wing 50 (2 hits), engine 60 (3 hits), tail 40 (2 hits) | Any wing, engine, or tail at 0 transforms the jet at once. Hull at 0 also transforms it. | Cheap, slow-turning jets. Spawn at map edge, close, orbit, fire bursts. | 5-round bursts when within 300–600 m. Each hit: 10 sleigh or 25 to one reindeer. | Flying reindeer that climbs away and circles the city trailing sparkles |
| RPG team | 75 (3 hits) | Launcher 25 (1 hit) | Hitting the launcher disables it and also removes 25 hull. Two more hits anywhere transform the team. | Stationary on a roof or sandbag post. Aims for 1.4 s with a visible glint, then fires one unguided rocket every 4.5 s. | Direct RPG hit: 30 sleigh or 45 reindeer. | Crossed giant candy-cane arch with gift boxes and string lights |
| Mortar crew | 100 (4 hits) | Mortar tube 50 (2 hits) | Tube at 0 stops firing. Remaining hull must still reach 0. | Fires every 5.5 s. Shell arcs to a predicted point. A red smoke ring and whistle give a 2.2 s warning. | Burst radius 28 m: 20 sleigh and 20 to the nearest living reindeer within 40 m. Ledge cover from buildings blocks the burst. | Wheeled snow machine blowing a tall flurry of snow with lights |
| Drone | 75 (3 hits) | None | Not applicable | Kamikaze drones with no guns. Slower than before, fewer than every other threat type. Spawn ahead of the sleigh, pick a living reindeer, and dive at it with limited turning. A hard turn or climb dodges the dive. | Ram: 30 to the reindeer it hits, or 25 to the sleigh. The drone disappears on impact and always counts toward Threats. | Large spinning top toy that hovers, spins, and glows |
| Anti-air gun truck | 100 (4 hits) | Gun mount 50 (2 hits) | Gun mount at 0 stops all firing. Remaining hull must reach 0. | Drives a loop on roads or stops to fire. | 3-round flak bursts every 2.5 s within 450 m. Each hit: 10 sleigh or 20 to one reindeer. | Wind-up toy cannon with a turning key that shoots confetti and lights up |
| Homing missile launcher | 125 (5 hits) | Launch pod 50 (2 hits) | Pod at 0 stops launching. Remaining hull must reach 0. | Parks at a base. Fires one homing missile every 8 s when Santa is within 1,000 m in line of sight. | Missile: 50 sleigh and 30 to the nearest living reindeer. Missile speed 85 m/s, turn 55°/s, life 9 s. Max 2 per launcher, 5 hostile homing missiles in flight total. Decoyed by flare dust. Crashes into buildings, the ground, and tunnel walls. Loses lock after 0.45 s without line of sight, 0.35 s more than 50° off its nose, or a low sleigh below 30 m cuts its turn rate to 55%. A lost missile coasts 0.9 s, then expires harmlessly. | Giant nutcracker, about 9 m tall, jaw moving, with lights |
| Iron Dome battery | 200 (8 hits) | Two interceptor pods, 60 each (3 hits each) | A pod at 0 stops firing from that pod. Both pods at 0 transforms the battery at once. Hull at 0 also transforms it. | Fixed sites in Tel Aviv. Live pods fire homing interceptors when Santa is within 1,200 m. One interceptor per battery every 5.5 s, staggered. | See interceptor row. Global cap 3 interceptor missiles in flight. Max 2 per battery. | Giant lit snow globe, about 15 m across, with swirling snow and a tiny city inside |
| Interceptor | 50 (2 hits) | None | Not applicable | Homing missile launched by an Iron Dome battery. | 55 sleigh and 35 to the nearest living reindeer. Speed 95 m/s, turn 60°/s, life 10 s. Decoyed by flare dust. Crashes into buildings, the ground, and tunnel walls. Loses lock after 0.45 s without line of sight, 0.35 s more than 50° off its nose, or a low sleigh below 30 m cuts its turn rate to 55%. A lost interceptor coasts 0.9 s, then expires harmlessly. | Twinkling star that bursts into snowflakes and vanishes |

- Interceptors are not counted in the Threats total and never drop cheer pickups. A blaster or rocket hit that takes an interceptor to 0 HP turns it into the star effect. An interceptor that runs out of life, loses its lock, crashes, or is decoyed simply expires. An interceptor that hits Santa is spent.
- Fighters fly at 45–70 m/s so the player can outrun or out-turn them. They alternate bursts between the sleigh and a random living reindeer, with the sleigh chosen 55% of the time. Fighters do not intentionally target Rudolph.
- Reindeer and sleigh hits from bursts pick targets only from those alive at the start of that burst.
- Ground units never target houses or pickups.
- When a threat transforms, nearby active hostile projectiles keep flying; they do not vanish.
- Part damage visuals: fighters shed panels, trail smoke from hurt parts, and wobble. Rocket hits flash a bright confetti burst. Transformed jets do not fall from the sky; they flap upward as reindeer.

### Threat totals and waves

| City | Houses | Total threats | Start | Wave 2 | Wave 3 | Final totals |
| --- | --- | --- | --- | --- | --- | --- |
| Baghdad | 14 | 27 | 6 RPG teams, 4 mortar crews, 2 drones, 5 fighters (17) | When 5 are transformed: 2 RPG teams, 2 mortar crews, 1 drone, 5 fighters (10) | — | 10 fighters, 8 RPG teams, 6 mortar crews, 3 drones |
| Fallujah | 14 | 28 | 5 RPG teams, 3 mortar crews, 1 drone, 2 anti-air trucks, 2 missile launchers, 5 fighters (18) | When 7 are transformed: 2 RPG teams, 2 mortar crews, 1 drone, 5 fighters (10) | — | 10 fighters, 7 RPG teams, 5 mortar crews, 2 drones, 2 anti-air trucks, 2 missile launchers |
| Tel Aviv | 16 | 33 | 3 Iron Dome batteries, 4 fighters, 3 RPG teams, 2 mortar crews, 1 drone, 2 anti-air trucks, 2 missile launchers (17) | When 6 are transformed: 4 fighters, 2 RPG teams, 2 mortar crews, 1 drone (9) | When Santa exits the tunnel: 3 fighters, 2 anti-air trucks, 2 missile launchers (7) | 3 Iron Dome batteries, 11 fighters, 7 RPG teams, 6 mortar crews, 2 drones, 4 anti-air trucks, 4 missile launchers |

- In Tel Aviv, the tunnel only opens after all three batteries are transformed. Wave 3 cannot arrive before the tunnel exit, so it cannot block the tunnel.
- A city is won when Presents delivered equals the city total. Threats and waves are optional and add score only. At the win the HUD Presents count reads 14/14, 14/14, or 16/16; threat counts read 27/27, 28/28, or 33/33 when every optional threat is transformed.

## 10. Delivery and houses

- Each undelivered house has one wide vertical ring floating just above its roof, centered on the house. Ring inner radius is about 24 m (the full ring diameter is about 48 m). The ring plane sits 16 m above the roof (about 23–26 m above ground), always clear of buildings and cables.
- Rings are large, bright, and readable from 700 m. Each has a soft white-gold hoop, a short upward light shaft, and a small snowflake ornament that stays centered above the house. These are 3D scene effects, not HUD.
- Passing through the ring's cylinder triggers delivery automatically. Trigger test: horizontal distance from house center is within the ring radius, and altitude is within ±12 m of the ring plane. Any throttle setting and any direction count, including diving through or climbing through. No key press.
- Only one present drops per house. Each house has a 0.75 s re-arm so a single pass cannot double-count. A house cannot be undelivered.
- On delivery: a wrapped present drops from the sleigh, lands on the roof or in the chimney area, and bursts into a short sparkle. The ring flashes and fades. The house lights up with warm string lights, snow appears on its roof, and a small festive glow fills its yard. The city's cheer level rises slightly.
- Presents are unlimited. Missing a ring costs nothing. The ring stays until delivered.
- HUD "Presents" count increases by one. At half delivered and at the last house, one short Elf Dispatch line may play if no higher-priority line is waiting.
- City cheer progression: each delivery adds snow to nearby roofs, turns on more street lights, and adds snowflake density. Transformed threats also add a small cheer burst to the city. By the win, the whole city is softly snow-covered and lit.
- Houses, rings, and presents cannot be damaged by anyone. No enemy enters a ring. Rings never overlap tall buildings.
- In Tel Aviv, 10 houses sit in the main city and 6 sit in the final district beyond the tunnel. All 16 use the same ring rule.

## 11. Level design

### Shared city rules

- Open district, free flight, roughly circular. Main city radius about 900 m. Buildings 12–75 m tall with a few landmarks up to 120 m. Ring planes sit about 16 m above their house roofs.
- No civilians, no traffic that can be hit by the player, and no targets inside houses. Ground threats sit on rooftops, in sandbag posts, in parks, and in lots away from house rings.
- Bright, stylized low-poly placeholder look: saturated dusk skies, warm terracotta or whitewashed blocks, palm trees with fairy lights, flat-shaded models, and strong silhouettes. Christmas reds, greens, golds, and warm whites increase as cheer spreads.
- Every house has a simple low-poly body, roof, chimney, door, windows, and a rooftop or yard spot for the present. Host flag banners hang on civic buildings and bases.
- Iraqi flag in Baghdad and Fallujah. Israeli flag in Tel Aviv. Enemy units and bases in each city carry the same host flag plus red markers and a red-and-black checker band, as agreed.
- Buildings are solid: any contact fails the city. Keep building faces simple and readable; hit detection uses slightly forgiving simple boxes so glancing corners do not feel unfair, but any actual contact fails.
- A soft boundary at the edge of the main city. "Turn back" cue and gentle push-back. In Tel Aviv the boundary encloses the main city, the tunnel, and the final district.
- Spawn points for waves: fighters enter from the map edge. Drones enter ahead of the sleigh at 90–320 m altitude so their slower speed still closes. Ground wave units rise from base pads or drive in on roads and are marked by red beacons.

### Baghdad (Iraq flag)

- Time of day: warm golden dusk. Palette: terracotta, sand, deep teal, gold, and holiday red and green.
- Layout: a broad river curves through the city with two low bridges. Low-rise blocks, courtyards, date palms with fairy lights, a few modern towers, and a central plaza with a large Iraqi flag pole.
- Landmarks: river bend with arched bridge, palm-lined corniche, a tall modern tower with a red beacon, and a civic square with flag banners.
- 14 houses in loose clusters. Their rings are visible from the river and from the city center.
- Enemies: fighters from the horizon, kamikaze drones from ahead of the sleigh, RPG teams on roofs near the river, mortar crews in two open lots. No missile launchers or anti-air trucks yet.
- Tutorial touch: the first wave is gentle. Baghdad is where the player learns rings, blaster heat, part hits, and reindeer losses. No tutorial pop-ups. A single radio line at the start says "Rings drop presents by themselves. Keep an eye on the team bars." This is not repeated.

### Fallujah (Iraq flag)

- Time of day: orange-gold late afternoon turning to lit dusk. Palette: ochre, date-green, brick red, warm gold, and fairy lights.
- Layout: lower and tighter than Baghdad. A river on one side, palm groves, low blocks, a highway overpass, a central roundabout with an Iraqi flag pole, warehouses, and open lots.
- Landmarks: palm grove with hanging lights, highway bridge, big roundabout, water tower, warehouse row.
- 14 houses in clusters around the groves and roundabout.
- Adds anti-air trucks on the ring roads and homing missile launchers parked in lots and by the bridge. Missile launchers are the main reason to learn flare dust. Radio introduces dust when the first missile launches.
- More fighters arrive in wave 2. Ground fire is denser near the river corridor, leaving the palm groves as a quieter approach.

### Tel Aviv (Israel flag)

- Time of day: blue-hour dusk with a bright peach horizon and warm city lights. Palette: white Bauhaus blocks, sea blue, sand, palm green, and vivid holiday lights.
- Layout: white low-rise blocks with rounded balconies, a palm-lined seaside promenade, a beach edge, modern towers, a central boulevard, and a highway underpass at the city's far edge. Israeli flag banners mark civic buildings and the Iron Dome sites.
- Landmarks: seafront promenade with lit palms, clusters of white rounded buildings, a tall glass tower, a central boulevard, a plaza with a large Israeli flag, and the Iron Dome battery sites on raised pads.
- 10 houses in the main city and 6 in the final district. Their rings are spread from the seafront to the central blocks and beyond the tunnel.
- Iron Dome: three batteries at fixed sites around the city, each with a red beacon and a giant translucent dome shimmer that arches over the city while any battery is live. The shimmers are visual only; the player can fly through them. Interceptors do the real work. In addition, a literal iron dome encloses the second island (the final district): a solid riveted iron shell that hides the island while any battery is live. When all three batteries are down, the shell explodes in a cutscene and opens into an iron cage over the island. The cage is visual only. The tunnel is still the only way to reach the second island.
- While the dome is live, a green world marker appears only after all three batteries transform. The entrance is a gated service tunnel portal at the far highway edge, marked by a large green chevron and a lit archway. Until then it is closed and dark.
- Tunnel and final district are described below.
- Victory: when the city is won, control smoothly shifts to a five-second victory flight. Snow falls over Tel Aviv, the three snow globes glow, reindeer transformed from jets peel in alongside the sleigh, bells ring, and a soft firework or aurora bloom fills the sky. HUD hides. Then the result screen opens.

### Iron Dome sequence

- Three batteries, all present from the start. Each fires homing interceptors from live pods while its dome shimmer is up.
- Each transformed battery plays a burst of snow and bells and becomes a giant snow globe at its site. Its dome shimmer collapses into snowfall.
- When all three batteries are transformed, the city dome shatters into an aurora of snow, no new interceptors launch, and the tunnel gate opens.
- In normal play, all action pauses for the cutscene that turns the iron dome over the second island from its solid shell into its open iron cage. The camera orbits the dome and shows the shell rattle and glow as bright seams spread over it. A burst then throws off curved shell plates with confetti and a shock bubble while the open cage is revealed glowing hot and cools to dark iron. The elf calls on the radio with subtitles: "You've done it Santa, the Iron Dome is down! Push through the tunnel from Palestine to Israel and finish the night!" When the call ends, the HUD returns and gameplay resumes where it stopped with the tunnel gate open. The secret route and debug hooks skip the cutscene. Interceptors already in flight stay dangerous until they expire, are shot, decoyed, or hit.
- The tunnel is flyable in both directions. This prevents a softlock if any main-city house is still undelivered when the player enters.
- The final district holds 6 houses. Wave 3 enters when Santa first exits the tunnel. The city win check includes those 6 houses; Wave 3 is optional.
- No new enemies spawn inside the tunnel.

### Tunnel

- Location: connected to the far edge of the Tel Aviv highway underpass, leading underground to the final district. It sits inside the city's playable boundary once open.
- Length: about 500 m. It starts wide (about 32 m wide and 26 m tall), has two gentle S-bends, and narrows toward the exit, ending in one tighter doorway about 12 m wide and 11 m tall. This is the agreed wide-entry, tight-exit style.
- Interior: low-poly concrete service tunnel, road surface, curbs, glowing wall strip lights, overhead pipes and support ribs at the edges, and a few hanging signs. Obstacles stay at the edges and top so the safe center line is readable. No moving traffic.
- Approach markers: green arch lights at the mouth and through the center line, red lights on pipes and ribs. At the tight exit, a bright white-gold frame shows the doorway.
- Collision: any contact with tunnel wall, floor, ceiling, or obstacle fails the city with "Crashed in the tunnel." No bounce, no damage model.
- Speeds: the tunnel is flyable at cruise throttle. Slower throttle helps line up the exit door.
- Leaving the exit opens into the final district: a compact neighborhood of 6 houses with rings, warm street lights, and a view back toward the city glow.
- Radio on opening: "All three batteries are down. The tunnel is open." Radio at exit: "Final district. Four houses left." Adjust the second line to actual presents remaining if different, or skip it if all four are already delivered somehow (not possible before exit).

## 12. Score, stars, and results

### Score

Points are awarded only when a city is won. Initial tuning values:

| Source | Points |
| --- | --- |
| Win | 1,000 |
| Presents delivered | 200 each |
| Threats transformed | 100 each |
| Reindeer kept | 250 each for the eight classic reindeer; 500 for Rudolph |
| Blaster accuracy | round(300 × blaster hits ÷ blaster shots), capped at 300 |
| Rocket accuracy | round(150 × rockets that transformed or destroyed a target ÷ rockets fired), capped at 150 |
| Time bonus | max(0, par seconds − finish seconds) × 5 |

- Par times: Baghdad 360 s, Fallujah 420 s, Tel Aviv 600 s.
- Accuracy counts only shots that hit a valid threat (or interceptor for rockets). Shots at houses, transformed units, or empty air miss.
- Rocket accuracy counts a rocket as a hit if its target is transformed or destroyed by it (including an interceptor).

### Stars

| Stars | Requirement |
| --- | --- |
| 1 | Win the city |
| 2 | Win with at least 4,500 (Baghdad), 4,800 (Fallujah), or 5,300 (Tel Aviv) |
| 3 | Win with at least 6,200 (Baghdad), 6,500 (Fallujah), or 7,200 (Tel Aviv) |

- Score thresholds are initial tuning targets. Star rules and point sources are locked; exact thresholds may be tuned during playtesting.
- Example maximums with no losses, strong accuracy, and a fast clean run are roughly 7,200–8,200, so three stars requires keeping most reindeer and finishing promptly.
- Best stars and best score are saved per city. A lower later run never replaces a better best.

### Result screen content

- Heading: "Baghdad complete", "Fallujah complete", or "Tel Aviv complete".
- Three star icons, filled for earned stars and outlined for missed stars. Include a readable text label for assistive tech such as "2 of 3 stars".
- Score line: "Score 6,850". If the saved best is higher than this run, add one plain line: "Best 6,900".
- Score has a tooltip with the breakdown, for example "Presents 1,600 · Threats 1,600 · Reindeer kept 2,000 · Accuracy 310 · Time 250 · Win 1,000". Breakdown is secondary and lives only in the tooltip.
- No timers, KPI tiles, charts, or share bars on the result screen.
- Primary actions as listed in the campaign flow. Tel Aviv adds one plain line: "Campaign complete." No separate extra screen is needed; the result screen is the campaign-complete screen.

## 13. Audio, music, and Elf Dispatch Radio

All audio is generated in the browser with the Web Audio API. No audio files, recordings, or voice actors are shipped.

### Music

Public-domain carols are arranged in code as instrumental loops. No lyrics are used, including for Carol of the Bells. Audio unlocks on the first click or key press; before that, no sound plays.

Every looping cue picks its carol at random: 40% Carol of the Bells, 20% Jingle Bells, and 40% split evenly across Deck the Halls, Joy to the World, Angels We Have Heard on High, God Rest Ye Merry Gentlemen, Hark! The Herald Angels Sing, and O Come, All Ye Faithful. A cue never immediately repeats the previous carol. The treatment below sets the tempo, instruments, drums, and mix; the result cadence uses the last carol.

| Where | Music and treatment |
| --- | --- |
| Title | Warm mid-tempo medley built on Carol of the Bells and Jingle Bells, with bells, soft pad, and plucked melody. |
| North Pole launch and Bifrost | Shimmering Carol of the Bells arpeggio, rising choir pad, and sparkle tones. Swells as the sleigh enters the rainbow passage. |
| Baghdad | Bright, bouncy Jingle Bells and Deck the Halls arrangement at medium tempo, with sleigh bells, bass, and plucked lead. Light enough to hear radio lines. |
| Fallujah | Driving Carol of the Bells ostinato with low drum pulse and Jingle Bells quote in the B section. More urgent than Baghdad. |
| Tel Aviv, dome phase | Tense, faster Carol of the Bells ostinato, low brass-like synth, ticking pulse, and sparse Jingle Bells motif. |
| Tel Aviv, tunnel | Faster percussive pulse and rising arpeggios. Music ducks slightly for radio and tunnel warnings are readable from sound. |
| Tel Aviv, after the dome falls | Lift into a bright Joy to the World and Jingle Bells medley while the city quiets. |
| Train run | Fast plucked carol with a driving drum pulse, bells, and bass. Plays during the train cutscene and ice drift between stages. |
| Victory flight | Full Jingle Bells with bells, chimes, and snow sparkle, about five seconds, then resolves into the result screen. |
| Result | Short bright carol cadence, matching the city. |
| Fail | Short descending carol phrase, then quiet. |
| Pause | Music and game audio duck to 30%. |

- One music cue plays at a time, with 0.6–1.0 s crossfades.
- Master volume slider (0–100, default 70) scales music, effects, and radio together.
- During radio lines, music ducks slightly so the gibberish voice and effects stay clear.
- The synth should sound festive and full, not like bare beeps: use layered oscillators, filtered noise bells, plucked envelopes, simple delay, and a bus compressor.

### Sound effects

- Sleigh bells loop whose rate and brightness follow speed. Wind noise follows speed. Hoof and harness creaks are subtle.
- Blaster: crisp candy-cane pop per shot, overheat steam hiss, ready click when cooled.
- Lock: soft tick as progress starts, rising beep, steady lock tone, lost-lock drop tone.
- Present rocket: whoosh launch, small motor hum, confetti burst on impact.
- Transformations: signature effect for each type, all ending with a bright jingle and bells so the player knows a threat is now cheer. Jet: rising reindeer neigh and sleigh bell. RPG team: candy-cane pop and chimes. Mortar crew: steam puff and bell. Drone: spinning whirr and top-wobble boing. Anti-air truck: wind-up ratchet and confetti pop. Missile launcher: wooden nutcracker clack. Iron Dome battery: deep glassy bloom into a snow-globe swirl.
- Enemy weapons: fighter gun pops, RPG launch whoosh, mortar thump and descending whistle, drone ram impact pop, flak pop, missile launch roar, incoming missile whine, interceptor launch.
- Incoming missile whine grows louder as the missile gets closer and pans with its direction. A distinct "decoyed" sparkle and zip plays when flare dust fools a missile.
- Reindeer hit yelp, harness rattle, and a single low bell toll for a lost reindeer. No gore sounds.
- Ring pass: ascending chime plus wrapping-paper crinkle and a soft thump on the roof.
- Pickup: bright snowflake chime.
- Crash: short thud, glass tinkle, then silence before the fail sting. No prolonged crash.
- Ice drift: cracking-ice warning while the chase front is close, snow-spray hiss while drifting, a low ice-breaking sound on a fall, and a bright chime run on reaching the North Pole.
- UI: quiet hover tick and click confirmation. No sound loops on menus beyond the title music.

### Elf Dispatch Radio

- One dispatcher only: an elf at North Pole dispatch. No Santa voice, no other speaking characters. The first-entry hangar briefing uses this same voice, split into short typed segments with a beat between them.
- Voice style: Animal Crossing-style gibberish made in code, not browser speech synthesis. Each syllable of each subtitle triggers a short formant-like babble blip:
  - A few oscillators (triangle plus a little square) at a base pitch around 430–620 Hz, varied by ±22% per syllable and bent slightly with a rising or falling contour.
  - Vowel chosen per syllable (roughly a, e, i, o, u) from a fixed letter-to-vowel table or randomized with a seeded pattern so lines repeat consistently.
  - Two bandpass formant filters sweep to vowel-like positions, then a gentle low-pass and high-pass shape the "radio" band. A tiny amount of static noise sits under each line.
  - One blip per 2–3 characters, lasting 55–85 ms, with 22 ms gaps, then a quick fade. The voice should sound like cheerful gibberish chatter, not speech and not robotic beeps.
  - Pitch rises slightly for questions and excited callouts. Radio lines always play through the same dispatcher voice.
- Subtitles: plain text, no speaker label, typed on in sync with the blips, held for the rest of 3.5 seconds, then faded out. One line visible at a time. A short queue holds urgent lines; lower-priority lines are dropped if a higher-priority line arrives.
- Radio never blocks control and never requires a click. Text never repeats a number that is already visible in the HUD at that moment. Critical warnings (missile incoming, tunnel crash risk) have audio and visual cues in the world or reticle so muted players are not lost.
- Writing style: short, dry, practical elf; light jokes about fruitcake, coal, bells, reindeer, and the absurdity of the mission. No national or ethnic jokes, no stereotypes, no real-world politics, no South Park references or characters.

Callout priority and examples (final wording can be tuned during playtesting):

| Priority | Trigger | Line |
| --- | --- | --- |
| High | First hostile homing missile launches in a city | "Missile! Ctrl for flare dust." |
| High | Rudolph is lost | "Rudolph is lost. The nose light is out, and the sleigh will be slower and harder to turn." |
| High | A non-Rudolph reindeer is lost for the first time in the city | "[Name] is lost. The sleigh is pulling less." |
| High | All three Iron Dome batteries are down (cutscene) | "You've done it Santa, the Iron Dome is down! Push through the tunnel from Palestine to Israel and finish the night!" |
| Medium | First missile decoyed by dust in the campaign | "That is how you waste a missile." |
| Medium | First Iron Dome interceptor launches | "Interceptor away. Dust it or shoot it." |
| Medium | First battery transforms | "One battery down. Two snow globes to go." |
| Medium | Tunnel exit, final district reached | "Final district. Four houses left." Adjust count to presents still undelivered, or drop the line if none remain. |
| Medium | Last wave arrives | "More threats inbound." |
| Low | Baghdad start, once | "Rings drop presents by themselves. Keep an eye on the team bars." |
| Low | One house remains | "Last present. Find the ring." |
| Low | Win | "City's clear. Listen to those bells." |
| Low | Final wave of Tel Aviv transformed and last house delivered | "Tel Aviv is clear. Take a lap." |

- End-of-city radio stops when the result screen opens.

## 14. UI rules and screen design

These rules apply to the HUD, menus, and overlay UI only. They do not govern the 3D scene, gameplay, level design, enemy behavior, reindeer health, or transformations. 3D effects such as rings, snow, Bifrost, glow, particles, flags, and transformation magic may be bright and decorative.

### Binding UI rules from the player

Text

- Delete all text the player can act without. Don't over-explain.
- Use player-facing words, with one term per concept across HUD and menus. No codebase details or tech jargon.
- Put secondary explanations in menu tooltips, not as HUD sublabels or walls of text.
- Show each fact once per screen.
- Write plain, literal copy. No slogans, cute headings, or "X, not Y" phrasing.
- Buttons name the exact action.
- No eyebrow labels, zero-padded numbering, or all caps.

Less UI

- Be as minimal as reasonably possible. Don't make the HUD or menus feel busy.
- Delete low-value HUD data: unnecessary counts, timestamps, KPI tiles, and share bars unless the player can act on them.
- Use the fewest borders possible, and never nest them.
- Never use a colored left border as an accent.
- Use a badge only for an exception the player must notice. Never for the default case or plain metadata.
- Use color only for meaning.
- No glows, gradients, pulsing dots, or decorative icons in UI.
- Never use IconSparkles. Pick an icon that matches the meaning.
- Hide a menu section that doesn't apply.

Layout

- Use the proximity principle: related items sit close together, and larger gaps between groups give the screen visual breaks.
- Put each control next to the thing it changes.
- Give each menu screen one dominant element.
- Align items exactly, and give sibling controls the same size.
- Reserve space for loading, hover, and selected states. Never change font weight on selection.

Behavior

- Menu rows: make the full row clickable, with a cue visible before hover.
- Use one filled primary button per menu screen.
- Never nest modals. Use a different mechanism.

Consistency

- Reuse the existing UI component across menus and overlays.
- Keep menu screens simple but not bland, with one strong visual anchor.
- When removing UI, clean up obsolete plumbing and zombie code.

### UI implementation rules derived from the above

- Typography: one UI sans-serif family, loaded from the system stack. No all-caps styling, no letter-spaced eyebrow text. Headings are plain sentence case. Numbers are plain numerals, never zero-padded.
- Color: neutral text on translucent dark panels. Green, amber, and red appear only on health bars, heat, missile warning, and other state that changes what the player does. Stars on the result screen use filled and outline states plus a text label. Threat markers in 3D are red because red means threat.
- No UI glows, gradients, pulsing dots, decorative icons, colored side borders, nested borders, or nested modals. A single flat translucent backing behind a HUD group is allowed for readability; it has no visible border.
- Panels use spacing and type size for grouping, not boxes. Related controls sit together; unrelated groups get a larger gap.
- Every button has reserved hover, focus, pressed, and loading space; text weight never changes on hover or selection.
- One reusable button component (primary filled, quiet row, slider, toggle, tooltip) is used on every screen. Menu rows are full-width clickable buttons with a cue visible before hover, such as a right-aligned "Open" or "Selected" cue.
- One filled primary button per menu screen. No other filled buttons on that screen.
- Keyboard: Tab moves focus, Enter or Space activates, sliders use arrows, Escape closes the current menu only. Focus rings are visible. Pointer lock is never held while a menu is open.
- Reduced motion: menu transitions are near-instant and HUD status changes do not pulse when the system asks for reduced motion. Camera shake option follows the same preference.
- No lorem ipsum, placeholder labels, debug data, FPS counters, version strings, or build IDs in player-facing UI.

### In-flight HUD

The HUD is the minimum needed to act. It has four groups, all using the same flat translucent backing with no visible borders. Nothing sits top-right.

```
[flag] Baghdad                      (empty)
Presents 3/8
Threats 7/16

                         + reticle with heat ring
                         + lock bracket and progress when locking
                         + hit marker on hit
                         + red missile arc when a homing missile is inbound



Last radio line (one line, auto-fades)

Reindeer               Sleigh [========--]   Flare dust 2   Rockets 4
Rudolph  [======----]
Dasher   [========--]
Dancer   [========--]
Prancer  [========--]
Vixen    [========--]
Comet    [========--]
Cupid    [========--]
Donner   [==========]
Blitzen  [==========]
```

Top-left group:

- Small host flag (about 24 × 16) and city name on one line. Flag matches the city: Iraq for Baghdad and Fallujah, Israel for Tel Aviv.
- Below, a larger gap, then two aligned lines: "Presents 3/8" and "Threats 7/16". First number is completed. Second is the city total. Both update in place with tabular numerals.
- Nothing else here. No timers, no wave counters, no score, no battery count. Battery progress is read from the world: the three dome shimmers, their snow globes, and the radio lines.
- "Turn back" appears as a single temporary line directly below this group only while the sleigh is outside the soft boundary. It replaces no other text and fades when the sleigh is back inside.

Center reticle:

- A small four-tick reticle with a center gap. Neutral white, with a dark outline for contrast over bright scenes.
- Heat ring: a thin segmented ring around the reticle. White below 75 heat, amber from 75 to 99, red at overheat. Hidden at zero heat.
- Lock indicator: closing corner brackets appear on the target nearest the reticle, plus a thin progress ring near the reticle. When locked, the brackets close and hold steady and the progress ring fills. No text label.
- Rudolph's lead pip, while Rudolph lives: one small dot placed where the blaster should be aimed for the highlighted threat near the reticle. The dot is not a target marker and not a health bar.
- Hit marker: four short diagonal ticks flash at the reticle on each valid hit. A part-cripple hit uses the same marker with a slightly larger flash. No damage numbers.
- Missile warning: one red arc around the reticle, pointing toward the nearest inbound homing missile. No text. Disappears when no missile is tracking.
- The reticle stays centered in both views. A visible OS cursor is never shown while pointer lock is active.

Bottom-left group: reindeer roster.

- Nine rows, one per reindeer, in this order: Rudolph, Dasher, Dancer, Prancer, Vixen, Comet, Cupid, Donner, Blitzen. Rudolph's row has a small red nose square as a meaningful role marker, not decoration.
- Each row: name, then a slim health bar. Name and bar positions align across all rows. Bar fill uses green above 50%, amber from 25% to 50%, and red below 25%.
- A lost reindeer replaces its bar with the word "Lost" in muted text. Names are never removed, so the player can see who is gone.
- No heading above the roster is needed; the names identify the group. The roster is about 150 px wide and sits about 24 px from the left and bottom edges.
- No enemy health bars, no enemy names, no kill feed.

Bottom-center group: sleigh resources.

- One horizontal line: "Sleigh" label plus health bar (same fill colors as reindeer), then "Flare dust 2" and "Rockets 4" as plain text counts with label and number together.
- These three items are related player resources, so they sit close together. The reindeer roster is a separate group with a larger gap.
- No blaster ammo count because ammo is unlimited. Heat is shown on the reticle.
- No warnings written here; low health is shown by the bar color, hits by the shake and flash, and overheat by the reticle ring.

Sleighdar:

- A small diegetic radar on the sleigh dash, visible in Reins view. It is a little green circle in a silver compass bezel, with no text, numbers, or HUD styling.
- A sweep line circles the scope. A small sleigh marker sits in the center. Undelivered presents show as small present dots around it.
- The radar turns with the sleigh: up is the player's forward, and dots move around the scope as the player turns. Dot distance is scaled to a fixed radar range, with far dots held on the rim.
- Dot brightness follows the sweep line: dots brighten as the sweep passes and fade until the next pass, giving direction and rough distance. Delivered presents disappear at once.

Radio subtitle:

- One line, centered horizontally, sitting above the sleigh resource group with a clear gap. Plain text, no speaker name, no icon. Types on with the gibberish voice and fades after its hold time.

HUD states:

- Hidden under the pause overlay and all menus.
- Hidden during the five-second victory flight and the launch cutscene portion before pointer lock becomes active.
- In the fail moment, HUD fades out at once and the fail screen opens. No lingering HUD under the fail panel.
- In Aim view the HUD groups stay in the same places. Reticle and indicators do not move.

Touch HUD (coarse-pointer devices only):

- Reuses the same groups, shifted up to clear the virtual stick and right-side buttons. The reindeer roster may collapse to compact bars without names; full names show in the radio lines when lost.
- Buttons: "Fire", "Rocket", "Flare dust", "View", "Pause". These are touch controls, not menu buttons, so they do not count as the one filled primary menu button.
- Train run: the keyboard hint is hidden and the ice HUD shows a round steering wheel at the lower left and a pull-down handbrake lever at the lower right. The progress bar and speed stay visible.
- Hidden entirely on desktop.

### Screen designs

**Loading**

- Dominant element: plain "Loading" text with one thin progress bar below. Full-screen dark neutral background. No progress percentage, no tips, no logo animation. Fades out when ready.

**Title**

- Dominant element and visual anchor: the live 3D North Pole diorama. Snowy workshop, sleigh with the team, falling snow, aurora, and a Bifrost glow in the sky. The menu sits over the lower-left or left side on a single translucent backing with no visible border.
- Text: game title "Sleigh Bells Over Baghdad" at the top of the menu group. No tagline or slogan.
- Primary filled button, naming the exact next action: "Fly to Baghdad", "Continue to Fallujah", "Continue to Tel Aviv", or "Play from Baghdad" after the campaign is complete.
- Quiet menu rows below, each a full-width clickable row with a visible right-aligned cue before hover: "Cities" (only after the first win) and "Settings".
- No controls wall, no credits scroll, no social links. Controls are shown in the mission brief and pause screen only where needed.
- Secret: entering the full Konami code (up, up, down, down, left, right, left, right, B, A) on the title screen the first time unlocks all levels and saves them. Entering a second full code on the title screen starts the Bifrost directly to Tel Aviv, skipping the menu, with Carol of the Bells forced for the Bifrost and Tel Aviv music. On landing, the three Iron Dome batteries transform, the tunnel opens, and the sleigh starts 80 m before the tunnel gate, facing it.
- Dev secret: the same code with B and A swapped (up, up, down, down, left, right, left, right, A, B) starts the train run at once for dev testing. The swap is temporary; the standard code keeps its normal behavior.
- Finale test secret: the whole Konami code entered in reverse (A, B, right, left, right, left, down, down, up, up) on the title screen plays the campaign finale cutscene at once, then returns to the title screen after FIN.

**Cities**

- Visual anchor: a large flag for the selected city beside its name and best result. List of unlocked cities only; locked cities are hidden, not teased.
- Each city row is a full-width selectable row with flag, city name, and best result if won (for example "2 of 3 stars · 6,900"). A right-aligned cue is visible before hover: the selected row shows "Selected"; other rows show "Select" or a right-pointing chevron with the label "Select". Text weight never changes.
- One filled primary button: "Fly to [selected city]". Quiet row: "Back" to the title.
- Selecting a row updates the anchor and primary button label. Initial selection is the next unfinished city, or Baghdad if all are complete.

**Mission brief**

- Visual anchor: a large flag of the host country at the top of the content group, with the city name in large plain text beneath it.
- Objective copy, one plain sentence or up to three short sentences:
  - Baghdad: "Deliver all 14 presents."
  - Fallujah: "Deliver all 14 presents."
  - Tel Aviv: "Deliver all 16 presents. Bring down all three Iron Dome batteries and fly the tunnel."
- Controls block directly below the objective with a modest gap, two lines, same size as body text:
  - "Mouse: bank and pitch. W and S: throttle. A and D: rudder."
  - "Left click: blaster. Space: rocket. Ctrl: flare dust. V: view."
- No other explanation. Details such as scoring, part damage, or Rudolph's bonus live in tooltips elsewhere, not here.
- One filled primary button: "Fly to [city]". Quiet row: "Back" to the previous screen.
- Strong background: the live 3D city flyover blurs softly behind the panel (scene effect, not UI gradient).

**Pause**

- Dominant element: a compact centered panel with heading "Paused".
- One filled primary: "Resume". Quiet full-width rows with visible cues: "Restart [city]" and "Quit to title".
- Restart starts the current city at once, without launch, Bifrost, or confirmation modal.
- No settings inside pause, to avoid nested overlays.
- One plain line under the buttons: "Click Resume to steer again." This is actionable and appears only while pointer lock is released.

**Settings**

- Dominant element: a single settings group inside one borderless panel, heading "Settings".
- Controls, each with its label and current value at the left and the control directly beside or below it:
  - Sound: slider 0–100, default 70, value shown as a number. Tooltip: "Music, effects, and radio."
  - Mouse sensitivity: slider 0.4×–2.0×, step 0.05, default 1.0×, value shown. Tooltip: "How far the mouse turns the sleigh."
  - Invert Y: toggle with "On" or "Off" text. Tooltip: "Flips mouse pitch."
- Changes preview immediately and save when the screen closes. One filled primary: "Done". No Back row, since Done closes the screen.

**Result**

- Visual anchor: three large star icons (filled for earned, outline for missed) above the score. No confetti in the UI; the 3D scene may celebrate behind the panel.
- Heading: "[City] complete".
- Large score: "Score 6,850". A tooltip on the score shows the breakdown. If a saved best is higher, one plain line beneath: "Best 6,900".
- Tel Aviv adds one plain line: "Campaign complete." No other campaign text.
- One filled primary: "Continue to Fallujah", "Continue to Tel Aviv", or "Back to title" (Tel Aviv). Quiet row: "Back to title" (Baghdad and Fallujah only).
- No per-stat tiles, no time display, no accuracy percent display, no share bar.

**Fail**

- Dominant element: plain heading "Sleigh down".
- One reason line from the exact list in the sleigh health section.
- One filled primary: "Retry [city]". Quiet row: "Quit to title".
- No score, no stars, no tips.

### Copy deck and terminology

Use one term per concept across HUD, menus, overlays, tooltips, and radio subtitles.

| Concept | Use this term | Do not use in UI |
| --- | --- | --- |
| Enemy still active | threat | enemy, target, bogey, hostile in HUD copy |
| Enemy turned to cheer | transformed | killed, destroyed, dead |
| Reindeer gone | lost | dead, killed, down |
| House goal | present, ring | gift, drop zone, delivery point |
| Reindeer group | reindeer, team | squad, lives |
| Rudolph's role | nose light | headlight, lamp |
| Rocket | present rocket (menus, brief), Rockets (HUD count) | missile (reserve "missile" for enemy homing weapons) |
| Countermeasure | flare dust (Ctrl) | flares, chaff |
| Views | Reins view, Aim view | cockpit, third person, zoom view |
| Overheat | overheat, heat | ammo, reload |
| Tel Aviv finale | Iron Dome, tunnel, final district | bunker, base |
| Rating | stars, score | rank, grade, multiplier |

- Buttons always name the action: "Fly to Baghdad", "Continue to Fallujah", "Retry Baghdad", "Resume", "Restart Baghdad", "Quit to title", "Done", "Back". No "OK", "Submit", "Go", or "Continue" without its destination on menu screens.
- Headings are plain: "Settings", "Paused", "Sleigh down", "Baghdad complete", "Campaign complete", "Loading". No cute headings, slogans, eyebrow labels, or "X, not Y" phrasing.
- No all-caps text. Even short state labels such as "Lost" and "Selected" use sentence case.
- No zero-padded numbers anywhere, including "Threats 07/16", "City 01", or timers. Two-digit regular numbers such as "16" are fine.
- Badges are not used for ordinary metadata such as best scores, city names, or "Selected". A badge may be used only for an exception the player must notice, such as "New best" if kept; otherwise omit it.
- Tooltips use plain sentences and appear on hover and keyboard focus. Primary facts are never hidden only in tooltips.
- Review every screen during implementation against the binding rules. Delete any control, label, or plumbing that no longer serves an action.

## 15. Visual and technical direction

### Visual approach

- Gameplay first. Low-poly, flat-shaded models with bright colors are placeholders, not the final art target. The goal is to make the game look beautiful and AAA-quality later, so visuals must stay easy to replace.
- Placeholder look: strong silhouettes, clean primitives, vertex colors or flat materials, simple outlines where helpful, saturated skies, readable hazards. No realistic gore, no photoreal texture work, no heavy post-processing that slows iteration.
- Each house, threat, reindeer, and transformed unit is built by a dedicated visual factory that takes gameplay state and returns a Three.js group. Gameplay never depends on mesh details. A later high-fidelity model, material, or effect can replace a factory output without changing flight, damage, or rules.
- Reindeer read as individual characters in view: distinct antler shapes, harness colors, and a clearly glowing red nose on Rudolph. Hurt and lost states must be readable at a glance in 3D too, not only in the HUD.
- Bifrost: a playable, non-failing flight through a tunnel of rainbow ribbons, aurora curtains, stars, and shimmering arches. Warm light at the exit resolves into the destination city. 3D effects may glow, use gradients, and throw particles; the UI may not.
- Transformation effects: each enemy type has a distinct burst and a clear before/after silhouette. After transforming, the new Christmas object stays visible. Cheer pickups are bright, readable, and never hidden inside buildings.
- Cheer spread: delivered houses and transformed threats progressively add snow, string lights, and snowflakes across the city. By victory the city is unmistakably brighter, snowier, and more festive than at arrival.
- Flags: draw Iraq's flag and Israel's flag accurately (correct bands, colors, and symbols) as reusable SVG/Canvas textures for HUD and 3D. Both host buildings and enemy units in that city carry the host flag, with red checker bands and red markers on enemies.
- No South Park characters, cutout art, voices, or clip art. The game is inspired by the premise only.

### Stack and architecture

- Vite + vanilla JavaScript ES modules + Three.js + CSS. No backend, no database, no external runtime services.
- Browser APIs: Pointer Lock, Web Audio, localStorage, Canvas 2D for flag and icon textures, `matchMedia('(pointer: coarse)')` for the touch fallback.
- Separate modules with clear jobs:
  - Config and data: city definitions, waves, enemy stats, reindeer weights, score rules, radio lines, carol note data.
  - App and state machine: loading, title, cities, briefing, launch/Bifrost, playing, paused, failed, result, saving.
  - Flight controller: input, throttle, bank, pitch, rudder, boundary, collisions, view switching.
  - Sleigh and reindeer: health, formation, animation, speed and steering factors, Rudolph assist.
  - Weapons and projectiles: blaster heat, tracers, lock-on, rockets, missiles, flare dust, pools.
  - Enemies: behaviors, part hitboxes, damage states, wave director, transformations.
  - Delivery: house rings, auto-drop, house cheer states.
  - World builders: North Pole, Bifrost, each city, tunnel, final district, sky, snow, lighting.
  - Effects: particles, transformation bursts, cheer spread, victory flight, screen shake.
  - Audio: music sequencer, synth voices, effects, radio babble, volume and ducking.
  - UI: reusable components, screens, HUD, tooltips, focus handling.
- Game simulation runs on a fixed 60 Hz step with an accumulator; rendering interpolates or renders latest state. Pause stops simulation, not audio unlock. Tab visibility loss pauses the game and releases pointer lock.
- No external runtime assets or network requests. All models, textures, flags, music, voices, and effects are generated in code. Fonts come from the system UI stack.
- Performance target: 60 fps at 1080p on a mid-range desktop GPU. Cap device pixel ratio at 2. Pool projectiles and particles. Use instancing for repeated buildings, palms, bulbs, and snow. Keep draw calls and transparent overdraw low. Optional post-processing is allowed only in the 3D scene and only if the frame budget holds.
- Resize and orientation changes update camera aspect and UI layout. WebGL failure shows a plain full-screen line: "This game needs WebGL." No further UI.
- Pointer lock edge cases: lock refusal, lock loss, browser gesture requirements, and Esc handling all route back to Pause with a working Resume action. Never leave the game running with an unlocked cursor and active pointer steering.

### Save data

- localStorage key: `sleigh-bells-save-v1`.
- Shape: unlocked city index or list, best result per city (score, stars), campaign complete flag, settings (sound volume 0–100, mouse sensitivity 0.4–2.0, invert Y).
- Validate on load. Missing fields use defaults. Invalid or corrupt JSON resets to a clean save without crashing. Never store transient run state.
- Settings apply immediately while the Settings screen is open and persist when it closes.
- No account, analytics, ads, telemetry, or network calls.

## 16. Acceptance criteria

A build is complete when all of the following are true in a desktop browser:

**Flow**

- Title loads with the North Pole 3D anchor, one filled primary action naming the next city, and quiet Settings row. Cities row is hidden until the first win.
- Winning Baghdad unlocks Fallujah; winning Fallujah unlocks Tel Aviv; winning Tel Aviv marks the campaign complete. Progress survives a page reload.
- Mission brief shows the correct flag, city name, objective, controls, and primary "Fly to [city]" button for each city.
- First entry to Baghdad plays the North Pole launch and Bifrost. Later city entries play a Bifrost arrival. Retry starts the city directly.
- Pause via Esc or P releases pointer lock, shows Resume, Restart city, and Quit to title. Resume re-locks the pointer.
- Fail screen shows "Sleigh down", the correct reason, Retry [city], and Quit to title.
- Result screen shows city heading, 3-star rating, score, optional best line, score-breakdown tooltip, and the correct primary action. Tel Aviv plays a victory flight first and adds "Campaign complete."

**Flight**

- Mouse banks and pitches under pointer lock. W and S change speed. A and D move the rudder. V toggles Reins view and Aim view.
- Reins view shows Santa's hands, sleigh rails, and all nine reindeer with Rudolph front-center and lit. Aim view hides them and zooms.
- Throttle and bank visibly affect speed, turn, camera roll, bells, wind, and reindeer animation.
- Leaving the city boundary shows "Turn back" and guides the sleigh back without failing. Touching the ground, a building, or tunnel geometry fails the city at once with the proper reason.

**Reindeer**

- Each of the nine reindeer has its own visible health bar in the HUD, matching its own health value.
- Blaster-equivalent hit damage and enemy attacks reduce only the targeted reindeer or sleigh as specified.
- Losing a reindeer removes it from the 3D formation, marks its HUD row "Lost", and permanently lowers speed or steering according to its weights for the rest of the city.
- Losing Rudolph also extinguishes his nose light, removes the lead pip and target highlight, and worsens lock cone, range, and time.
- Losing all nine fails the city with "All reindeer are lost." Starting the next city or retrying restores all nine at full health.

**Sleigh, weapons, and pickups**

- Sleigh health starts at 100, drops only from enemy fire, never regenerates on its own, and fails the city at 0 with "Sleigh health reached zero."
- Blaster fires at 10 shots per second, deals 25 damage, overheats at 100, locks out until 40, and shows heat only through the reticle ring.
- Present rockets start at 4, cannot fire without a lock, lock automatically per the lock rules, home on the locked target, and cannot be resupplied in the city.
- Flare dust starts at 2, caps at 4, is used on Ctrl, and diverts eligible homing missiles within 150 m. The red missile arc points to the nearest inbound homing missile.
- Every transformed threat releases a pickup only collectible while still present; collecting restores 15 sleigh health and adds 1 dust up to the cap. Interceptors never release pickups.

**Threats**

- Fighters have separate wing, engine, tail, and hull health. Crippling any wing, engine, or tail transforms the fighter at once. Hull at 0 also transforms it. Blaster hits require multiple hits; rockets transform per the damage table.
- Every other threat takes multiple hits. Destroying a weapon part stops that weapon from firing. Ground units still need hull at 0 to transform, except Iron Dome batteries where both pods at 0 transforms the battery.
- Every transformation lands on the specified Christmas object, removes the red marker, increments Threats, and leaves the object in the world for the rest of the city. No wreckage, no gore.
- Wave totals and triggers match the city tables. Threats count includes every threat type but not interceptors. Threats and waves are optional for the win and add score only.

**Delivery and cities**

- Each undelivered house has a wide visible ring just above its roof. Flying through its trigger volume drops one present automatically, increments Presents once, lights and snows the house, and removes the ring.
- Presents are unlimited. No delivery key exists.
- The sleighdar on the dash shows all undelivered presents relative to the sleigh (up is forward), lights dots as the sweep passes, and drops delivered presents.
- Baghdad has 14 houses and 27 threats; Fallujah has 14 houses and 28 threats; Tel Aviv has 16 houses and 33 threats. Cities start with the listed enemies and add the listed waves. Delivering every present wins the city even while enemies remain.
- Baghdad and Fallujah display Iraq's flag; Tel Aviv displays Israel's flag. Enemy units in each city carry the host flag plus red checker bands and red world markers.

**Iron Dome and tunnel**

- Tel Aviv has three Iron Dome batteries, each firing homing interceptors from live pods. Interceptors home, can be decoyed by dust, can be shot down for a star-and-snow effect, and deal the listed damage on hit. Global cap is 3 in flight.
- Transforming all three batteries stops new interceptors, ends the shimmer with an aurora/snowfall, and opens the tunnel gate. In normal play the action pauses for the iron dome cutscene: the shell glows, bursts into flying plates, and leaves the open iron cage, then the elf calls on the radio with "You've done it Santa, the Iron Dome is down! Push through the tunnel from Palestine to Israel and finish the night!" Gameplay resumes with the HUD back. Interceptors already flying remain active until spent. The tunnel is still the only route to the second island.
- The tunnel is flyable both ways, has a wide entry, gentle bends, and a tight exit doorway. Any contact fails the city with "Crashed in the tunnel."
- Exiting the tunnel into the final district spawns Wave 3. The final district holds 6 houses. All 16 houses are required for the win; threats and Wave 3 are optional.
- Winning Tel Aviv saves the win and starts the campaign finale cutscene (flags to Middle Pole, cloud to star, sleigh climb, then FIN and back to the title). The result screen is not shown.

**Train run**

- After winning Baghdad or Fallujah, Continue plays Santa's fly-off, the foggy mountain track cutscene with the elf radio call, the 3, 2, 1, Go countdown, and then the ice drift run. Winning Tel Aviv does not play it. The standard B, A Konami code keeps its unlock and secret Tel Aviv behavior, and the swapped A, B code starts the train run directly from the title.
- On touch devices the keyboard hint is hidden in the train run. A round steering wheel at the lower left steers when turned around its hub and centers when released. A handbrake lever at the lower right engages while its knob is pulled down toward the player and springs back on release.
- The first run before Fallujah has fewer ice holes than the second before Tel Aviv.
- There is no intro, fail, or win screen for the run. Dying or finishing slowly gives the normal 4 present rockets in the next city; a normal finish adds 2; a fast finish adds 4 before Fallujah and 6 before Tel Aviv.
- A and D or the arrow keys steer; Space or Shift holds the handbrake and produces a visible drift. The train cannot leave the ice channel.
- Open-water holes fail the run when any part of the train touches them. A crack front chases from behind; slowing to a stop or moving backward lets the front catch and fail the run.
- Finishing the run opens the next city's brief. The run does not change enemies, flight tuning, or saved city progress; only the next city's starting rockets change.

**Audio and radio**

- No copyrighted recordings or lyrics. Music consists of synthesized public-domain carols including Carol of the Bells and Jingle Bells, plus the treatments listed in the audio section. All sound effects are synthesized.
- Elf Dispatch Radio plays the Animalese-style gibberish voice synced with a single auto-fading subtitle line. No browser speech synthesis is required. Radio never blocks input and never repeats a number already visible in the HUD at that moment.
- Volume, sensitivity, and invert Y all work and persist.

**UI rules**

- Every HUD and menu screen follows the binding rules: minimal text, one term per concept, no all-caps, no zero-padded numbers, no eyebrow labels, no slogans or cute headings, one filled primary button per screen, full-row clickable menu rows with a visible pre-hover cue, no nested modals, no nested borders, no colored side borders, no UI glows, gradients, pulsing dots, or decorative icons, and no font-weight change on selection.
- No low-value HUD data: no timer, score, battery count, enemy health bars, kill feed, minimap, or FPS counter during flight. The sleighdar is a 3D diegetic dash radar, not a HUD minimap.
- Tooltips hold secondary explanations such as score breakdown and settings descriptions. The HUD holds only actionable facts.
- A final pass removes unused UI components, dead selectors, obsolete state, and leftover placeholder copy.

**Platform**

- Desktop mouse and keyboard is fully playable. A coarse-pointer touch fallback is present if it can be added without compromising desktop behavior; missing or rough touch support is not a blocker for release.

## 17. Out of scope for this version

- Mobile-first layout, mobile performance tuning, and guaranteed phone or tablet support.
- Gamepad controls, difficulty presets, accessibility options beyond reduced motion and keyboard focus, and key rebinding.
- More cities, endless mode, multiplayer, leaderboards, achievements, or upgrades between cities.
- Mid-city saves, mission select before the first win, or branching story.
- Final high-fidelity or "AAA" art, realistic textures, full voice acting, licensed music, or copied South Park content.
- Enemy national flags other than the host flags agreed above.

## 18. Tuning notes and assumptions

- All numbers in this spec (health, weights, speeds, lock cones, damage, score thresholds) are initial tuning targets. Locked rules from the interview do not change without asking the player; values may be tuned during playtesting to keep cities around 6–8 minutes and losses meaningful.
- Touch controls are best effort. If time or complexity threatens desktop quality, ship desktop only and hide touch controls completely.
- Baghdad's first radio line is the only tutorial text. No tutorial overlay or control wall is added to the HUD.
- The finale cutscene cannot fail and hides the HUD. Its camera moves are scripted over one timeline tied to the radio line timings. Baghdad and Fallujah keep their short victory beat and result screen.
- If a wave's ground spawn location would overlap a transformed unit or house ring, nudge it to the nearest clear road or pad. Never spawn a threat inside a ring trigger or a building.
- The tunnel must stay fair with pointer-lock mouse flight. Keep obstacles out of the center line and make the tight exit frame bright and readable from a distance. Test that a player can fly it at cruise throttle and at reduced throttle after losing Rudolph.
- Re-read the binding UI rules before finishing each screen and once more after all features work. Remove anything that does not help the player act or understand state.
