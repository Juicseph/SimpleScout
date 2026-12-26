# Side Out: volleyball film breakdown

Tag attacks on your own film, then see where each hitter runs, where they hit and what they tend to do. Click any number, route or zone to watch those clips.

It runs in your browser from this folder. There is nothing to install, no account, and no video or data leaves your computer.

## Open it

1. Put the whole `volleyball` folder somewhere permanent, like Documents.
2. Double-click `index.html`. **Use Chrome or Edge**: they can remember where your video files are. Safari and Firefox work but ask you to find each video again every time.

To update, replace the folder with the new one. In Chrome and Edge your tags stay, because they live in the browser and not in the folder. Back up first anyway (top right menu).

It opens with a made-up team, two sample matches and 259 tagged attacks. The sample film is an animation. Remove it from the menu at the top right when you are done with it.

If your copy was made from one of your own matches, that match opens first. The made-up team is still in the top right menu.

## What is automatic and what is not

**No player, touch or attack is detected from the video.** You tag every attack or every touch, or import a stats file someone else coded. Three things do read the picture, each on its own screen: the [practice replay](#practice-replay) and the [set tracker](#set-tracker) look for the ball, and the [scoreboard reader](#read-the-scoreboard) reads the score you put a box around. All three can be wrong, and none of them fills in a match tag without you.

The rest is bookkeeping from the tags:

- score, from the result of each attack and the points you add with Q and W
- who is serving, and rotation when a team sides out
- who set and from which row, from the rotation and the offense (5-1 or 6-2) you pick under **Rosters** in the film room
- first ball or transition: the receiving team's first attack of the rally is first ball, everything after it is transition
- the attacker's position, from the roster

## Tag a match

Add your team from the top right menu (one entry each for the club and college teams keeps them apart). Then press **Add match**, choose **Tag film yourself**, name both teams, and pick a full match or a batch of clips.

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

While you are on the pass, three more keys fix what the app filled in: `T` switches first ball and transition, `S` then a jersey number changes who set, `F` or `B` changes the setter's row. In a deciding set, press `F` between attacks when the teams switch ends at 8.

## Tag every touch

For a match without a stats file. In the film room, choose **Every touch** instead of **Attacks only**, and set both line-ups. Then press `N` at each contact and say what it was: `P` pass, `S` set, `H` hit, `B` block, `D` dig, `F` free ball, with a jersey number and how good it was. `K` ends the rally with a point for whoever touched the ball last, `E` with a point against them.

The app turns the line-ups on side-outs and fills in the server and setter. A match tagged this way fills every report and can be watched in 3D, like one from a `.dvw`. Set speed is shown only for sets where the film was stopped at both contacts.

## Quick tagging

Two keys a rally. In the film room, choose **Quick**, then press `N` when the ball is served and `Q` or `W` for who won it, the left or the right team. The film never stops. The app keeps the score, the serve and the rotations.

That is enough for rallies without the dead time, scoring runs, what decided the match, points in each rotation, and side-out and points on serve on the season page. Add both line-ups with `L` and you also get who served, the players in each rotation, and how the team does with each player on court. It says nothing about passes, sets or attacks, so those pages ask for more tagging.

- `Z` takes back the last key and the film keeps going.
- Missed the end of a rally? Press `N` at the next serve and the app asks who won the one before. Missed a serve? Press who won, and the start is put 8 seconds back and marked `?`.
- Click any rally to fix it. Changing who won moves the score, the serve and the rotations of every rally after it. `T` and `E` move its start and end to where the film is.
- To add the touches of a few rallies later, choose **Every touch** and open them. Rallies with no touches have no 3D.

## Import a match from a stats file

The app reads DataVolley scout files (`.dvw`) and VolleyMetrics clip lists (`.xml`). On the **Matches** page press **Add match** and choose **Import stats files**, or drop the files on the page, with the video if you have it. Pick both files for the same match when you have them: the `.dvw` has the detail and the `.xml` has the sharper clip times.

**Several matches at once:** pick or drop as many `.dvw` and `.xml` files as you like. The app works out which two belong to the same match from their names, dates, teams and plays, and shows the list so you can fix a pair or leave a match out before anything comes in. Matches you already have are marked. **Same for every match** copies one match's choices to the rest.

The import screen shows how each set code comes in (X5 as Go, V5 as 4, and so on) and how the six pass grades become 0 to 3. Change either one and the app remembers.

**Files of a match, and what is missing.** Next to each match the page says what it lacks: **No .xml** or **No .dvw**. Click that, or choose **Files for this match** in the match's menu, to see its three files (`.dvw`, `.xml` and video), what you go without, and a button to add or replace each one.

| Missing | What you go without |
|---|---|
| `.xml` | Set speed and serve speed. Clips can start up to a second off, because a `.dvw` only has whole seconds. |
| `.dvw` | 3D, set tempo and every touch that is not an attack. Spots are rounded to about 1.5 m. |

- An `.xml` can be added to a match that is here from its `.dvw` without choosing the `.dvw` again. Only the times change. The result is the same as importing both together.
- The app reads the plays before it adds a file. A file of another match is turned down and nothing changes.
- Replacing a `.dvw` asks first. Film you lined up, runs you traced, attacks you tagged yourself and your answers in the stats file check stay. Other changes to imported attacks, like the type of set, do not. **Undo** in the same window takes it back.
- A match you tagged by hand never had a stats file, so it is not called missing. It can still take one. Swings that are in both become one and keep the run you traced.

**Find all missing**, at the top of the **Matches** page, does it for every match at once. Show it a folder or pick files, and it reads each one, works out which match it belongs to and attaches them together. What the files are called does not matter. If you leave the window open and save more files into that folder, it looks again when you come back. For what is left you can save a list (date, teams, match number, what is missing) or have the app write a request for all of them. With many matches, a menu above the list shows only the ones without an `.xml`, a `.dvw` or video. Chrome does not hand over the Downloads folder itself, so make a folder inside it.

**Download helper:** the quick way to save many files from VolleyMetrics yourself. Open it from **Find all missing**. A small window stays on top of the site in Chrome and Edge. It says which match is next and which file it needs. You click download there, and the file goes into its match the moment it is saved. Any order works, because the app goes by the plays in the file and not its name.

- Choose the folder your browser saves files in once. Chrome does not hand over the Downloads folder itself, so make a folder inside it and pick that under **Settings, Downloads, Location**. Or drag each file from the browser's download list onto the small window.
- Pick which matches come first: all of them, the team on view, or a conference. **Skip** leaves a match for later. **They don't have it** takes it off the list.
- If the address of a match's page has the match's number in it, paste one address and the window gets a button that opens the next match's page. It opens one page for each click.

The app does not fetch files from VolleyMetrics by itself. Hudl, which runs it, does not let bots or AI tools collect data from its services without written permission. Every download is your own click.

**Line up the film.** The times in the file belong to the video it was coded from. If yours starts earlier or later, the clips will be off. A bar above the film asks you to check the first attack. If the picture is not at contact, move the video to that contact and press **Move all tags here**. Then check an attack late in the match. If the film was cut between sets, use **Move this and later**. The menu at the top right of the film room opens this bar again.

**One folder:** press **Add match** and choose **Use a folder for all matches**, then pick a folder. Put each match's film and stats files in it, loose or in folders of their own. The app looks each time you open it, works out which files belong together from their names, dates and teams, and offers what is new. You confirm every pair before anything comes in, and the files stay where they are. In Chrome and Edge it remembers the folder and may ask you to allow it. Safari and Firefox need the folder picked each time. In Chrome and Edge the folder can also hold an [automatic backup](#your-video-and-your-tags) of your tags.

What the files do not have, and what the app does about it:

| | |
|---|---|
| Approach runs | Not in either file. Route maps show contact to landing until you trace a run: open the attack and draw the approach. The contact and landing stay. |
| Line or cross | Worked out from contact and landing, for hard balls from the left and right. Hard balls from the middle come in as *Hard*, with no direction. |
| Positions | Worked out from what each player did in the match. Check them under **Rosters**. |
| Landing after a block touch | In the `.dvw` only. The `.xml` gives the touch and not the landing. |
| Every touch, for the 3D view | In the `.dvw` only. |
| Exact spots and set tempo | In the `.dvw` only. The `.xml` rounds locations to about 1.5 m and has no tempo code for sets. |

Importing the same match again replaces the imported attacks. It keeps runs you traced and attacks you tagged yourself.

## Teams and logos

Every report starts with a row of your teams. Click one to switch to it. The heading under the row shows its logo, its name, a line of your own words and how the chosen film went.

**Edit teams** at the end of the row, or **Teams and logos** in the top right menu, is where you add a team, pick its logo, choose its two colors and type the line under its name, such as a conference or a record. The app does not look up records or rankings. A team without colors takes them from its logo. You can list teams before you have film of them. Logos also show on the matches page, the planning pages and the printed report. They stay in this browser and in your backups, and none come with the app. (A copy made for you with `tools/make-starter.cjs` can have them packed in.)

A logo needs no background of its own: the app cuts a white outline around its shape and puts it on the team's color, with the same logo large and faint behind the heading. A PNG with a clear background works best. The team's two colors also run the menu line, tabs and main buttons. **Use the logo's colors** in a team's menu takes them from the logo again.

## The matches page

One slim line per match, like a scoreboard: the winner in bold, the score, every set, and each team's hitting and pass average, with the better one in bold. Your own team's matches come first, with the opponent, won or lost, and your numbers on the left. Everyone else is below, by week.

- Click a line to open the film room, or the 3D view when there is no film. Click a set score, a hitting number or a pass average to play what it is made of.
- **3D** plays the rallies in 3D, **+ Video** adds film, and **⋯** has the rest: details, files, export, delete. A red dot on it means there are touches in the stats file worth a check.
- With many matches there are lists above for one conference, one team, or the matches that miss a file.

## My team

Set your team once: **Choose my team** on the matches page, or **Change my team** in the top right menu. Every report then opens on it, and it is always the first one in the row of teams.

- Pick another team in the row and the reports stay on that one until you pick again or open the app anew.
- A link to another team, such as one under Similar teams and players, is only a visit. The menu at the top goes back to the team you had, and a line under the heading says so. **Stay with** keeps the other one.

## Many teams: conferences

With more than 12 teams, the row above each report shows one conference at a time. Pick a conference from the list, or type a few letters in **Find a team** to get to any team in any conference. The app opens on your own team and its conference. The Matches page has the same two controls, and so does **Edit teams**. The team menus on the Matchup, Serve receive, Wristbands and Playbook pages are grouped by conference too.

You do not have to sort anything. The app has a list of the 32 NCAA Division 1 women's volleyball conferences and their 348 teams for the 2026 season, and matches it with the school name in each stats file:

- A long name from a file becomes the usual short one: "University of California, Los Angeles" becomes UCLA. A name you typed yourself is never changed.
- A school that came in under two names becomes one team with all of its film, notes and players. The two stay apart if they play each other, or if both have plans saved.
- Two schools with nearly the same name stay apart. Earlier versions put the University of Miami and Miami University together as "Miami". If that happened to you, **Edit teams** says so on that team.
- A team the list does not know, such as a club team, is under **No conference**.

If a team is in the wrong conference, change it in **Edit teams**. Your choice stays, and goes along in backups. The list is for one season and does not update itself. For another season, change `js/core/conferences.js`.

## Check a stats file

**Check stats**, in the **⋯** menu of a match, lists touches that look miscoded: play going on after a kill, a rally with no ending, a back-row player credited with a block, the same player twice in a row, a score that does not add up. Each one is a question with its clip playing. Pick the answer, or **The file is right**, or fix the touch by hand. Answers change the reports at once, can be undone, and stay when you import the same file again.

It finds touches that cannot both be right. It cannot see a wrong number or grade that still makes sense. The second sample match has six slips planted in it to try this on.

## Watch rallies in 3D

Any match with a `.dvw` file gets a **Watch in 3D** button on the Matches page, and a **3D** button under the film in the film room and on the clips behind every stat. It plays each rally with twelve players in the right numbers and colors. The sample matches have it too.

**It is a reconstruction from the stats file, not video.** Nothing is read from your film.

| | |
|---|---|
| From the file | Who touched the ball, the kind of touch, where, how it was graded, the lineups, the score and the number of blockers. With the `.xml` too, serves, passes, sets and attacks are timed to a fraction of a second. |
| Worked out | How the ball flies between touches, and set speed. |
| Estimated | Ball and jump heights, footwork, arm swings, and where everyone without the ball stood. These follow common volleyball positions, not what happened. |
| Yours | Any spot you set with **Move players**. The label on the picture says when a rally has them. |
| Made up | Faces, hair, expressions, the officials, coaches, benches and crowd. The up ref does point to the team that won the rally. |

Do not use it to grade footwork, block timing or defensive position. It cannot know them.

- **All rallies** lists every rally with its score and ending. Filter by set, player or ending. Opened from a stat, it plays only those clips.
- **Cameras:** broadcast, end line, hitter, block, any player's eyes, from above, and free. Drag to look around. Keys `1` to `7` switch, `Space` plays, the arrows step a frame, `N` and `P` change rally.
- **Set speed** shows the time from the setter's hands to the hitter, and the average speed of the ball on that path. It is calculated from the times in the file, so it is only as exact as they are. It is not radar. A `.dvw` alone has only whole seconds, so then you see the kind of set and no number.
- **Move players:** pause, choose **Move players**, and drag anyone who is standing in the wrong place. The rally replays with them there, and it is saved with the match. A player touching the ball stays where the file has them.
- **Change the set** (or `C`): the rally is real up to the setter's hands, then you choose who gets the ball and how fast. Spots and times come from the sets that hitter really hit in the match. It shows which blockers get there and how far short the others are, and stops at the swing, because nobody knows what would have come next. The block is an estimate: the two closest blockers start at base and all move at one common speed. The panel says how often that estimate was right on the real sets to that side, and how often the block was really open on sets like it. In one full match it was right about open or closed on 239 of 354 sets, against 205 for always saying closed, and on sets to the left it did no better than that guess. It shows who might have been open, not who would have scored.
- **Draw:** pause and press `D` for arrows, circles, lines and words. The rally stops on your drawing each time it plays.
- **Photo** makes one much more realistic picture of a paused moment, in a minute or two. Pick wide, tall or square, how blurred the background is, and click whoever should be sharp. It is still a reconstruction and says so on the picture.
- Players dive or sprawl for a ball that came down out of reach and low, and the winners celebrate. The file does not say who dived or how anyone celebrated, so both are made up from where the ball was.
- **Save video** turns a rally into an MP4 to text or post: wide or tall, any speed, with a slow replay of the last swing. The "not video" label stays on the picture. Use Chrome or Edge for this. The file is made on your computer and can take a few minutes on a slow one.
- **Colors:** change them under **Match details**.
- It needs a computer that can run 3D graphics, and lowers its own quality when it cannot keep up.

A match you imported before this was added needs one more import of the same `.dvw`. Your traced runs are kept.

## Where everything is

| Tab | Pages |
|---|---|
| **Film** | Matches, Find rallies, Reels |
| **Offense** | Attackers, Tendencies, Setter |
| **Serve and defense** | Serve and pass, Block and dig |
| **Team** | Season, Rotations, Lineups, Why they win and lose, Timeouts |
| **Plan** | Scouting report, Matchup, Passing formations, Playbook, Wristbands |
| **League** | Averages, What wins sets, Similar teams and players |
| **Practice** | Practice replay, Set tracker |

A page is gray in the menu when the film you picked has nothing for it. Point at it to see why, such as “Needs 10 finished sets with every touch. There are 5.” You can still open it, and it lights up by itself once the film is there. Links and bookmarks from before the pages were joined still work.

As you scroll down a page, the banner folds into one slim bar with the logo, the page, the match and the page's own pickers, and the **Filter** button where the page has one. The page name in it is a menu to the other pages. The arrow at its end goes back to the top.

### Filters and route maps

- **Filter:** one button on **Attackers** and **Find rallies**. The panel stays open while you pick, and each choice says how many swings or rallies it would leave. Two choices in one line mean either, such as rotation 1 or 6. Choices in different lines mean both. What is on shows as a tag next to the button; click a tag to take it out. On **Find rallies**, two players mean rallies with both of them, the same as when you type them.
- **Route map:** swings from the same part of the net toward the same zone are drawn as one band. The wider the band, the more swings, and the blue inside is the share that were kills. Ways only a few went stay as thin lines, and errors and blocked balls as red crosses. Click a band to watch its swings, or **Every swing** to see each one as its own line.

## Reports from every touch

These reports use the serves, passes, sets, blocks and digs from a `.dvw` file or from your own tagging, not just the attacks. Click any number to watch those rallies.

- **Speed and accuracy:** a tab of the **Setter** page with a switch between the two. **Speed** is the seconds from the setter's hands to the hitter, by set, hitter and setter, and whether quicker sets killed more. **How fast beats the block** gives the set time, for each spot on the net, under which the block was open most often, comparing only sets off the same pass. It says so when luck could explain the line. It needs the `.dvw` and `.xml` together, because a `.dvw` alone has only whole seconds.
- **Serve and pass:** where each server aims and what it earns, and who passes well from which spot.
- **Serve speed:** under **Serve and pass**. How fast each server’s ball gets there, whether their faster half earned more than their slower half, and how each passer does as the time gets shorter. It is worked out from the times and spots in the files, not radar, and it is the average over the ball’s whole way, so it reads lower than a radar gun. It needs times to a fraction of a second, so a `.dvw` with its `.xml`.
- **Middle’s route:** the second half of the **Best option** tab. For each route the middle runs: where the sets go, how many of the other hitters saw one blocker, none or a gap, and how often they scored. Routes are compared with each other, and pass by pass. It takes a `.dvw` with the setter’s call in it, or a match where you tag the route on each set under **Every touch**.
- **Setting spot:** a tab of the **Setter** page. A map of where the setter had to play the ball. Click an area to see where the ball goes from it, who gets it there and who gets it elsewhere, and how often the hitters were open. It also compares spots off passes with the same grade, because a 2 at the net and a 2 behind the 10-foot line are not the same ball. It takes a `.dvw`, or sets tagged with a spot.
- **What comes next:** a tab of the **Tendencies** page. What hitters do on the swing after a kill, a dig, a block or an error, and whether the next set goes back to them. Each number stands next to what that hitter usually does, or how often they are set in that rotation. One match is thin for this, and the page marks what could be luck.
- **When they pass the serve themselves:** on each hitter's page under **Attackers**. A heatmap of their first-ball swings after they passed, next to their swings after a teammate passed, with line, cross and tips compared. **Who passed** under **Filter** does the same for the whole page.
- **Test a defense in 3D:** on a hitter's page and on the **Block** tab. Every swing that was on target is drawn on the court against a perimeter, rotational or middle-up defense, or one you make by dragging your players. It shows how far each ball came down from your nearest defender, and any swing plays with your players standing there. It does not say who would have dug it: in one full match we checked, distance told digs from kills only a little on hard hits, and not at all on tips.
- **Film and 3D side by side:** in the clip viewer and the film room. The film runs on the left and the same rally in 3D on the right, in step, at any speed and while paused. The two are tied by the touch times in the `.dvw` file, so if the scout's times run early or late, the 3D does too. The small − and + under it shift the 3D for that match.
- **Reels:** press **Add to reel** in any clip viewer, then put the clips in order, trim them, slow them down, change the captions, and show any `.dvw` clip in 3D instead of film. **Save video** writes one MP4 on your computer, with no sound. Film plays through once while it is copied, so a five-minute reel takes a bit over five minutes, and the tab has to stay in front. 3D clips say on screen that they are a reconstruction. Drawings are left out.
- **Player goals:** under **Season**. Pick a player, what to improve and a target, like hitting .250. Every match is marked as reached or not, with what the last one lacked, such as 2 more kills or 2 fewer errors. Goals are in your backups.
- **Season:** side-out, points on serve, hitting, passing and serving, match by match, for the team and for each player. The gray bar behind each match is the range luck alone explains for that many swings or rallies, and only matches outside it are marked. We checked that on a sample and a real match: when nothing changes, about 1 match in 100 is still marked. It starts with the third match.
- **Rotations:** side-out and points on serve in each of the six, net points, how rallies end, who swings at the first ball, who serves, and every run of three or more points given up. Click anything to watch those rallies from serve to last touch.
- **Block and dig:** two tabs. **Block** has who touches the ball at the net, where those balls go, block timing and the block’s shadow. **Dig** has where they dig, who digs, and where kills land against you.
- **Best option:** the **Best option** tab of the **Setter** page. Which hitter has scored most in each rotation on each pass, next to who the setter went to most when that is someone else, and every hitter and set in one spot up close. A few swings in one rotation are mostly luck, so the app tests itself each time: it names the best hitter for each match using only the matches before it, or each set of a single match from the sets before, and compares how often those hitters scored with everyone else. Until they come out ahead by more than luck explains, the page says it shows what happened and is not a plan. On made-up teams with real differences it took about eight matches to pass four times in five; on teams with none it passed about 1 time in 20.
- **Who gets it:** the first tab of the **Setter** page. Each hitter’s share of the sets, by lane, pass and rotation, and next to it the **forecast**. Pick a rotation, a pass, and first ball or transition, and see how likely each lane is. The app tests it every time on matches it has not seen, or on the other sets when there is only one match. If it does no better than the setter's usual split, it says so and shows no forecast. The score was tried too and did not help, so it is not used.
- **Matchup:** pick two teams from your film. It ranks your six starting rotations by how often your best blockers end up in front of the hitter you want to stop, says who to serve in each rotation, and lists the plays they run most off the first ball. **Face it in 3D** plays one from a defender's eyes.
- **Why they win and lose:** two tabs. **Lost sets** is described under [the league](#the-league-averages-and-who-plays-alike), because it reads every match. **One match** shows what decided it: the chance of winning, rally by rally, the rallies that moved it most, and what changed from set to set. The chance is worked out from the score and how often each side won on serve and receive in that match, so it describes the match and does not predict the next one.
- **Lineups:** how the team does with a player on the floor and without them, and with pairs. It compares only rotations where they were both on and off, because no two rotations are equally strong.
- **Substitutions:** under **Lineups**. Who goes in for whom, where in the rotation each coach makes the swap and how often they did when they could, and the points won and lost while they were in. It is read from the line-ups, so libero swaps are not in it. The points say how those rallies went, not that the swap caused it.
- **Hitters against the block:** no blocker, one, a double with a gap, or a closed double, on each hitter's page and for everyone. It takes a `.dvw`, where the scout wrote down the block.
- **Serve risk:** under **Serve and pass**. How many misses each server can afford for what their serve earns.
- **Server habits:** under **Serve and pass**. Whether where a server stands gives away where the ball goes, how the first serve of a turn does against the rest of it, how long each server waits and whether hurrying costs them, and whether they go back at a passer who just struggled. Each server is compared with themselves, and a tell that luck could explain says so.
- **Passer habits:** under **Serve and pass**. A small court for each passer with where their ball made the setter go, how they pass right after a bad one, and whether servers go back at them. Where a server stood and where the ball was set from need a `.dvw`.
- **Where block touches go:** on the **Block** tab. The balls that came off the block and stayed alive, or did not, from the block to where they were dug. Stats files do not say where a ball nobody touched came down, only where the swing was headed, so those are left off the map until you mark them on film, one click each.
- **Timeouts:** under **Team**, with a tab for challenges. See below.
- **Setter accuracy:** under **Speed and accuracy**. How tightly each setter places each ball, and how steady its tempo is, against that setter's own usual ball.

### What the colors mean

Pages wear the team's colors in the banner, the logos, the shirts and the buttons, which you can change under **Edit teams** or **Match details**. Numbers are black and hit charts go from gray to navy, darker for more, so color in a number always says something. Blue is better and red is worse, compared with whoever the key on the page names. The stronger the color, the less likely it is luck, and a number with no color is too close to call. On a court, a blue dot is a kill and a red cross is an error or a block. Left, middle, right and back row each keep one color everywhere.

## The league: averages and who plays alike

These pages read every match in the list, whichever team is on view, and are worked out again when you add or change one. Passing, serving and digging need a `.dvw`, or a match with every touch tagged.

- **Averages:** the average at each position for hitting, kill %, errors, pass average (0 to 3), good passes, aces, missed serves, pass allowed, digs and blocks, for all teams or one conference. The same average shows under the numbers on **Attackers** and **Serve and pass**. It needs three matches and 100 swings, passes or serves.
- **Every player as a dot:** on the same page. One line for each position with everyone in your film on it, better to the right, and the team's own players lit up with their numbers, for hitting, passing, serving, digging or setting. The line is the average and the gray band is the middle half. Point at a dot to see who it is and where they stand, and click it to watch their clips. It takes 6 players at a position with enough swings, passes, serves or digs, and the page says how many it asks for. The place is by the number itself, not adjusted for opponent.
- **Adjusted for opponent:** on the same page. Each player's hitting, passing, serving, digging or setting next to the average for their position, and what it would be against average opponents. An opponent is judged only by its matches against other teams, and with few of those it is pulled toward average. When opponents with other film make up less than half of a player's swings, there is no adjusted number. Click who they faced to see each opponent.
- **What wins sets:** for each number, how often the side that was better at it won the set, by conference, and how the team on view did when it was better and when it was not. Below it, how high a number has to be: sets in groups from low to high, with the team's own average marked. These go with winning, which is not the same as causing it. Side-out and points on serve are left out because they are the score itself.
- **Lost sets:** a tab of **Why they win and lose**, under **Team**. The sets a team lost next to the sets it won: what the winners did differently (where they attacked, which shots, who they served), what they did better, and what went wrong on the team's own side. Every line plays its clips. Each lost set is listed with what was furthest from usual and a button for the points lost. A team that won no set is held against the average of all teams.
- **Similar teams:** the **Teams** tab of **Similar teams and players**. Which teams play most like the one on view, by who they set, how they swing, how they serve and what comes of it. Compare any two trait by trait, or go straight to the sets the other one lost.
- **Similar players:** the **Players** tab. The same for a player, among players at their position with enough film. It also opens from a hitter's page.

How alike two teams or players are runs from 0, any two of them, to 100, the same. Only what their film really shows counts, so a few swings are never enough to look alike. The page tests itself on your matches: it matches each one's odd sets against everyone's even sets and says how often their own come out ahead.

A position is what the stats files say most often for that player. If you change it under **Rosters** to something no file says, yours counts.

## Find and save rallies

- **Find rallies:** type `#23, rotation 1, 2 pass, lost`, or pick under **Filter**, over all your film. **Find more like this** in the clip viewer starts from the clip you are watching.
- **Rallies only:** in the **⋯** menu of each match. Plays a match with the dead time cut out. **Save as video** writes it as one shorter file. A normal MP4 is cut without re-encoding, so it takes seconds, and keeps the picture and the sound. A rally can then start a few seconds before the serve, because a film can only be cut in certain places. Other films are played through and copied, without sound. The match has to be tagged first, because the tags say where the rallies are.

## Reels for players

- **A reel for every player:** on the **Reels** page, or **Make a reel** on a hitter's page. Best plays, a few errors, and one thing to work on, each picked by rule from the tags. Trim, reorder or take out clips, then save. When nothing stands out as a weakness, it says so.
- **Recruiting video:** an opening card with what you type in (name, position, height, touches, graduation year, contact), then the player's best plays. Each starts on a still. Click the player and it draws a circle around them; the app does not find the player by itself. Anyone who gets the video can read the card, so for a player under 18 use a coach's or parent's contact.

## Two cameras

Open a match, choose **Add a second angle** from the menu, and pick the other camera's film. Stop both on the same moment, like a server's contact, and press **Same moment**. Then press `V` to go from one film to the other to both in step, in the film room and the clip viewer. For a long match, line up a second moment near the end as well, which corrects a camera whose clock runs fast or slow. The first film stays in charge: tags, drawings, reels and court lines belong to it, and the second one plays without sound.

## Approach timing

On a hitter's page, press **Mark runs on film**. Go frame by frame and press `1` as the ball leaves the setter, `2` at the first step, `3` when both feet are down, and `4` at takeoff. After four runs on a set, it shows when they usually leave, which runs were early or late by a tenth of a second or more, and how steady they are. Marks are made by eye, so they are good to about one frame.

## Timeouts and challenges

Stats files do not say when a timeout was called. If your film has the time between rallies in it, the app finds waits of a minute or more and guesses what each one was: a timeout by the team that was losing points, or a media timeout when a team first reaches 15. Every one is marked as a guess until you keep or change it. Film with the waiting cut out has nothing to find, so add the stops by hand with **Add a stop**.

The page then shows whether the point after a timeout was won more than usual, how long the run was before and after, and who got the first ball. It also shows how often you won the next point after the same trouble *without* a timeout, because a run nearly always ends soon anyway.

**Challenges** is a log: the call, who asked, who saw it and the result, each with its clip. Add one there, or from **More** in the film room at the moment the film is stopped. Over a season it shows which calls are worth a challenge and whose eye to trust.

## Read the scoreboard

For broadcast film with a score graphic that stays in one place. It turns the film into a match with every rally, its score and who won it, without a stats file.

1. On **Matches**, open the **⋯** menu and choose **Read the scoreboard**. It is also offered under **Quick** tagging in the film room, before you have tagged any rallies.
2. Go to a moment where the score shows, and drag a box around each team's points. The app shows what it reads in them. If that is wrong, type the right number.
3. Say which set it is and press **Read the whole film**. Leave the window open while it reads.
4. Check the set scores and say who served first in the sets where it is open. The app lists the points it is not sure of. Click one to see it.
5. **Save**. Every serve after the first follows from who won the point before.

- If a score is wrong, stop the film where it goes wrong, type what the graphic says and press **Read again from here**.
- The last point is often never shown, because the graphic goes away first. The app offers to add it.
- **When the ball was served is a guess**, 14 seconds before the score changed. `T` in Quick tagging moves it.
- The scoreboard does not say how a point was won, who touched the ball, or the rotations. Add the rotations at the start of a set if you know them.
- The graphic has to stay in one place and one size. It may come and go. The digits should be at least 15 pixels tall in the film; smaller ones were not tested.
- It was tested on made-up graphics and on the sample film, **not yet on a real broadcast**. On the last 40 made-up films, none of which it had seen before, every point was right. Real graphics will hold surprises, so always check the set scores before you save.

## Block timing

On the **Block** tab of **Block and dig**, press **Mark blocks on film**. Go frame by frame and press `1`, `2` or `3` as each front-row player leaves the floor, left to right, and `4` at the hitter’s contact. `Enter` goes to the next attack.

A blocker is at the top of the jump about 0.3 seconds after leaving the floor, so 0.2 to 0.4 seconds before contact counts as on time. More is early, less is late. The page shows each blocker’s usual timing, who tends to go early or late, and how attacks ended each way. Contact marked for approach timing is used here too.

## Block shadow

The floor a block takes away, shaded on the real film. On the **Block** tab, press **Mark swings on film** under **Block shadow**, or choose **Mark this swing's block shadow** from the layers button in the clip viewer or film room. It needs [court lines](#court-lines-serve-and-set-speed-and-arc-on-film) on that film.

Stop at contact and click the ball, each hand of the block, and the diggers' feet. From the side, the app also asks for the floor under each blocker. `Backspace` takes back a click and `Enter` goes on. The floor behind the block is shaded, and each digger is marked as in the shadow, on its edge or in the open court. **Block shadow** in the layers menu turns the shading on and off, and the page adds up what you marked by where the attack came from.

It is worked out from clicks on one camera, for a ball hit hard and straight at about 45 mph, with hands 20 cm over the net. The edge can be half a meter off. Tips and rolls still get into the shadow.

## Practice replay

**Practice replay** under **Practice**. Point a camera or a laptop at the net and the screen plays everything late, so players hit, turn around and watch themselves. Nobody has to press anything. Pick 10, 15 or 20 seconds or type your own, and press **Start the camera**.

| Key | Does |
|---|---|
| `S` or `Space` | saves the rep on the screen: 6 seconds before and 2 after |
| a jersey number, then `S` | saves it for that player |
| `←` `→` | a second less or more delay |
| `P` | ball path on or off |
| `M` | mirrors the picture |
| `F` | full screen |

**Count sets live** turns the screen into a set tracker during the drill. See [Set tracker](#set-tracker).

Saved reps are on the same page. Play one, press **Compare** to put two side by side lined up at contact, or save one as a video.

**Ball path and speed.** The app follows the moving ball in the picture and draws its path. For a speed it has to know where the camera stands: press **Set up speed** once and click the court lines. After that the camera has to stay still.

- On film rendered from the 3D rallies it found about three flights in four, and most speeds were within 10%. **It has not been tried in a real gym yet.** Expect it to miss balls that cross people, bright lights or other courts.
- A speed is the average over the flight, so it reads lower than a radar gun. The app assumes how much the air slows the ball, and that alone can put a hard hit off by up to about 10% either way. Use it to compare one player's reps, not to compare with a radar.
- Reps stay in this browser and are **not in backups**. Save the ones you want to keep as videos.
- It needs Chrome or Edge. Opened from a file, the browser may ask for the camera every time.

## Plan passing formations

**Passing formations** under **Plan**. Drag your six to where they stand in each rotation. It warns about overlaps as you drag, and shows where the other team's real serves came down: at a passer, a move away, in a seam, or with nobody close. **Fit to these serves** moves the passers closer to them and stays legal. **Run them in 3D** plays the serves at your formation. It shows how far passers have to go, not how well they would pass.

## Draw up plays

**Playbook** starts a play with your own players in the rotation you choose. Each hitter begins with the set they get most in your film, at your team's real average speed for it. Drag the runs, the spots where they meet the ball, the pass and the setter, and set how many seconds each set takes. The page shows how high that set peaks and warns when two runs would collide.

**Watch in 3D** runs the play with the ball going to each hitter in turn, from any camera, and **Save video** makes an MP4. Everyone runs every time, on their own timing. The other side is made up. It follows the ball and never falls for a fake, so it shows what the play looks like and not whether it would work.

## Wristband cards

**Wristbands** under **Plan**. Numbered serve targets and plays on a card for a wrist coach, like a quarterback's: you call 14 and everyone reads it off. It starts with the other team's weakest passer in each rotation, the serving zones, and your playbook, or the sets your hitters get most if the playbook is empty. Change any number or wording, add your own calls, and **Mix up the numbers** between sets or matches so the other bench cannot learn them.

Pick a card size or type in your own, and one to three windows. **Print the cards** prints them at that size with lines to cut along. Print at 100%, not “fit to page”, and measure the window of your wristband first, because makers differ. **Print your call sheet** gives the bench the same numbers, looked up by call and by their rotation.

## Compare two swings

Press **Compare** in any clip viewer. Two swings play side by side, lined up at contact. Pick the second one from the same list.

## Court lines, serve and set speed, and arc on film

In the clip viewer or film room, press the layers button (**Court lines, serve and set speed, ball arc**), choose **Set up court lines**, and click the points it asks for. If the camera moves, pause there and choose **Camera moved: new lines from here**. After that, **Court lines**, **Landing spots**, **Serve speed**, **Set speed** and **Ball arc** each have their own switch. Speeds are worked out from the times and spots in the files, not radar, so they need a `.dvw` with its `.xml`. The arc is calculated from the touches and their times, not followed in the picture, and it is only right while the camera stays still.

## Draw on film

Pause any clip and press `D`. Draw arrows, circles, lines or words. The clip stops on your drawing each time it plays, and the drawing is saved with the match. Saved reels hold on it too, unless you turn that off for the clip.

With court lines set up you also get **On the floor**: zones, arrows and player rings that lie flat on the court and follow its perspective. The app does not know where people are in the picture, so floor drawings go over anyone standing on them.

## Radio call

The microphone button under the film has a computer voice call the rally: who serves, passes, sets, hits and digs, how it ended, and the score. You can have the voice, the words on the picture, or both. In 3D the same choice is in the row of buttons under the picture.

- **It reads the tags. It does not watch the film.** A touch that was tagged wrong is called wrong too, and with only attacks tagged, only the attacks are called.
- Fast rallies are called in fewer words. In slow motion there is room for more.
- **The app has its own voice**, made by an open voice model called Kokoro. Open **Voice and names** and press **Get the voice**. It is 92 MB, comes once from huggingface.co, and then works without the internet. If the download is blocked, the app gives you the link and a place to choose the file. There are five voices to pick from.
- **The voice makes its lines on your computer.** A line can take longer to make than to say, so the app makes them ahead while a film is open, and keeps them. A line that is not ready in time shows as words. **Make them all now** prepares a whole match.
- **Names:** there is a box beside each player for how the name sounds. Write it the way it should be said, with the strong part in capitals, like leh-GO. Only the voice uses it.
- No line and no name leaves your computer. Without the app's own voice, only voices stored on your computer are used. Some browsers have none. Then the words still work.
- The film's own sound is turned down while the voice speaks. Saved videos and reels do not have the voice in them.

## Fly from film into 3D

Pause the film, press **3D** under it and choose **Fly from the film into 3D**. The picture lifts off into 3D from the same camera angle, and you can swing around behind the block. It needs a `.dvw` or a match charted touch by touch, court lines, and a camera that stays still. Players away from the ball are estimated, so they will not line up exactly with the film. The slider lays the film back over the 3D.

## Game controller

Connect an Xbox, PlayStation or similar controller and press any button.

| | |
|---|---|
| Left stick | Scrub. A light push goes frame by frame |
| Left and right trigger | Slow motion and fast forward while you hold it |
| `X` (□) | Play or pause |
| `Y` (△) | Ball contact, in the film room |
| D-pad and `A` (✕) | Move over the buttons on screen, and press one |
| Right stick | A pointer for the court. In 3D it flies around |
| `B` (○), View, Menu | Back, undo, and the full list |

It works on every page, in the clip viewer and in 3D. Browsers differ in how they name the buttons of less common controllers. Chrome and Edge know the most.

## How the numbers work

- **Kill %** is kills / attempts.
- **Hitting efficiency** is (kills − errors) / attempts. A blocked attack counts as an error, so only tag *blocked* when the block ends the rally. If the attacking team covers it, tag *dug*.
- **Rotation** is the zone the setter is in: 1, 6, 5, 4, 3, 2 as the team rotates. In a 6-2 it follows the first setter you list, and whichever setter is back row sets.
- **First ball kill %** and **transition kill %** use only attacks where the app knows who served.
- **Landing zones** use the defense's numbering, drawn as the attacker sees them. Zone 1 is the defense's right back.
- **Late** means either team has 20 or more (10 in a deciding set to 15).
- **Pass average** counts a perfect pass as 3, a good one as 2, a poor one as 1, and an overpass or an ace as 0.
- **Small sample** marks anything under 10 attempts. Change the limit in Settings.
- **Strongest tells**, on **Tendencies** and the scouting report, compares how often something happens in one situation with how often it happens the rest of the time, and lists the biggest gaps. With many situations compared, some gaps are luck. Watch the clips before you build a game plan on one.

- **The wait before the serve** (Server habits) runs from the last touch of a rally to the next serve, so the whistle and getting the ball back are in it. Quicker and slower mean against that server's own usual, and the first serve of a turn is held against their other first serves, because it takes longer. Timeouts are left out. Film with the waiting cut out cannot be timed.

## Set tracker

**Set tracker** under **Practice** works like a shot tracker for setters. Add a clip of a setting drill, put a target in the air, and the app finds each set, draws its arc and counts makes, close ones and misses. The count runs over the film while it plays, or during the drill itself. Three sample clips are there to try: 12 Go sets, a mixed drill with two cameras, and a session of 40 sets. They are drawn by a computer, not real players.

1. **Add a clip** and say where the camera stood: beside the net, or behind the end line. Click the court lines and the top of the net once. The next clip from the same spot can take them over.
2. Pick the setter and the set. For a drill with several kinds of set, pick **Mixed** and say which ones are in it. The app then goes by where the ball came down.
3. Move the target: where along the net, how far off it, how high, how big, and how near still counts as close. Time from the hands and the top of the arc can have goals of their own.
4. **Read the clip.** Nothing is uploaded. Everything happens on your computer.

A **make** is a ball that comes down through the box. **Close** is within the distance you picked, 12 in to begin with. Press `1`, `2` or `3` to change a call, take out a ball that was not a set, or add one the app missed. Calls that could go either way are under **To check**. Moving the target counts everything again and keeps the calls you made yourself.

The page shows makes and attempts, streaks, each setter, each kind of set, a chart from above, the arcs, how sets miss, and progress from clip to clip. Four more tabs look at what many sets add up to: **Next drill**, **Same release**, **Start and finish** and **Records**.

**Several setters in one clip.** Add them in the order they rotate and say how many balls each one takes. The app gives every set to the right setter. If a turn was cut short, change the setter on that set and the turns go on from there. With "when I say so" only you change them.

**A target for each hitter.** Pick who is hitting, then move the target. That hitter keeps it from then on, and everyone else keeps the usual one. **Same as everyone** takes it back. The page has a table by hitter.

**Challenges.** Each setter plays their own rounds, and the page keeps the best ones.

- **First to** a number of makes, or a number **in a row**.
- **Shrinking target:** it gets smaller after every make until three misses.
- **Beat the clock:** most makes in 60 seconds, or any time from 10 seconds to 10 minutes. The clock starts when the first set leaves the hands, and a set let go before the time is up counts. A buzzer sounds during a live count. Then the next setter's clock starts with their first set.
- **Head to head:** two setters or more, the same number of balls each, and most makes wins. If they are level, it goes on until one is ahead after the same number of balls.

**Next drill.** The app looks at each setter's last 100 sets, picks up to three kinds they make least, and splits 20, 30, 40 or 50 balls between them, more for the weaker ones. Each kind gets a number of makes to reach, about 10 points above where the setter is now. **Count it live** or **Use it with a film** starts the drill, and the scoreboard shows how many balls and makes are left for each kind. A kind needs at least 5 sets before it goes into a plan.

**Same release.** Does the ball leave the hands from the same spot on every kind of set, or can a blocker read it? A tell is only named when the gap is at least 4 in and well beyond luck. From beside the net the app judges closer to the net or further off, and from the end line left or right along the net. With two cameras it judges both. **See the releases side by side** plays one set of each kind together and stops as the ball leaves the hands, so you can compare the feet, the back and the arms yourself. **Cover the names** mixes them up to test whether you can tell them apart.

**Start and finish.** The first 20 sets of a session against the last 20: makes, distance from the middle of the target, short or long, top of the arc and speed. Each kind is only compared with its own kind, and every change says whether it is more than luck. It needs 20 sets by one setter in a day.

**Records.** Best streak, best 20 in a row, best session, most makes in a day and the best of each challenge, for every setter. Click a record to watch it. **Print the board** puts it on paper. A **?** means one of those sets could go either way, so watch it before the record goes on the wall.

**Two cameras.** Film the drill from both spots at the same time, add the second film with **Add a second camera**, and click its court lines. The phones do not have to start together. The app lines the films up by the sets both saw, places each set from the two together, and still counts a set only one of them saw. `C` switches the picture. If it cannot line them up, do it by hand on one ball.

**Count live.** On the practice replay screen press **Count sets live**, set the lines, the setters and the target, and start. Each set is called out in big letters within about 2 seconds, with the score, the streak and who is next. Or let the call wait for the replay, so setters judge it themselves first.

| Key | Does |
|---|---|
| `N` | next setter, or a new clock |
| `C` | pauses the count |
| `U` | takes the last set back |

Click a set along the bottom to change its call. When you finish, the film of just the sets is kept in this browser with the count. A ball already in the air when you press start is left out. **Try it with a film** plays a clip as if it were the camera.

**How to film it.** Put the camera on a tripod and do not move it. It has to see the net, the court lines and the top of the arc. Film at normal speed, not in slow motion.

| | Beside the net | Behind the end line | Both together |
|---|---|---|---|
| Best for | tight or off | inside or outside | all of it |
| Weaker for | inside or outside, most of all near the camera | tight or off | nothing special |

**How far to trust it.** All of this was measured on computer-made film with known answers. **It has not been tried in a real gym yet.**

| Film | Sets | Found | Right | To check | Within |
|---|---|---|---|---|---|
| Dropped balls, beside the net | 44 | 44 | 43 | 6 | 17 in along the net, 2 in off it |
| The 40-set sample, beside the net | 40 | 40 | 31 | 20 | 18 in along the net, 2 in off it |
| Dropped balls, behind the end line | 12 | 12 | 11 | 1 | 2 in along, 11 in off |
| Dropped balls, both cameras | 12 | 12 | 12 | 1 | 2 in along, 1 in off |
| Caught balls, beside the net | 9 | 9 | 5 | 9 | 42 in along, 2 in off |
| Caught balls, behind the end line | 9 | 8 | 6 | 6 | 10 in along, 20 in off |
| Caught balls, both cameras | 9 | 9 | 8 | 5 | 9 in along, 20 in off |

Time was within 0.1 seconds, and the top of the arc within 2 inches. Nothing that was not a set was counted.

- "To check" are the calls the app itself says could go either way. In these films every wrong call was one of them. Of the 9 wrong calls in the 40-set sample, 7 were balls within 4 in of the line between make, close and miss, or an inch below the target. In larger tests with calculated ball paths, up to about 1 wrong call in 20 was not, on quick sets.
- **Balls caught out of the air** are carried on along their curve to the target, so they are rougher. Quick sets most of all, because they are only seen for about a third of a second. From beside the net nearly every caught ball comes back as one to check. Two cameras help the most here. Let sets drop when you can.
- **Live** the app sees each ball once, at the speed the computer manages. It needs about 25 pictures a second, and the screen warns you when it gets fewer, because then it misses sets. With a film as the camera and nothing else running, four counts found 48 of 49 sets and called 44 of them right. The 4 wrong calls were all marked with a **?**, which means the call could go either way; about 2 in 5 calls had one. With other heavy programs running, some sets landed 2 to 3 feet off without a mark. Close other programs first, and for numbers that matter film with a phone too and read that clip.
- **Same release.** On the 40-set sample, the spot where the ball left the hands was typically half an inch off, and within 2½ in on 9 of 10 sets, closer to the net or further from it. With calculated ball paths for 1,000 setters of 40 sets each, a gap of 6 in was found 7 times in 10 and one of 10 in nearly always. About 2 in 100 setters without a tell were told they had one. The height of the release is not judged.
- **Start and finish.** About 1 in 20 of those setters who did not tire were told that one of the five measures had changed. A drop in makes is the hardest to be sure of: with 20 sets against 20 it takes about 8 makes, so look at the arc first.
- Expect trouble with a second ball in the picture, bright lights, and a ball the color of the wall.

The screen says how exact your camera is before you read the clip. Watch a few sets against their calls before you trust a count.

Clips stay where they are on your computer. The sets, calls and targets are in the backups, the film is not. That goes for the film of a live count too, so save the ones you want to keep.

## Your video and your tags

- Files play from where they are. If you move or rename one, the app asks you to find it, and the tags stay.
- MP4 (H.264) is the safest format. iPhone video saved as HEVC may not play in some browsers; [HandBrake](https://handbrake.fr) converts it for free. Hudl downloads are normally MP4. The app opens files, not YouTube or Hudl links.
- Tags and practice reps live in this browser on this computer. **Clearing the browser's site data deletes them.**
- **Automatic backup** in the top right menu fixes that in Chrome and Edge. Pick a folder once, such as your match folder, and the app saves a copy of your tags, rosters, plays, reels, line-ups, notes and settings in it, in a folder called `Side Out backups`: a few seconds after you change something, and when you leave the page. It keeps one file a day and the last 14 files, and starts a new file when a match or many tags were deleted that day, so the fuller one stays. Film is not copied. The browser may ask you to allow the folder again when you open the app; until you do, the matches page says the backup is waiting.
- To get your tags back after clearing the browser, or on another computer, click **Bring back a backup** on the matches page and pick the same folder. You choose match by match, and nothing in the app is replaced without asking. Film in your match folder is found again by its name and size.
- Other browsers cannot save to a folder by themselves. There, use **Back up everything** now and then, and **Open a backup or a shared match** to bring it back.
- To share one match with another coach, use **Export this match**. They choose **Open a backup or a shared match**. The video is not inside the file, so send that separately.

## For developers

Plain HTML, CSS and JavaScript with no build step. Scripts load in order from `index.html` so the page works from `file://`.

```bash
node --test volleyball/test/*.test.mjs
```

`test/e2e.cjs` drives the app in Chromium with Playwright. `test/fixture.cjs` writes the invented sample match out as `.dvw` and `.xml` so the importer can be tested without real match files. `tools/make-sample.cjs` rebuilds the sample matches and film.

`test/voice.cjs` stands in for the computer's voices, so what the radio call says can be checked without sound. `test/tiny-voice.cjs` is a tiny model that hums in place of the app's own voice; the download, the check and everything around it are real.

`test/film.cjs` checks tagging every touch, quick tagging, court lines, comparing swings, the matchup page and the playbook. It also checks drawings on the floor and flying into 3D. It also checks the block shadow from both cameras, and reads the sample film's scoreboard and compares every point with the sample's own rallies. Run one part with its name: `chart`, `quick`, `lines`, `floor`, `shade`, `scan`, `fly`, `compare`, `matchup`, `playbook` or `playbook3d`.

`test/pages.cjs` checks the match list, team logos, sorting many teams into conferences, finding and saving rallies, the newer reports, player reels and recruiting videos, two cameras, approach timing and the serve receive planner. It also checks the stats file check, the match folder, the automatic backup, the best option page, the game controller, the wristband cards, the middle’s route, serve speed, substitutions, block timing and player goals, importing several files at once, the files each match has and is missing, how fast beats the block, the setting spot, what comes next, server and passer habits, block touches, timeouts and challenges. Its parts are `matches`, `teams`, `rallies`, `slow`, `reports`, `reels`, `recruit`, `angles`, `approach`, `receive`, `receive3d`, `statcheck`, `several`, `beat`, `spot`, `next`, `folder`, `backup`, `best`, `pad`, `pad3d`, `cards`, `routes`, `blocks`, `goals`, `older`, `habits`, `deflect` and `stops`. The parts `league` and `helper` check the pages about every match and the download helper, and `tabs` the menu: its groups and names, old addresses, and that a page is gray exactly when it has nothing on it.

`test/library.cjs` makes up a library of many matches between teams with known strengths and habits, so the league pages can be checked against the truth. Teams and players are invented.

`test/look.cjs` checks how the pages look and answer: the slim bar, the Filter button, route maps as bands, colors, and the dots on **Averages**. Its parts are `slim`, `filter`, `bands`, `color` and `dots`. `js/core/bands.js` holds the bands.

`test/practice.cjs` drives the practice replay with a made-up camera: a drawn gym with a flying ball and a clock in the picture, so the delay on screen can be measured.

`test/aim.cjs` drives the set tracker with the sample clips, whose sets are known: court lines, reading, two cameras, the count, corrections, setters taking turns, targets for a hitter, challenges, the clock, the next drill, the release, the start against the end, the records, the live count, a film the phone turned, backups and phone size. Its parts are `read`, `end`, `two`, `ways`, `keep`, `drill`, `live`, `clock` and `pages`. `js/core/aim.js` holds the scoring, `js/core/aimlog.js` what many sets add up to, `js/sees.js` finds the ball and `js/aimlive.js` counts live.

`rally3d.html` is the 3D viewer, built into one file from `tools/3d`. See `tools/3d/README.md`. `js/replay.js` opens it and sends it the match. `test/rally3d.cjs` checks it in Chromium. Its parts are `sample`, `coach`, `defense`, `swap`, `beside`, `reel`, `files` and `photo`.

`tools/make-starter.cjs` makes a copy of the app that opens on a real match, from its `.dvw` file. With `--teams` it also packs a list of teams with their logos, and with `--logos` the logos of any schools on the conference list. The copy goes outside this folder, because it holds real names and stats that should not be committed. `test/starter.cjs` checks it with an invented match.

The movement in the 3D view was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217. The body model is from MakeHuman (CC0). The 3D engine is three.js (MIT). Videos are written with mp4-muxer (MIT).

The radio voice is Kokoro-82M by hexgrad (Apache 2.0), run by ONNX Runtime Web (MIT). How words sound comes from misaki (Apache 2.0) and CMUdict. `js/voice/README.md` has the details, and `tools/voice/make-voice.py` builds those files.

Fonts are Fira Sans Extra Condensed and Inter, both under the SIL Open Font License in `fonts/`.
