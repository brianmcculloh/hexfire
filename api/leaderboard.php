<?php
/**
 * Hexfire leaderboards.
 * GET  ?board=daily|weekly|alltime&date=YYYY-MM-DD&week=YYYY-Www&contentVersion=1&playerId=
 * GET  ?lookup=CODE&contentVersion=1
 * GET  ?standings=1&ids=id1,id2&contentVersion=1
 * POST JSON score, {action:hello}, or {action:reset}
 *
 * Daily and weekly runs share one seed per period and keep each player's best score.
 * All-time is the best campaign score per player, per content version.
 */

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Cache-Control: no-store');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

const MAX_ENTRIES = 100;
const MAX_SCORE = 50000000;
const MAX_NAME = 24;
const MAX_STARS = 2000;
const MAX_SEEDED_WAVE = 110;
const MAX_SEEDED_GROUP = 22;
const MAX_CAMPAIGN_WAVE = 400;
const MAX_CAMPAIGN_GROUP = 80;
const CURRENT_CONTENT_VERSION = '1';
const LEADERBOARD_RESET_KEY = 'hexfire-dev-reset-boards';
const FRIEND_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function fail($status, $code, $message) {
    http_response_code($status);
    echo json_encode(['ok' => false, 'code' => $code, 'error' => $message]);
    exit;
}

function utc_today() {
    return gmdate('Y-m-d');
}

function utc_yesterday() {
    return gmdate('Y-m-d', time() - 86400);
}

function utc_week_key($ts = null) {
    $ts = $ts ?? time();
    return gmdate('o-\WW', $ts);
}

function utc_prev_week_key() {
    return utc_week_key(time() - 7 * 86400);
}

function sanitize_name($raw) {
    $name = trim(html_entity_decode((string)$raw, ENT_QUOTES | ENT_HTML5, 'UTF-8'));
    $name = preg_replace('/<[^>]*>/', '', $name);
    $name = preg_replace('/[\x00-\x1f]/', '', $name);
    if (function_exists('mb_substr')) {
        $name = mb_substr($name, 0, MAX_NAME, 'UTF-8');
    } else {
        $name = substr($name, 0, MAX_NAME);
    }
    $name = trim($name);
    return $name !== '' ? $name : 'Player';
}

function sanitize_id($raw) {
    $id = substr(preg_replace('/[^a-zA-Z0-9_\-]/', '', (string)$raw), 0, 80);
    return $id ?: '';
}

function sanitize_version($raw) {
    $version = preg_replace('/[^a-zA-Z0-9._\-]/', '', (string)$raw);
    return $version !== '' ? $version : CURRENT_CONTENT_VERSION;
}

function normalize_code($raw) {
    return substr(strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string)$raw)), 0, 8);
}

function u32($n) {
    return ((int)$n) & 0xFFFFFFFF;
}

function imul32($a, $b) {
    $a = u32($a);
    $b = u32($b);
    if ($a >= 0x80000000) $a -= 0x100000000;
    if ($b >= 0x80000000) $b -= 0x100000000;
    $p = ($a * $b) % 0x100000000;
    if ($p < 0) $p += 0x100000000;
    if ($p >= 0x80000000) $p -= 0x100000000;
    return (int)$p;
}

function shr_u32($n, $bits) {
    return (int)((u32($n) >> $bits) & 0xFFFFFFFF);
}

/** Same cyrb53 mix the game uses in src/utils/rng.js. */
function hash_string($str) {
    $s = (string)$str;
    $len = strlen($s);
    $h1 = u32(0xdeadbeef ^ $len);
    $h2 = u32(0x41c6ce57 ^ $len);
    if ($h1 >= 0x80000000) $h1 -= 0x100000000;
    if ($h2 >= 0x80000000) $h2 -= 0x100000000;
    for ($i = 0; $i < $len; $i++) {
        $ch = ord($s[$i]);
        $h1 = imul32($h1 ^ $ch, 2654435761);
        $h2 = imul32($h2 ^ $ch, 1597334677);
    }
    $h1 = imul32($h1 ^ shr_u32($h1, 16), 2246822507);
    $h1 ^= imul32($h2 ^ shr_u32($h2, 13), 3266489909);
    $h2 = imul32($h2 ^ shr_u32($h2, 16), 2246822507);
    $h2 ^= imul32($h1 ^ shr_u32($h1, 13), 3266489909);
    return u32($h2 ^ $h1);
}

function challenge_seed($mode, $key, $contentVersion) {
    $prefix = $mode === 'weekly' ? 'hexfire-weekly' : 'hexfire-daily';
    return hash_string($prefix . '|' . $key . '|' . $contentVersion);
}

function open_db() {
    $dir = __DIR__ . '/data';
    if (!is_dir($dir) && !mkdir($dir, 0755, true) && !is_dir($dir)) {
        fail(500, 'DB', 'Could not create data directory. Make api/data writable.');
    }
    $path = $dir . '/hexfire-leaderboard.sqlite';
    try {
        $pdo = new PDO('sqlite:' . $path);
        $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        $pdo->exec('PRAGMA journal_mode=WAL;');
        $pdo->exec('PRAGMA busy_timeout=4000;');
        $pdo->exec('CREATE TABLE IF NOT EXISTS daily_scores (
            date TEXT NOT NULL,
            player_id TEXT NOT NULL,
            name TEXT NOT NULL,
            score INTEGER NOT NULL,
            wave INTEGER NOT NULL DEFAULT 0,
            wave_group INTEGER NOT NULL DEFAULT 0,
            stars INTEGER NOT NULL DEFAULT 0,
            platform TEXT NOT NULL DEFAULT "web",
            meta_wave_group INTEGER NOT NULL DEFAULT 0,
            content_version TEXT NOT NULL DEFAULT "1",
            updated_at INTEGER NOT NULL,
            PRIMARY KEY (date, player_id)
        )');
        $pdo->exec('CREATE TABLE IF NOT EXISTS weekly_scores (
            week TEXT NOT NULL,
            player_id TEXT NOT NULL,
            name TEXT NOT NULL,
            score INTEGER NOT NULL,
            wave INTEGER NOT NULL DEFAULT 0,
            wave_group INTEGER NOT NULL DEFAULT 0,
            stars INTEGER NOT NULL DEFAULT 0,
            platform TEXT NOT NULL DEFAULT "web",
            meta_wave_group INTEGER NOT NULL DEFAULT 0,
            content_version TEXT NOT NULL DEFAULT "1",
            updated_at INTEGER NOT NULL,
            PRIMARY KEY (week, player_id)
        )');
        $pdo->exec('CREATE TABLE IF NOT EXISTS alltime_scores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            player_id TEXT NOT NULL,
            name TEXT NOT NULL,
            score INTEGER NOT NULL,
            wave INTEGER NOT NULL DEFAULT 0,
            wave_group INTEGER NOT NULL DEFAULT 0,
            stars INTEGER NOT NULL DEFAULT 0,
            platform TEXT NOT NULL DEFAULT "web",
            meta_wave_group INTEGER NOT NULL DEFAULT 0,
            content_version TEXT NOT NULL DEFAULT "1",
            mode TEXT NOT NULL DEFAULT "campaign",
            run_id TEXT NOT NULL DEFAULT "",
            updated_at INTEGER NOT NULL
        )');
        $pdo->exec('CREATE TABLE IF NOT EXISTS players (
            player_id TEXT PRIMARY KEY,
            friend_code TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            updated_at INTEGER NOT NULL
        )');
        $pdo->exec('CREATE TABLE IF NOT EXISTS submit_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            player_id TEXT NOT NULL,
            created_at INTEGER NOT NULL
        )');
        $pdo->exec('CREATE INDEX IF NOT EXISTS idx_daily_score ON daily_scores (date, score DESC, wave DESC)');
        $pdo->exec('CREATE INDEX IF NOT EXISTS idx_weekly_score ON weekly_scores (week, score DESC, wave DESC)');
        $pdo->exec('CREATE INDEX IF NOT EXISTS idx_alltime_score ON alltime_scores (score DESC, wave DESC, updated_at ASC)');
        $pdo->exec('CREATE INDEX IF NOT EXISTS idx_submit_log ON submit_log (player_id, created_at)');
        migrate_alltime_schema($pdo);
        collapse_alltime_best($pdo);
        return $pdo;
    } catch (Throwable $e) {
        fail(500, 'DB', 'SQLite is unavailable. Enable PDO_SQLITE or make api/data writable.');
    }
}

function table_has_column(PDO $pdo, $table, $column) {
    $stmt = $pdo->query('PRAGMA table_info(' . $table . ')');
    if (!$stmt) return false;
    while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
        if (($row['name'] ?? '') === $column) return true;
    }
    return false;
}

function migrate_alltime_schema(PDO $pdo) {
    if (!table_has_column($pdo, 'alltime_scores', 'id')) {
        $pdo->exec('ALTER TABLE alltime_scores RENAME TO alltime_scores_legacy');
        $pdo->exec('CREATE TABLE alltime_scores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            player_id TEXT NOT NULL,
            name TEXT NOT NULL,
            score INTEGER NOT NULL,
            wave INTEGER NOT NULL DEFAULT 0,
            wave_group INTEGER NOT NULL DEFAULT 0,
            stars INTEGER NOT NULL DEFAULT 0,
            platform TEXT NOT NULL DEFAULT "web",
            meta_wave_group INTEGER NOT NULL DEFAULT 0,
            content_version TEXT NOT NULL DEFAULT "1",
            mode TEXT NOT NULL DEFAULT "campaign",
            run_id TEXT NOT NULL DEFAULT "",
            updated_at INTEGER NOT NULL
        )');
        $pdo->exec(
            'INSERT INTO alltime_scores (player_id, name, score, wave, wave_group, stars, platform,
             meta_wave_group, content_version, mode, run_id, updated_at)
             SELECT player_id, name, score, wave, wave_group, stars, platform,
             meta_wave_group, content_version, mode, "", updated_at
             FROM alltime_scores_legacy'
        );
        $pdo->exec('DROP TABLE alltime_scores_legacy');
        $pdo->exec('CREATE INDEX IF NOT EXISTS idx_alltime_score ON alltime_scores (score DESC, wave DESC, updated_at ASC)');
    }
    if (!table_has_column($pdo, 'alltime_scores', 'run_id')) {
        $pdo->exec('ALTER TABLE alltime_scores ADD COLUMN run_id TEXT NOT NULL DEFAULT ""');
    }
}

function row_beats($a, $b) {
    $as = (int)$a['score'];
    $bs = (int)$b['score'];
    if ($as !== $bs) return $as > $bs;
    $aw = (int)$a['wave'];
    $bw = (int)$b['wave'];
    if ($aw !== $bw) return $aw > $bw;
    $at = (int)$a['updated_at'];
    $bt = (int)$b['updated_at'];
    if ($at !== $bt) return $at < $bt;
    return (int)($a['id'] ?? 0) < (int)($b['id'] ?? 0);
}

function collapse_alltime_best(PDO $pdo) {
    $dailyMode = (int)$pdo->query("SELECT COUNT(*) FROM alltime_scores WHERE mode = 'daily'")->fetchColumn();
    if ($dailyMode > 0) {
        $pdo->exec("DELETE FROM alltime_scores WHERE mode = 'daily'");
    }
    $rows = $pdo->query('SELECT id, player_id, content_version, score, wave, updated_at FROM alltime_scores')->fetchAll(PDO::FETCH_ASSOC);
    if (!$rows) return;
    $best = [];
    foreach ($rows as $row) {
        $key = $row['player_id'] . "\n" . $row['content_version'];
        if (!isset($best[$key]) || row_beats($row, $best[$key])) $best[$key] = $row;
    }
    if (count($best) === count($rows)) return;
    $keep = array_map(static function ($row) {
        return (int)$row['id'];
    }, array_values($best));
    $placeholders = implode(',', array_fill(0, count($keep), '?'));
    $del = $pdo->prepare("DELETE FROM alltime_scores WHERE id NOT IN ($placeholders)");
    $del->execute($keep);
}

function row_to_entry($row) {
    return [
        'playerId' => $row['player_id'],
        'name' => $row['name'],
        'score' => (int)$row['score'],
        'wave' => (int)$row['wave'],
        'waveGroup' => (int)$row['wave_group'],
        'stars' => (int)$row['stars'],
        'platform' => ($row['platform'] ?? '') === 'steam' ? 'steam' : 'web',
        'metaWaveGroup' => (int)$row['meta_wave_group'],
        'timestamp' => (int)$row['updated_at'],
        'mode' => isset($row['mode']) ? $row['mode'] : '',
    ];
}

function fetch_board(PDO $pdo, $board, $key, $contentVersion) {
    if ($board === 'alltime') {
        $stmt = $pdo->prepare(
            'SELECT * FROM alltime_scores WHERE content_version = ?
             ORDER BY score DESC, wave DESC, updated_at ASC LIMIT ?'
        );
        $stmt->execute([$contentVersion, MAX_ENTRIES]);
    } elseif ($board === 'weekly') {
        $stmt = $pdo->prepare(
            'SELECT * FROM weekly_scores WHERE week = ? AND content_version = ?
             ORDER BY score DESC, wave DESC, updated_at ASC LIMIT ?'
        );
        $stmt->execute([$key, $contentVersion, MAX_ENTRIES]);
    } else {
        $stmt = $pdo->prepare(
            'SELECT * FROM daily_scores WHERE date = ? AND content_version = ?
             ORDER BY score DESC, wave DESC, updated_at ASC LIMIT ?'
        );
        $stmt->execute([$key, $contentVersion, MAX_ENTRIES]);
    }
    $entries = [];
    $rank = 1;
    while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
        $entry = row_to_entry($row);
        $entry['rank'] = $rank++;
        $entries[] = $entry;
    }
    return $entries;
}

function standing_from_row(PDO $pdo, $board, $key, $contentVersion, $row) {
    if (!$row) return null;
    $score = (int)$row['score'];
    $wave = (int)$row['wave'];
    $updated = (int)$row['updated_at'];
    if ($board === 'alltime') {
        $sql = 'SELECT COUNT(*) FROM alltime_scores WHERE content_version = ? AND (
            score > ? OR (score = ? AND wave > ?) OR (score = ? AND wave = ? AND updated_at < ?)
        )';
        $params = [$contentVersion, $score, $score, $wave, $score, $wave, $updated];
    } elseif ($board === 'weekly') {
        $sql = 'SELECT COUNT(*) FROM weekly_scores WHERE week = ? AND content_version = ? AND (
            score > ? OR (score = ? AND wave > ?) OR (score = ? AND wave = ? AND updated_at < ?)
        )';
        $params = [$key, $contentVersion, $score, $score, $wave, $score, $wave, $updated];
    } else {
        $sql = 'SELECT COUNT(*) FROM daily_scores WHERE date = ? AND content_version = ? AND (
            score > ? OR (score = ? AND wave > ?) OR (score = ? AND wave = ? AND updated_at < ?)
        )';
        $params = [$key, $contentVersion, $score, $score, $wave, $score, $wave, $updated];
    }
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    return [
        'rank' => (int)$stmt->fetchColumn() + 1,
        'score' => $score,
        'wave' => $wave,
        'waveGroup' => (int)$row['wave_group'],
        'name' => $row['name'],
    ];
}

function player_board_row(PDO $pdo, $board, $key, $contentVersion, $playerId) {
    if ($board === 'alltime') {
        $stmt = $pdo->prepare(
            'SELECT * FROM alltime_scores WHERE player_id = ? AND content_version = ?
             ORDER BY score DESC, wave DESC, updated_at ASC LIMIT 1'
        );
        $stmt->execute([$playerId, $contentVersion]);
    } elseif ($board === 'weekly') {
        $stmt = $pdo->prepare('SELECT * FROM weekly_scores WHERE week = ? AND player_id = ? AND content_version = ?');
        $stmt->execute([$key, $playerId, $contentVersion]);
    } else {
        $stmt = $pdo->prepare('SELECT * FROM daily_scores WHERE date = ? AND player_id = ? AND content_version = ?');
        $stmt->execute([$key, $playerId, $contentVersion]);
    }
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    return $row ?: null;
}

function board_standing(PDO $pdo, $board, $key, $contentVersion, $playerId) {
    return standing_from_row($pdo, $board, $key, $contentVersion, player_board_row($pdo, $board, $key, $contentVersion, $playerId));
}

function player_record(PDO $pdo, $playerId) {
    $stmt = $pdo->prepare('SELECT * FROM players WHERE player_id = ?');
    $stmt->execute([$playerId]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    return $row ?: null;
}

function ensure_player(PDO $pdo, $playerId, $name) {
    $existing = player_record($pdo, $playerId);
    $now = time();
    if ($existing) {
        $upd = $pdo->prepare('UPDATE players SET name = ?, updated_at = ? WHERE player_id = ?');
        $upd->execute([$name, $now, $playerId]);
        return $existing['friend_code'];
    }
    for ($salt = 0; $salt < 16; $salt++) {
        $code = '';
        $hex = hash('sha256', $playerId . '#' . $salt);
        $alphabet = FRIEND_ALPHABET;
        for ($i = 0; $i < 6; $i++) {
            $code .= $alphabet[hexdec(substr($hex, $i * 2, 2)) % 32];
        }
        $taken = $pdo->prepare('SELECT player_id FROM players WHERE friend_code = ?');
        $taken->execute([$code]);
        $owner = $taken->fetchColumn();
        if ($owner && $owner !== $playerId) continue;
        $ins = $pdo->prepare('INSERT INTO players (player_id, friend_code, name, updated_at) VALUES (?,?,?,?)');
        $ins->execute([$playerId, $code, $name, $now]);
        return $code;
    }
    fail(500, 'CODE', 'Could not assign a friend code.');
}

function display_name_for(PDO $pdo, $playerId, $fallback = 'Player') {
    $player = player_record($pdo, $playerId);
    if ($player && $player['name'] !== '') return $player['name'];
    foreach (['daily_scores', 'weekly_scores', 'alltime_scores'] as $table) {
        $stmt = $pdo->prepare("SELECT name FROM $table WHERE player_id = ? ORDER BY updated_at DESC LIMIT 1");
        $stmt->execute([$playerId]);
        $name = $stmt->fetchColumn();
        if ($name) return $name;
    }
    return $fallback;
}

function standings_bundle(PDO $pdo, $playerId, $contentVersion) {
    $player = player_record($pdo, $playerId);
    return [
        'playerId' => $playerId,
        'name' => $player['name'] ?? display_name_for($pdo, $playerId),
        'friendCode' => $player['friend_code'] ?? '',
        'daily' => board_standing($pdo, 'daily', utc_today(), $contentVersion, $playerId),
        'weekly' => board_standing($pdo, 'weekly', utc_week_key(), $contentVersion, $playerId),
        'alltime' => board_standing($pdo, 'alltime', '', $contentVersion, $playerId),
    ];
}

function score_is_better($score, $wave, $oldScore, $oldWave) {
    if ($score !== $oldScore) return $score > $oldScore;
    return $wave > $oldWave;
}

function upsert_period(PDO $pdo, $table, $keyColumn, $payload) {
    $stmt = $pdo->prepare("SELECT score, wave FROM $table WHERE $keyColumn = ? AND player_id = ?");
    $stmt->execute([$payload['key'], $payload['playerId']]);
    $existing = $stmt->fetch(PDO::FETCH_ASSOC);
    if ($existing) {
        $better = score_is_better($payload['score'], $payload['wave'], (int)$existing['score'], (int)$existing['wave']);
        if (!$better) {
            $upd = $pdo->prepare("UPDATE $table SET name = ? WHERE $keyColumn = ? AND player_id = ?");
            $upd->execute([$payload['name'], $payload['key'], $payload['playerId']]);
            return false;
        }
        $upd = $pdo->prepare(
            "UPDATE $table SET name=?, score=?, wave=?, wave_group=?, stars=?, platform=?,
             meta_wave_group=?, content_version=?, updated_at=? WHERE $keyColumn=? AND player_id=?"
        );
        $upd->execute([
            $payload['name'], $payload['score'], $payload['wave'], $payload['waveGroup'],
            $payload['stars'], $payload['platform'], $payload['metaWaveGroup'],
            $payload['contentVersion'], $payload['updatedAt'],
            $payload['key'], $payload['playerId'],
        ]);
        return true;
    }
    $ins = $pdo->prepare(
        "INSERT INTO $table ($keyColumn, player_id, name, score, wave, wave_group, stars, platform,
         meta_wave_group, content_version, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)"
    );
    $ins->execute([
        $payload['key'], $payload['playerId'], $payload['name'], $payload['score'],
        $payload['wave'], $payload['waveGroup'], $payload['stars'], $payload['platform'],
        $payload['metaWaveGroup'], $payload['contentVersion'], $payload['updatedAt'],
    ]);
    return true;
}

function upsert_alltime(PDO $pdo, $payload) {
    $runId = $payload['runId'];
    if ($runId !== '') {
        $dup = $pdo->prepare('SELECT id FROM alltime_scores WHERE player_id = ? AND run_id = ? AND content_version = ? LIMIT 1');
        $dup->execute([$payload['playerId'], $runId, $payload['contentVersion']]);
        if ($dup->fetch(PDO::FETCH_ASSOC)) return 'duplicate';
    }
    $existing = player_board_row($pdo, 'alltime', '', $payload['contentVersion'], $payload['playerId']);
    if ($existing && !score_is_better($payload['score'], $payload['wave'], (int)$existing['score'], (int)$existing['wave'])) {
        $upd = $pdo->prepare('UPDATE alltime_scores SET name = ? WHERE id = ?');
        $upd->execute([$payload['name'], (int)$existing['id']]);
        return 'kept';
    }
    if ($existing) {
        $upd = $pdo->prepare(
            'UPDATE alltime_scores SET name=?, score=?, wave=?, wave_group=?, stars=?, platform=?,
             meta_wave_group=?, mode=?, run_id=?, updated_at=? WHERE id=?'
        );
        $upd->execute([
            $payload['name'], $payload['score'], $payload['wave'], $payload['waveGroup'],
            $payload['stars'], $payload['platform'], $payload['metaWaveGroup'],
            'campaign', $runId, $payload['updatedAt'], (int)$existing['id'],
        ]);
        return 'accepted';
    }
    $ins = $pdo->prepare(
        'INSERT INTO alltime_scores (player_id, name, score, wave, wave_group, stars, platform,
         meta_wave_group, content_version, mode, run_id, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)'
    );
    $ins->execute([
        $payload['playerId'], $payload['name'], $payload['score'], $payload['wave'],
        $payload['waveGroup'], $payload['stars'], $payload['platform'], $payload['metaWaveGroup'],
        $payload['contentVersion'], 'campaign', $runId, $payload['updatedAt'],
    ]);
    return 'accepted';
}

function rate_limited(PDO $pdo, $playerId) {
    $cutoff = time() - 3600;
    $pdo->prepare('DELETE FROM submit_log WHERE created_at < ?')->execute([$cutoff]);
    $stmt = $pdo->prepare('SELECT COUNT(*) FROM submit_log WHERE player_id = ? AND created_at >= ?');
    $stmt->execute([$playerId, $cutoff]);
    if ((int)$stmt->fetchColumn() >= 30) return true;
    $pdo->prepare('INSERT INTO submit_log (player_id, created_at) VALUES (?, ?)')->execute([$playerId, time()]);
    return false;
}

function json_out($payload) {
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

$pdo = open_db();

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $contentVersion = sanitize_version($_GET['contentVersion'] ?? CURRENT_CONTENT_VERSION);
    $viewer = sanitize_id($_GET['playerId'] ?? '');

    if (isset($_GET['lookup']) && $_GET['lookup'] !== '') {
        $code = normalize_code($_GET['lookup']);
        if (strlen($code) < 4) fail(400, 'CODE', 'Enter a friend code.');
        $stmt = $pdo->prepare('SELECT player_id FROM players WHERE friend_code = ?');
        $stmt->execute([$code]);
        $playerId = $stmt->fetchColumn();
        if (!$playerId) fail(404, 'CODE', 'No player uses that code.');
        json_out(['ok' => true, 'player' => standings_bundle($pdo, $playerId, $contentVersion)]);
    }

    if (isset($_GET['standings'])) {
        $ids = [];
        foreach (explode(',', (string)($_GET['ids'] ?? '')) as $rawId) {
            $id = sanitize_id($rawId);
            if ($id !== '' && !in_array($id, $ids, true)) $ids[] = $id;
            if (count($ids) >= 20) break;
        }
        $players = [];
        foreach ($ids as $id) $players[] = standings_bundle($pdo, $id, $contentVersion);
        json_out(['ok' => true, 'players' => $players]);
    }

    $board = $_GET['board'] ?? 'daily';
    if (!in_array($board, ['daily', 'weekly', 'alltime'], true)) $board = 'daily';
    $date = isset($_GET['date']) ? preg_replace('/[^0-9\-]/', '', $_GET['date']) : utc_today();
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) $date = utc_today();
    $week = isset($_GET['week']) ? strtoupper(preg_replace('/[^0-9Ww\-]/', '', $_GET['week'])) : utc_week_key();
    if (!preg_match('/^\d{4}-W\d{2}$/', $week)) $week = utc_week_key();
    $key = $board === 'weekly' ? $week : $date;
    $entries = fetch_board($pdo, $board, $key, $contentVersion);
    $you = $viewer !== '' ? board_standing($pdo, $board, $key, $contentVersion, $viewer) : null;
    $friendCode = '';
    if ($viewer !== '') {
        $player = player_record($pdo, $viewer);
        if ($player) $friendCode = $player['friend_code'];
    }
    $seed = null;
    if ($board === 'daily') $seed = challenge_seed('daily', $date, $contentVersion);
    if ($board === 'weekly') $seed = challenge_seed('weekly', $week, $contentVersion);
    json_out([
        'ok' => true,
        'board' => $board,
        'date' => $date,
        'week' => $week,
        'contentVersion' => $contentVersion,
        'seed' => $seed,
        'entries' => $entries,
        'you' => $you,
        'friendCode' => $friendCode,
    ]);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    fail(405, 'METHOD', 'Use GET or POST.');
}

$raw = file_get_contents('php://input');
$body = json_decode($raw, true);
if (!is_array($body)) fail(400, 'JSON', 'Invalid JSON body.');

if (($body['action'] ?? '') === 'reset') {
    $resetKey = (string)($body['resetKey'] ?? '');
    if ($resetKey === '' || !hash_equals(LEADERBOARD_RESET_KEY, $resetKey)) {
        fail(403, 'RESET', 'Invalid reset key.');
    }
    try {
        $pdo->exec('DELETE FROM daily_scores');
        $pdo->exec('DELETE FROM weekly_scores');
        $pdo->exec('DELETE FROM alltime_scores');
        $pdo->exec('DELETE FROM submit_log');
        try {
            $pdo->exec("DELETE FROM sqlite_sequence WHERE name IN ('alltime_scores','submit_log')");
        } catch (Throwable $ignored) {
        }
    } catch (Throwable $e) {
        fail(500, 'DB', 'Could not reset leaderboards.');
    }
    json_out(['ok' => true, 'reset' => true]);
}

if (($body['action'] ?? '') === 'hello') {
    $playerId = sanitize_id($body['playerId'] ?? '');
    if ($playerId === '') fail(400, 'PLAYER', 'Missing playerId.');
    $name = sanitize_name($body['name'] ?? 'Player');
    $code = ensure_player($pdo, $playerId, $name);
    json_out(['ok' => true, 'friendCode' => $code, 'name' => $name, 'playerId' => $playerId]);
}

if (!empty($body['debug'])) fail(400, 'DEBUG', 'Debug runs cannot be submitted.');

$contentVersion = sanitize_version($body['contentVersion'] ?? CURRENT_CONTENT_VERSION);
$playerId = sanitize_id($body['playerId'] ?? '');
if ($playerId === '') fail(400, 'PLAYER', 'Missing playerId.');

$score = (int)($body['score'] ?? -1);
if ($score < 0 || $score > MAX_SCORE) fail(400, 'SCORE', 'Invalid score.');

$mode = (string)($body['mode'] ?? 'campaign');
if (!in_array($mode, ['daily', 'weekly', 'campaign'], true)) $mode = 'campaign';

$ruleset = isset($body['ruleset']) ? (string)$body['ruleset'] : '';
if (($mode === 'daily' || $mode === 'weekly') && $ruleset !== '' && $ruleset !== 'standard') {
    fail(400, 'RULES', 'Challenge runs must use the standard rules.');
}

$wave = max(0, (int)($body['wave'] ?? 0));
$waveGroup = max(0, (int)($body['waveGroup'] ?? 0));
$stars = max(0, (int)($body['stars'] ?? 0));
if ($stars > MAX_STARS) fail(400, 'STARS', 'Invalid star count.');
if ($mode === 'daily' || $mode === 'weekly') {
    if ($wave < 1 || $wave > MAX_SEEDED_WAVE || $waveGroup < 1 || $waveGroup > MAX_SEEDED_GROUP) {
        fail(400, 'PROGRESS', 'That challenge score is outside the possible range.');
    }
} elseif ($wave < 1 || $wave > MAX_CAMPAIGN_WAVE || $waveGroup < 1 || $waveGroup > MAX_CAMPAIGN_GROUP) {
    fail(400, 'PROGRESS', 'That score is outside the possible range.');
}

$date = isset($body['date']) ? preg_replace('/[^0-9\-]/', '', (string)$body['date']) : utc_today();
if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) $date = utc_today();
$week = isset($body['weeklyKey']) ? strtoupper(preg_replace('/[^0-9Ww\-]/', '', (string)$body['weeklyKey'])) : utc_week_key();
if (!preg_match('/^\d{4}-W\d{2}$/', $week)) $week = utc_week_key();

$seedGiven = array_key_exists('seed', $body) ? (int)$body['seed'] : -1;
if ($mode === 'daily') {
    if ($date !== utc_today() && $date !== utc_yesterday()) {
        fail(400, 'DATE', 'That daily challenge is closed.');
    }
    if ($seedGiven !== challenge_seed('daily', $date, $contentVersion)) {
        fail(400, 'SEED', 'Daily seed does not match this date.');
    }
}
if ($mode === 'weekly') {
    if ($week !== utc_week_key() && $week !== utc_prev_week_key()) {
        fail(400, 'DATE', 'That weekly challenge is closed.');
    }
    if ($seedGiven !== challenge_seed('weekly', $week, $contentVersion)) {
        fail(400, 'SEED', 'Weekly seed does not match this week.');
    }
}

if (rate_limited($pdo, $playerId)) fail(429, 'RATE', 'Too many score submissions. Try again later.');

$payload = [
    'key' => $mode === 'weekly' ? $week : $date,
    'playerId' => $playerId,
    'name' => sanitize_name($body['name'] ?? 'Player'),
    'score' => $score,
    'wave' => $wave,
    'waveGroup' => $waveGroup,
    'stars' => $stars,
    'platform' => (($body['platform'] ?? '') === 'steam') ? 'steam' : 'web',
    'metaWaveGroup' => max(0, (int)($body['metaWaveGroup'] ?? 0)),
    'contentVersion' => $contentVersion,
    'runId' => sanitize_id($body['runId'] ?? ''),
    'updatedAt' => time(),
];

$acceptedDaily = false;
$acceptedWeekly = false;
$acceptedAlltime = false;
$duplicate = false;
try {
    $pdo->beginTransaction();
    $friendCode = ensure_player($pdo, $playerId, $payload['name']);
    if ($mode === 'daily') $acceptedDaily = upsert_period($pdo, 'daily_scores', 'date', $payload);
    if ($mode === 'weekly') $acceptedWeekly = upsert_period($pdo, 'weekly_scores', 'week', $payload);
    if ($mode === 'campaign') {
        $alltimeResult = upsert_alltime($pdo, $payload);
        $acceptedAlltime = $alltimeResult === 'accepted';
        $duplicate = $alltimeResult === 'duplicate';
    }
    $pdo->commit();
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    fail(500, 'DB', 'Could not save score.');
}

$rankDaily = $mode === 'daily' ? board_standing($pdo, 'daily', $date, $contentVersion, $playerId) : null;
$rankWeekly = $mode === 'weekly' ? board_standing($pdo, 'weekly', $week, $contentVersion, $playerId) : null;
$rankAlltime = $mode === 'campaign' ? board_standing($pdo, 'alltime', '', $contentVersion, $playerId) : null;

json_out([
    'ok' => true,
    'accepted' => $acceptedDaily || $acceptedWeekly || $acceptedAlltime,
    'acceptedDaily' => $acceptedDaily,
    'acceptedWeekly' => $acceptedWeekly,
    'acceptedAlltime' => $acceptedAlltime,
    'duplicate' => $duplicate,
    'rankDaily' => $rankDaily['rank'] ?? null,
    'rankWeekly' => $rankWeekly['rank'] ?? null,
    'rankAlltime' => $rankAlltime['rank'] ?? null,
    'friendCode' => $friendCode,
]);
