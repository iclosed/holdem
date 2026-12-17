#!/bin/sh
set -eu

SERVICE="${HOLDEM_SERVICE:-holdem}"

if [ "$(id -u)" -ne 0 ]; then
  echo "请使用 root 用户运行，或执行：sudo $0" >&2
  exit 1
fi

if systemctl is-active --quiet "$SERVICE"; then
  systemctl stop "$SERVICE"
  echo "[$SERVICE] 服务已停止"
else
  echo "[$SERVICE] 服务当前未运行"
fi
