#!/usr/bin/env bash
# One-time setup: creates .env with fresh service passwords and the config folders.
# Safe to run again: an existing .env is kept.
set -euo pipefail
cd "$(dirname "$0")"

if [[ ! -f .env ]]; then
    cp env.example .env
    ./gen-passwords.sh
    rm -f .env.bak
    echo "Created .env - check PUBLIC_URL and JVB_ADVERTISE_IPS before starting."
else
    echo ".env already exists - keeping it."
fi

mkdir -p config/{web,transcripts,prosody/config,prosody/prosody-plugins-custom,jicofo,jvb,jigasi,jibri}

echo
echo "Next:"
echo "  docker compose up -d"
echo "  ./add-interviewer.sh <username> <password>"
