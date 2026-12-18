#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "========================================"
echo "[1/4] Workspace TypeScript strict check"
echo "      pnpm -r typecheck"
echo "========================================"
pnpm -r typecheck

echo ""
echo "========================================"
echo "[2/4] Core engine & EXIF unit tests"
echo "      pnpm --filter @silverfix/core test"
echo "========================================"
pnpm --filter @silverfix/core test

echo ""
echo "========================================"
echo "[3/4] Production web build (root path)"
echo "      pnpm --filter @silverfix/web build"
echo "========================================"
pnpm --filter @silverfix/web build

echo ""
echo "========================================"
echo "[4/4] Production web build (GitHub Pages subpath)"
echo "      VITE_BASE_PATH=/silverfix/ pnpm --filter @silverfix/web build"
echo "========================================"
VITE_BASE_PATH=/silverfix/ pnpm --filter @silverfix/web build

echo ""
echo "========================================"
echo "PASS: All 4 SilverFix Hard Gates passed."
echo "========================================"
