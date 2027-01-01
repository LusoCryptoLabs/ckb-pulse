# CKB Pulse

Live GitHub activity of the CKB ecosystem, drawn in 3D.

Each project is a block that lights up when people work on it. Live, last 24 hours or last 7 days. English, 中文, Português. The counters at the top open the same picture as lists of projects and people, for keyboards and screen readers.

https://pulse.lusocryptolabs.com

## Run

```sh
npm install
GITHUB_TOKEN=<read-only token> node server.mjs
```

Node 20 or later. Resvg draws the share pictures, web-push sends browser notices (its keys are made on first start in `DATA_DIR/vapid.json`), and ckb-sorus with CCC gives the year and lessons badges and is loaded only when that is set up. `PORT` defaults to 8080, `DATA_DIR` to `./data`. `PUBLIC_URL` is the address the digest, the feed and Telegram name (without it, the one each request came to).

## Pages

`/` the landing page, for a first visit that comes without a link (a browser that has seen the welcome card goes straight on, and so does any link to a project, a person, a period or a tab, which open the live view), `/live` the live page, `/digest` (and `/digest/2026-W46` for a week as it was kept), `/forum` (the Nervos Talk week), `/impact` (who builds on which library), `/compare` (two projects side by side), `/wrapped` (a person's year on CKB, for a login someone types; noindex and never in the sitemap), `/learned` (the CKB lessons), `/present` (one screen for a call), `/use`, `/method` (what is counted and what is not), `/support` (what Pulse costs to run, and three addresses to help cover it; a click on Copy is counted by name only), `/feed.xml`, `/badge/*.svg`, `/mcp`, `/llms.txt` and `/privacy` (what is kept, and how to leave). Share pictures are at `/og/*.png`. English, 中文, Português: `?lang=` in the link, else the browser's.

The landing shows the live view in a frame (`/live?embed=1`, the scene alone, nothing kept in the browser) once the page is loaded and the picture is in view, on a wide screen with motion allowed and no data saver; until then, and for everyone else, it shows a still of it in the look the page is in (`public/landing-dark.jpg` and `public/landing-light.jpg`, 1280 by 720, taken from the lab's own state with the scene in `?embed=1`). Under the picture, one line with the time and kind of the last update, from `GET /api/last?lang=` once a minute.

## Test

```sh
npm test
```

The rules (what counts as CKB work, manifests, the burst cap, agents and schedules), the words in every language, the share cards, the badges, the digest page and the feed, the visit counts, the long history, and no long dashes. CI runs them on every push. `PULSE_OFFLINE=1` starts the server with nothing polled, which the HTTP tests use.

`GET /health` answers 200 while the server lives; `collector.ok` turns false when no organisation feed has answered for 10 minutes. It also carries today's visits.

## Visits

Page views and visitors per day for the page, the digest, the feed and the badges, at `GET /api/visits` (30 days) and in `DATA_DIR/visits.json` (90 days). The counts use no cookie and do not know who is signed in: a visitor is a hash of the day's salt, the address and the browser, and the salt and the hashes are dropped when the day ends, so only the counts remain. Uptime checks, crawlers, link previews, scripts and headless browsers count apart, as `bots`, by their user agent: on 2026-10-26 they made 1997 of the page's views, while its script was fetched 26 times.

Also counted per day, as plain numbers with no one in them: the share channel used (`POST /api/count`, a fixed list in `visits.mjs`) and the kind of card drawn, in `counts`, with the robots that fetch a card for a link preview in `botCounts`. `OPT_OUT` in `config.mjs` lists the logins of people who asked to leave: their work is dropped when it comes in and removed from what is stored.

## What it follows

- The organisations and accounts in `config.mjs`, polled every minute with ETags. An account's repositories are read one by one, since its own feed only lists what that account did.
- GitHub delays its events API by 30 seconds to several hours, so neither can this page be faster.
- It can also stop sending pushes: from about 11:00 UTC on 2026-10-30 no organisation feed carried one for two days, while pull requests and commits went on. So the main branch of every repository with work in the last 14 days is also read as commits, every 15 minutes. A commit that no push brought in 45 minutes later counts as a push by its author (a repository's new commits wait for each other and count together), and a push that arrives after that for the same commit is dropped.
- Builders: public repositories that depend on CKB libraries (CCC, Lumos, Spore, RGB++, JoyID, the JS, Go and Java SDKs, ckb-std, ckb-types, ckb-testtool and others, listed in `config.mjs`), call a Fiber node (its RPC fields, in any source file) or carry CKB topics, found by search every 6 hours.
- Projects the CKB Community Fund DAO pays for, listed in `config.mjs` with their proposal, whatever discovery finds: several carry no CKB topic and no dependency code search can see.
- Only public repositories. A repository that turns private leaves the page with its first private event, or at the latest within 6 hours, its stored work included. Owners with no human activity in 30 days are hidden.
- Automatic work shows as grey sparks and stays out of the counts and medals: bots; what AI agents push, branch and propose on their own branches (`claude/`, `codex/`, `copilot/`, `cursor/`, `devin/`, and Claude Code's cloud `ccr-` branches), while merging their work still counts; and a commit title one account pushes to one project on 15 or more days of the last 30.
- People at work in followed repositories are checked for CKB projects of their own once a week, and anyone can suggest an organisation or a person on the page. Either joins when GitHub shows public CKB work (topics, names, a CKB dependency or calls to a Fiber node) from the last 30 days. `BLOCKED` in `config.mjs` keeps an owner off.
- Once a day each followed repository's own event list fills the week, since an organisation's feed keeps only its last 300 events.

## History

The events API reaches back 90 days. Months and years come from GitHub's contributor statistics: commits per week and author for every known CKB repository, quiet ones included, refreshed weekly into `DATA_DIR/history.json`. From them: active developers per month (a commit in the month), new developers (their first commit among these repositories) and commits, two years back; and commits per month for each project. Authors that are not people (bots, `actions-user`, AI agents committing as `claude` or `cursoragent`, listed in `config.mjs`) are left out, as they are from the live counts.

Every repository read once stays counted after it goes quiet or leaves the page. A repository asked for by an old name (renamed or moved) is counted once, under its new name: GitHub answers both with the same numbers. Projects that stopped before this page began are still missing, so older months read low and the growth looks larger than it was.

## On chain

Once a day: every script the CKB explorer knows with a source repository (its repository is then followed too), and the mainnet contracts projects record in their committed ckb-cli migrations, measured on a public CKB node (`CKB_RPC`, default mainnet.ckb.dev): CKB in live cells that use each one and its last use. Shown in each project's card, with a tag in the scene.

## Fiber

**Paused since 2026-11-18**: `/fiber` goes to the live page and the menu does not list it. `/fiber?preview=1` still opens it, unindexed, and its collector and `/api/fiber` keep running for that. `FIBER_PAUSED` in `public/menu.js` brings it back.

`/fiber` maps the Fiber payment network on mainnet and testnet. Nodes, public channels and their updates come from a Fiber node of your own that only listens (no channels, no funds, auto-accept off): set `FIBER_MAINNET_RPC` and `FIBER_TESTNET_RPC` to its RPC. Openings and closings come from the chain block by block, as cells under Fiber's FundingLock appear and are spent, so private channels count there too (`CKB_RPC`, `CKB_TESTNET_RPC`). Payments travel encrypted between nodes and are not visible.

Gossip fills in slowly. Measured on testnet on 2026-10-10: a new listening node had 317 channels after 2 minutes and 537 more when their nodes announced them again 20 minutes later (that wave carried updates 41 minutes old). Outside the wave, channel updates reached it 14 to 62 s after their own timestamp (6 in 90 minutes). Openings and closings come from the chain, which is the fast path.

The page draws the network the way the LSP live view draws one LSP: each announced node a cell (a hub, 8 or more neighbours, with a nucleus of squares), each pair of nodes with channels a root, thicker with more CKB. Only real changes move it: a new channel grows a root, one that leaves the map withers, a sign of life lights a root and rings its ends, a new node swells in. "Simple" keeps the plain map; the page switches to it by itself when it cannot keep 20 drawings a second (measured on testnet with Chrome's CPU throttling: 30 a second up to 6x slower, Simple at 20x).

## New projects and following

A followed public repository created in the last 14 days is a new project: it is listed under New and announced once to the open pages. Forks are not. Outside the followed organisations, a new repository needs chain words in its name, description or topics. "ckb" alone does not make a repository CKB work (it is also Central Kurdish and a Codebase Knowledge Base format), and neither does the fiber-network topic, which optical fibre projects use too.

Visitors follow projects and people on their device, without an account. With browser notices allowed, the server sends one when something followed moves (at most once per project in ten minutes) and, on request, when a new project appears. On iPhone that needs the page on the Home Screen.

## Digest, feed and badges

`/digest?p=day|week|month` is the period's highlights as a plain page, in the three languages (`lang=`), to read, forward or print, with its own link preview. Every Monday at 08:00 UTC the week's highlights are kept in `DATA_DIR/digests.json` (a year of them; the first one as soon as the page has a week of work), and `/feed.xml` is an Atom feed of those weeks and of the new projects, for feed readers. With `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` and `PUBLIC_URL` set, the weekly digest is also posted to that chat, picture first, in `DIGEST_LANG` (en).

Badges are the last 7 days as a small SVG for a README or a site, grey when quiet or not followed, kept 10 minutes:

```md
[![CKB Pulse](https://pulse.lusocryptolabs.com/badge/repo.svg?name=owner/repo)](https://pulse.lusocryptolabs.com/?repo=owner/repo)
[![CKB Pulse](https://pulse.lusocryptolabs.com/badge/person.svg?login=someone)](https://pulse.lusocryptolabs.com/?person=someone)
[![CKB Pulse](https://pulse.lusocryptolabs.com/badge/ckb.svg)](https://pulse.lusocryptolabs.com/)
```

Each project's and person's card on the page shows its badge with the markdown to copy.

## The scene

The independent builders, the largest cluster, sit by language: each language with four or more repositories gets its own small grid with a label, the rest share one. On a first visit the camera flies to the project and the person of the week before settling; any touch ends the flight.

On a phone the projects are bars by default: one row per project with work by people, as long as that work (square root) and in the colours of its kinds, with the faces of who did it at the end. Rows slide to their new place as work arrives, and hold still while a finger is on the list. A switch above them turns to the scene and back, and the choice is kept on the device. The scene is not drawn while the bars are up.

In the scene, a phone frames it into whatever the panels leave free, and the panel is a sheet at the bottom: drag its bar to a peek, to half the screen or to the top; past half, the ticker steps aside. The timeline and the sheet keep clear of the home indicator.

24 hours and 7 days show the whole period at once, and the play button replays it. With a filter on, the counts are what it keeps ("filtered, of 247 updates"). A tidier layout is on trial at `?ui=next` (and `?ui=old` turns it off; the choice is kept in the browser): bars on every screen, filters behind a button, the strip above the timeline only while it says something the panel does not, and the README badge folded under "For developers".

The scene draws flat out while something moves (a comet, the camera, a block settling, the pointer) and at a slow beat while nothing does. On a device that draws in software it also skips the bloom and the antialiasing, holds still between events and draws at most 20 frames a second; the same happens when frames stay slow. `?quality=low` or `?quality=high` decides by hand.

For a community call or a projector, `/present` (also in the menu as "Screen for calls"; the old `/?screen=1` goes there) is one screen that says what is going on in the CKB ecosystem right now: the three numbers of the day, the busiest projects and people, the live scene, and the latest updates as they arrive, with the week and the CCC users as two small lines. It is laid out to hold the height of the window and its type follows the window, so it reads from the back of a room on a projector; on a phone it is one column that scrolls. Nothing to press and nothing that turns by itself. The numbers are the page's own, from `/api/state` and `/api/impact`, refreshed once a minute, and the updates come from `/api/stream`. F is full screen. English, Português and 中文 with `?lang=`.

Every page wears the LusoCryptoLabs look: Ink and Paper, Grafite for what is quiet, the red only as the signal, Archivo and Space Mono, every corner straight (only the dots and the faces are round), the name CKB Pulse with a smaller "by" and the studio wordmark under it. The five kinds of work are Paper, red, sand, steel and Grafite, validated for separation and contrast on both grounds. There is a dark and a light version: the device's own setting decides and is followed live; the menu has Auto, Dark and Light, kept in this browser, and `?theme=dark`, `?theme=light` or `?theme=auto` sets it from a link. The live page follows the same choice, and its 3D scene is drawn on paper in the light version (the blocks keep their own colours, comets and rings cover instead of glowing) and changes with the look while it is open.

## Look

Every page shares `public/theme.css`, which holds the colours as tokens for both versions. Archivo for words and Space Mono for numbers and small labels. The fonts are served from `public/vendor/fonts` (latin subsets, SIL Open Font License, the licence texts beside them), so a visit asks no font host for anything; Chinese uses the system's faces. Reading pages (`/digest`, `/forum`, `/impact`, `/compare`, `/learned`, `/use`, `/method`) open with a small label, a large title with its key words lit, and one line under it.

## Menu

Every page (the live page and the reading pages) has the same menu, from `public/menu.js` and `public/menu.css`: see (live, the week's digest), keep up (notices, the feed), for builders (add a project, the badge, AI agents and the API), and what this is. When there are two views they also sit side by side next to the name on wide screens (only the live page now). Links that open the live page at a part of it: `/?tab=new`, `/?tab=notices`, `/?tab=suggest`, `/?about=1`.

## Share

A link to a period's highlights (`?h=day|week|month`), a project (`?repo=owner/name`) or a person (`?person=login`) opens the page on it, and its preview is a 1200 x 630 picture drawn by the server. So do `/fiber?net=mainnet|testnet` (the real graph) and `/use`, and a project created in the last 14 days carries a "new on CKB" ribbon. Tiles that show a number (the landing, `/digest`, `/impact`, `/forum`) count up to it when they come into view, in about a second; with reduced motion they show it at once. Each picture's address carries a stamp of what it draws (`v=`) and each shared link the day (`d=`), since X and Telegram keep a preview per address. The cards use the pages' fonts, from `fonts/`. Medals ignore bursts: per person, project and hour at most 10 updates count, and opening a branch never does.

## API

- `GET /api/state`: repositories, highlights, 7 days of history; built at most once a minute, with an ETag (send `If-None-Match` for a 304 when nothing changed)
- `GET /learned` and `GET /learned.json`: the CKB lessons a person has released, in the open and under CC BY 4.0 (the file is handed in by the private lessons repository; with no released lesson these routes do not exist). The rest of the lessons stay behind a key. `/learned` takes `q`, `area`, `concept`, `level`, `evidence` (`L0` to `L3`, `OWN` or `best`; `OWN` is a lesson the publisher's own account confirmed as owner of the source, which reads "checked by the owner" and is not in `best`, see `OWN_ACCOUNTS` in `config.mjs`), `sort` (`proof` or `new`) and `repo`; a search forgives one wrong letter and leaves out words like "how" and "the".
- Every `GET /api/...` answer carries `access-control-allow-origin: *`: it is public data, readable from any website. The lessons search (`/lessons/api` and the `search_lessons` MCP tool) says how many lessons match (`count`) and where the next page starts (`nextOffset`, pass it as `offset`).
- `POST /api/check` with `{chunks: [{path, start, code}], limit}`: the released lessons that apply to that code, as hints to read; nothing is run and the code is not stored. At most 30 a minute for one address (429 after that)
- `GET /api/person?login=`: dated facts about one person, for their card
- `GET /learned.xml`: an Atom feed with an entry for every lesson that changed, and one for every confirmation and every reproduction by a public test (id `.../learned/<id>#confirmed-<date>` or `#reproduced-<date>`), so a subscriber is told when a lesson earns its proof. `/learned` opens with four tiles (lessons, projects, new this week, lessons with a test), then what was new, confirmed or reproduced in the last 7 days.
- `GET /robots.txt` and `GET /sitemap.xml`: the pages and every released lesson, and nothing under `/lessons` or `/api/`. A wrong address answers a browser with a page that has a way on (404), and a program with `not found`.
- `GET /api/last?lang=`: the last update as one line in the language, and its time, `{at, line}`
- `GET /api/repo?name=owner/repo`: one repository, 30 days; the name in any case, the answer with the spelling kept
- `GET /api/stream`: new events, Server-Sent Events
- `GET /og/highlights.png?p=`, `/og/repo.png?name=`, `/og/person.png?login=`, each with `lang=en|pt|zh`: share pictures
- `GET /api/push/key`, `POST /api/push` with `{sub, repos, people, news, lang}`, `POST /api/push/off` with `{endpoint}`: browser notices
- `GET /api/fiber?net=mainnet|testnet`: the Fiber map, channels open on chain, a week of openings and closings (paused: 503)
- `GET /api/fiber/stream`: Fiber changes as they happen, Server-Sent Events (paused: 503)
- `GET /version.json`: the build the server runs, for the new-version notice
- `POST /api/propose` with `{"login"}`, then `GET /api/propose?id=`: a suggestion and how its check went
- `GET /digest?p=day|week|month&lang=`: the highlights as a page; `GET /feed.xml?lang=`: the Atom feed
- `GET /forum?c=tech|funding|other|all&lang=`: the topics of Nervos Talk with a post in the last seven days, with replies, people, who opened them and the projects they name; `GET /forum.xml`: its Atom feed; `GET /api/forum?c=`: the same as JSON (503 `{"status":"reading"}` until the first reading). Read once an hour from the forum's public list of posts; titles, names, counts and links only (`forum.mjs`)
- `GET /project/<owner>/<repo>?lang=`: a page for each followed project, for search engines and links: the last 30 days, month by month, the latest titles, its lessons and its forum topics. People are counted, not named. Another spelling of the name answers 301 to GitHub's; a project with no work by people in 30 days and no commits in 12 months says noindex and stays out of the sitemap (`project.mjs`). `GET /projects?lang=`: all of them, the busiest first
- Every page that may be indexed gets its canonical address and the same page in the other languages (`hreflang`, English with no `lang`, pt and zh with it), added as the page goes out (`seo.mjs`); the landing page also says what the site is and who makes it (schema.org `WebSite` and `Organization`)
- `GET /wrapped/<login>?lang=`: one person's year on CKB from the weekly commit history (commits, active weeks, months, projects, libraries of those projects, place by commits with AI accounts left out of others' places, marks of the year, lessons from fixes in those projects), then the ecosystem's year; `/wrapped` has the form and the ecosystem's year. Shown for the current year, and for the last one until 15 January. Only for a login someone asks for, noindex; the card is `/og/wrapped.png?login=`
- `GET /account?lang=`: the account of a person: the wallet they linked and its free CKB on the testnet, their badges, and how to leave. A session lasts 30 days at most and ends after 7 days unused; the browser holds random bytes and `DATA_DIR/sessions.json` only their hash. Linking a wallet and deleting the data ask for a GitHub login of the last ten minutes. Everything else on Pulse works without an account. The year badge can be asked for from 8 to 31 January. A person proves a GitHub login (no permission is asked for) and links a CKB wallet by signing a message that never goes to the chain ([Ward](https://github.com/LusoCryptoLabs/ckb-ward), so any lock works). The way in is always GitHub. A linked wallet can then ask for the numbers of the year as a [Sorus](https://github.com/LusoCryptoLabs/sorus) badge on the testnet, which stays with it. One for each account and year. The badge is 32 bytes (`year-badge.mjs`) and the card is drawn from them alone; the login is there as 8 bytes of its hash, which hides nothing, since logins are public. Off, with a 404, unless `PULSE_GITHUB_ID`, `PULSE_GITHUB_SECRET`, `PULSE_BADGES_ORGANIZER`, `PULSE_BADGES_KEY` and `PULSE_BADGES` are set: `rehearse` signs and has a node run the scripts, `send` sends. The key here may only issue; the organizer's key stays away from the server and is used once a year, with `scripts/badges-setup.mjs`. Links and claims are in `DATA_DIR/badges.json`. `npm run build` makes the wallet button (`web/`). `test-node/badges.mjs` tries it all on a local node, and `test-node/wallet-proof.mjs` a real signature against the locks of the testnet, reading only. The lessons badges are for who wrote the commits the public lessons cite, at 1, 5 and 25 lessons: the author of each commit is asked of GitHub once and kept in `DATA_DIR/lesson-authors.json`.
- `GET /compare?a=owner/repo&b=owner/repo&lang=`: two followed projects side by side over 30 days (updates by people and automatic, days with work, the share of the busiest day and of the top person, developers and commits of the last whole month, forum topics); `GET /api/compare?a=&b=`: the same as JSON (400 for a bad name, 404 when one is not followed). A bigger number is more work, not a better project
- `GET /impact?lib=ccc|lumos|spore|ckb-std&lang=`: which of the projects Pulse follows depend on a CKB library, for the people who maintain it; `GET /api/impact?lib=`: the same as JSON (503 `{"status":"counting"}` until the first count). Read from the package.json (Cargo.toml for Rust) at the root of each public project, about twice a day, so a dependency kept in a sub-folder is missed and the real numbers are higher
- `GET /badge/repo.svg?name=`, `/badge/person.svg?login=`, `/badge/ckb.svg`, each with `lang=`: badges
- `GET /api/visits`: views and visitors per day, 30 days
- `POST /mcp`: the same data for AI agents, see below
- `GET /use?lang=`: everything Pulse does, as a page for people, linked from the menu and the other pages' footers; `GET /llms.txt`: the same for AI agents

## MCP

Pulse is also a [Model Context Protocol](https://modelcontextprotocol.io) server at `/mcp` (Streamable HTTP, no session, nothing to install):

```sh
claude mcp add --transport http ckb-pulse https://pulse.lusocryptolabs.com/mcp
```

A browser that opens `/mcp` is sent to `/use#ai`, which shows how to connect.

It is listed in the [MCP Registry](https://registry.modelcontextprotocol.io) as `io.github.LusoCryptoLabs/ckb-pulse` (`server.json`, published with `mcp-publisher publish`).

Its tools only read what Pulse already stores (no GitHub call), people only, over the last 30 days:

- `overview`: updates, people and projects in a day, week or month, the most active, and the projects new to Pulse
- `find_projects`: the followed projects by words and by area (`ckb`, `fiber`, `dob/spore`, `rgb++`, `ccc`, `nervos`)
- `project`: one project, its activity, months, people and latest updates
- `person`: one person's projects, the areas and languages of those projects, and the kinds of updates they make
- `who_works_on`: the people most active in an area or in the projects that match some words
- `recent_updates`: the latest updates, everywhere, in one project or by one person
- `forum_week`: the Nervos Talk topics with a post in the last seven days, with replies, people and the followed projects they link
- `compare_projects`: two followed projects side by side over 30 days
- `new_builders`: people whose first commit in a followed project is from the last days, in alphabetical order (a list of arrivals, not a ranking)
- `trends`: developers, new developers and commits per month

The released CKB lessons are on the same server, with five tools: `search_lessons`, `get_lesson`, `lessons_from_project`, `check_code` and `list_areas`.

## Another ecosystem

Almost everything that says "CKB" lives in `config.mjs` (the organisations, the searches, the vetting words, the tags) and in the group names in `public/words.js`. The on-chain and Fiber parts are CKB's own; without their variables they stay quiet. Point the configuration at another ecosystem's organisations and libraries and the same page follows it.

## License

MIT. Three.js (MIT) and d3 (ISC) are vendored in `public/vendor` under their own licences.
