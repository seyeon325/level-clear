#!/bin/bash
# 운영 빌드 + 봇 부하 시험: bash scripts/loadtest.sh [인원] [초]
cd "$(dirname "$0")/.."
export PORT=3200 DATA_DIR=$(mktemp -d) ADMIN_PASSWORD=load-test NODE_ENV=production
npx tsx server/index.ts > "$DATA_DIR/server.log" 2>&1 &
sleep 4
npx tsx scripts/bots.ts --n "${1:-60}" --url http://localhost:3200 --sec "${2:-120}"
PID=$(netstat -ano | grep ":3200 .*LISTEN" | awk '{print $5}' | head -1)
powershell -NoProfile -Command "\$p=Get-Process -Id $PID; 'CPU ' + [math]::Round(\$p.CPU,1) + '초 · 메모리 ' + [math]::Round(\$p.WorkingSet64/1MB) + 'MB'"
grep -o "게임 [시종][작료]: [가-힣 ]*" "$DATA_DIR/server.log" | sort | uniq -c
grep -i "error\|오류" "$DATA_DIR/server.log" | head
powershell -NoProfile -Command "Stop-Process -Id $PID -Confirm:\$false"
