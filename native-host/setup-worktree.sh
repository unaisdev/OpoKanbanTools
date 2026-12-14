#!/usr/bin/env bash
# Prepares a fresh worktree so Metro and the tests run in it ("Abrir en Herdr",
# Herdr app mode). The native host runs it in a pane beside Claude.
#
#   setup-worktree.sh <worktree-path> <main-checkout-path> [--metro]
#
# Copies what <main>/.worktreeinclude lists (env files…), clones the
# dependencies from main with APFS copy-on-write, runs `yarn install` and, with
# --metro, starts `yarn app:metro` if port 8081 is free.
set -euo pipefail

WT="${1:?worktree path}"
MAIN="${2:?main checkout path}"
METRO="${3:-}"

fail() { echo; echo "✗ Setup fallido: $*"; exit 1; }
trap 'fail "línea $LINENO"' ERR

[ -d "$WT/.git" ] || [ -f "$WT/.git" ] || fail "$WT no es un checkout de git"
[ -f "$MAIN/package.json" ] || fail "$MAIN no es el checkout principal"

clone() {
  local rel="$1"
  if [ -e "$MAIN/$rel" ] && [ ! -e "$WT/$rel" ]; then
    mkdir -p "$(dirname "$WT/$rel")"
    # -c: APFS clonefile (copy-on-write). Never a symlink: workspace links inside
    # node_modules are relative, so a symlinked node_modules would resolve to main's packages.
    if [ "$(uname -s)" = Darwin ]; then cp -cR "$MAIN/$rel" "$WT/$rel"; else cp -R "$MAIN/$rel" "$WT/$rel"; fi
    echo "  copiado $rel"
  fi
}

echo "== Ficheros locales (.worktreeinclude)"
if [ -f "$MAIN/.worktreeinclude" ]; then
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%%#*}"
    line="$(echo "$line" | xargs)"
    [ -n "$line" ] && clone "$line"
  done < "$MAIN/.worktreeinclude"
fi

if [ -f "$WT/yarn.lock" ]; then
  echo "== Dependencias (clon desde main)"
  clone .yarn/cache
  clone .yarn/install-state.gz
  clone node_modules
  for dir in "$MAIN"/packages/*/node_modules; do
    [ -d "$dir" ] && clone "${dir#"$MAIN"/}"
  done

  echo "== yarn install"
  cd "$WT"
  [ -n "${NPM_TOKEN:-}" ] || echo "aviso: NPM_TOKEN no está definido; no se podrán descargar los paquetes privados de @opositatest"
  yarn install
fi

echo "✓ Worktree listo: $WT"
trap - ERR

[ "$METRO" = "--metro" ] || exit 0
grep -q '"app:metro"' "$WT/package.json" 2>/dev/null || exit 0

PID="$(lsof -nP -iTCP:8081 -sTCP:LISTEN -t 2>/dev/null | head -1 || true)"
if [ -n "$PID" ]; then
  OWNER="$(lsof -a -p "$PID" -d cwd -Fn 2>/dev/null | tail -1 | sed 's/^n//' || true)"
  echo
  echo "Metro no arrancado: el puerto 8081 ya lo usa ${OWNER:-el proceso $PID}."
  echo "Si quieres el de este worktree, páralo y ejecuta: yarn app:metro"
  exit 0
fi

echo "== Metro"
cd "$WT"
yarn app:metro
