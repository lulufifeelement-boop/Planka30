<?php
/* PLANK 30: общая база участников для обычного хостинга с PHP 7.4+. */
declare(strict_types=1);
const DATA_FILE = __DIR__ . '/plank30-data.php';
const GUARD = "<?php http_response_code(404); exit; ?>\n";
const LIMIT = 45000;
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type');
header('Cache-Control: no-store');
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method === 'OPTIONS') { http_response_code(204); exit; }
if ($method !== 'POST') reply(['ok' => true, 'app' => 'plank30']);
$q = json_decode((string) file_get_contents('php://input', false, null, 0, 200000));
if (!is_object($q) || ($q->app ?? null) !== 'plank30') reply(['ok' => false, 'error' => 'bad']);
$file = @fopen(DATA_FILE, 'c+');
if (!$file || !flock($file, LOCK_EX)) reply(['ok' => false, 'error' => 'server']);
$raw = (string) stream_get_contents($file);
$db = $raw === '' ? [] : json_decode(substr($raw, strlen(GUARD)), true);
if (!is_array($db)) reply(['ok' => false, 'error' => 'server']);
[$answer, $changed] = handle($q, $db);
if ($changed) {
  $out = GUARD . json_encode($db, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
  rewind($file);
  if (!ftruncate($file, 0) || fwrite($file, $out) !== strlen($out)) reply(['ok' => false, 'error' => 'server']);
  fflush($file);
}
flock($file, LOCK_UN); fclose($file); reply($answer);
function handle(object $q, array &$db): array {
  $team = clean($q->team ?? null, 32); $name = clean($q->name ?? null, 24);
  if ($team === '' || $name === '') return [['ok' => false, 'error' => 'bad'], false];
  $key = json_encode([mb_strtolower($team), mb_strtolower($name)], JSON_UNESCAPED_UNICODE);
  $row = $db[$key] ?? null;
  $pin = isset($q->pin) && is_string($q->pin) ? $q->pin : '';
  $token = isset($q->token) && is_string($q->token) ? $q->token : '';
  if ($row) {
    $known = ($token !== '' && hash_equals($row['token'], $token)) || ($pin !== '' && password_verify($pin, $row['pass']));
    if (!$known) return [['ok' => false, 'error' => 'auth'], false];
  }
  $action = $q->action ?? '';
  if ($action === 'leave') { unset($db[$key]); return [['ok' => true], (bool) $row]; }
  if ($action !== 'sync') return [['ok' => false, 'error' => 'bad'], false];
  $changed = false;
  if (!$row) {
    if ($pin === '') return [['ok' => false, 'error' => 'gone'], false];
    if (mb_strlen($pin) < 4) return [['ok' => false, 'error' => 'bad'], false];
    $row = ['team'=>$team,'name'=>$name,'pass'=>password_hash($pin, PASSWORD_DEFAULT),
      'token'=>bin2hex(random_bytes(16)),'rev'=>0,'summary'=>'','data'=>''];
    $changed = true;
  }
  if ($row['data'] !== '' && ($q->rev ?? null) !== $row['rev'])
    return [['ok'=>false,'error'=>'conflict','rev'=>$row['rev'],'token'=>$row['token'],'data'=>json_decode($row['data'])], false];
  if (isset($q->data) && is_object($q->data)) {
    $data = json_encode($q->data, JSON_UNESCAPED_UNICODE);
    $summary = json_encode($q->summary ?? new stdClass(), JSON_UNESCAPED_UNICODE);
    if (strlen($data) > LIMIT || strlen($summary) > LIMIT) return [['ok'=>false,'error'=>'big'], false];
    $row['rev']++; $row['data']=$data; $row['summary']=$summary; $row['updated']=date('c'); $changed=true;
  }
  $db[$key] = $row; $members = [];
  foreach ($db as $k => $m) {
    if (mb_strtolower($m['team']) !== mb_strtolower($team)) continue;
    $members[] = ['name'=>$m['name'],'summary'=>json_decode($m['summary'] ?: '{}'),'you'=>$k === $key];
  }
  return [['ok'=>true,'rev'=>$row['rev'],'token'=>$row['token'],'members'=>$members], $changed];
}
function clean($value, int $max): string {
  if (!is_string($value)) return '';
  $value = preg_replace(['/[\x00-\x1f\x7f]/u','/\s+/u','/^[\s=+\-@\']+/u'], [' ',' ',''], $value);
  return $value === null ? '' : trim(mb_substr($value, 0, $max));
}
function reply(array $body): void { echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); exit; }
