# Side Out: volleyball film breakdown

Tag attacks on your own film, then see where each hitter runs, where they hit and what they tend to do. Click any number, route or zone to watch those clips.

It runs in your browser from this folder. There is nothing to install, no account, and no video or data leaves your computer.

## Open it

1. Put the whole `volleyball` folder somewhere permanent, like Documents.
2. Double-click `index.html`. **Use Chrome or Edge**: they can remember where your video files are. Safari and Firefox work but ask you to find each video again every time.

It opens with a made-up team, two sample matches and 259 tagged attacks. The sample film is an animation. Remove it from the menu at the top right when you are done with it.

## What is automatic and what is not

**Nothing is detected from the video.** You tag every attack. The app only does bookkeeping from your tags:

- score, from the result of each attack and the points you add with Q and W
- who is serving, and rotation when a team sides out
- setter front or back row, from the rotation (correct for a 5-1; change it with F or B for a 6-2)
- the attacker's position, from the roster

## Tag a match

Add your team from the top right menu (one entry each for the club and college teams keeps them apart). Then **New match**, name both teams, and pick a full match or a batch of clips.

Check the set, who serves first and both rotations, then play the film. At each contact:

| Step | Do this |
|---|---|
| Start | `N` at contact. The video pauses. |
| Pass | `0` `1` `2` `3` |
| Attacker | jersey number, then `Enter` if another number starts the same way |
| Set | `4` 4, `G` Go, `1` 1, `3` 31, `S` slide, `P` pipe, `D` D, `5` high right side, `U` dump, `O` other |
| Court | click the start of the approach, the contact, the landing. Or drag the whole run, then click the landing. |
| Shot | `L` line, `C` cross, `T` tip, `R` roll, `O` tool |
| Result | `K` kill, `E` error, `B` blocked, `D` dug. This saves it and the film plays on. |

`Enter` skips a tag, `Backspace` goes back, `Esc` cancels, `Z` undoes a save. `Q` and `W` add a point when a rally ends without an attack. `A` switches the attacking team, `F` flips the side of the net, `S` starts the next set. Press `?` for the full list.

The court turns to match your camera: behind the end line or from the side.

Set types, their keys, clip length and the small-sample limit are under **Settings** in the top right menu.

## How the numbers work

- **Kill %** is kills / attempts.
- **Hitting efficiency** is (kills − errors) / attempts. A blocked attack counts as an error, so only tag *blocked* when the block ends the rally. If the attacking team covers it, tag *dug*.
- **Rotation** is the zone the setter is in: 1, 6, 5, 4, 3, 2 as the team rotates.
- **Landing zones** use the defense's numbering, drawn as the attacker sees them. Zone 1 is the defense's right back.
- **Late** means either team has 20 or more (10 in a deciding set to 15).
- **Small sample** marks anything under 10 attempts. Change the limit in Settings.
- **Strongest tells** compares how often something happens in one situation with how often it happens the rest of the time, and lists the biggest gaps. With many situations compared, some gaps are luck. Watch the clips before you build a game plan on one.

## Your video and your tags

- Files play from where they are. If you move or rename one, the app asks you to find it, and the tags stay.
- MP4 (H.264) is the safest format. iPhone video saved as HEVC may not play in some browsers; [HandBrake](https://handbrake.fr) converts it for free. Hudl downloads are normally MP4. The app opens files, not YouTube or Hudl links.
- Tags live in this browser on this computer. **Clearing the browser's site data deletes them.** Use **Back up everything** in the top right menu now and then, and to move to another computer or browser.
- To share one match with another coach, use **Export this match**. They choose **Import a backup or match**. The video is not inside the file, so send that separately.

## For developers

Plain HTML, CSS and JavaScript with no build step. Scripts load in order from `index.html` so the page works from `file://`.

```bash
node --test volleyball/test/core.test.mjs
```

`test/e2e.cjs` drives the app in Chromium with Playwright. `tools/make-sample.cjs` rebuilds the sample matches and film.

Fonts are Fira Sans Extra Condensed and Inter, both under the SIL Open Font License in `fonts/`.
