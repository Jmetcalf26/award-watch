#!/usr/bin/env bash
#
# Installs the Award Watch systemd user units.
#
# User units rather than system units: this is a single-user tool that needs
# no privileges. Modelled on ../frameDisplay/scripts/install.sh.

set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
UNIT_DIR="$HOME/.config/systemd/user"
ENV_FILE="$HOME/.config/award-watch/env"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing $ENV_FILE. Create it (mode 600) before installing." >&2
  exit 1
fi

if [[ "$(stat -c '%a' "$ENV_FILE")" != "600" ]]; then
  echo "Tightening permissions on $ENV_FILE"
  chmod 600 "$ENV_FILE"
fi

NODE_BIN="$(command -v node)"
echo "node:  $NODE_BIN"
echo "repo:  $REPO_DIR"

mkdir -p "$UNIT_DIR"

for unit in award-watch-poll.service award-watch-poll.timer award-watch-web.service; do
  # Rewrite the paths so the units work from wherever the repo is checked out.
  sed -e "s|^ExecStart=/[^ ]*/node |ExecStart=$NODE_BIN |" \
      -e "s|^WorkingDirectory=.*|WorkingDirectory=$REPO_DIR|" \
      "$REPO_DIR/systemd/$unit" > "$UNIT_DIR/$unit"
  echo "installed $UNIT_DIR/$unit"
done

systemctl --user daemon-reload
systemctl --user enable --now award-watch-poll.timer

# Without lingering, user units stop when the last session ends, so the timer
# would only fire while logged in.
if ! loginctl show-user "$USER" --property=Linger | grep -q 'Linger=yes'; then
  echo "Enabling linger so the timer runs when you are logged out"
  loginctl enable-linger "$USER" || echo "  could not enable linger; may need sudo"
fi

echo
echo "Timer:"
systemctl --user list-timers award-watch-poll.timer --no-pager || true
echo
echo "The web dashboard is not started automatically. To run it as a service:"
echo "  npm run build && systemctl --user enable --now award-watch-web.service"
echo "It binds to 127.0.0.1 only. Do not expose it off this machine."
