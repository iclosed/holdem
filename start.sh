#!/bin/sh
set -eu

SERVICE="${HOLDEM_SERVICE:-holdem}"

if [ "$(id -u)" -ne 0 ]; then
  echo "请使用 root 用户运行，或执行：sudo $0" >&2
  exit 1
fi

if systemctl is-active --quiet "$SERVICE"; then
  echo "[$SERVICE] 服务已在运行"
else
  systemctl start "$SERVICE"
  echo "[$SERVICE] 服务已启动"
fi

systemctl --no-pager --full status "$SERVICE" | sed -n '1,12p'
