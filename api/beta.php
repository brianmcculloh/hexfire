<?php
/**
 * Hexfire beta-run archive.
 * POST JSON { action: 'submit', ...run }                         — public upload
 * GET  ?action=list   header X-Beta-Key                           — summaries
 * GET  ?action=run&runId=  header X-Beta-Key                      — one full payload
 * POST JSON { action: 'delete', viewKey, runId }
 * POST JSON { action: 'deleteDebug', viewKey }
 *
 * POST JSON { action: 'feedback', ...report }                     — public upload
 * GET  ?action=feedbackList  header X-Beta-Key                     — every report, no snapshots
 * GET  ?action=feedbackSnapshot&feedbackId=  header X-Beta-Key     — one saved game snapshot
 * POST JSON { action: 'feedbackUpdate', viewKey, feedbackId, status }
 * POST JSON { action: 'feedbackDelete', viewKey, feedbackId }
 *
 * SQLite file: api/data/hexfire-beta.sqlite (blocked by api/data/.htaccess).
 */

if (extension_loaded('zlib') && !ini_get('zlib.output_compression')) {
    ob_start('ob_gzhandler');
}

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-Beta-Key');
header('Cache-Control: no-store');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

const BETA_VIEW_KEY = 'hexfire-dev-reset-boards';
const MAX_BODY = 1200000;
const MAX_LIST = 1500;
const MAX_NAME = 24;
const MAX_ID = 80;
const MAX_FEEDBACK_LIST = 2000;
const MAX_FEEDBACK_MESSAGE = 4000;
const MAX_SNAPSHOT = 700000;

function fail($status, $code, $message) {
    http_response_code($status);
    echo json_encode(['ok' => false, 'code' => $code, 'error' => $message]);
    exit;
}

function read_json_body() {
    $raw = file_get_contents('php://input');
    if ($raw === false) return [];
    if (strlen($raw) > MAX_BODY) {
        fail(413, 'TOO_LARGE', 'Beta payload is too large.');
    }
    if (trim($raw) === '') return [];
    $data = json_decode($raw, true);
    if (!is_array($data)) fail(400, 'BAD_JSON', 'Expected a JSON object.');
    return $data;
}

function clip_text($raw, $max) {
    $text = trim((string)$raw);
    $text = preg_replace('/[\x00-\x1f]/', '', $text);
    if (function_exists('mb_substr')) {
        $text = mb_substr($text, 0, $max, 'UTF-8');
    } else {
        $text = substr($text, 0, $max);
    }
    return $text;
}

function sanitize_name($raw) {
    $name = trim(html_entity_decode((string)$raw, ENT_QUOTES | ENT_HTML5, 'UTF-8'));
    $name = preg_replace('/<[^>]*>/', '', $name);
    $name = clip_text($name, MAX_NAME);
    return $name !== '' ? $name : 'Player';
}

function token($raw, $max, $fallback) {
    $text = clip_text($raw, $max);
    $text = preg_replace('/[^A-Za-z0-9._+-]/', '', $text);
    return $text !== '' ? $text : $fallback;
}

function int_field($raw, $min, $max, $fallback = 0) {
    if (!is_numeric($raw)) return $fallback;
    $n = (int)floor((float)$raw);
    if ($n < $min) return $min;
    if ($n > $max) return $max;
    return $n;
}

function ensure_column(PDO $pdo, $name, $definition) {
    $cols = $pdo->query('PRAGMA table_info(beta_runs)')->fetchAll(PDO::FETCH_ASSOC);
    foreach ($cols as $col) {
        if (($col['name'] ?? '') === $name) return;
    }
    $pdo->exec('ALTER TABLE beta_runs ADD COLUMN ' . $definition);
}

function client_ip() {
    $candidates = [];
    if (!empty($_SERVER['HTTP_CF_CONNECTING_IP'])) {
        $candidates[] = trim((string)$_SERVER['HTTP_CF_CONNECTING_IP']);
    }
    if (!empty($_SERVER['HTTP_X_FORWARDED_FOR'])) {
        foreach (explode(',', (string)$_SERVER['HTTP_X_FORWARDED_FOR']) as $part) {
            $candidates[] = trim($part);
        }
    }
    if (!empty($_SERVER['HTTP_X_REAL_IP'])) {
        $candidates[] = trim((string)$_SERVER['HTTP_X_REAL_IP']);
    }
    if (!empty($_SERVER['REMOTE_ADDR'])) {
        $candidates[] = trim((string)$_SERVER['REMOTE_ADDR']);
    }
    $fallback = '';
    foreach ($candidates as $ip) {
        if (!filter_var($ip, FILTER_VALIDATE_IP)) continue;
        if ($fallback === '') $fallback = $ip;
        if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
            return $ip;
        }
    }
    return $fallback;
}

function http_get($url, $timeout) {
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        if ($ch === false) return '';
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => $timeout,
            CURLOPT_CONNECTTIMEOUT => 1,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_HTTPHEADER => ['Accept: application/json'],
        ]);
        $raw = curl_exec($ch);
        curl_close($ch);
        return is_string($raw) ? $raw : '';
    }
    $context = stream_context_create([
        'http' => [
            'timeout' => $timeout,
            'header' => "Accept: application/json\r\n",
        ],
    ]);
    $raw = @file_get_contents($url, false, $context);
    return is_string($raw) ? $raw : '';
}

function lookup_geo($ip) {
    $empty = ['country' => '', 'region' => '', 'city' => ''];
    if ($ip === '' || !filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
        return $empty;
    }
    $raw = http_get('https://ipwho.is/' . rawurlencode($ip), 2);
    if ($raw === '') return $empty;
    $data = json_decode($raw, true);
    if (!is_array($data) || empty($data['success'])) return $empty;
    return [
        'country' => clip_text($data['country'] ?? '', 64),
        'region' => clip_text($data['region'] ?? '', 64),
        'city' => clip_text($data['city'] ?? '', 64),
    ];
}

function outcome_rank($outcome) {
    if ($outcome === 'game_over') return 3;
    if ($outcome === 'victory') return 2;
    if ($outcome === 'abandon') return 1;
    return 0;
}

function view_key_ok($provided) {
    $key = (string)$provided;
    return $key !== '' && hash_equals(BETA_VIEW_KEY, $key);
}

function require_view_key($provided) {
    if (!view_key_ok($provided)) {
        fail(403, 'FORBIDDEN', 'Beta archive is locked.');
    }
}

function header_view_key() {
    $key = $_SERVER['HTTP_X_BETA_KEY'] ?? '';
    return (string)$key;
}

function open_db() {
    $dir = __DIR__ . '/data';
    if (!is_dir($dir) && !mkdir($dir, 0755, true) && !is_dir($dir)) {
        fail(500, 'DB', 'Could not create data directory. Make api/data writable.');
    }
    $path = $dir . '/hexfire-beta.sqlite';
    try {
        $pdo = new PDO('sqlite:' . $path);
        $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        $pdo->exec('PRAGMA journal_mode=WAL;');
        $pdo->exec('PRAGMA busy_timeout=4000;');
        $pdo->exec('CREATE TABLE IF NOT EXISTS beta_runs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            run_id TEXT NOT NULL UNIQUE,
            player_id TEXT NOT NULL,
            player_name TEXT NOT NULL,
            game_version TEXT NOT NULL,
            content_version TEXT NOT NULL DEFAULT "",
            difficulty TEXT NOT NULL DEFAULT "easy",
            platform TEXT NOT NULL DEFAULT "web",
            mode TEXT NOT NULL DEFAULT "campaign",
            outcome TEXT NOT NULL DEFAULT "game_over",
            campaign_victory INTEGER NOT NULL DEFAULT 0,
            final_wave INTEGER NOT NULL DEFAULT 1,
            final_wave_group INTEGER NOT NULL DEFAULT 1,
            final_wave_in_group INTEGER NOT NULL DEFAULT 1,
            waves_completed INTEGER NOT NULL DEFAULT 0,
            wave_groups_completed INTEGER NOT NULL DEFAULT 0,
            stars INTEGER NOT NULL DEFAULT 0,
            perfect_waves INTEGER NOT NULL DEFAULT 0,
            score INTEGER NOT NULL DEFAULT 0,
            duration_ms INTEGER NOT NULL DEFAULT 0,
            started_at INTEGER NOT NULL DEFAULT 0,
            ended_at INTEGER NOT NULL DEFAULT 0,
            debug_mode_used INTEGER NOT NULL DEFAULT 0,
            loaded_after_death INTEGER NOT NULL DEFAULT 0,
            meta_wave_group INTEGER NOT NULL DEFAULT 0,
            meta_at_start INTEGER NOT NULL DEFAULT 0,
            player_level INTEGER NOT NULL DEFAULT 1,
            grove_hp INTEGER NOT NULL DEFAULT 0,
            grove_max_hp INTEGER NOT NULL DEFAULT 0,
            scenario_id TEXT NOT NULL DEFAULT "",
            seed TEXT NOT NULL DEFAULT "",
            daily_date TEXT NOT NULL DEFAULT "",
            endless_mode INTEGER NOT NULL DEFAULT 0,
            cause TEXT NOT NULL DEFAULT "",
            analysis_json TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            received_at INTEGER NOT NULL
        )');
        $pdo->exec('CREATE INDEX IF NOT EXISTS idx_beta_version ON beta_runs (game_version, ended_at DESC)');
        $pdo->exec('CREATE INDEX IF NOT EXISTS idx_beta_ended ON beta_runs (ended_at DESC)');
        ensure_column($pdo, 'client_ip', 'client_ip TEXT NOT NULL DEFAULT ""');
        ensure_column($pdo, 'geo_country', 'geo_country TEXT NOT NULL DEFAULT ""');
        ensure_column($pdo, 'geo_region', 'geo_region TEXT NOT NULL DEFAULT ""');
        ensure_column($pdo, 'geo_city', 'geo_city TEXT NOT NULL DEFAULT ""');
        ensure_column($pdo, 'client_browser', 'client_browser TEXT NOT NULL DEFAULT ""');
        ensure_column($pdo, 'client_os', 'client_os TEXT NOT NULL DEFAULT ""');
        ensure_column($pdo, 'client_device', 'client_device TEXT NOT NULL DEFAULT ""');
        $pdo->exec('CREATE TABLE IF NOT EXISTS beta_feedback (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            feedback_id TEXT NOT NULL UNIQUE,
            player_id TEXT NOT NULL,
            player_name TEXT NOT NULL,
            kind TEXT NOT NULL DEFAULT "other",
            message TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT "open",
            game_version TEXT NOT NULL DEFAULT "",
            difficulty TEXT NOT NULL DEFAULT "",
            mode TEXT NOT NULL DEFAULT "",
            run_id TEXT NOT NULL DEFAULT "",
            wave INTEGER NOT NULL DEFAULT 0,
            wave_group INTEGER NOT NULL DEFAULT 0,
            wave_in_group INTEGER NOT NULL DEFAULT 0,
            wave_active INTEGER NOT NULL DEFAULT 0,
            debug_mode INTEGER NOT NULL DEFAULT 0,
            client_ip TEXT NOT NULL DEFAULT "",
            geo_country TEXT NOT NULL DEFAULT "",
            geo_region TEXT NOT NULL DEFAULT "",
            geo_city TEXT NOT NULL DEFAULT "",
            client_browser TEXT NOT NULL DEFAULT "",
            client_os TEXT NOT NULL DEFAULT "",
            client_device TEXT NOT NULL DEFAULT "",
            context_json TEXT NOT NULL DEFAULT "{}",
            snapshot_json TEXT NOT NULL DEFAULT "",
            created_at INTEGER NOT NULL DEFAULT 0,
            received_at INTEGER NOT NULL
        )');
        $pdo->exec('CREATE INDEX IF NOT EXISTS idx_beta_feedback_created ON beta_feedback (created_at DESC)');
        return $pdo;
    } catch (Throwable $e) {
        fail(500, 'DB', 'SQLite is unavailable. Enable PDO_SQLITE or make api/data writable.');
    }
}

function normalize_submit($body) {
    $runId = token($body['runId'] ?? '', MAX_ID, '');
    if ($runId === '') fail(400, 'RUN_ID', 'Missing run id.');
    $playerId = token($body['playerId'] ?? '', MAX_ID, '');
    if ($playerId === '') fail(400, 'PLAYER', 'Missing player id.');

    $outcome = token($body['outcome'] ?? '', 24, 'unknown');
    if (!in_array($outcome, ['game_over', 'victory', 'abandon'], true)) $outcome = 'unknown';
    $mode = token($body['mode'] ?? '', 24, 'campaign');
    if (!in_array($mode, ['campaign', 'daily', 'weekly', 'scenario'], true)) $mode = 'campaign';
    $difficulty = token($body['difficulty'] ?? '', 24, 'easy');
    if (!in_array($difficulty, ['easy', 'medium', 'hard', 'expert', 'hellfire'], true)) $difficulty = 'easy';
    $platform = ($body['platform'] ?? '') === 'steam' ? 'steam' : 'web';
    $cause = token($body['cause'] ?? '', 32, '');

    $analysis = $body['analysis'] ?? null;
    $payload = $body['payload'] ?? null;
    if (!is_array($analysis)) $analysis = [];
    if (!is_array($payload)) $payload = [];
    if (!isset($payload['context']) || !is_array($payload['context'])) $payload['context'] = [];
    $ip = client_ip();
    $geo = lookup_geo($ip);
    $payload['context']['ip'] = $ip;
    $payload['context']['country'] = $geo['country'];
    $payload['context']['region'] = $geo['region'];
    $payload['context']['city'] = $geo['city'];
    $context = $payload['context'];
    $analysisJson = json_encode($analysis);
    $payloadJson = json_encode($payload);
    if ($analysisJson === false || $payloadJson === false) {
        fail(400, 'BAD_JSON', 'Could not store run JSON.');
    }
    if (strlen($analysisJson) > 400000) fail(413, 'TOO_LARGE', 'Analysis blob is too large.');
    if (strlen($payloadJson) > 900000) fail(413, 'TOO_LARGE', 'Run payload is too large.');

    return [
        'runId' => $runId,
        'playerId' => $playerId,
        'playerName' => sanitize_name($body['playerName'] ?? 'Player'),
        'gameVersion' => token($body['gameVersion'] ?? '', 32, '0'),
        'contentVersion' => token($body['contentVersion'] ?? '', 32, ''),
        'difficulty' => $difficulty,
        'platform' => $platform,
        'mode' => $mode,
        'outcome' => $outcome,
        'campaignVictory' => !empty($body['campaignVictory']) ? 1 : 0,
        'finalWave' => int_field($body['finalWave'] ?? 1, 1, 9999, 1),
        'finalWaveGroup' => int_field($body['finalWaveGroup'] ?? 1, 1, 999, 1),
        'finalWaveInGroup' => int_field($body['finalWaveInGroup'] ?? 1, 1, 99, 1),
        'wavesCompleted' => int_field($body['wavesCompleted'] ?? 0, 0, 9999, 0),
        'waveGroupsCompleted' => int_field($body['waveGroupsCompleted'] ?? 0, 0, 999, 0),
        'stars' => int_field($body['stars'] ?? 0, 0, 99999, 0),
        'perfectWaves' => int_field($body['perfectWaves'] ?? 0, 0, 9999, 0),
        'score' => int_field($body['score'] ?? 0, 0, 50000000, 0),
        'durationMs' => int_field($body['durationMs'] ?? 0, 0, 86400000 * 14, 0),
        'startedAt' => int_field($body['startedAt'] ?? 0, 0, 9999999999999, 0),
        'endedAt' => int_field($body['endedAt'] ?? 0, 0, 9999999999999, time() * 1000),
        'debugModeUsed' => !empty($body['debugModeUsed']) ? 1 : 0,
        'loadedAfterDeath' => !empty($body['loadedAfterDeath']) ? 1 : 0,
        'metaWaveGroup' => int_field($body['metaWaveGroup'] ?? 0, 0, 999, 0),
        'metaAtStart' => int_field($body['metaAtStart'] ?? 0, 0, 999, 0),
        'playerLevel' => int_field($body['playerLevel'] ?? 1, 1, 999, 1),
        'groveHp' => int_field($body['groveHp'] ?? 0, 0, 99999999, 0),
        'groveMaxHp' => int_field($body['groveMaxHp'] ?? 0, 0, 99999999, 0),
        'scenarioId' => clip_text($body['scenarioId'] ?? '', 80),
        'seed' => clip_text($body['seed'] ?? '', 64),
        'dailyDate' => token($body['dailyDate'] ?? '', 16, ''),
        'endlessMode' => !empty($body['endlessMode']) ? 1 : 0,
        'cause' => $cause,
        'clientIp' => clip_text($ip, 64),
        'geoCountry' => $geo['country'],
        'geoRegion' => $geo['region'],
        'geoCity' => $geo['city'],
        'clientBrowser' => clip_text($body['clientBrowser'] ?? ($context['browser'] ?? ''), 64),
        'clientOs' => clip_text($body['clientOs'] ?? ($context['os'] ?? ''), 64),
        'clientDevice' => clip_text($body['clientDevice'] ?? ($context['device'] ?? ''), 32),
        'analysisJson' => $analysisJson,
        'payloadJson' => $payloadJson,
    ];
}

function row_summary($row, $withPayload = false) {
    $analysis = json_decode($row['analysis_json'] ?? '[]', true);
    if (!is_array($analysis)) $analysis = [];
    $out = [
        'runId' => $row['run_id'],
        'playerId' => $row['player_id'],
        'playerName' => $row['player_name'],
        'gameVersion' => $row['game_version'],
        'contentVersion' => $row['content_version'],
        'difficulty' => $row['difficulty'],
        'platform' => $row['platform'] === 'steam' ? 'steam' : 'web',
        'mode' => $row['mode'],
        'outcome' => $row['outcome'],
        'campaignVictory' => (int)$row['campaign_victory'] === 1,
        'finalWave' => (int)$row['final_wave'],
        'finalWaveGroup' => (int)$row['final_wave_group'],
        'finalWaveInGroup' => (int)$row['final_wave_in_group'],
        'wavesCompleted' => (int)$row['waves_completed'],
        'waveGroupsCompleted' => (int)$row['wave_groups_completed'],
        'stars' => (int)$row['stars'],
        'perfectWaves' => (int)$row['perfect_waves'],
        'score' => (int)$row['score'],
        'durationMs' => (int)$row['duration_ms'],
        'startedAt' => (int)$row['started_at'],
        'endedAt' => (int)$row['ended_at'],
        'debugModeUsed' => (int)$row['debug_mode_used'] === 1,
        'loadedAfterDeath' => (int)$row['loaded_after_death'] === 1,
        'metaWaveGroup' => (int)$row['meta_wave_group'],
        'metaAtStart' => (int)$row['meta_at_start'],
        'playerLevel' => (int)$row['player_level'],
        'groveHp' => (int)$row['grove_hp'],
        'groveMaxHp' => (int)$row['grove_max_hp'],
        'scenarioId' => $row['scenario_id'],
        'seed' => $row['seed'],
        'dailyDate' => $row['daily_date'],
        'endlessMode' => (int)$row['endless_mode'] === 1,
        'cause' => $row['cause'],
        'clientIp' => (string)($row['client_ip'] ?? ''),
        'geoCountry' => (string)($row['geo_country'] ?? ''),
        'geoRegion' => (string)($row['geo_region'] ?? ''),
        'geoCity' => (string)($row['geo_city'] ?? ''),
        'clientBrowser' => (string)($row['client_browser'] ?? ''),
        'clientOs' => (string)($row['client_os'] ?? ''),
        'clientDevice' => (string)($row['client_device'] ?? ''),
        'analysis' => $analysis,
    ];
    if ($withPayload) {
        $payload = json_decode($row['payload_json'] ?? '{}', true);
        $out['payload'] = is_array($payload) ? $payload : [];
    }
    return $out;
}

function submit_run(PDO $pdo, $row) {
    $pdo->exec('BEGIN IMMEDIATE');
    try {
        $stmt = $pdo->prepare('SELECT outcome FROM beta_runs WHERE run_id = ?');
        $stmt->execute([$row['runId']]);
        $existing = $stmt->fetch(PDO::FETCH_ASSOC);
        if ($existing && outcome_rank($row['outcome']) < outcome_rank($existing['outcome'])) {
            $pdo->commit();
            echo json_encode(['ok' => true, 'ignored' => 'weaker-outcome']);
            return;
        }
        $sql = 'INSERT INTO beta_runs (
            run_id, player_id, player_name, game_version, content_version, difficulty, platform, mode,
            outcome, campaign_victory, final_wave, final_wave_group, final_wave_in_group,
            waves_completed, wave_groups_completed, stars, perfect_waves, score, duration_ms,
            started_at, ended_at, debug_mode_used, loaded_after_death, meta_wave_group, meta_at_start,
            player_level, grove_hp, grove_max_hp, scenario_id, seed, daily_date, endless_mode, cause,
            client_ip, geo_country, geo_region, geo_city, client_browser, client_os, client_device,
            analysis_json, payload_json, received_at
        ) VALUES (
            :run_id, :player_id, :player_name, :game_version, :content_version, :difficulty, :platform, :mode,
            :outcome, :campaign_victory, :final_wave, :final_wave_group, :final_wave_in_group,
            :waves_completed, :wave_groups_completed, :stars, :perfect_waves, :score, :duration_ms,
            :started_at, :ended_at, :debug_mode_used, :loaded_after_death, :meta_wave_group, :meta_at_start,
            :player_level, :grove_hp, :grove_max_hp, :scenario_id, :seed, :daily_date, :endless_mode, :cause,
            :client_ip, :geo_country, :geo_region, :geo_city, :client_browser, :client_os, :client_device,
            :analysis_json, :payload_json, :received_at
        ) ON CONFLICT(run_id) DO UPDATE SET
            player_id = excluded.player_id,
            player_name = excluded.player_name,
            game_version = excluded.game_version,
            content_version = excluded.content_version,
            difficulty = excluded.difficulty,
            platform = excluded.platform,
            mode = excluded.mode,
            outcome = excluded.outcome,
            campaign_victory = excluded.campaign_victory,
            final_wave = excluded.final_wave,
            final_wave_group = excluded.final_wave_group,
            final_wave_in_group = excluded.final_wave_in_group,
            waves_completed = excluded.waves_completed,
            wave_groups_completed = excluded.wave_groups_completed,
            stars = excluded.stars,
            perfect_waves = excluded.perfect_waves,
            score = excluded.score,
            duration_ms = excluded.duration_ms,
            started_at = excluded.started_at,
            ended_at = excluded.ended_at,
            debug_mode_used = excluded.debug_mode_used,
            loaded_after_death = excluded.loaded_after_death,
            meta_wave_group = excluded.meta_wave_group,
            meta_at_start = excluded.meta_at_start,
            player_level = excluded.player_level,
            grove_hp = excluded.grove_hp,
            grove_max_hp = excluded.grove_max_hp,
            scenario_id = excluded.scenario_id,
            seed = excluded.seed,
            daily_date = excluded.daily_date,
            endless_mode = excluded.endless_mode,
            cause = excluded.cause,
            client_ip = excluded.client_ip,
            geo_country = excluded.geo_country,
            geo_region = excluded.geo_region,
            geo_city = excluded.geo_city,
            client_browser = excluded.client_browser,
            client_os = excluded.client_os,
            client_device = excluded.client_device,
            analysis_json = excluded.analysis_json,
            payload_json = excluded.payload_json,
            received_at = excluded.received_at';
        $stmt = $pdo->prepare($sql);
        $stmt->execute([
            ':run_id' => $row['runId'],
            ':player_id' => $row['playerId'],
            ':player_name' => $row['playerName'],
            ':game_version' => $row['gameVersion'],
            ':content_version' => $row['contentVersion'],
            ':difficulty' => $row['difficulty'],
            ':platform' => $row['platform'],
            ':mode' => $row['mode'],
            ':outcome' => $row['outcome'],
            ':campaign_victory' => $row['campaignVictory'],
            ':final_wave' => $row['finalWave'],
            ':final_wave_group' => $row['finalWaveGroup'],
            ':final_wave_in_group' => $row['finalWaveInGroup'],
            ':waves_completed' => $row['wavesCompleted'],
            ':wave_groups_completed' => $row['waveGroupsCompleted'],
            ':stars' => $row['stars'],
            ':perfect_waves' => $row['perfectWaves'],
            ':score' => $row['score'],
            ':duration_ms' => $row['durationMs'],
            ':started_at' => $row['startedAt'],
            ':ended_at' => $row['endedAt'],
            ':debug_mode_used' => $row['debugModeUsed'],
            ':loaded_after_death' => $row['loadedAfterDeath'],
            ':meta_wave_group' => $row['metaWaveGroup'],
            ':meta_at_start' => $row['metaAtStart'],
            ':player_level' => $row['playerLevel'],
            ':grove_hp' => $row['groveHp'],
            ':grove_max_hp' => $row['groveMaxHp'],
            ':scenario_id' => $row['scenarioId'],
            ':seed' => $row['seed'],
            ':daily_date' => $row['dailyDate'],
            ':endless_mode' => $row['endlessMode'],
            ':cause' => $row['cause'],
            ':client_ip' => $row['clientIp'],
            ':geo_country' => $row['geoCountry'],
            ':geo_region' => $row['geoRegion'],
            ':geo_city' => $row['geoCity'],
            ':client_browser' => $row['clientBrowser'],
            ':client_os' => $row['clientOs'],
            ':client_device' => $row['clientDevice'],
            ':analysis_json' => $row['analysisJson'],
            ':payload_json' => $row['payloadJson'],
            ':received_at' => time(),
        ]);
        $pdo->commit();
        echo json_encode(['ok' => true, 'runId' => $row['runId']]);
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        fail(500, 'DB', 'Could not store beta run.');
    }
}

function list_runs(PDO $pdo) {
    $countStmt = $pdo->query('SELECT COUNT(*) AS n FROM beta_runs');
    $total = (int)($countStmt->fetch(PDO::FETCH_ASSOC)['n'] ?? 0);
    $stmt = $pdo->prepare(
        'SELECT id, run_id, player_id, player_name, game_version, content_version, difficulty, platform,
                mode, outcome, campaign_victory, final_wave, final_wave_group, final_wave_in_group,
                waves_completed, wave_groups_completed, stars, perfect_waves, score, duration_ms,
                started_at, ended_at, debug_mode_used, loaded_after_death, meta_wave_group, meta_at_start,
                player_level, grove_hp, grove_max_hp, scenario_id, seed, daily_date, endless_mode, cause,
                client_ip, geo_country, geo_region, geo_city, client_browser, client_os, client_device,
                analysis_json
         FROM beta_runs
         ORDER BY ended_at DESC
         LIMIT ?'
    );
    $stmt->execute([MAX_LIST]);
    $runs = [];
    while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
        $runs[] = row_summary($row, false);
    }
    echo json_encode([
        'ok' => true,
        'total' => $total,
        'truncated' => $total > count($runs),
        'runs' => $runs,
    ]);
}

function get_run(PDO $pdo, $runId) {
    $runId = token($runId, MAX_ID, '');
    if ($runId === '') fail(400, 'RUN_ID', 'Missing run id.');
    $stmt = $pdo->prepare('SELECT * FROM beta_runs WHERE run_id = ?');
    $stmt->execute([$runId]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$row) fail(404, 'NOT_FOUND', 'Run not found.');
    echo json_encode(['ok' => true, 'run' => row_summary($row, true)]);
}

function delete_run(PDO $pdo, $runId) {
    $runId = token($runId, MAX_ID, '');
    if ($runId === '') fail(400, 'RUN_ID', 'Missing run id.');
    $stmt = $pdo->prepare('DELETE FROM beta_runs WHERE run_id = ?');
    $stmt->execute([$runId]);
    echo json_encode(['ok' => true, 'deleted' => $stmt->rowCount()]);
}

function delete_debug(PDO $pdo) {
    $stmt = $pdo->prepare('DELETE FROM beta_runs WHERE debug_mode_used = 1');
    $stmt->execute();
    $runs = $stmt->rowCount();
    $stmt = $pdo->prepare('DELETE FROM beta_feedback WHERE debug_mode = 1');
    $stmt->execute();
    echo json_encode(['ok' => true, 'deleted' => $runs, 'deletedFeedback' => $stmt->rowCount()]);
}

function submit_feedback(PDO $pdo, $body) {
    $feedbackId = token($body['feedbackId'] ?? '', MAX_ID, '');
    if ($feedbackId === '') fail(400, 'FEEDBACK_ID', 'Missing feedback id.');
    $playerId = token($body['playerId'] ?? '', MAX_ID, '');
    if ($playerId === '') fail(400, 'PLAYER', 'Missing player id.');
    $message = trim((string)($body['message'] ?? ''));
    $message = preg_replace('/[\x00-\x08\x0b\x0c\x0e-\x1f]/', '', $message);
    if (function_exists('mb_substr')) {
        $message = mb_substr($message, 0, MAX_FEEDBACK_MESSAGE, 'UTF-8');
    } else {
        $message = substr($message, 0, MAX_FEEDBACK_MESSAGE);
    }
    if ($message === '') fail(400, 'MESSAGE', 'Feedback is empty.');
    $kind = token($body['kind'] ?? '', 16, 'other');
    if (!in_array($kind, ['bug', 'idea', 'other'], true)) $kind = 'other';

    $context = $body['context'] ?? [];
    if (!is_array($context)) $context = [];
    $contextJson = json_encode($context);
    if ($contextJson === false || strlen($contextJson) > 60000) $contextJson = '{}';

    $snapshot = $body['snapshot'] ?? null;
    $snapshotJson = '';
    if (is_array($snapshot)) {
        $encoded = json_encode($snapshot);
        if ($encoded !== false && strlen($encoded) <= MAX_SNAPSHOT) $snapshotJson = $encoded;
    }

    $ip = client_ip();
    $geo = lookup_geo($ip);
    $stmt = $pdo->prepare('INSERT INTO beta_feedback (
            feedback_id, player_id, player_name, kind, message, status, game_version, difficulty, mode,
            run_id, wave, wave_group, wave_in_group, wave_active, debug_mode,
            client_ip, geo_country, geo_region, geo_city, client_browser, client_os, client_device,
            context_json, snapshot_json, created_at, received_at
        ) VALUES (
            :feedback_id, :player_id, :player_name, :kind, :message, :status, :game_version, :difficulty, :mode,
            :run_id, :wave, :wave_group, :wave_in_group, :wave_active, :debug_mode,
            :client_ip, :geo_country, :geo_region, :geo_city, :client_browser, :client_os, :client_device,
            :context_json, :snapshot_json, :created_at, :received_at
        ) ON CONFLICT(feedback_id) DO NOTHING');
    try {
        $stmt->execute([
            ':feedback_id' => $feedbackId,
            ':player_id' => $playerId,
            ':player_name' => sanitize_name($body['playerName'] ?? 'Player'),
            ':kind' => $kind,
            ':message' => $message,
            ':status' => 'open',
            ':game_version' => token($body['gameVersion'] ?? '', 32, '0'),
            ':difficulty' => token($body['difficulty'] ?? '', 24, ''),
            ':mode' => token($body['mode'] ?? '', 24, ''),
            ':run_id' => token($body['runId'] ?? '', MAX_ID, ''),
            ':wave' => int_field($body['wave'] ?? 0, 0, 9999, 0),
            ':wave_group' => int_field($body['waveGroup'] ?? 0, 0, 999, 0),
            ':wave_in_group' => int_field($body['waveInGroup'] ?? 0, 0, 99, 0),
            ':wave_active' => !empty($body['waveActive']) ? 1 : 0,
            ':debug_mode' => !empty($body['debugMode']) ? 1 : 0,
            ':client_ip' => clip_text($ip, 64),
            ':geo_country' => $geo['country'],
            ':geo_region' => $geo['region'],
            ':geo_city' => $geo['city'],
            ':client_browser' => clip_text($body['clientBrowser'] ?? '', 64),
            ':client_os' => clip_text($body['clientOs'] ?? '', 64),
            ':client_device' => clip_text($body['clientDevice'] ?? '', 32),
            ':context_json' => $contextJson,
            ':snapshot_json' => $snapshotJson,
            ':created_at' => int_field($body['createdAt'] ?? 0, 0, 9999999999999, time() * 1000),
            ':received_at' => time(),
        ]);
    } catch (Throwable $e) {
        fail(500, 'DB', 'Could not store feedback.');
    }
    echo json_encode(['ok' => true, 'feedbackId' => $feedbackId]);
}

function feedback_summary($row) {
    $context = json_decode($row['context_json'] ?? '{}', true);
    return [
        'feedbackId' => $row['feedback_id'],
        'playerId' => $row['player_id'],
        'playerName' => $row['player_name'],
        'kind' => $row['kind'],
        'message' => $row['message'],
        'status' => $row['status'],
        'gameVersion' => $row['game_version'],
        'difficulty' => $row['difficulty'],
        'mode' => $row['mode'],
        'runId' => $row['run_id'],
        'wave' => (int)$row['wave'],
        'waveGroup' => (int)$row['wave_group'],
        'waveInGroup' => (int)$row['wave_in_group'],
        'waveActive' => (int)$row['wave_active'] === 1,
        'debugMode' => (int)$row['debug_mode'] === 1,
        'geoCountry' => (string)$row['geo_country'],
        'geoRegion' => (string)$row['geo_region'],
        'geoCity' => (string)$row['geo_city'],
        'clientBrowser' => (string)$row['client_browser'],
        'clientOs' => (string)$row['client_os'],
        'clientDevice' => (string)$row['client_device'],
        'context' => is_array($context) ? $context : [],
        'hasSnapshot' => (int)($row['has_snapshot'] ?? 0) === 1,
        'createdAt' => (int)$row['created_at'],
    ];
}

function list_feedback(PDO $pdo) {
    $stmt = $pdo->prepare(
        'SELECT feedback_id, player_id, player_name, kind, message, status, game_version, difficulty, mode,
                run_id, wave, wave_group, wave_in_group, wave_active, debug_mode,
                geo_country, geo_region, geo_city, client_browser, client_os, client_device,
                context_json, (length(snapshot_json) > 0) AS has_snapshot, created_at
         FROM beta_feedback
         ORDER BY created_at DESC
         LIMIT ?'
    );
    $stmt->execute([MAX_FEEDBACK_LIST]);
    $items = [];
    while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
        $items[] = feedback_summary($row);
    }
    echo json_encode(['ok' => true, 'feedback' => $items]);
}

function get_feedback_snapshot(PDO $pdo, $feedbackId) {
    $feedbackId = token($feedbackId, MAX_ID, '');
    if ($feedbackId === '') fail(400, 'FEEDBACK_ID', 'Missing feedback id.');
    $stmt = $pdo->prepare('SELECT snapshot_json FROM beta_feedback WHERE feedback_id = ?');
    $stmt->execute([$feedbackId]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$row || ($row['snapshot_json'] ?? '') === '') fail(404, 'NOT_FOUND', 'No snapshot for that report.');
    $snapshot = json_decode($row['snapshot_json'], true);
    echo json_encode(['ok' => true, 'snapshot' => is_array($snapshot) ? $snapshot : null]);
}

function update_feedback(PDO $pdo, $feedbackId, $status) {
    $feedbackId = token($feedbackId, MAX_ID, '');
    if ($feedbackId === '') fail(400, 'FEEDBACK_ID', 'Missing feedback id.');
    $status = token($status, 16, 'open');
    if (!in_array($status, ['open', 'resolved', 'wontfix'], true)) $status = 'open';
    $stmt = $pdo->prepare('UPDATE beta_feedback SET status = ? WHERE feedback_id = ?');
    $stmt->execute([$status, $feedbackId]);
    echo json_encode(['ok' => true, 'updated' => $stmt->rowCount(), 'status' => $status]);
}

function delete_feedback(PDO $pdo, $feedbackId) {
    $feedbackId = token($feedbackId, MAX_ID, '');
    if ($feedbackId === '') fail(400, 'FEEDBACK_ID', 'Missing feedback id.');
    $stmt = $pdo->prepare('DELETE FROM beta_feedback WHERE feedback_id = ?');
    $stmt->execute([$feedbackId]);
    echo json_encode(['ok' => true, 'deleted' => $stmt->rowCount()]);
}

$pdo = open_db();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    require_view_key(header_view_key());
    $action = $_GET['action'] ?? 'list';
    if ($action === 'run') {
        get_run($pdo, $_GET['runId'] ?? '');
        exit;
    }
    if ($action === 'feedbackList') {
        list_feedback($pdo);
        exit;
    }
    if ($action === 'feedbackSnapshot') {
        get_feedback_snapshot($pdo, $_GET['feedbackId'] ?? '');
        exit;
    }
    list_runs($pdo);
    exit;
}

if ($method === 'POST') {
    $body = read_json_body();
    $action = isset($body['action']) ? (string)$body['action'] : 'submit';
    if ($action === 'delete') {
        require_view_key($body['viewKey'] ?? header_view_key());
        delete_run($pdo, $body['runId'] ?? '');
        exit;
    }
    if ($action === 'deleteDebug') {
        require_view_key($body['viewKey'] ?? header_view_key());
        delete_debug($pdo);
        exit;
    }
    if ($action === 'feedback') {
        submit_feedback($pdo, $body);
        exit;
    }
    if ($action === 'feedbackUpdate') {
        require_view_key($body['viewKey'] ?? header_view_key());
        update_feedback($pdo, $body['feedbackId'] ?? '', $body['status'] ?? 'open');
        exit;
    }
    if ($action === 'feedbackDelete') {
        require_view_key($body['viewKey'] ?? header_view_key());
        delete_feedback($pdo, $body['feedbackId'] ?? '');
        exit;
    }
    if ($action !== 'submit') fail(400, 'ACTION', 'Unknown action.');
    submit_run($pdo, normalize_submit($body));
    exit;
}

fail(405, 'METHOD', 'Use GET or POST.');
