#!/usr/bin/env bash
# 逐条把 prompts.tsv 交给一台跑着 ComfyUI 出图实例的 GPU 机器，取回到 raw/。
# 机器相关的东西全走环境变量，仓库里不留主机名和路径：
#   XJ_SSH    登录那台机器的命令（例如 "ssh my-gpu-box" 或一个包装脚本）
#   XJ_IMGRUN 机器上的出图脚本路径（接受 --port/--w/--h/--seed/--prefix/--prompt，末行打印产物路径）
#   XJ_PORT   出图实例的端口（默认 8196）
set -euo pipefail
: "${XJ_SSH:?先设置 XJ_SSH}"
: "${XJ_IMGRUN:?先设置 XJ_IMGRUN}"
PORT="${XJ_PORT:-8196}"
cd "$(dirname "$0")"
mkdir -p raw
while IFS=$'\t' read -r name w h seed prompt; do
  [ -z "$name" ] && continue
  [ -f "raw/$name.png" ] && { echo "skip $name"; continue; }
  out=$($XJ_SSH python3 "$XJ_IMGRUN" --port "$PORT" --w "$w" --h "$h" --seed "$seed" --prefix "xuanji/$name" --prompt "$prompt" </dev/null 2>&1 | tail -1) || true
  path=$(echo "$out" | grep -o "/[^' ]*\.png" | head -1 || true)
  if [ -n "$path" ]; then
    $XJ_SSH cat "$path" </dev/null > "raw/$name.png" && echo "ok $name"
  else
    echo "FAIL $name: $out"
  fi
done < prompts.tsv
