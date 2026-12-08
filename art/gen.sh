#!/usr/bin/env bash
# 逐条把 prompts.tsv 交给一台跑着 ComfyUI 出图实例的 GPU 机器，取回到 raw/。
# 机器相关的东西全走环境变量，仓库里不留主机名和路径：
#   XJ_SSH    登录那台机器的命令（例如 "ssh my-gpu-box"，或一个照 ssh 的样子把「命令串」交给远端 shell 的包装脚本）
#   XJ_IMGRUN 机器上的出图脚本路径（接受 --port/--w/--h/--seed/--prefix/--prompt，末行打印产物路径）
#   XJ_PORT   出图实例的端口（默认 8196）
set -euo pipefail
: "${XJ_SSH:?先设置 XJ_SSH}"
: "${XJ_IMGRUN:?先设置 XJ_IMGRUN}"
PORT="${XJ_PORT:-8196}"
cd "$(dirname "$0")"
mkdir -p raw
# ssh 把参数用空格拼成一串交给远端 shell 再拆一遍：提示词里的空格、逗号、括号、引号都会被拆坏。
# 所以先在本地把每个参数按 shell 规矩转义好，拼成一条命令串再交过去
remote() { $XJ_SSH "$(printf '%q ' "$@")" </dev/null; }
while IFS=$'\t' read -r name w h seed prompt; do
  [ -z "$name" ] && continue
  # 非空才算已经出过（下载失败留下的空文件不算）
  [ -s "raw/$name.png" ] && { echo "skip $name"; continue; }
  out=$(remote python3 "$XJ_IMGRUN" --port "$PORT" --w "$w" --h "$h" --seed "$seed" --prefix "xuanji/$name" --prompt "$prompt" 2>&1 | tail -1) || true
  path=$(echo "$out" | grep -o "/[^' ]*\.png" | head -1 || true)
  if [ -n "$path" ]; then
    # 先落到临时文件，取回成功、文件非空才改名；失败不留残档
    if remote cat "$path" > "raw/$name.png.part" && [ -s "raw/$name.png.part" ]; then
      mv "raw/$name.png.part" "raw/$name.png" && echo "ok $name"
    else
      rm -f "raw/$name.png.part"
      echo "FAIL $name: 取回 $path 失败"
    fi
  else
    echo "FAIL $name: $out"
  fi
done < prompts.tsv
