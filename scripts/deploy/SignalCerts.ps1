<#
  SignalCerts.ps1

  The two names the voice and chat signaling proxy serves, where their
  certificates lie on the box and how one is read. Dot-source it:

      . (Join-Path $Here 'SignalCerts.ps1')

  Two scripts send this to the box: Install-SignalProxy.ps1, which puts a
  certificate in, and Renew-SignalCerts.ps1, which gets the next one (#6574).
#>

# Box-side text: $names and Read-Pair. $root is the proxy's folder.
function Get-ThornswoodSignalCertScript {
    return @'
$names = @(
  @{ Host = 'dev-signal.thornswood.net';  Crt = 'tls.crt';      Key = 'tls.key' },
  @{ Host = 'main-signal.thornswood.net'; Crt = 'main-tls.crt'; Key = 'main-tls.key' }
)
# The certificate and key at these paths, for this name: when it began and
# ends, or why it cannot be used. Neither is ever shown.
function Read-Pair([string]$Crt, [string]$Key, [string]$Name) {
    foreach ($p in $Crt, $Key) { if (-not (Test-Path -LiteralPath $p)) { return @{ Ends = $null; Why = 'there is no ' + (Split-Path -Leaf $p) } } }
    try { $c = [Security.Cryptography.X509Certificates.X509Certificate2]::CreateFromPemFile($Crt, $Key) }
    catch { return @{ Ends = $null; Why = 'the certificate and its key do not go together: ' + $_.Exception.Message } }
    try {
        $for = @($c.Extensions | Where-Object { $_.Oid.Value -eq '2.5.29.17' } | ForEach-Object { $_.EnumerateDnsNames() })
        if ($for.Count -ne 1 -or $for[0] -ne $Name) { return @{ Ends = $null; Why = 'the certificate is for ' + ($for -join ', ') } }
        if ($c.NotAfter -le (Get-Date)) { return @{ Ends = $null; Why = 'the certificate ended ' + $c.NotAfter.ToString('d MMM yyyy') } }
        return @{ Began = $c.NotBefore; Ends = $c.NotAfter; Why = '' }
    } finally { $c.Dispose() }
}

'@
}
