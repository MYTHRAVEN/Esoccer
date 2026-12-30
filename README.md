# PES Ultimate Football

Mobile-only 3D football game (React + Three.js, TypeScript). Menus are portrait; matches are landscape.
`npm run build` produces one self-contained `dist/index.html`.

## Layout
    src/game/       player (mesh, kit), animation, stadium, lighting, ball, camera, match, studio
    src/features/   home, match, team, collection, recruitment, training, competitions, stadium, rewards, settings
    src/data/       players (rosters, ratings), appearances, clubs/leagues/kits, stadiums
    src/services/   roster, player, asset, graphics, portrait, audio, save
    tools/          offline asset pipeline and roster updater
    tests/          headless data and match-rules tests
    docs/           benchmark renders

## Data: one player ID everywhere
`playerService` joins three independent sources, used by cards, squad, portraits and the match:
1. **Roster facts** (`rosters.json`): club, number, position, nationality. From Wikipedia current-squad tables
   (CC BY-SA 4.0) with revision id and date. Update with `node tools/update-rosters.mjs`, or in Settings.
   A club that fails to parse keeps its last list and is shown as *unverified*.
2. **Game ratings** (`ratings.ts` plus generated values). Editorial estimates, not official statistics.
3. **Appearance** (`profiles.ts`). Original placeholder traits, not likenesses.

## Assets and licensing
Human mesh, rig, morph targets, skins, hair, eyes and shoe model: MakeHuman Community (CC0).
Brand marks on the footwear texture are removed. Kits, badges, stadiums, sponsors and audio are original.
No official crests, kits, league logos, scans or photographs are used.

To rebuild `src/assets/generated`, put these in one folder and run `node tools/build-assets.mjs <folder>`:
`base.obj`, `default.mhskel`, `default_weights.mhw` (saved as `weights.mhw`) from the makehuman repository
(`makehuman/data/3dobjs`, `makehuman/data/rigs`), and the unzipped `makehuman_system_assets_cc0.zip`
(files.makehumancommunity.org) as `mh/`. Morph targets are downloaded by the script.

## Tests
    npx vite-node tests/data.test.ts
    npx vite-node tests/simulation.test.ts

## Not done yet
- Not tested on physical Android or iOS hardware; frame rate, heat, memory and touch feel are unmeasured.
- Web app only: no APK/IPA. Wrapping with Capacitor is the next step for store builds.
- No offside, fouls, cards or penalties. Cup ties are settled by a simulated sudden-death goal.
- Cloth follows the skeleton (no cloth physics). No facial animation. No finger-level animation.
- No texture streaming or occlusion culling (frustum culling, mesh LODs and instanced crowd are used).
- Faces are built from one base head with morphs, so they are distinct but not recognisable portraits.
