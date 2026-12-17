#!/bin/sh
# Install or update the Yumi Code web UI:
#   curl -fsSL https://raw.githubusercontent.com/Yumi-Lab/yumi-code-app/main/install.sh | sh
# Clones the app into ~/.yumi-code/app (or updates it), builds it with the pnpm its package.json names, and puts a
# yumi-code-app launcher on PATH. Running it again updates. The app downloads the yumi-code harness itself at its
# first turn, so this script does not. YUMI_CODE_APP_REPO overrides the clone source (a fork, a local checkout).
set -eu

REPO=${YUMI_CODE_APP_REPO:-https://github.com/Yumi-Lab/yumi-code-app.git}
APP="$HOME/.yumi-code/app"
LAUNCHER=yumi-code-app
# The launcher's first comment: a file at the launcher's path without it is someone else's, and is never replaced.
MARK='# Yumi Code web UI launcher'

fail() {
  printf 'yumi-code-app install: %s\n' "$*" >&2
  exit 1
}

command -v git >/dev/null 2>&1 || fail 'git is not installed. Install git (https://git-scm.com/downloads), then run this installer again.'
# Node itself is checked before the clone; its version range lives in the app's package.json, so it is checked after.
command -v node >/dev/null 2>&1 ||
  fail 'Node.js is not installed. Install the version the app names in engines.node of its package.json (https://nodejs.org/en/download), then run this installer again.'

# The launcher goes in ~/.local/bin when that folder is on PATH, else in /usr/local/bin.
case ":$PATH:" in
  *":$HOME/.local/bin:"*) BIN="$HOME/.local/bin" ;;
  *) BIN=/usr/local/bin ;;
esac
mkdir -p "$BIN" 2>/dev/null || true
[ -w "$BIN" ] || fail "cannot write the launcher in $BIN. Add ~/.local/bin to PATH (or make $BIN writable), then run this installer again."
if [ -e "$BIN/$LAUNCHER" ] || [ -L "$BIN/$LAUNCHER" ]; then
  grep -q "^$MARK" "$BIN/$LAUNCHER" 2>/dev/null ||
    fail "$BIN/$LAUNCHER exists and is not this app's launcher. Move it away, then run this installer again."
fi

if [ -d "$APP/.git" ]; then
  printf 'Updating %s\n' "$APP"
  git -C "$APP" pull --ff-only --quiet ||
    fail "cannot update $APP: it has local changes or diverged. Remove that folder and run this installer again."
else
  [ -e "$APP" ] && fail "$APP exists but is not a git checkout. Remove it and run this installer again."
  printf 'Cloning %s into %s\n' "$REPO" "$APP"
  mkdir -p "$(dirname "$APP")"
  git clone --quiet --depth 1 "$REPO" "$APP" || fail "cannot clone $REPO. Check the network, then run this installer again."
fi

# The supported Node versions and the pnpm version come from the app's package.json, nowhere else.
RANGE=$(sed -n 's/^ *"node": *"\(.*\)".*/\1/p' "$APP/package.json" | head -n 1)
[ -n "$RANGE" ] || fail "$APP/package.json declares no engines.node range."
# Only the range forms the app uses, ^x.y.z and >=x.y.z joined by ||; any other form is refused, not guessed.
node -e '
const range = process.argv[1]
const have = process.versions.node.split(".").map(Number)
const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]
const ok = range.split("||").some((part) => {
  const m = /^(\^|>=)(\d+)\.(\d+)\.(\d+)$/.exec(part.trim())
  if (m === null) { console.error(`yumi-code-app install: unsupported engines.node range part "${part.trim()}"`); process.exit(2) }
  const want = [+m[2], +m[3], +m[4]]
  return cmp(have, want) >= 0 && (m[1] === ">=" || have[0] === want[0])
})
process.exit(ok ? 0 : 1)
' "$RANGE" ||
  fail "Node $(node -v) is installed, but the app needs Node $RANGE. Install a matching version from https://nodejs.org/en/download, then run this installer again."

# Corepack runs the exact pnpm named in packageManager. Node 25 and later no longer ship it.
if ! command -v corepack >/dev/null 2>&1; then
  printf 'Installing corepack (Node %s does not ship it)\n' "$(node -v)"
  npm install --global --silent corepack </dev/null >/dev/null ||
    fail 'cannot install corepack. Run "npm install --global corepack" (with the rights your Node install needs), then run this installer again.'
fi
# Under `curl ... | sh` stdin is this script: pnpm must never read it, so a prompt gets no answer instead of our lines.
pnpm() { (cd "$APP" && COREPACK_ENABLE_DOWNLOAD_PROMPT=0 corepack pnpm "$@" </dev/null); }

printf 'Installing dependencies\n'
pnpm install --frozen-lockfile || fail "pnpm install failed in $APP (output above)."
printf 'Building\n'
pnpm run build || fail "the build failed in $APP (output above)."

# Written beside, then moved: a rename replaces the launcher itself, never a file it might point to.
cat > "$BIN/.$LAUNCHER.new" <<EOF
#!/bin/sh
$MARK, written by $APP/install.sh. Arguments go to the web app (--port, --host, --no-open...).
cd '$APP' && COREPACK_ENABLE_DOWNLOAD_PROMPT=0 exec corepack pnpm --silent dsh web "\$@"
EOF
chmod +x "$BIN/.$LAUNCHER.new"
mv -f "$BIN/.$LAUNCHER.new" "$BIN/$LAUNCHER"

printf '\nYumi Code web UI installed in %s.\nStart it with: %s\nRun this installer again to update.\n' "$APP" "$LAUNCHER"
