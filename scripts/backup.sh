#!/bin/sh
# AviaGMS kundalik zaxira nusxasi (docker compose "backup" xizmati). Hujjatlar ham bazada — ular ham nusxaga kiradi.
set -eu
KEEP="${BACKUP_KEEP_DAYS:-30}"
mkdir -p /backups
dump() {
  f="/backups/aviagms-$(date +%Y%m%d-%H%M).dump"
  if pg_dump -Fc -f "$f.tmp"; then
    mv "$f.tmp" "$f"
    echo "$(date '+%F %T') zaxira: $f ($(du -h "$f" | cut -f1))"
  else
    rm -f "$f.tmp"
    echo "$(date '+%F %T') XATO: zaxira olinmadi" >&2
  fi
  find /backups -name 'aviagms-*.dump' -mtime +"$KEEP" -delete
}
[ "${BACKUP_NOW:-}" = "1" ] && { dump; exit 0; }
while true; do
  now=$(date +%s)
  next=$(date -d 'tomorrow 02:00' +%s)
  [ "$(date +%H)" -lt 2 ] && next=$(date -d 'today 02:00' +%s)
  sleep $((next - now))
  dump
done
