#!/usr/bin/env bash
# 构建并发布到 nginx 静态目录：scripts/deploy.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="${KNOWLEDGE_WEB_ROOT:-/var/www/knowledge}"
cd "$ROOT"
pnpm typecheck
pnpm build
sudo -n mkdir -p "$DEST"
# 先传到临时目录再原子替换，避免半新半旧
sudo -n rm -rf "$DEST.new"
sudo -n cp -r dist "$DEST.new"
sudo -n rm -rf "$DEST.old"
[ -d "$DEST" ] && sudo -n mv "$DEST" "$DEST.old"
sudo -n mv "$DEST.new" "$DEST"
sudo -n rm -rf "$DEST.old"
sudo -n nginx -t
sudo -n systemctl reload nginx
echo "已发布到 $DEST"
