<?php
/**
 * check.trafficfirm.org/api.php — JSON lookup endpoint for Chuy (elpasotrafficticket.com virtual assistant).
 * Auth: header  X-Api-Key: <contents of ~/.chuy_api_key>   (file lives outside the docroot; 600 perms)
 * POST JSON: {"last":"Lopez","first":"Maria","dob":"03/14/1990","citation":"","license":""}
 * Returns:   {"ok":true,"court":"El Paso Municipal","found":2,"cases":[{case_number,status,charges[],active_warrant,fta,balance_due,case_closed,disposition,went_to_court}],"truncated":false}
 * Reuses portal.php (Portal, court_check) exactly as index.php does; same portal lock; no session/login needed.
 */
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

$keyFile = dirname(__DIR__) . '/.chuy_api_key';
$expected = is_readable($keyFile) ? trim((string)file_get_contents($keyFile)) : '';
$given = trim((string)($_SERVER['HTTP_X_API_KEY'] ?? ''));
if ($expected === '' || $given === '' || !hash_equals($expected, $given)) { http_response_code(401); echo json_encode(['ok' => false, 'error' => 'unauthorized']); exit; }
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') { http_response_code(405); echo json_encode(['ok' => false, 'error' => 'POST only']); exit; }

// Light throttle: at most one lookup every 2s from the API (the portal is slow and shared with staff).
$th = sys_get_temp_dir() . '/chuy_api_throttle';
if (is_file($th) && (time() - (int)filemtime($th)) < 2) { http_response_code(429); echo json_encode(['ok' => false, 'error' => 'busy']); exit; }
touch($th);

$in = json_decode((string)file_get_contents('php://input'), true);
if (!is_array($in)) { http_response_code(400); echo json_encode(['ok' => false, 'error' => 'bad json']); exit; }
$f = static fn(string $k): string => trim(mb_substr((string)($in[$k] ?? ''), 0, 80));
$citation = $f('citation'); $last = $f('last'); $first = $f('first'); $dob = $f('dob'); $license = $f('license');
if ($citation === '' && ($last === '' || $dob === '')) { http_response_code(400); echo json_encode(['ok' => false, 'error' => 'need citation, or last name + dob']); exit; }
// Normalise DOB to MM/DD/YYYY (portal wants that); accept YYYY-MM-DD too.
if (preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $dob, $m)) $dob = "$m[2]/$m[3]/$m[1]";

require __DIR__ . '/portal.php';

function chuy_lock(callable $fn) {
    $fp = fopen(sys_get_temp_dir() . '/gunstar_courtcheck.lock', 'c');
    flock($fp, LOCK_EX);
    try { return $fn(); } finally { flock($fp, LOCK_UN); fclose($fp); }
}
function chuy_charge_names(array $charges): array {
    $out = [];
    foreach ($charges as $c) {
        if (!is_array($c)) { if (is_string($c) && $c !== '') $out[] = $c; continue; }
        foreach (['detail', 'offense', 'description', 'charge', 'name', 'title', 'statute'] as $k) { if (!empty($c[$k]) && is_string($c[$k])) { $out[] = $c[$k]; break; } }
    }
    return array_values(array_unique($out));
}

set_time_limit(120);
$INACTIVE = ['recalled', 'served', 'cleared', 'cancelled', 'canceled', 'quashed', 'withdrawn', 'satisfied', 'closed'];
function chuy_active(array $warrants, array $inactive): bool {
    foreach ($warrants as $w) { $st = strtolower((string)(is_array($w) ? ($w['status'] ?? '') : '')); $hit = false; foreach ($inactive as $i) if ($st !== '' && strpos($st, $i) !== false) $hit = true; if (!$hit) return true; }
    return false;
}
try {
    $res = chuy_lock(function () use ($citation, $last, $first, $dob, $license, $INACTIVE) {
        $p = new Portal();
        $r = court_check($p, $citation, $last, $first, $dob, $license);
        $cases = [];
        if (!empty($r['case_list'])) {
            // List mode (many matches): the tool already warrant-checked every non-closed case. Fast, no extra portal calls.
            foreach ($r['case_list'] as $l) {
                $w = is_array($l['warrant'] ?? null) ? $l['warrant'] : [];
                $note = (string)($l['note'] ?? '');
                $cases[] = ['case_number' => (string)($l['case_number'] ?? ''), 'status' => $note, 'style' => (string)($l['style'] ?? ''), 'case_closed' => stripos($note, 'closed') === 0,
                    'charges' => [], 'active_warrant' => (bool)($w['active'] ?? false), 'warrant_checked' => (bool)($w['checked'] ?? false), 'warrant_detail' => (string)($w['detail'] ?? ''), 'mode' => 'list'];
            }
            return ['cases' => $cases, 'mode' => 'list'];
        }
        foreach (($r['cases'] ?? []) as $c) {
            $info = $c['case_info'] ?? [];
            $status = (string)($info['status'] ?? '');
            $fta = ($info['fta_hold_date'] ?? '') !== '';
            foreach (($c['hearings'] ?? []) as $h) if (is_array($h) && !empty($h['fta'])) $fta = true;
            $bal = (float)str_replace(',', '', (string)(($c['balance']['case_total'] ?? '0') ?: '0'));
            $cases[] = ['case_number' => (string)($info['case_number'] ?? ''), 'status' => $status, 'style' => (string)($info['style'] ?? ''), 'case_closed' => stripos($status, 'closed') === 0,
                'charges' => chuy_charge_names($c['charges'] ?? []), 'active_warrant' => chuy_active($c['warrants'] ?? [], $INACTIVE), 'warrant_checked' => true, 'warrant_count' => count($c['warrants'] ?? []),
                'fta' => $fta, 'balance_due' => $bal, 'error' => $c['error'] ?? null, 'mode' => 'detail'];
        }
        return ['cases' => $cases, 'mode' => 'detail'];
    });
    $open = array_values(array_filter($res['cases'], fn($c) => !$c['case_closed']));
    echo json_encode(['ok' => true, 'court' => 'El Paso Municipal', 'found' => count($res['cases']), 'open' => count($open), 'with_warrant' => count(array_filter($open, fn($c) => $c['active_warrant'])), 'mode' => $res['mode'], 'cases' => $res['cases'], 'checked_at' => gmdate('c')], JSON_UNESCAPED_SLASHES);
} catch (Throwable $e) {
    http_response_code(502);
    echo json_encode(['ok' => false, 'error' => 'portal: ' . $e->getMessage()]);
}
