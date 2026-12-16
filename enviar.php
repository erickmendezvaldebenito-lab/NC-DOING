<?php
/**
 * NC DOING · formulario de contacto. Se publica como public_html/enviar.php. PHP 7.4 a 8.4.
 *
 * POST: nombre*, apellido, telefono, correo*, mensaje*, consent*, sitio_web (trampa), t (ms desde que
 * cargó la página, o la hora de carga en ms), lang (es|en). Acepta formulario o JSON.
 * Responde JSON: {"ok":true} o {"ok":false,"error":"<codigo>"}. Códigos: metodo, origen, tamano, campos,
 * correo, largo, consentimiento, rapido, limite, envio.
 *
 * El correo real de ncdoing.cl está en Google Workspace y en este cPanel el dominio tiene enrutamiento
 * local, así que NO se usa mail(): se entrega por SMTP directo al MX del dominio de destino.
 * Privado (fuera de la web): ../nc-privado/config.php, mensajes/AAAA-MM.jsonl y enviar.log.
 */

@ini_set('display_errors', '0');
@ini_set('html_errors', '0');
@date_default_timezone_set('America/Santiago');

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

$NC_PRIVADO = dirname(__DIR__) . '/nc-privado';

function nc_responder($codigo, $datos)
{
    http_response_code($codigo);
    echo json_encode($datos);
    exit;
}

function nc_error($codigo, $error)
{
    nc_responder($codigo, array('ok' => false, 'error' => $error));
}

function nc_log($texto)
{
    global $NC_PRIVADO;
    $ruta = $NC_PRIVADO . '/enviar.log';
    if (@is_file($ruta) && @filesize($ruta) > 1048576) {
        @rename($ruta, $ruta . '.1');
    }
    $linea = date('Y-m-d H:i:s') . ' ' . preg_replace('/[\r\n\x00]+/', ' ', (string) $texto) . "\n";
    @file_put_contents($ruta, $linea, FILE_APPEND | LOCK_EX);
}

/** Largo en caracteres, con o sin mbstring. Devuelve -1 si no es UTF-8 válido. */
function nc_largo($s)
{
    $n = preg_match_all('/./su', $s, $m);
    return $n === false ? -1 : $n;
}

function nc_campo($datos, $nombre)
{
    if (!isset($datos[$nombre]) || !is_scalar($datos[$nombre])) {
        return '';
    }
    return trim((string) $datos[$nombre]);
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

/** Clave de la IP para el límite (IPv6 se agrupa por /64). No se guarda la IP en claro. */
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
    return substr(hash('sha256', 'nc-enviar|' . ($bin === false ? $ip : bin2hex($bin))), 0, 32);
}

/** Anota un envío y dice si la IP sigue bajo el máximo por hora. */
function nc_dentro_del_limite($maximo, $ventana)
{
    global $NC_PRIVADO;
    $fp = @fopen($NC_PRIVADO . '/limite-enviar.json', 'c+');
    if (!$fp) {
        nc_log('no se pudo abrir limite-enviar.json');
        return false;
    }
    if (!flock($fp, LOCK_EX)) {
        fclose($fp);
        nc_log('no se pudo bloquear limite-enviar.json');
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
            if (is_int($m) && $m > $ahora - $ventana) {
                $vivas[] = $m;
            }
        }
        if ($vivas) {
            $limpio[$k] = $vivas;
        }
    }
    $clave = nc_ip_clave();
    $cuantos = isset($limpio[$clave]) ? count($limpio[$clave]) : 0;
    $pasa = $cuantos < $maximo;
    if ($pasa) {
        $limpio[$clave][] = $ahora;
    }
    rewind($fp);
    ftruncate($fp, 0);
    fwrite($fp, json_encode((object) $limpio));
    fflush($fp);
    flock($fp, LOCK_UN);
    fclose($fp);
    return $pasa;
}

/** Palabra codificada RFC 2047 (UTF-8, base64), partida sin cortar caracteres. */
function nc_codificar_cabecera($texto)
{
    $trozos = array();
    $actual = '';
    preg_match_all('/./su', $texto, $m);
    foreach ($m[0] as $c) {
        if (strlen($actual) + strlen($c) > 39) {
            $trozos[] = $actual;
            $actual = '';
        }
        $actual .= $c;
    }
    if ($actual !== '') {
        $trozos[] = $actual;
    }
    if (!$trozos) {
        return '';
    }
    $palabras = array();
    foreach ($trozos as $t) {
        $palabras[] = '=?UTF-8?B?' . base64_encode($t) . '?=';
    }
    return implode("\r\n ", $palabras);
}

/** Lee una respuesta SMTP, incluidas las de varias líneas (250-... / 250 ...). */
function nc_smtp_leer($fp)
{
    $lineas = array();
    for ($i = 0; $i < 200; $i++) {
        $l = fgets($fp, 2048);
        if ($l === false) {
            $info = stream_get_meta_data($fp);
            throw new RuntimeException(!empty($info['timed_out']) ? 'tiempo de espera agotado al leer' : 'conexión cerrada al leer');
        }
        $l = rtrim($l, "\r\n");
        $lineas[] = $l;
        if (preg_match('/^\d{3}(?: |$)/', $l)) {
            return array((int) substr($l, 0, 3), implode(' | ', $lineas), $lineas);
        }
        if (!preg_match('/^\d{3}-/', $l)) {
            throw new RuntimeException('respuesta SMTP inesperada: ' . substr($l, 0, 200));
        }
    }
    throw new RuntimeException('respuesta SMTP demasiado larga');
}

function nc_smtp_escribir($fp, $datos)
{
    $total = strlen($datos);
    $hecho = 0;
    while ($hecho < $total) {
        $n = @fwrite($fp, substr($datos, $hecho, 8192));
        if ($n === false || $n === 0) {
            throw new RuntimeException('no se pudo escribir en la conexión SMTP');
        }
        $hecho += $n;
    }
}

function nc_smtp_orden($fp, $orden, $esperados)
{
    nc_smtp_escribir($fp, $orden . "\r\n");
    $r = nc_smtp_leer($fp);
    if (!in_array($r[0], $esperados, true)) {
        $verbo = strtok($orden, ' ');
        throw new RuntimeException($verbo . ' -> ' . $r[1], $r[0]);
    }
    return $r;
}

/** Servidores MX del dominio, por prioridad. */
function nc_mx($dominio)
{
    $hosts = array();
    $registros = function_exists('dns_get_record') ? @dns_get_record($dominio, DNS_MX) : false;
    if (is_array($registros) && $registros) {
        usort($registros, function ($a, $b) {
            return (int) $a['pri'] - (int) $b['pri'];
        });
        foreach ($registros as $r) {
            if (!empty($r['target'])) {
                $hosts[] = rtrim(strtolower($r['target']), '.');
            }
        }
    } elseif (function_exists('getmxrr')) {
        $h = array();
        $p = array();
        if (@getmxrr($dominio, $h, $p) && $h) {
            array_multisort($p, SORT_NUMERIC, $h);
            foreach ($h as $x) {
                $hosts[] = rtrim(strtolower($x), '.');
            }
        }
    }
    // Google Workspace publica smtp.google.com como único MX, pero desde este hosting esa dirección
    // no responde en el puerto 25: se prueban antes los MX clásicos de Google, que entregan al mismo buzón.
    if (in_array('smtp.google.com', $hosts, true)) {
        $hosts = array_merge(array('aspmx.l.google.com', 'alt1.aspmx.l.google.com'), $hosts);
    }
    return array_slice(array_values(array_unique($hosts)), 0, 3);
}

/**
 * Entrega $mensaje a $destino por SMTP directo. Devuelve null si el servidor lo aceptó,
 * o el motivo técnico del fallo.
 */
function nc_smtp_entregar($remitente, $destino, $mensaje)
{
    $dominio = substr(strrchr($destino, '@'), 1);
    $hosts = nc_mx($dominio);
    if (!$hosts) {
        return 'sin registros MX para ' . $dominio;
    }
    $inicio = time();
    $motivos = array();
    foreach ($hosts as $host) {
        if (time() - $inicio > 25) {
            $motivos[] = 'se acabó el tiempo total';
            break;
        }
        // Por IPv4: Google rechaza correo por IPv6 desde servidores sin registro PTR.
        $ctx = stream_context_create(array('socket' => array('bindto' => '0.0.0.0:0'), 'ssl' => array(
            'verify_peer' => true,
            'verify_peer_name' => true,
            'allow_self_signed' => false,
            'peer_name' => $host,
            'SNI_enabled' => true,
        )));
        $errno = 0;
        $errstr = '';
        $fp = @stream_socket_client('tcp://' . $host . ':25', $errno, $errstr, 8, STREAM_CLIENT_CONNECT, $ctx);
        if (!$fp) {
            $motivos[] = $host . ': no conecta (' . $errno . ' ' . $errstr . ')';
            continue;
        }
        stream_set_timeout($fp, 10);
        $enDatos = false;
        try {
            $saludo = nc_smtp_leer($fp);
            if ($saludo[0] !== 220) {
                throw new RuntimeException('saludo -> ' . $saludo[1], $saludo[0]);
            }
            // Si cPanel desvía el puerto 25 a su propio Exim, el correo terminaría en un buzón local.
            $propio = strtolower((string) gethostname());
            $banner = strtolower($saludo[2][0]);
            if ($propio !== '' && preg_match('/^220[ -]' . preg_quote($propio, '/') . '(?![a-z0-9.-])/', $banner)) {
                throw new RuntimeException('el puerto 25 está desviado al servidor local: ' . $saludo[1]);
            }
            $ehlo = nc_smtp_orden($fp, 'EHLO www.ncdoing.cl', array(250));
            $tls = false;
            foreach ($ehlo[2] as $linea) {
                if (preg_match('/^250[ -]STARTTLS\s*$/i', $linea)) {
                    $tls = true;
                }
            }
            if ($tls) {
                nc_smtp_orden($fp, 'STARTTLS', array(220));
                $metodo = STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT;
                if (defined('STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT')) {
                    $metodo |= constant('STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT');
                }
                $ok = @stream_socket_enable_crypto($fp, true, $metodo);
                if ($ok !== true) {
                    $e = error_get_last();
                    throw new RuntimeException('falló TLS o el certificado no corresponde a ' . $host . ($e ? ': ' . $e['message'] : ''));
                }
                nc_smtp_orden($fp, 'EHLO www.ncdoing.cl', array(250));
            }
            nc_smtp_orden($fp, 'MAIL FROM:<' . $remitente . '>', array(250));
            nc_smtp_orden($fp, 'RCPT TO:<' . $destino . '>', array(250, 251));
            nc_smtp_orden($fp, 'DATA', array(354));
            $cuerpo = preg_replace('/^\./m', '..', $mensaje);
            if (substr($cuerpo, -2) !== "\r\n") {
                $cuerpo .= "\r\n";
            }
            nc_smtp_escribir($fp, $cuerpo);
            $enDatos = true;
            nc_smtp_orden($fp, '.', array(250));
            @fwrite($fp, "QUIT\r\n");
            @fclose($fp);
            return null;
        } catch (Exception $ex) {
            @fclose($fp);
            $motivos[] = $host . ': ' . $ex->getMessage();
            $smtp = (int) $ex->getCode();
            // Rechazo definitivo (5xx), o corte después de entregar el cuerpo: no se prueba otro MX
            // (en el segundo caso podría llegar duplicado).
            if (($smtp >= 500 && $smtp < 600) || $enDatos) {
                break;
            }
        }
    }
    return implode(' ; ', $motivos);
}

function nc_guardar_copia($registro)
{
    global $NC_PRIVADO;
    $dir = $NC_PRIVADO . '/mensajes';
    if (!is_dir($dir)) {
        @mkdir($dir, 0700, true);
    }
    $opciones = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES;
    $linea = json_encode($registro, $opciones);
    if ($linea === false) {
        return false;
    }
    return @file_put_contents($dir . '/' . date('Y-m') . '.jsonl', $linea . "\n", FILE_APPEND | LOCK_EX) !== false;
}

// ------------------------------------------------------------------ petición

$metodoHttp = isset($_SERVER['REQUEST_METHOD']) ? $_SERVER['REQUEST_METHOD'] : '';
if ($metodoHttp !== 'POST') {
    header('Allow: POST');
    nc_error(405, 'metodo');
}

$origen = isset($_SERVER['HTTP_ORIGIN']) ? (string) $_SERVER['HTTP_ORIGIN'] : '';
$referer = isset($_SERVER['HTTP_REFERER']) ? (string) $_SERVER['HTTP_REFERER'] : '';
if ($origen !== '') {
    if (!nc_host_permitido($origen)) {
        nc_error(403, 'origen');
    }
} elseif ($referer === '' || !nc_host_permitido($referer)) {
    nc_error(403, 'origen');
}

$largoCuerpo = isset($_SERVER['CONTENT_LENGTH']) ? (int) $_SERVER['CONTENT_LENGTH'] : 0;
if ($largoCuerpo > 65536) {
    nc_error(413, 'tamano');
}

$datos = $_POST;
$tipo = isset($_SERVER['CONTENT_TYPE']) ? strtolower((string) $_SERVER['CONTENT_TYPE']) : '';
if (strpos($tipo, 'application/json') === 0) {
    $crudo = (string) file_get_contents('php://input', false, null, 0, 65537);
    if (strlen($crudo) > 65536) {
        nc_error(413, 'tamano');
    }
    $datos = json_decode($crudo, true);
    if (!is_array($datos)) {
        nc_error(400, 'campos');
    }
}

// Trampa: un campo que las personas no ven. Si viene lleno, se responde como si todo hubiera salido bien.
if (nc_campo($datos, 'sitio_web') !== '') {
    nc_responder(200, array('ok' => true));
}

$t = nc_campo($datos, 't');
if (!preg_match('/^\d{1,16}(\.\d+)?$/', $t)) {
    nc_error(400, 'rapido');
}
$t = (float) $t;
$transcurrido = $t > 100000000000 ? (microtime(true) * 1000 - $t) : $t;
if ($transcurrido < 3000) {
    nc_error(400, 'rapido');
}

$nombre = nc_campo($datos, 'nombre');
$apellido = nc_campo($datos, 'apellido');
$telefono = nc_campo($datos, 'telefono');
$correo = nc_campo($datos, 'correo');
$mensaje = nc_campo($datos, 'mensaje');
$lang = nc_campo($datos, 'lang') === 'en' ? 'en' : 'es';
$consent = isset($datos['consent']) ? $datos['consent'] : '';
$consent = $consent === true || $consent === 1 || in_array(strtolower(is_scalar($consent) ? (string) $consent : ''), array('on', '1', 'true', 'yes', 'si', 'sí'), true);

if ($nombre === '' || $correo === '' || $mensaje === '') {
    nc_error(400, 'campos');
}
if (!$consent) {
    nc_error(400, 'consentimiento');
}
// Inyección de cabeceras: los campos de una línea no pueden traer saltos ni caracteres de control.
foreach (array($nombre, $apellido, $telefono, $correo) as $v) {
    if (preg_match('/[\x00-\x1F\x7F]/', $v)) {
        nc_error(400, 'campos');
    }
}
$mensaje = str_replace(array("\r\n", "\r"), "\n", $mensaje);
$mensaje = str_replace("\0", '', $mensaje);
foreach (array(array($nombre, 120), array($apellido, 120), array($telefono, 40), array($correo, 254), array($mensaje, 6000)) as $par) {
    $n = nc_largo($par[0]);
    if ($n < 0) {
        nc_error(400, 'campos');
    }
    if ($n > $par[1]) {
        nc_error(400, 'largo');
    }
}
if (filter_var($correo, FILTER_VALIDATE_EMAIL) === false || preg_match('/[<>",;\s]/', $correo)) {
    nc_error(400, 'correo');
}

if (!is_dir($NC_PRIVADO)) {
    @mkdir($NC_PRIVADO, 0700, true);
}

$config = array();
$rutaConfig = $NC_PRIVADO . '/config.php';
if (is_file($rutaConfig)) {
    $c = include $rutaConfig;
    if (is_array($c)) {
        $config = $c;
    }
}
$destino = !empty($config['destino']) ? (string) $config['destino'] : 'contacto@ncdoing.cl';
$remitente = !empty($config['remitente']) ? (string) $config['remitente'] : 'web@ncdoing.cl';
if (filter_var($destino, FILTER_VALIDATE_EMAIL) === false || filter_var($remitente, FILTER_VALIDATE_EMAIL) === false) {
    nc_log('config.php: destino o remitente no es un correo válido');
    nc_error(503, 'envio');
}

if (!nc_dentro_del_limite(5, 3600)) {
    header('Retry-After: 3600');
    nc_error(429, 'limite');
}

$persona = trim($nombre . ' ' . $apellido);
$texto = "Mensaje enviado desde el formulario de www.ncdoing.cl\n\n"
    . 'Nombre: ' . $persona . "\n"
    . 'Correo: ' . $correo . "\n"
    . 'Teléfono: ' . ($telefono !== '' ? $telefono : '(no lo indicó)') . "\n"
    . 'Idioma de la página: ' . ($lang === 'en' ? 'inglés' : 'español') . "\n"
    . 'Fecha: ' . date('d-m-Y H:i') . " (hora de Chile)\n\n"
    . "Mensaje:\n" . $mensaje . "\n\n"
    . "--\nPara contestarle, responde este correo: llega a " . $correo . "\n";

$dominioRemitente = substr(strrchr($remitente, '@'), 1);
try {
    $idAzar = bin2hex(random_bytes(16));
} catch (Exception $e) {
    $idAzar = md5(uniqid('', true));
}
$cabeceras = array(
    'Date: ' . date('r'),
    'From: ' . nc_codificar_cabecera('Sitio web NC DOING') . ' <' . $remitente . '>',
    'To: <' . $destino . '>',
    'Reply-To: ' . nc_codificar_cabecera($persona) . "\r\n <" . $correo . '>',
    'Subject: ' . nc_codificar_cabecera('Contacto web: ' . $persona),
    'Message-ID: <' . $idAzar . '@' . $dominioRemitente . '>',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
);
$crlf = str_replace("\n", "\r\n", $texto);
$correoCompleto = implode("\r\n", $cabeceras) . "\r\n\r\n" . chunk_split(base64_encode($crlf), 76, "\r\n");

@set_time_limit(60);
@ignore_user_abort(true);
try {
    $fallo = nc_smtp_entregar($remitente, $destino, $correoCompleto);
} catch (Throwable $e) {
    $fallo = get_class($e) . ': ' . $e->getMessage();
}

$guardado = nc_guardar_copia(array(
    'fecha' => date('c'),
    'nombre' => $nombre,
    'apellido' => $apellido,
    'telefono' => $telefono,
    'correo' => $correo,
    'mensaje' => $mensaje,
    'consent' => true,
    'lang' => $lang,
    'resultado' => $fallo === null ? 'entregado' : 'fallo',
));
if (!$guardado) {
    nc_log('no se pudo guardar la copia en mensajes/');
}

if ($fallo !== null) {
    nc_log('entrega fallida: ' . $fallo);
    nc_error(503, 'envio');
}
nc_responder(200, array('ok' => true));
