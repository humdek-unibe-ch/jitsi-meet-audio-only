#!/usr/bin/env bash
# Creates (or resets the password of) an interviewer account that may open meetings.
set -euo pipefail
cd "$(dirname "$0")"

if [[ $# -ne 2 ]]; then
    echo "Usage: ./add-interviewer.sh <username> <password>" >&2
    exit 1
fi

# MSYS_NO_PATHCONV stops Git Bash on Windows from rewriting /config into a Windows path.
MSYS_NO_PATHCONV=1 docker compose exec prosody \
    prosodyctl --config /run/prosody/config/prosody.cfg.lua shell user create "$1@meet.jitsi" "$2"
echo "Interviewer '$1' can now log in to open a meeting."
