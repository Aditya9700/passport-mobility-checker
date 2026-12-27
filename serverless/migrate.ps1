param([string]$Branch='br-rapid-haze-bs5fro79',[switch]$Restore,[switch]$Cutover)
$ErrorActionPreference='Stop'
function Invoke-CheckedDocker {
  & docker @args
  if ($LASTEXITCODE) { throw 'Docker operation failed' }
}
if($Branch -notmatch '^br-[a-z0-9-]+$' -or ($Branch -eq 'br-little-firefly-bspdpi8n' -and !$Cutover)){throw 'Use staging or explicitly approved cutover'}
$folder=Join-Path $env:LOCALAPPDATA ("PassportClarityBackups/"+[guid]::NewGuid())
New-Item -ItemType Directory -Path $folder | Out-Null
icacls $folder /inheritance:r /grant:r "$([Security.Principal.WindowsIdentity]::GetCurrent().Name):(OI)(CI)F" | Out-Null
if($LASTEXITCODE){throw 'Backup ACL failed'}
$db=Invoke-CheckedDocker compose ps -q db
$test='restore_'+[guid]::NewGuid().ToString('N')
$dump="/tmp/$test.dump"
$local=Join-Path $folder 'archive.dump'
$sql=@'
SET timezone='UTC';
SELECT format('SELECT %L,count(*),md5(coalesce(string_agg(s,'''' ORDER BY s COLLATE "C"),'''')) FROM (SELECT to_jsonb(t)::text s FROM public.%I t) q;',tablename,tablename) FROM pg_tables WHERE schemaname='public' ORDER BY tablename
\gexec
SELECT count(*),count(distinct(origin,dest)),count(*) filter(where origin=dest) FROM policy;
SELECT count(*) FROM pg_constraint WHERE connamespace='public'::regnamespace AND NOT convalidated;
SELECT count(*) FROM pg_sequences WHERE schemaname='public';
'@
function Read-Inventory($name){
$sql | docker exec -i $db psql -XqAt -v ON_ERROR_STOP=1 -U postgres $name
if($LASTEXITCODE){throw 'Inventory failed'}
}
$before=Read-Inventory atlas
Invoke-CheckedDocker exec $db pg_dump -Fc -U postgres -d atlas -f $dump
Invoke-CheckedDocker cp "${db}:$dump" $local
$hash=(Get-FileHash $local).Hash
$hash | Set-Content "$local.sha256"
Write-Output "$local $hash"
Invoke-CheckedDocker exec $db createdb -U postgres $test
try {
 Invoke-CheckedDocker exec $db pg_restore -U postgres -d $test -O -x -1 -e $dump
 $reference=Read-Inventory $test
 if(Compare-Object $before $reference){throw 'Source changed, repeat with writes paused'}
 $reference
 $reference | Set-Content "$local.inventory"
} finally {
 Invoke-CheckedDocker exec $db rm $dump
 Invoke-CheckedDocker exec $db dropdb -U postgres $test
}
if(!$Restore){return}
$url=[uri](npx.cmd -y neonctl@9.25.0 connection-string $Branch --project-id rough-star-12092922 --database-name neondb --role-name neondb_owner)
if(!$url.Host.EndsWith('.neon.tech') -or $url.Host.Contains('-pooler')){throw 'Expected direct Neon endpoint'}
$env:PGPASSWORD=[uri]::UnescapeDataString($url.UserInfo.Split(':',2)[1])
$opts=@('run','--rm','-i','-v',"${folder}:/backup:ro",'-e','PGPASSWORD','-e','PGSSLMODE=verify-full','-e','PGSSLROOTCERT=/etc/ssl/certs/ca-certificates.crt','-e','PGCONNECT_TIMEOUT=10','-e',"PGHOST=$($url.Host)",'-e','PGDATABASE=neondb','-e','PGUSER=neondb_owner','postgres:16-alpine')
try{
 $count=Invoke-CheckedDocker @opts psql -XAtc "select count(*) from pg_class where relnamespace='public'::regnamespace"
 if($count -ne '0'){throw 'Occupied target'}
 if((Get-FileHash $local).Hash -ne $hash){throw 'Backup mismatch'}
 Invoke-CheckedDocker @opts pg_restore -d neondb -1 -O -x -e /backup/archive.dump
 $target=$sql | docker @opts psql -XqAt -v ON_ERROR_STOP=1
 if($LASTEXITCODE -or (Compare-Object $reference $target)){throw 'Target checksum mismatch'}
 'Neon parity passed'
}finally{Remove-Item Env:PGPASSWORD}
