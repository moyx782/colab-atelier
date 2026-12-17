#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
for f in services/gallery/*.js services/gallery/*.cjs services/gallery/auth/*.mjs integrations/toy-owner/*.js; do node --check "$f";done
bash -n deploy/backup.sh
for f in tests/*.cjs; do node "$f";done
python3 -B tests/test_dispatcher.py
python3 -B tests/runner.py
