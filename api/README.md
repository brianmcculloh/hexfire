# Hexfire leaderboards

Daily, weekly, and campaign scores live in SQLite on the same host as the game. No separate database account is required.

1. Deploy this `api/` folder next to `index.html`.
2. PHP with PDO SQLite must be enabled.
3. Make `api/data/` writable by the web server: `chmod 775 api/data`.
4. `CONFIG.LEADERBOARD_API_URL` stays `api/leaderboard.php`. The Steam build and any page that is not opened from spewnicorn.com call `https://spewnicorn.com/hexfire/api/leaderboard.php` automatically. CORS is already open.
5. The database file is created at `api/data/hexfire-leaderboard.sqlite` on the first request. `api/data/.htaccess` blocks public download.

Boards:

- **Today / yesterday** — one shared daily seed. Each player keeps their best score. A run started yesterday can still be posted today.
- **Week** — one shared weekly seed (UTC ISO week). Same best-score rule, with a one-week grace period if the run crosses the week boundary.
- **Campaign** — best campaign score per player. Daily and weekly runs do not mix into this board.
- **Rivals** — friend codes assigned by the server. Codes stay local on each machine until that player posts or opens the board.

Challenge runs use a fresh unlock set, end at the campaign finale, and do not grant campaign meta unlocks. Debug runs are rejected.

The debug "Reset Scores" button wipes score tables. Its key is `LEADERBOARD_RESET_KEY` in `api/leaderboard.php` and `CONFIG.LEADERBOARD_RESET_KEY`. Do not ship that button in a public build; anyone who can read the client can call the reset.

Player Insights (run telemetry and feedback) use the same host:

- `api/beta.php` writes `api/data/hexfire-beta.sqlite`
- Finished runs upload when `CONFIG.BETA_TELEMETRY` is true
- Reports from the in-game feedback form are stored in the same database (with a save snapshot under about 600 KB) and still go out by email
- Options → Support → Insights reads both from any machine. Local pages use the live API unless the URL has `?betaApi=local`

Endpoints: `POST action=run` and `POST action=feedback` are public. Reading (`GET action=list`, `run`, `feedbackList`, `feedbackSnapshot`) and changing (`POST delete`, `deleteDebug`, `feedbackUpdate`, `feedbackDelete`) need the view key in an `X-Beta-Key` header. That key ships in the client, so it only keeps out casual visitors.

`python3 -m http.server` cannot run PHP. Use the live host, or `php -S localhost:8080` from the repo root.
