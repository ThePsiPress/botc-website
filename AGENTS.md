# Agent Handoff Notes

## Project

This repo is a Blood on the Clocktower stats website for Psi Press: a static site deployed on Vercel at `https://www.thepsipress.com/` and backed by a Supabase database. Everything is publicly viewable; members sign in on the site to add, edit and delete games, player profiles, tier grades, events and photos. Member accounts are created ahead of time by the club (no public sign-up). In code and SQL a member is called an "editor" (`private.editors`, `public.is_editor()`, `state.editor`).

`Blood on the Clocktower - Games Sheet.csv` is the archive of the first 30 games, regenerated in 2026-11 from the `Games` tab of the club's "Master Sheet with Elo" workbook (38 player columns ending in `Gack`), with the `Format` column (In-Person / Online) merged in from that workbook's `Record` tab. The CSV therefore uses the Record layout: `date, Outcome, Final Day, Storyteller, Player Count, Format, Script, Win, Loss, <players...>`. `games-sheet.mjs` and `app.js` also still accept a straight export of the Games tab (no `Format` column). Once Supabase is live it is the source of truth for games; the CSV seeds it and backs the read-only fallback.

Player columns must stay in the spreadsheet's column order: the rating model uses that order ("slot") to break ties, to decide which of two same-day debuts is newer, and to name duos (`Will + Ziad`, lower slot first). In Supabase this order is `players.slot`; new players get the next slot.

`README.md` is intentionally just the link to the live site. Developer notes live in this file.

## Run Locally

```sh
node server.mjs
```

Then open `http://127.0.0.1:5173/`. `server.mjs` only serves the static files. The page talks to whatever Supabase project `supabase-config.js` names, so a local copy edits the live data. With `supabase-config.js` empty, the site runs read-only from `games-sheet.json` and `site-data.json`.

## Supabase

Files: `supabase/setup.sql` (schema, permissions, storage bucket; safe to re-run), `supabase/seed.sql` (generated: the 30 Games Sheet games with their awards and all players with profiles and grades; inserts skip existing rows, so re-running never overwrites site edits), `supabase.js` (browser data layer over Supabase's REST, Auth and Storage endpoints, no client library), `supabase-config.js` (project URL and publishable key; both public by design).

Setup for a new project:

1. Create a Supabase project. SQL Editor: run `supabase/setup.sql`, then `supabase/seed.sql`.
2. Authentication -> Users -> Add user -> Create new user for each member: email `<username>@members.thepsipress.com`, a password, Auto Confirm User. Then in SQL: `select private.add_editor('<username>@members.thepsipress.com');` (`private.remove_editor` undoes it). Members sign in on the site with just the username (see Members). To make every existing account a member at once: `insert into private.editors (user_id) select id from auth.users on conflict do nothing;` (only safe while sign-ups are off). There is no in-site password change or reset; passwords are managed in the Supabase dashboard.
3. Authentication -> Sign In / Providers: turn off "Allow new users to sign up". (Accounts not in `private.editors` cannot edit anyway.)
4. Project Settings -> API: put the Project URL and the publishable key (or legacy anon key) in `supabase-config.js`. Never a secret / service_role key; `supabase.js` refuses one.

Tables (all public read; insert/update/delete only when `public.is_editor()` is true, enforced by row-level security):

- `games`: one row per game, same fields as the app's game objects in snake_case, plus `mango_nectar` / `mushroom_elixir` name arrays. `seq` keeps insertion order for same-date ties. Sheet rows have ids `games-sheet-N` and `source = 'games-sheet'`; site-entered rows get `game-<uuid>`.
- `players`: keyed by `name` (the name used in games, never renamed; unique ignoring case and spaces). Profile fields: `display_name`, `core`, `title`, `major`, `status`, `quote`, `photo_path`; tier grades `overall_skill`, `good_skill`, `evil_skill`, `game_impact` (S/A/B/C/D/F with optional + or -), `social_trust` (`+`, `-` or blank), `strengths`, `weaknesses` (one item per line).
- `events`: upcoming games (`title`, `starts_at`, `location`, `format`, `script`, `storyteller`, `notes`).
- `photos`: gallery rows pointing at files in the public `media` storage bucket (`gallery/...`; profile pictures live under `players/...`). The site re-encodes every upload as JPEG (max 2000 px for gallery, 640 px for profiles), which also strips EXIF/GPS.

Profile pictures also ship with the site: `photos/players/<name key>.jpg` (name key = lowercase, no spaces; listed in `BUNDLED_PHOTOS` in `app.js`). An uploaded `photo_path` wins; otherwise the bundled picture; otherwise the procedural sigil. The bundled set (2026-12, from the club's pfp zip) covers the 21 main-roster players, center-cropped to at most 400 px with metadata stripped.

Data changes to the live database that the seed cannot make (it never overwrites rows) go in `supabase/updates/` as one-time SQL for the club to run in the SQL Editor. `2026-12-main-roster-and-overall-grades.sql`: Gack and Morgan join the main roster; Overall grades take the +/- from the doc. `2026-12-gack-morgan-quotes.sql`: Gack's quote ("i would take a bullet for rohan", requested) and a placeholder for Morgan ("I’ll tell you my character after the next execution.") until Morgan supplies one.

Editors are Supabase Auth users listed in `private.editors` (the `private` schema is not exposed to the API). The session is kept in `localStorage` (`botc.supabase.session`) and refreshed automatically.

Loading order in `app.js`: Supabase (if configured and it has games) -> static `games-sheet.json` (then the CSV) plus `site-data.json`. The static fallback is read-only: the `ST` button and all editor controls are hidden.

Load speed (2026-12): the last Supabase data is kept in `localStorage` (`botc.data.v1`, tied to the project URL) and written after every rebuild, so repeat visits render immediately and then swap in fresh data only if it differs (`dataKey()`). The member check runs after the first render. Only the visible view renders up front; the others render on `requestIdleCallback` or when shown (`VIEW_RENDERERS`, `ensureRendered()`; the entry and event dialogs call `ensureRendered("datalists")`). `index.html` loads Google Fonts without blocking, preconnects to the Supabase origin (hard-coded; update it if the project changes) and modulepreloads the four script modules. The mist animation is a transform on its own layer.

`site-data.json` holds the profiles, grades and awards used for the seed and the fallback. Sources: profiles (major, status, quote) from the "Clocktower Website Stuff" doc; grades and strengths/weaknesses from the Player Rankings sheet's "Updated Profiles" tab, Social Trust from its older "Player Profiles" tab; awards from the doc's numbered lists (award N = game N in CSV order; every awardee was checked against that game's players). Overall grades (2026-12) come from the first value of each doc profile's Tier line ("Total/Good/Evil"), which carries the +/-; Good, Evil and Game impact stay from the sheet. The sheet's storyteller Notes and Direction columns are deliberately not published. After editing the CSV or `site-data.json`, run `node generate-games-sheet-json.mjs` and `node generate-supabase-seed.mjs`. Once Supabase is live, edit on the site instead; `site-data.json` will go stale, which only affects the fallback.

## Deployment (Vercel)

Vercel builds from `main` (production: `https://www.thepsipress.com/`; each PR also gets a preview deployment) using `vercel.json`: `node build-site.mjs` copies the browser files (`index.html`, `styles.css`, `app.js`, `ratings.js`, `supabase.js`, `supabase-config.js`, `games-sheet.json`, `site-data.json`, the CSV) and the `photos/` folder into `_site/`, which Vercel serves. Any new browser module or data file must be added to `FILES` (folders to `DIRS`) in `build-site.mjs`. The build then replaces every `name?v=...` reference (stylesheet, script, modulepreloads, module imports) with a hash of that file's final content, dependencies first, and fails if an expected reference is missing; the `?v=` values in the source are only placeholders for local preview. `vercel.json` therefore lets browsers cache the JS and CSS for a year (`immutable`) and `photos/` for a day. `_site/` is git-ignored. Framework preset: Other; no install step (no `package.json`). Sign-in uses Supabase's password grant, so no Supabase redirect URLs or Site URL need configuring for the domain.

GitHub Pages is legacy. The repo's Pages setting still deploys `main` from the branch root to `https://thepsipress.github.io/botc-website/` until it is turned off (Settings -> Pages). The old `.github/workflows/pages.yml` was removed in 2026-11: it failed on every run (`deploy-pages` could not see the artifact `upload-pages-artifact` had just uploaded in the same job) and duplicated the branch deploy.

## Members (editors)

Sign-in is username + password (2026-12). Supabase Auth only supports email/phone logins, so `supabase.js` maps a username to `<username lowercased>@members.thepsipress.com` (`MEMBER_DOMAIN`, `loginEmail()`); input containing `@` is used as a plain email. Usernames may use letters, digits, `.`, `_`, `-`. The footer shows the username (`usernameOf()`). The password field has a show/hide eye (`togglePassword()`, `data-action="toggle-password"`); it resets to hidden whenever the dialog opens. As of 2026-12 the only account is `Admin` (`admin@members.thepsipress.com`); passwords live only in Supabase and are never committed. The editors list stays so more member accounts can be added later.

The footer's "Member sign-in" link (shown when Supabase is connected) opens the sign-in dialog. The round `ST` button does the same and then opens the game entry dialog. Once signed in, adding a game is offered in three places (`data-action="add-game"`): the corner button turns into an "＋ Add game" pill (`.st-button.is-wide`), the Games page toolbar has an Add game button, and the footer reads "Signed in as … · Add game · Sign out". Once signed in, controls marked `.editor-only` appear (hidden by CSS unless `body.is-editor`): Edit/Delete in game popups, Edit profile in player popups, Add player, Edit grades, Add/Edit event, Upload photos, caption/date/delete in the photo viewer. The footer shows "Signed in as … · Sign out". Clicks on `[data-action]` go through one delegated handler (`runAction`).

## Frontend Structure

- `index.html`: app shell, ten views (Home, Rankings, Tier Lists, Players, Awards, Games, Stats, Upcoming, Gallery, About) and all dialogs (player profile, game detail, duo/info, sign-in, entry, delete, profile editor, grades editor, event editor, photo upload, photo viewer).
- `styles.css`: sinister night-sky visual system (2026-12 "more sinister" pass): near-black with a red undertone, bone text, blood-red accents (`--blood`, `--blood-deep`, `--blood-glow`, `--blood-soft`) on the active nav pill, page-title glow and rule, card hover glows and the wax-seal `ST` button; a fixed vignette with drifting mist (`body::after`); red-tinted stars drawn by `drawSky()`; a blood moon (`#bloodMoon`, `updateMoon()`) fixed in the top-right corner (by request; it used to travel across the sky), whose phase follows the page's place in the nav: waxing to full on the middle nav page (Games), waning after, easing between phases on each switch (Home is a hidden new moon; Privacy/Terms a last sliver).

Default scale (2026-12-21): `html { zoom: 0.9 }` on computers (`min-width: 1024px`, hover, fine pointer); phones and tablets stay at 100%. Pointer and bounding-box coordinates are screen pixels, so chart hover maps them through `width / rect.width` and the tooltip divides by `pageZoom()`. Avoid `vw`/`vh` for anything that must line up with fixed positions. Page titles use Cinzel. The blood drips under the header were replaced by request (2026-12-21) with a straight 2px blood-red bottom border and a soft red glow. Gold = Rohan / the Day, lavender = Natalie / the Night, blue = Good team, red = Evil team, mango orange = Mango Nectar, mushroom purple = Mushroom Elixir. Fonts: Cormorant Garamond (display), Cinzel (labels), Figtree (UI), loaded from Google Fonts with serif/sans fallbacks.
- `ratings.js`: pure ES module, the rating engine (see below). No DOM access, so it can be imported from Node for verification.
- `app.js`: ES module. Loading, hash routing, derivation of the role-based "spreadsheet" stats, all rendering, hand-written SVG charts, procedural SVG player sigils (used when a player has no photo), CSV export, and every editor flow.
- `supabase.js`, `supabase-config.js`: see Supabase.
- `server.mjs`: local static preview server.
- `build-site.mjs`, `vercel.json`: Vercel build (see Deployment).
- `games-sheet.mjs`: dependency-free CSV reader shared by the generators. `generate-games-sheet-json.mjs` writes `games-sheet.json`; `generate-supabase-seed.mjs` writes `supabase/seed.sql`.

The nav has no Home link (removed by request 2026-12-21); the brand at top left links home. Routing is hash based: `#home`, `#rankings`, `#tiers`, `#players`, `#awards`, `#games`, `#stats`, `#events`, `#gallery`, `#about`. `#player/<Name>` and `#game/<id>` deep-link straight into a profile or game popup. Anything with `data-player`, `data-game` or `data-duo` opens the matching dialog.

## Pages

- **Home** is themed around Rohan and Natalie (constant `LEGENDS` at the top of `app.js`). Hero line "Natalie is god." plus a live line built from Rohan's chess title; buttons Rankings / Cast / All games; animated SVG clocktower showing the real time; identity cards (profile picture with a sun or moon badge, `legendPortrait()`); a two-picker comparison panel with an Elo history chart (the names and pictures at the top of the comparison open those players' profiles); a stat strip; the latest game; links to other pages. The club plans to redesign the landing page later.
- **Rankings**: Elo ladder (chess scale / Base Elo) and Aura leaderboard, chess-title ladder chart, sortable full leaderboard.
- **Tier Lists**: "Players" (storyteller grades: S-F rows for Overall / Good / Evil / Game impact, plus a table with Social trust), then the computed Rookie, Upset and Duo lists.
- **Players**: the page heading is "Main roster": core players (`players.core`) as profile cards (photo or sigil, display name, custom title, status, record, award pips). Below, "Rotating players": everyone else as compact chips. Default sort is alphabetical (Name); with the Elo sort, titled players (Anika, "Dictator of Ravenswood Bluff") come first. The main roster is the 19 doc profiles plus Gack and Morgan (added 2026-12). Search covers names, statuses, titles and characters. The profile popup adds the quote, award badges ("5× Mango Nectar Awardee"), major, tier grades and strengths/weaknesses above the existing stats.
- **Awards**: Mango Nectar (MVP) and Mushroom Elixir (most responsible for their team losing) leaderboards, plus a by-game table. Awards are entered per game in the entry dialog (Nectar / Elixir toggles on each player row).
- **Games**: forecast-vs-result timeline, filters, ledger, CSV download, Data QA panel. Game popups show teams, Elo before/after and awards.
- **Stats** (labelled "Stats" in the nav and heading since 2026-12-21): matchup forecast, player/character lookup, wins per script, most-played characters.
- **Upcoming**: future events (past ones collapsed). Always in the nav; "Nothing scheduled." when empty.
- **Gallery**: photo grid with a viewer (arrow keys step through photos). Always in the nav; "No photos yet." when empty.
- **About**: club copy (counts are live), four facts under the label "From the Grimoire" (first game, games, participants, top storyteller), and "How the ratings work", which is `.editor-only` (members see it after signing in; visitors don't).
- **Privacy** (`#privacy`) and **Terms** (`#terms`): linked from the footer ("Privacy · Terms · Contact"), not in the nav. The Pandemonium Institute non-affiliation and trademark note lives in Terms (removed from the footer by request). Keep both pages accurate if data handling changes (hosting, Supabase, Google Fonts, local storage, no analytics or tracking cookies).

Players are shown with their profile picture everywhere (`avatar()`, falling back to the sigil): boards, tables, tier and duo chips, game popups, lookups.

`docs/main-cast-profiles.md` is a plain-language handoff listing what each main-cast member and the storyteller still need to supply for a full profile (generated from `site-data.json`, 2026-12-21).

The 2026-11 placeholder Awards, Events and Gallery pages were removed by request; real versions were added on request 2026-11-26. Do not add placeholder content: empty states are one short line.

Copy style (requested 2026-11): keep UI text terse. No flavor sentences, no decorative eyebrow labels that repeat the heading, no sentences that restate numbers already shown, and no usage instructions beyond what a control needs. Keep short definitions where a metric needs one. The deliberate jokes are "Natalie is god.", the live "Rohan is merely a …" line, Natalie's ∞ divine rating, and Anika's "Dictator of Ravenswood Bluff" title.

## Rating Engine (`ratings.js`)

A faithful port of the workbook's `Elo`, `Elo Calc`, `Elo Players`, `Elo Duos`, `Tier Lists` and `Aura` tabs. Settings live in `RATING_SETTINGS` (start 1000, K 100, Evil advantage 0, team-size scaling on, provisional below 5 games, RD0 150, leaderboard minimum 3 games, chess average 1500, chess stretch 3.96, chess target 2850, min underdog games 3, min duo games 4). Chess titles are `CHESS_TITLES`; tier cutoffs are `TIER_CUTOFFS`. Aura and Elo are treated as equally valid metrics.

- Teams come only from the Win/Loss lists (case-insensitive, spaces ignored, exact name match). Travellers and storytellers who are not in those lists are not rated.
- `P(Good) = 1 / (1 + 10^((EvilAvg + EvilAdvantage - GoodAvg) / 400))` using ratings going into the game.
- Good players get `+K * N/(2*#Good) * (S - P)`, Evil players `-K * N/(2*#Evil) * (S - P)`; if the largest raw change exceeds K, the whole game is scaled by `K / max`. Ratings stay zero-sum (total = 1000 x players).
- RD and 95% range, Chess Elo (`max(100, 1500 + 3.96 * (Elo - 1000))`), titles, Aura (`max(Elo - 1000, 0) * games`), Elo percentile, rookies (5 newest debuts, best Elo first), upsets (team chance < 50%), and duos (same nonzero side, expected % from the game's P) all match the workbook.
- Names in Win/Loss that are not player columns are appended as new slots, like adding a column after the last one.

Verification: every per-game value (team averages, P, changes, cap), every player's Elo/games/splits/peak/last swing/RD/range/upsets/Aura/percentile/chess/title, the leaderboard, Aura board, rookie, upset and duo lists, and the record block were compared against the workbook for all 30 games and matched (sum of ratings 38,000).

## Spreadsheet-Style Stats

Role-based stats (games, travels, wins, losses, Good/Evil splits, frequencies, Demon games, storyteller count) are derived in `app.js` (`computeStats`):

- Character records (Stats lookup and Most-played characters) count a character once per game and team (`onePerGame()`), so five Legion winning together is one Legion win; the same applies to Riot, Village Idiot and any other duplicate. The lookup's player chips and all player records still count each player.
- Normal games count players with non-`n/a` roles, excluding traveller roles, which are counted separately as Good/Evil travels.
- A player's team comes from the Win/Loss lists first (the same reading as the rating engine, so Politician, Goon, Mezepheles and other alignment changes count for the side the player ended on). `alignmentOverrides`, `SEEDED_TRAVELER_ALIGNMENT` and role alignment (`GOOD_ROLES` / `EVIL_ROLES`) only apply to unlisted seats. In the entry dialog, changing a seat's alignment by hand resets its result to match.
- Each seat stores one character, so mid-game changes (Fang Gu jump, Pit-Hag, Snake Charmer, Barber, Imp star-pass) count only for the character entered. Typed variants of a known character (case, hyphens, apostrophes) are read as that character (`roleName()`).
- These match the workbook's Player Stats tab except three loss counts where the sheet itself is inconsistent (Chris, Pavlik and Ren: the sheet's wins plus losses do not equal games played). The site's numbers agree with the Elo engine.

Known source-data issue: a few historical rows have role cells for players not listed in Win/Loss. The Games page Data QA panel lists them.

## Game Entry UX

New players: type a new name in a participant row, or use `New player` / `Add new`. Saving creates a `players` row for every unknown name first (in row order, so slots follow the spreadsheet convention). New roles: free-type or `New role` / `Add role`. Result fields store real `Win`/`Loss` values and auto-populate from the outcome plus alignment until edited by hand. The Final day select stores `1` / `0` / blank. The dialog shows a live Elo preview. Editing reuses the dialog and keeps the game id.

## Verification Already Done

- `node --check` on `app.js`, `ratings.js`, `supabase.js`, `server.mjs`.
- Rating engine compared value-by-value against the workbook (all checks passed); role-based stats against the Player Stats tab (only the three sheet inconsistencies differ).
- `supabase/setup.sql` and `seed.sql` run (twice) on a local Postgres 16 set up with Supabase's roles and auth/storage schemas. Row-level security checked for anonymous, signed-in non-editor and editor users on every table and on storage.
- Browser end-to-end test (headless Chromium, the `build-site.mjs` output, local stand-in for the Supabase REST/Auth/Storage endpoints running the real policies): load from Supabase, wrong password, non-editor refused, add a game with a new player and awards, edit it, profile edit with photo upload and replacement (old file deleted), add a player, grades editor, event add/edit/delete, photo upload (3200 px GPS-tagged JPEG stored as 2000 px with no EXIF), caption edit, photo delete, game delete, expired-token refresh, sign out, visitor view. No console errors.
- Read-only fallback (no Supabase): 30 games, profiles, grades and awards from the snapshots; `ST` and editor controls hidden.
- The real Supabase project was set up by the club (setup + seed applied: 30 games, 38 players; editor account added). The build environment cannot reach Supabase or the deployed site, so live behaviour is checked by the club in the browser.

## Worktree Notes

`.DS_Store` may exist locally and is ignored. `origin = https://github.com/ThePsiPress/botc-website`.

## Ongoing Instruction

Keep this file updated whenever implementation decisions, data flow, persistence, run commands, or major UI behavior changes.
