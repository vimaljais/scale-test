#!/usr/bin/env bash
set -euo pipefail

# Run the trade bulk worker from backend directory
cd "$(dirname "$0")/.."

go run ./cmd/trade_bulk_worker
