# The 3D rally viewer

Turns the touches in a stats file into a rally with twelve moving players. It builds into `rally3d.html`, one file that needs no server and no internet.

```bash
cd volleyball/tools/3d
npm install
npm run build
```

| File | What it does |
|---|---|
| `src/watch.js`, `src/watch.html` | The page: loading a rally, cameras, set speed, the rally list, the controls |
| `src/director.js` | Works out one rally: who is on court, when and where each touch happened, how the ball flew, and what everyone else does meanwhile |
| `src/anim.js` | One player: footwork, jumps, volleyball arm and hand positions, balance |
| `src/motion.js` | Picks and blends recorded movement to suit where a player is going |
| `src/floorwork.js` | Dives, rolls and sprawls, and getting up again |
| `src/photo.js` | The photo dialog. The photo itself is `photo` in `src/picture.js`: one moment drawn hundreds of times and averaged |
| `src/player.js`, `src/kits.js`, `src/cast.js` | The body, the uniform, and a generic look chosen from the shirt number |
| `src/people.js` | Benches, coaches, officials and the scorers' table |
| `src/swap.js` | Change the set: the real rally up to the setter, then another ball, with the block from `js/core/reach.js` |
| `src/film.js` | Saves a rally as an MP4, frame by frame |
| `src/arena.js`, `src/picture.js` | The gym, and the lighting, shadows, reflections, focus and motion blur |
| `motion.json`, `body.json` | Movement and body data |

## Rules for changing it

- The page must always say it is a reconstruction. Keep the split between what is from the file, worked out and estimated in "What is real here?" true.
- Set speed is shown only when the file has exact times for both the set and the attack.
- Players are generic. Do not make them look like real people, and do not add school logos. A face comes from the shirt number and nothing else.
- A saved video keeps the label too.
- `node build.mjs out.html match.json` builds a page with a match inside, for looking at rallies without the app. If the match is real, keep that file out of this repository.

## Where the data comes from

- **Movement:** cut from the CMU Graphics Lab Motion Capture Database, recordings of people running, jumping, sidestepping and playing sports, then shaped into volleyball moves in `src/anim.js`. The rolls and getting up off the floor are recordings too (subjects 127, 128, 139 and 140); the flat dive in between is made, because the database has none. None of it is of the players in a match. The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217. It may be copied, changed and redistributed, but the data itself may not be resold.
- **Body:** built from MakeHuman's base mesh, which is CC0.
- **Engine:** [three.js](https://threejs.org), MIT.
- **Video files:** [mp4-muxer](https://github.com/Vanilagy/mp4-muxer), MIT.

The build also writes `js/recorder.js`, the video writer the highlight reels use in the app. It is the same code as `src/film.js`.
