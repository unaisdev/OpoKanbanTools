#!/usr/bin/env bash
# Installs the OpoKanbanTools native messaging host ("Abrir en Herdr").
#
#   ./native-host/install.sh <extension-id> [chrome|chrome-beta|brave|edge|arc|chromium]
#
# The extension ID is shown in chrome://extensions (and in the tool's dialog).
set -euo pipefail

HOST_NAME="com.opokanbantools.herdr"
EXT_ID="${1:-}"
BROWSER="${2:-chrome}"

if [[ ! "$EXT_ID" =~ ^[a-p]{32}$ ]]; then
  echo "Uso: $0 <extension-id> [chrome|chrome-beta|brave|edge|arc|chromium]" >&2
  echo "El ID tiene 32 letras (a-p); lo ves en chrome://extensions." >&2
  exit 1
fi

case "$(uname -s)" in
  Darwin) BASE="$HOME/Library/Application Support" ;;
  Linux) BASE="$HOME/.config" ;;
  *) echo "Sistema no soportado: $(uname -s)" >&2; exit 1 ;;
esac

case "$BROWSER:$(uname -s)" in
  chrome:Darwin) DIR="$BASE/Google/Chrome/NativeMessagingHosts" ;;
  chrome-beta:Darwin) DIR="$BASE/Google/Chrome Beta/NativeMessagingHosts" ;;
  brave:Darwin) DIR="$BASE/BraveSoftware/Brave-Browser/NativeMessagingHosts" ;;
  edge:Darwin) DIR="$BASE/Microsoft Edge/NativeMessagingHosts" ;;
  arc:Darwin) DIR="$BASE/Arc/User Data/NativeMessagingHosts" ;;
  chromium:Darwin) DIR="$BASE/Chromium/NativeMessagingHosts" ;;
  chrome:Linux) DIR="$BASE/google-chrome/NativeMessagingHosts" ;;
  chromium:Linux) DIR="$BASE/chromium/NativeMessagingHosts" ;;
  brave:Linux) DIR="$BASE/BraveSoftware/Brave-Browser/NativeMessagingHosts" ;;
  *) echo "Navegador no soportado: $BROWSER" >&2; exit 1 ;;
esac

PYTHON="$(command -v python3 || true)"
HERDR="$(command -v herdr || true)"
HERDR_APP="$(command -v herdr-app || true)"
if [[ -z "$PYTHON" ]]; then echo "Falta python3." >&2; exit 1; fi
if [[ -z "$HERDR_APP" && -x /Applications/Herdr.app/Contents/MacOS/Herdr ]]; then
  HERDR_APP=/Applications/Herdr.app/Contents/MacOS/Herdr
fi
if [[ -z "$HERDR_APP" ]]; then echo "Aviso: no encuentro la app de Herdr (herdr-app); el conector la buscará al ejecutarse." >&2; fi
if [[ -z "$HERDR" ]]; then echo "Aviso: no encuentro herdr (TUI) en el PATH; el conector lo buscará al ejecutarse." >&2; fi

SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC="$SRC_DIR/okt_herdr_host.py"
INSTALL_DIR="$HOME/.local/share/opokanbantools"
HOST="$INSTALL_DIR/okt_herdr_host.py"
mkdir -p "$INSTALL_DIR" "$DIR"

# Absolute interpreter and herdr paths: Chrome starts hosts with a minimal PATH.
{
  echo "#!$PYTHON"
  tail -n +2 "$SRC" | sed -e "s|__HERDR_PATH__|${HERDR//|/\\|}|" -e "s|__HERDR_APP_PATH__|${HERDR_APP//|/\\|}|"
} > "$HOST"
chmod 755 "$HOST"
install -m 755 "$SRC_DIR/setup-worktree.sh" "$INSTALL_DIR/setup-worktree.sh"

cat > "$DIR/$HOST_NAME.json" <<JSON
{
  "name": "$HOST_NAME",
  "description": "OpoKanbanTools: abrir tareas de KanbanFlow en Herdr con Claude",
  "path": "$HOST",
  "type": "stdio",
  "allowed_origins": ["chrome-extension://$EXT_ID/"]
}
JSON

echo "Conector instalado:"
echo "  host:     $HOST"
echo "  setup:    $INSTALL_DIR/setup-worktree.sh"
echo "  manifest: $DIR/$HOST_NAME.json"
echo "Recarga la extensión y vuelve a abrir el diálogo «Abrir en Herdr»."
