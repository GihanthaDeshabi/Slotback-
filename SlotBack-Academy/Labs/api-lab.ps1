# API lab for Windows PowerShell 5.1 or PowerShell 7. Needs "npm run practice" in another terminal.
#   powershell -ExecutionPolicy Bypass -File SlotBack-Academy\Labs\api-lab.ps1
# It signs in, replays Palm & Pine, works case SAL-1600 up to the first offer and shows three refusals.
# The password is asked for and never shown. Links and tokens are not printed.
param(
  [string]$Api = 'http://localhost:4200/api',
  [string]$Email = 'maya@palmandpine.example',
  [securestring]$Password
)
$ErrorActionPreference = 'Stop'
if (([uri]$Api).Host -notin 'localhost', '127.0.0.1') { throw 'This lab works only on this computer.' }
if (-not $Password) { $Password = Read-Host 'Practice password (see Private\Practice-Access.md)' -AsSecureString }
$plain = [Net.NetworkCredential]::new('', $Password).Password

# Sends one request. The session variable keeps the cookie, as a browser does.
$script:csrf = ''
function Send-Api([string]$Method, [string]$Path, $Body, [hashtable]$Headers = @{}) {
  $request = @{ Method = $Method; Uri = "$Api$Path"; WebSession = $script:session; UseBasicParsing = $true; Headers = @{ 'x-csrf-token' = $script:csrf } + $Headers }
  if ($null -ne $Body) { $request.Body = ($Body | ConvertTo-Json -Depth 5); $request.ContentType = 'application/json' }
  try {
    $answer = Invoke-WebRequest @request
    [pscustomobject]@{ Status = [int]$answer.StatusCode; Body = ($answer.Content | ConvertFrom-Json) }
  } catch {
    if (-not $_.Exception.Response) { throw }
    $text = $_.ErrorDetails.Message
    if (-not $text) { $text = [IO.StreamReader]::new($_.Exception.Response.GetResponseStream()).ReadToEnd() }
    [pscustomobject]@{ Status = [int]$_.Exception.Response.StatusCode; Body = ($text | ConvertFrom-Json) }
  }
}

'1. Without a session'
$script:session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$r = Send-Api GET '/overview'; "   $($r.Status) $($r.Body.code)"

'2. Sign in. The answer sets an HttpOnly cookie, and GET /auth/me gives the CSRF token'
$r = Send-Api POST '/auth/login' @{ email = $Email; password = $plain }; "   $($r.Status)"
if ($r.Status -ne 200) { throw $r.Body.message }
$me = (Send-Api GET '/auth/me').Body; "   $($me.user.name), $($me.role), $($me.studio.name)"

'3. A change without the CSRF token'
$r = Send-Api POST '/demo/clock' @{ action = 'PAUSE' }; "   $($r.Status) $($r.Body.code)"
$script:csrf = $me.csrfToken

'4. Replay the workspace, then find the 4:00 pm haircut'
$r = Send-Api POST '/demo/reset' @{ confirm = 'RESET' }; "   $($r.Status)"
$overview = (Send-Api GET '/overview').Body
$visit = $overview.calendar.appointments | Where-Object { $_.customerName -eq 'Ishan Cooray' -and $_.status -eq 'BOOKED' }
"   $($visit.customerName), $($visit.serviceName), $($visit.startsAt)"
"   Recovered sales: $($overview.metrics.sales.valueMinor) minor units"

'5. An outcome before the visit'
$r = Send-Api POST "/appointments/$($visit.id)/outcome" @{ outcome = 'ATTENDED'; paid = $true }; "   $($r.Status) $($r.Body.code)"

'6. Cancel and find a replacement, two times'
$first = Send-Api POST "/appointments/$($visit.id)/cancel" @{ findReplacement = $true }
$again = Send-Api POST "/appointments/$($visit.id)/cancel" @{ findReplacement = $true }
"   $($first.Status) repeated=$($first.Body.repeated), $($again.Status) repeated=$($again.Body.repeated), same opening: $($first.Body.openingId -eq $again.Body.openingId)"

'7. The recovery'
$detail = (Send-Api GET "/recoveries/$($first.Body.openingId)").Body
"   $($detail.status): offer to $($detail.customerName)"

'8. Ten minutes later'
$null = Send-Api POST '/demo/clock' @{ action = 'ADVANCE'; minutes = 10 }
$detail = (Send-Api GET "/recoveries/$($first.Body.openingId)").Body
foreach ($c in $detail.candidates) { "   $($c.customerName): $($c.code), $($c.reason)" }
"   Now with $($detail.customerName)"

'9. Confirming without an accepted offer'
$r = Send-Api POST "/recoveries/$($first.Body.openingId)/confirm" @{}; "   $($r.Status) $($r.Body.code)"

'10. Sign out. The old cookie no longer works'
$null = Send-Api POST '/auth/logout' @{}
$r = Send-Api GET '/overview'; "   $($r.Status) $($r.Body.code)"
