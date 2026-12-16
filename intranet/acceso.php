<?php
/**
 * NC DOING · acceso a la intranet. Se publica como public_html/intranet/acceso.php. PHP 7.4 a 8.4.
 *
 *   GET  acceso.php?estado   -> {"servidor":true,"sesion":true|false}
 *   POST acceso.php          -> campo «clave»; {"ok":true} y cookie de sesión, o 401 / 429
 *   GET  acceso.php?f=NOMBRE -> meta.json, indice.bin o <24 hex>.bin, solo con sesión (si no, 401)
 *   POST acceso.php?salir    -> cierra la sesión
 *
 * Los archivos (ya cifrados) viven fuera de la web, en ../../nc-privado/intranet/. Uno grande puede
 * venir partido como NOMBRE.part000, NOMBRE.part001, ...: se envían concatenados en orden.
 * La clave se compara con 'intranet' => ['iter', 'sal', 'hash'] de ../../nc-privado/config.php
 * (lo genera _fuente/servidor/hash-clave.mjs).
 */

@ini_set('display_errors', '0');
@ini_set('html_errors', '0');

$NC_PRIVADO = dirname(__DIR__, 2) . '/nc-privado';
define('NC_DURACION', 43200);
define('NC_MAX_FALLOS', 10);
define('NC_VENTANA', 900);

function nc_json($codigo, $datos)
{
    http_response_code($codigo);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($datos);
    exit;
}

function nc_config_intranet()
{
    global $NC_PRIVADO;
    $ruta = $NC_PRIVADO . '/config.php';
    if (!is_file($ruta)) {
        return null;
    }
    $c = include $ruta;
    if (!is_array($c) || !isset($c['intranet']) || !is_array($c['intranet'])) {
        return null;
    }
    $i = $c['intranet'];
    if (empty($i['iter']) || (int) $i['iter'] < 100000 || empty($i['sal']) || empty($i['hash'])) {
        return null;
    }
    $sal = (string) $i['sal'];
    $hash = strtolower((string) $i['hash']);
    if (!preg_match('/\A(?:[0-9a-fA-F]{2}){8,}\z/', $sal) || !preg_match('/\A[0-9a-f]{64}\z/', $hash)) {
        return null;
    }
    return array('iter' => (int) $i['iter'], 'sal' => hex2bin($sal), 'hash' => $hash);
}

function nc_host_permitido($url)
{
    $p = @parse_url($url);
    if (!is_array($p) || empty($p['scheme']) || empty($p['host'])) {
        return false;
    }
    $esquema = strtolower($p['scheme']);
    if ($esquema !== 'https' && $esquema !== 'http') {
        return false;
    }
    $host = strtolower($p['host']);
    return $host === 'ncdoing.cl' || $host === 'www.ncdoing.cl';
}

function nc_exigir_origen()
{
    $origen = isset($_SERVER['HTTP_ORIGIN']) ? (string) $_SERVER['HTTP_ORIGIN'] : '';
    $referer = isset($_SERVER['HTTP_REFERER']) ? (string) $_SERVER['HTTP_REFERER'] : '';
    $bien = $origen !== '' ? nc_host_permitido($origen) : ($referer !== '' && nc_host_permitido($referer));
    if (!$bien) {
        nc_json(403, array('ok' => false, 'error' => 'origen'));
    }
}

/** Huella de la clave vigente: si se cambia la clave, las sesiones abiertas dejan de servir. */
function nc_huella($cfg)
{
    return substr(hash('sha256', 'nc-sesion|' . $cfg['hash']), 0, 24);
}

function nc_sesion_abrir()
{
    global $NC_PRIVADO;
    $dir = $NC_PRIVADO . '/sesiones';
    if (!is_dir($dir)) {
        @mkdir($dir, 0700, true);
    }
    if (is_dir($dir) && is_writable($dir)) {
        session_save_path($dir);
    }
    @ini_set('session.use_strict_mode', '1');
    @ini_set('session.use_cookies', '1');
    @ini_set('session.use_only_cookies', '1');
    @ini_set('session.use_trans_sid', '0');
    @ini_set('session.gc_maxlifetime', (string) NC_DURACION);
    @ini_set('session.gc_probability', '1');
    @ini_set('session.gc_divisor', '100');
    session_cache_limiter('');
    session_name('nc_intranet');
    session_set_cookie_params(array(
        'lifetime' => NC_DURACION,
        'path' => '/intranet/',
        'secure' => true,
        'httponly' => true,
        'samesite' => 'Strict',
    ));
    return @session_start();
}

/** ¿Hay sesión válida? No crea sesión a quien llega sin cookie, y suelta el bloqueo enseguida. */
function nc_sesion_valida($cfg)
{
    if (empty($_COOKIE['nc_intranet']) || $cfg === null) {
        return false;
    }
    if (!nc_sesion_abrir()) {
        return false;
    }
    $ok = !empty($_SESSION['ok'])
        && isset($_SESSION['desde'], $_SESSION['huella'])
        && time() - (int) $_SESSION['desde'] < NC_DURACION
        && hash_equals(nc_huella($cfg), (string) $_SESSION['huella']);
    session_write_close();
    return $ok;
}

function nc_ip_clave()
{
    $ip = isset($_SERVER['REMOTE_ADDR']) ? (string) $_SERVER['REMOTE_ADDR'] : '';
    $bin = @inet_pton($ip);
    if ($bin !== false && strlen($bin) === 16) {
        if (substr($bin, 0, 12) === "\0\0\0\0\0\0\0\0\0\0\xff\xff") {
            $bin = substr($bin, 12);
        } else {
            $bin = substr($bin, 0, 8);
        }
    }
    return substr(hash('sha256', 'nc-intranet|' . ($bin === false ? $ip : bin2hex($bin))), 0, 32);
}

/**
 * Cuenta de intentos fallidos por IP, bajo flock. Con $accion 'reservar' anota el intento antes de
 * comprobar la clave (así varias peticiones en paralelo no se saltan el máximo) y devuelve false si
 * ya no quedan; con 'limpiar' borra la cuenta después de acertar.
 */
function nc_intentos($accion)
{
    global $NC_PRIVADO;
    if (!is_dir($NC_PRIVADO)) {
        return false;
    }
    $fp = @fopen($NC_PRIVADO . '/limite-intranet.json', 'c+');
    if (!$fp) {
        return false;
    }
    if (!flock($fp, LOCK_EX)) {
        fclose($fp);
        return false;
    }
    $todo = json_decode((string) stream_get_contents($fp), true);
    if (!is_array($todo)) {
        $todo = array();
    }
    $ahora = time();
    $limpio = array();
    foreach ($todo as $k => $marcas) {
        if (!is_array($marcas)) {
            continue;
        }
        $vivas = array();
        foreach ($marcas as $m) {
            if (is_int($m) && $m > $ahora - NC_VENTANA) {
                $vivas[] = $m;
            }
        }
        if ($vivas) {
            $limpio[$k] = $vivas;
        }
    }
    $clave = nc_ip_clave();
    $resultado = true;
    if ($accion === 'limpiar') {
        unset($limpio[$clave]);
    } elseif (isset($limpio[$clave]) && count($limpio[$clave]) >= NC_MAX_FALLOS) {
        $resultado = false;
    } else {
        $limpio[$clave][] = $ahora;
    }
    rewind($fp);
    ftruncate($fp, 0);
    fwrite($fp, json_encode((object) $limpio));
    fflush($fp);
    flock($fp, LOCK_UN);
    fclose($fp);
    return $resultado;
}

/** Rutas del archivo pedido: él mismo, o sus partes en orden. Lista vacía si no existe. */
function nc_trozos($dir, $nombre)
{
    $entero = $dir . '/' . $nombre;
    if (is_file($entero)) {
        return array($entero);
    }
    $partes = array();
    for ($i = 0; $i < 1000; $i++) {
        $p = $entero . sprintf('.part%03d', $i);
        if (!is_file($p)) {
            break;
        }
        $partes[] = $p;
    }
    return $partes;
}

function nc_enviar_archivo($nombre, $soloCabeceras)
{
    global $NC_PRIVADO;
    $trozos = nc_trozos($NC_PRIVADO . '/intranet', $nombre);
    if (!$trozos) {
        nc_json(404, array('ok' => false, 'error' => 'no-existe'));
    }
    $abiertos = array();
    $total = 0;
    foreach ($trozos as $ruta) {
        $h = @fopen($ruta, 'rb');
        $st = $h ? fstat($h) : false;
        if (!$h || $st === false) {
            nc_json(500, array('ok' => false, 'error' => 'lectura'));
        }
        $abiertos[] = array($h, (int) $st['size']);
        $total += (int) $st['size'];
    }
    @ini_set('zlib.output_compression', '0');
    @set_time_limit(0);
    while (ob_get_level() > 0) {
        if (!@ob_end_clean()) {
            break;
        }
    }
    http_response_code(200);
    header('Content-Type: ' . ($nombre === 'meta.json' ? 'application/json; charset=utf-8' : 'application/octet-stream'));
    header('Content-Length: ' . $total);
    header('Cache-Control: private, no-store');
    if ($soloCabeceras) {
        exit;
    }
    foreach ($abiertos as $par) {
        $quedan = $par[1];
        while ($quedan > 0) {
            $b = fread($par[0], min(262144, $quedan));
            if ($b === false || $b === '') {
                exit;
            }
            echo $b;
            flush();
            if (connection_aborted()) {
                exit;
            }
            $quedan -= strlen($b);
        }
        fclose($par[0]);
    }
    exit;
}

// ------------------------------------------------------------------ petición

$metodo = isset($_SERVER['REQUEST_METHOD']) ? $_SERVER['REQUEST_METHOD'] : '';
$cfg = nc_config_intranet();

if ($cfg === null) {
    nc_json(503, array('servidor' => false, 'ok' => false, 'error' => 'config'));
}

if ($metodo === 'GET' || $metodo === 'HEAD') {
    if (isset($_GET['estado'])) {
        nc_json(200, array('servidor' => true, 'sesion' => nc_sesion_valida($cfg)));
    }
    if (isset($_GET['f'])) {
        $f = is_string($_GET['f']) ? $_GET['f'] : '';
        if (!nc_sesion_valida($cfg)) {
            nc_json(401, array('ok' => false, 'error' => 'sesion'));
        }
        if ($f !== 'meta.json' && $f !== 'indice.bin' && !preg_match('/\A[a-f0-9]{24}\.bin\z/', $f)) {
            nc_json(404, array('ok' => false, 'error' => 'no-existe'));
        }
        nc_enviar_archivo($f, $metodo === 'HEAD');
    }
    nc_json(400, array('ok' => false, 'error' => 'peticion'));
}

if ($metodo === 'POST') {
    nc_exigir_origen();

    if (isset($_GET['salir'])) {
        if (!empty($_COOKIE['nc_intranet']) && nc_sesion_abrir()) {
            $_SESSION = array();
            session_destroy();
        }
        setcookie('nc_intranet', '', array(
            'expires' => time() - 3600,
            'path' => '/intranet/',
            'secure' => true,
            'httponly' => true,
            'samesite' => 'Strict',
        ));
        nc_json(200, array('ok' => true));
    }

    $clave = isset($_POST['clave']) && is_string($_POST['clave']) ? trim($_POST['clave']) : '';
    if ($clave === '' || strlen($clave) > 1024) {
        nc_json(401, array('ok' => false, 'error' => 'clave'));
    }
    if (class_exists('Normalizer')) {
        $n = Normalizer::normalize($clave, Normalizer::FORM_C);
        if (is_string($n)) {
            $clave = $n;
        }
    }
    if (!nc_intentos('reservar')) {
        header('Retry-After: ' . NC_VENTANA);
        nc_json(429, array('ok' => false, 'error' => 'limite'));
    }
    $calculado = bin2hex(hash_pbkdf2('sha256', $clave, $cfg['sal'], $cfg['iter'], 32, true));
    if (!hash_equals($cfg['hash'], $calculado)) {
        nc_json(401, array('ok' => false, 'error' => 'clave'));
    }
    nc_intentos('limpiar');
    if (!nc_sesion_abrir()) {
        nc_json(500, array('ok' => false, 'error' => 'sesion'));
    }
    session_regenerate_id(true);
    $_SESSION = array('ok' => true, 'desde' => time(), 'huella' => nc_huella($cfg));
    session_write_close();
    nc_json(200, array('ok' => true));
}

header('Allow: GET, HEAD, POST');
nc_json(405, array('ok' => false, 'error' => 'metodo'));
