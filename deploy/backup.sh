#!/bin/bash
set -euo pipefail
umask 077
cd /var/backups/artifact-gallery
exec 9>.lock
flock -n 9
dst="$(date -u +%Y%m%dT%H%M%SZ)"
[[ ! -e $dst ]]
(( $(df --output=avail -k .|tail -1)>3145728 ))
tmp=$(mktemp -d .incomplete.XXXXXXXX)
trap 'rm -rf -- "$tmp"' EXIT
python3 - "$tmp" <<'PY'
import pathlib,sqlite3,sys
p=pathlib.Path(sys.argv[1])
with sqlite3.connect('file:/var/lib/artifact-gallery/gallery.db?mode=ro',uri=True) as source,sqlite3.connect(p/'gallery.db') as sink:
    source.execute('PRAGMA trusted_schema=OFF')
    source.backup(sink)
    assert sink.execute("PRAGMA quick_check").fetchone()==('ok',)
PY
mkdir -m 0700 "$tmp/assets"
opts=()
if [[ -d latest/assets ]]; then opts+=(--link-dest="$(realpath latest/assets)");fi
rsync -rt --checksum "${opts[@]}" /var/lib/artifact-gallery/assets/ "$tmp/assets/"
config=(opt/artifact-gallery etc/artifact-gallery.env etc/systemd/system/artifact-gallery.service etc/systemd/system/artifact-gallery-backup.service etc/systemd/system/artifact-gallery-backup.timer)
for path in opt/artifact-site/nginx.conf opt/gallery-colab/dispatcher etc/gallery-colab etc/systemd/system/gallery-colab.{service,timer};do
 [[ ! -e "/$path" ]] || config+=("$path")
done
tar -czf "$tmp/config.tar.gz" -C / "${config[@]}"
(cd "$tmp";find gallery.db assets config.tar.gz -type f -print0|LC_ALL=C sort -z|xargs -0 sha256sum >SHA256SUMS;sha256sum --quiet -c SHA256SUMS)
mv "$tmp" "$dst"
ln -sfn "$dst" latest
find . -maxdepth 1 -type d -name '20??????T??????Z'|LC_ALL=C sort -r | tail -n +8 | while read -r f;do
 [[ $f == "./$dst" ]] || rm -rf -- "$f"
done
echo "Verified $dst"
