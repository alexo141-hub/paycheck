#!/usr/bin/env sh
# Starts Paycheck Planner so your phone on the same Wi-Fi can use it too (access code required).
cd "$(dirname "$0")" && exec python3 server.py --lan "$@"
