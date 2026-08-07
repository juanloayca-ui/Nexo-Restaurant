# =====================================================================
#  Nexo Restaurant — despliegue a internet, de una sola vez
#
#  QUE HACE:
#    1. Crea la base de datos en Cloudflare
#    2. Pega el identificador en wrangler.toml (las dos lineas)
#    3. Crea las tablas en esa base
#    4. Compila y sube el sistema
#    5. Te muestra la direccion final
#
#  COMO SE USA:
#    Abre PowerShell en esta carpeta y escribe:
#
#        npx wrangler login          <-- solo la primera vez
#        .\desplegar.ps1
#
#  Si algo falla, el script se detiene y te dice exactamente que pasa.
#  Se puede volver a correr las veces que quieras: si la base ya existe,
#  se salta ese paso y sigue.
# =====================================================================

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$NOMBRE_BASE = 'nexo_restaurant'
$TOML        = Join-Path $PSScriptRoot 'wrangler.toml'

function Paso($n, $texto) { Write-Host ""; Write-Host "[$n] $texto" -ForegroundColor Cyan }
function Bien($texto)     { Write-Host "    OK  $texto" -ForegroundColor Green }
function Alto($texto)     { Write-Host ""; Write-Host "  DETENIDO: $texto" -ForegroundColor Red; Write-Host ""; exit 1 }

Write-Host ""
Write-Host "=====================================================" -ForegroundColor Yellow
Write-Host "  NEXO RESTAURANT - Despliegue" -ForegroundColor Yellow
Write-Host "=====================================================" -ForegroundColor Yellow

# ---------------------------------------------------------------------
Paso 1 "Comprobando la sesion de Cloudflare"

$sesion = (npx wrangler whoami 2>&1 | Out-String)
if ($sesion -match 'not authenticated|You are not authenticated|No account') {
  Alto @"
No hay sesion de Cloudflare.

  Escribe esto primero, acepta en la ventana del navegador que se abre,
  y despues vuelve a correr este script:

      npx wrangler login
"@
}
Bien "sesion activa"

# ---------------------------------------------------------------------
Paso 2 "Buscando la base de datos '$NOMBRE_BASE'"

$idBase = $null

# ¿Ya esta puesta en wrangler.toml de una corrida anterior?
$contenido = Get-Content -LiteralPath $TOML -Raw
if ($contenido -match 'database_id\s*=\s*"([0-9a-f-]{30,})"') {
  $idBase = $Matches[1]
  Bien "ya estaba configurada ($idBase)"
}

if (-not $idBase) {
  # ¿Existe en la cuenta pero no en el archivo?
  $lista = (npx wrangler d1 list --json 2>&1 | Out-String)
  try {
    $bases = $lista | ConvertFrom-Json
    $encontrada = $bases | Where-Object { $_.name -eq $NOMBRE_BASE } | Select-Object -First 1
    if ($encontrada) { $idBase = $encontrada.uuid; Bien "existe en tu cuenta ($idBase)" }
  } catch { }
}

if (-not $idBase) {
  Write-Host "    creandola..."
  $salida = (npx wrangler d1 create $NOMBRE_BASE 2>&1 | Out-String)
  Write-Host $salida
  if ($salida -match 'database_id\s*=\s*"([0-9a-f-]{30,})"') { $idBase = $Matches[1] }
  elseif ($salida -match '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})') { $idBase = $Matches[1] }
  if (-not $idBase) {
    Alto @"
No pude leer el identificador de la base en la respuesta de Cloudflare.

  Mira el texto de arriba, busca la linea que dice   database_id = "..."
  y pega ese valor a mano en wrangler.toml, en LAS DOS lineas que hoy
  dicen PENDIENTE-crear-con-wrangler-d1-create. Despues vuelve a correr
  este script.
"@
  }
  Bien "base creada ($idBase)"
}

# ---------------------------------------------------------------------
Paso 3 "Escribiendo el identificador en wrangler.toml"

$antes = Get-Content -LiteralPath $TOML -Raw
$despues = $antes -replace 'database_id\s*=\s*"PENDIENTE[^"]*"', "database_id = `"$idBase`""
if ($despues -ne $antes) {
  Copy-Item -LiteralPath $TOML -Destination "$TOML.respaldo" -Force
  Set-Content -LiteralPath $TOML -Value $despues -Encoding utf8 -NoNewline
  Bien "actualizado (respaldo en wrangler.toml.respaldo)"
} else {
  Bien "ya estaba puesto, no hizo falta tocarlo"
}

if ((Get-Content -LiteralPath $TOML -Raw) -match 'PENDIENTE') {
  Alto "Quedaron lineas con PENDIENTE en wrangler.toml. Revisalo a mano."
}

# ---------------------------------------------------------------------
Paso 4 "Creando las tablas en la base de Cloudflare"

npx wrangler d1 migrations apply $NOMBRE_BASE --remote
if ($LASTEXITCODE -ne 0) { Alto "Fallo al crear las tablas. Mira el mensaje de arriba." }
Bien "tablas listas"

# ---------------------------------------------------------------------
Paso 5 "Compilando"

npm run build | Out-Null
if ($LASTEXITCODE -ne 0) { Alto "Fallo la compilacion." }
Bien "compilado"

# ---------------------------------------------------------------------
Paso 6 "Subiendo a Cloudflare Pages"

$deploy = (npx wrangler pages deploy 2>&1 | Out-String)
Write-Host $deploy
if ($LASTEXITCODE -ne 0) { Alto "Fallo la subida. Mira el mensaje de arriba." }

$url = $null
if ($deploy -match '(https://[a-z0-9\-\.]+\.pages\.dev)') { $url = $Matches[1] }

Write-Host ""
Write-Host "=====================================================" -ForegroundColor Green
Write-Host "  LISTO" -ForegroundColor Green
Write-Host "=====================================================" -ForegroundColor Green
if ($url) {
  Write-Host ""
  Write-Host "  Los meseros abren:   $url"       -ForegroundColor White
  Write-Host "  La cocina abre:      $url/cocina" -ForegroundColor White
  Write-Host ""
  Write-Host "  Guarda la de cocina como pagina de inicio en el" -ForegroundColor Gray
  Write-Host "  navegador de la tele, para no escribirla cada vez." -ForegroundColor Gray
} else {
  Write-Host "  Mira arriba la direccion que termina en .pages.dev" -ForegroundColor White
}
Write-Host ""
