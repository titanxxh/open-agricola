#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PNPM_BIN="${PNPM_BIN:-pnpm}"
BACKEND_PORT="${BACKEND_PORT:-5175}"
FRONTEND_PORT="${FRONTEND_PORT:-5173}"
BACKEND_LOG="${BACKEND_LOG:-$SCRIPT_DIR/backend.log}"
FRONTEND_LOG="${FRONTEND_LOG:-$SCRIPT_DIR/frontend.log}"

# The main repo backing this checkout: the same directory when run normally,
# and the original clone when run from a worktree.
MAIN_REPO_DIR="$(cd "$(dirname "$(git -C "$SCRIPT_DIR" rev-parse --path-format=absolute --git-common-dir)")" && pwd -P)"

# Local platform features (GitHub OAuth, community deck toggle, API bases, etc.)
# live in .env during development. Export them so both tsx and Vite see the
# same config when this script is used as the one-stop local launcher.
#
# .env is untracked, so a worktree is created without one. Fall back to the main
# repo's, the same way persistent dev state is anchored there — otherwise every
# new worktree silently starts with no GH_TOKEN, no OAuth config and no API
# bases, leaving platform integrations and endpoint configuration incomplete.
ENV_FILE="${LOCAL_ENV_FILE:-$SCRIPT_DIR/.env}"
if [ ! -f "$ENV_FILE" ]; then
  ENV_FILE="$MAIN_REPO_DIR/.env"
fi
if [ -f "$ENV_FILE" ]; then
  echo "Using env file: $ENV_FILE"
  set -a
  # shellcheck disable=SC1091
  . "$ENV_FILE"
  set +a
fi

# Worktrees share locally hosted dependency data with their main checkout.
# DATABASE_URL / S3_* select explicit external services; changing endpoints does
# not migrate data. The Viewer directory is only an offline packaging cache.
SHARED_DATA_DIR="${SHARED_DATA_DIR:-$MAIN_REPO_DIR/data}"
REPLAY_VIEWER_ROOT="${REPLAY_VIEWER_ROOT:-$SHARED_DATA_DIR/replay-viewers}"

# Only the prerelease app supervisor receives its restricted identity key.
# Catalog/build/upload/migration helper processes do not need that authority.
BACKEND_IDENTITY_ENV=()
if [ "${RELEASE_CHANNEL:-stable}" = "prerelease" ]; then
  BACKEND_IDENTITY_ENV=("PRERELEASE_IDENTITY_SERVICE_KEY=${PRERELEASE_IDENTITY_SERVICE_KEY:?Missing prerelease identity key}")
  unset PRERELEASE_IDENTITY_SERVICE_KEY
fi

# Linked worktrees may share the main checkout's installed dependencies.
# Materialize missing top-level entries as symlinks so Node/Vite can resolve
# bare imports relative to source files even when the worktree lives outside
# the main checkout's parent directory. Existing local entries always win.
LOCAL_NODE_BIN="$SCRIPT_DIR/node_modules/.bin"
MAIN_NODE_BIN="$MAIN_REPO_DIR/node_modules/.bin"
if [ -x "$LOCAL_NODE_BIN/tsx" ] && [ -x "$LOCAL_NODE_BIN/vite" ]; then
  NODE_BIN_DIR="$LOCAL_NODE_BIN"
elif [ -x "$MAIN_NODE_BIN/tsx" ] && [ -x "$MAIN_NODE_BIN/vite" ]; then
  mkdir -p "$SCRIPT_DIR/node_modules"
  while IFS= read -r -d '' dependency; do
    dependency_name="$(basename "$dependency")"
    case "$dependency_name" in
      .vite|.vite-temp|.tmp) continue ;;
    esac
    local_dependency="$SCRIPT_DIR/node_modules/$dependency_name"
    if [ ! -e "$local_dependency" ] && [ ! -L "$local_dependency" ]; then
      ln -s "$dependency" "$local_dependency"
    fi
  done < <(find "$MAIN_REPO_DIR/node_modules" -mindepth 1 -maxdepth 1 -print0)
  NODE_BIN_DIR="$MAIN_NODE_BIN"
else
  echo "Error: dependencies are missing. Run: pnpm install"
  exit 1
fi
BACKEND_BIN="$NODE_BIN_DIR/tsx"
FRONTEND_BIN="$NODE_BIN_DIR/vite"
export PATH="$NODE_BIN_DIR:$PATH"

if ! command -v lsof >/dev/null 2>&1; then
  echo "Error: lsof is required but not installed."
  exit 1
fi

usage() {
  cat <<'EOF'
Usage: ./restart-local.sh [--kill-only|--kill_only|-k]
                          [--players N | -p N | --players=N | -p=N]
                          [--parents] [--seasons] [--moor] [--draft] [--preview]
                          [--irrigation] [--snake] [--intranet] [--tailscale] [--instances 1|2] [-h|--help]

Without flags: stop any process on the frontend/backend ports, then start
fresh backend (tsx) and frontend (vite) bound to 127.0.0.1, reachable only
from this machine. Five persistent dev rooms (dev2 / dev3 / dev4 / dev5 / dev6)
are created automatically; each survives backend restarts independently.

  --kill-only, --kill_only, -k   Only stop existing listeners; do not start
                                 backend or frontend.
  --players N, -p N              Pick the dev room for N players (2/3/4/5/6).
                                 Defaults to 4. Links for all fixed rooms are
                                 always printed; the selected one is marked.
  --parents                      Enable Parent Cards for fixed dev rooms.
  --seasons                      Enable Through the Seasons for fixed dev rooms.
  --moor                         Enable Farmers of the Moor for fixed dev
                                 rooms, allowing the incomplete FoM minor pool.
  --irrigation                   Enable Irrigation for fixed dev rooms; can
                                 be combined with --moor.
  --snake                        Enable the Snake Opening variant for fixed dev
                                 rooms (3 starting food, reversed round-1
                                 second placement).
  --draft                        Start fixed dev rooms in simultaneous draft
                                 mode with draft pool size 7. Requires a reset.
  --preview                      Build the frontend and serve dist with
                                 vite preview for production-like loading.
  --intranet                     Bind to this host's LAN IPv4 (macOS en0 /
                                 Linux eth0) so other machines on the network
                                 can reach the dev server. Fails if that
                                 address cannot be determined.
  --tailscale                    Bind to this host's Tailscale IPv4 for access
                                 from other devices on the tailnet. Requires
                                 Tailscale to be running. Cannot combine with
                                 --intranet.
  --instances N                  Start 1 (default) or 2 local app instances behind
                                 the same public entry. PostgreSQL/S3 stay shared.
  -h, --help                     Show this help.

Environment:
  OWNED_PROCESSES_FILE           Record the processes this launcher starts in
                                 this file, and stop only those: a listener on
                                 the ports that the launcher did not start is
                                 left running and fails the start. Isolated
                                 test environments set it.
EOF
}

KILL_ONLY=0
APP_INSTANCES="${APP_INSTANCES:-1}"
PLAYERS="4"
PARENTS_ENABLED=0
SEASONS_ENABLED=0
MOOR_ENABLED=0
IRRIGATION_ENABLED=0
SNAKE_ENABLED=0
DRAFT_ENABLED=0
PREVIEW_ENABLED=0
INTRANET_ENABLED=0
TAILSCALE_ENABLED=0
while [ $# -gt 0 ]; do
  case "$1" in
    --kill-only|--kill_only|-k)
      KILL_ONLY=1
      shift
      ;;
    --players|-p)
      if [ $# -lt 2 ]; then
        echo "Error: $1 requires a value (2, 3, 4, 5 or 6)."
        exit 1
      fi
      PLAYERS="$2"
      shift 2
      ;;
    --players=*|-p=*)
      PLAYERS="${1#*=}"
      shift
      ;;
    --instances)
      [ "$#" -ge 2 ] || { echo "--instances requires 1 or 2"; exit 1; }
      APP_INSTANCES="$2"
      shift 2
      ;;
    --instances=*)
      APP_INSTANCES="${1#*=}"
      shift
      ;;
    --parents)
      PARENTS_ENABLED=1
      shift
      ;;
    --seasons)
      SEASONS_ENABLED=1
      shift
      ;;
    --moor)
      MOOR_ENABLED=1
      shift
      ;;
    --irrigation)
      IRRIGATION_ENABLED=1
      shift
      ;;
    --snake)
      SNAKE_ENABLED=1
      shift
      ;;
    --draft)
      DRAFT_ENABLED=1
      shift
      ;;
    --preview)
      PREVIEW_ENABLED=1
      shift
      ;;
    --intranet)
      INTRANET_ENABLED=1
      shift
      ;;
    --tailscale)
      TAILSCALE_ENABLED=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Error: unknown argument: $1"
      usage
      exit 1
      ;;
  esac
done

case "$APP_INSTANCES" in 1|2) ;; *) echo "--instances must be 1 or 2"; exit 1 ;; esac

if [ "$INTRANET_ENABLED" -eq 1 ] && [ "$TAILSCALE_ENABLED" -eq 1 ]; then
  echo "Error: --intranet and --tailscale cannot be combined."
  exit 1
fi

case "$PLAYERS" in
  2|3|4|5|6) ;;
  *)
    echo "Error: --players must be 2, 3, 4, 5, or 6 (got: $PLAYERS)"
    exit 1
    ;;
esac

cd "$SCRIPT_DIR"

# --intranet uses the host's LAN IPv4 (macOS: en0; Linux: eth0).
get_lan_ip() {
  case "$(uname -s)" in
    Darwin)
      ipconfig getifaddr en0 2>/dev/null
      ;;
    Linux)
      ip -4 addr show eth0 2>/dev/null | grep -E '^\s+inet ' | awk '{print $2}' | cut -d/ -f1
      ;;
    *)
      echo ""
      ;;
  esac
}

list_listening_pids() {
  # NOTE: lsof exits non-zero when no match is found. Combined with
  # `set -o pipefail` at the top of the script, an empty result would
  # otherwise abort the whole script via `set -e` the first time we
  # check an idle port. Swallow that with `|| true` and rely on the
  # caller's empty-string check.
  local port="$1"
  { lsof -tiTCP:"$port" -sTCP:LISTEN 2>/dev/null || true; } | sort -u
}

wait_for_port_state() {
  local port="$1"
  local want_listening="$2"
  local attempts="${3:-30}"
  local delay="${4:-0.5}"
  local current=""

  for ((i = 0; i < attempts; i += 1)); do
    current="$(list_listening_pids "$port")"
    if [ "$want_listening" = "yes" ] && [ -n "$current" ]; then
      return 0
    fi
    if [ "$want_listening" = "no" ] && [ -z "$current" ]; then
      return 0
    fi
    sleep "$delay"
  done

  return 1
}

is_descendant_of() {
  local pid="$1"
  local ancestor="$2"

  while [[ "$pid" =~ ^[0-9]+$ ]] && [ "$pid" -gt 1 ]; do
    [ "$pid" = "$ancestor" ] && return 0
    pid="$(ps -o ppid= -p "$pid" 2>/dev/null | tr -d ' ')" || return 1
  done
  return 1
}

process_target_for_pid() {
  local pid="$1"
  local pgid=""
  local sid=""
  local script_pgid=""

  read -r pgid sid < <(ps -o pgid=,sid= -p "$pid" 2>/dev/null || true) || true
  read -r script_pgid < <(ps -o pgid= -p "$$" 2>/dev/null || true) || true
  if [ -n "$pgid" ] && [ "$pgid" = "$sid" ] && [ "$pgid" != "$script_pgid" ]; then
    echo "-$pgid"
  else
    echo "$pid"
  fi
}

terminate_process_targets() {
  local signal=""
  local target=""
  local alive=0
  local attempt=0

  if [ "$#" -eq 0 ]; then
    return 0
  fi
  for signal in TERM KILL; do
    if [ "$signal" = "KILL" ]; then
      echo "  Escalating to SIGKILL..."
    fi
    for target in "$@"; do
      kill "-$signal" -- "$target" 2>/dev/null || true
    done
    for ((attempt = 0; attempt < 20; attempt += 1)); do
      alive=0
      for target in "$@"; do
        if kill -0 -- "$target" 2>/dev/null; then
          alive=1
          break
        fi
      done
      if [ "$alive" -eq 0 ]; then
        return 0
      fi
      sleep 0.25
    done
  done
  return 1
}

show_log_tail() {
  local label="$1"
  local log_file="$2"
  if [ -f "$log_file" ]; then
    echo "--- ${label} log (tail) ---"
    tail -n 40 "$log_file"
    echo "---------------------------"
  fi
}

stop_port_listeners() {
  local port="$1"
  local label="$2"
  local pids=""
  local pid=""
  local targets=()

  pids="$(list_listening_pids "$port")"
  if [ -z "$pids" ]; then
    echo "  No listeners on $label port $port"
    return 0
  fi

  echo "  Stopping $label listener(s) on port $port..."
  while IFS= read -r pid; do
    [ -n "$pid" ] || continue
    ps -p "$pid" -o pid=,command= || true
    targets+=("$(process_target_for_pid "$pid")")
  done <<EOF
$pids
EOF

  if ! terminate_process_targets "${targets[@]}"; then
    echo "Error: failed to stop $label process group(s) on port $port"
    return 1
  fi
  if ! wait_for_port_state "$port" "no" 10 0.2; then
    echo "Error: failed to free $label port $port"
    return 1
  fi
}

dev_rooms_without_variant() {
  "$BACKEND_BIN" "$SCRIPT_DIR/scripts/local-rooms.ts" missing-variant "$1"
}

confirm_dev_room_reset() {
  local reason="$1"
  local answer=""

  echo ""
  echo "Reset required: $reason"
  echo "This will delete persisted fixed dev rooms: dev2, dev3, dev4, dev5, dev6."
  printf "Type yes to reset and continue: "
  if ! read -r answer; then
    echo "Aborted."
    exit 1
  fi
  if [ "$answer" != "yes" ]; then
    echo "Aborted."
    exit 1
  fi
}

reset_persisted_dev_rooms() {
  "$BACKEND_BIN" "$SCRIPT_DIR/scripts/local-rooms.ts" reset
}

STARTED_PROCESS_TARGETS=()
STARTED_PROCESS_TIMES=()
OWNED_PROCESSES_FILE="${OWNED_PROCESSES_FILE:-}"

process_start_time() {
  { ps -o lstart= -p "${1#-}" 2>/dev/null || true; } | sed 's/^ *//'
}

# The leader's start time is read at launch: a leader that exits before
# ownership is recorded still leaves an identifiable group.
remember_started_target() {
  STARTED_PROCESS_TARGETS+=("$1")
  STARTED_PROCESS_TIMES+=("$(process_start_time "$1")")
}

# Each line holds a kill target and its leader's start time, so a recycled
# PID is never signalled.
record_owned_processes() {
  local index=0

  [ -n "$OWNED_PROCESSES_FILE" ] || return 0
  : > "$OWNED_PROCESSES_FILE"
  for ((index = 0; index < ${#STARTED_PROCESS_TARGETS[@]}; index += 1)); do
    printf '%s\t%s\n' "${STARTED_PROCESS_TARGETS[$index]}" "${STARTED_PROCESS_TIMES[$index]}" >> "$OWNED_PROCESSES_FILE"
  done
}

stop_owned_processes() {
  local targets=()
  local target=""
  local started=""
  local current=""

  if [ -f "$OWNED_PROCESSES_FILE" ]; then
    while IFS=$'\t' read -r target started; do
      [ -n "$target" ] && [ -n "$started" ] || continue
      current="$(process_start_time "$target")"
      if [ "$current" = "$started" ]; then
        targets+=("$target")
      elif [ -z "$current" ] && [ "${target#-}" != "$target" ] && kill -0 -- "$target" 2>/dev/null; then
        # The leader exited but members remain, such as backend children on
        # APP_BASE_PORT. A PGID stays allocated while any member lives, so
        # this is still the recorded group.
        targets+=("$target")
      fi
    done < "$OWNED_PROCESSES_FILE"
  fi
  if [ "${#targets[@]}" -gt 0 ]; then
    echo "  Stopping ${#targets[@]} process target(s) recorded in $OWNED_PROCESSES_FILE..."
    if ! terminate_process_targets "${targets[@]}"; then
      echo "Error: failed to stop the recorded processes"
      return 1
    fi
  else
    echo "  No recorded processes are running"
  fi
  rm -f "$OWNED_PROCESSES_FILE"
}

require_port_released() {
  local port="$1"
  local label="$2"

  if ! wait_for_port_state "$port" "no" 10 0.2; then
    echo "Error: $label port $port is held by a process this launcher did not start; leaving it running."
    list_listening_pids "$port" | while IFS= read -r pid; do ps -p "$pid" -o pid=,command= || true; done
    return 1
  fi
}

cleanup_failed_start() {
  local status=$?
  trap - EXIT
  if [ "$status" -ne 0 ] && [ "${#STARTED_PROCESS_TARGETS[@]}" -gt 0 ]; then
    set +e
    echo "Cleaning up processes from failed startup..."
    terminate_process_targets "${STARTED_PROCESS_TARGETS[@]}"
  fi
  exit "$status"
}

start_and_wait() {
  local label="$1"
  local port="$2"
  local log_file="$3"
  local detached=0
  shift 3

  : > "$log_file"
  if command -v setsid >/dev/null 2>&1; then
    setsid "$@" > "$log_file" 2>&1 &
    detached=1
  else
    nohup "$@" > "$log_file" 2>&1 &
  fi
  local pid=$!
  if [ "$detached" -eq 1 ]; then
    remember_started_target "-$pid"
  else
    remember_started_target "$pid"
  fi
  echo "  PID: $pid"

  for ((i = 0; i < 180; i += 1)); do
    if wait_for_port_state "$port" "yes" 1 0; then
      local listener listener_pgid
      while IFS= read -r listener; do
        listener_pgid="$(ps -o pgid= -p "$listener" 2>/dev/null | tr -d ' ')"
        # Without setsid (macOS), tsx's listener is a child of the launcher.
        # Its process group is shared with our shell, so check ancestry instead.
        if [ "$listener" = "$pid" ] || { [ "$detached" -eq 1 ] && [ "$listener_pgid" = "$pid" ]; } ||
          { [ "$detached" -eq 0 ] && is_descendant_of "$listener" "$pid"; }; then
          if [ "$detached" -eq 0 ] && [ "$listener" != "$pid" ]; then
            # Killing a launcher alone can orphan its listener after a later failure.
            remember_started_target "$listener"
          fi
          return 0
        fi
      done < <(list_listening_pids "$port")
      echo "Error: another process acquired $label port $port during startup."
      return 1
    fi
    if ! kill -0 "$pid" 2>/dev/null; then
      echo "Error: $label exited before binding port $port."
      show_log_tail "$label" "$log_file"
      return 1
    fi
    sleep 0.5
  done

  echo "Error: $label did not bind port $port in time."
  show_log_tail "$label" "$log_file"
  return 1
}

trap cleanup_failed_start EXIT

if [ "$KILL_ONLY" -eq 1 ]; then
  echo "Stopping existing processes (kill-only)..."
  if [ -n "$OWNED_PROCESSES_FILE" ]; then
    stop_owned_processes
    echo "Done. Processes recorded for ports $FRONTEND_PORT / $BACKEND_PORT stopped."
  else
    stop_port_listeners "$FRONTEND_PORT" "frontend"
    stop_port_listeners "$BACKEND_PORT" "backend"
    echo "Done. Ports $FRONTEND_PORT / $BACKEND_PORT cleared."
  fi
  exit 0
fi

if [ "$INTRANET_ENABLED" -eq 1 ]; then
  BIND_IP=$(get_lan_ip)
  if [ -z "$BIND_IP" ]; then
    echo "Error: --intranet could not determine the LAN IP. On macOS use en0 (ipconfig getifaddr en0); on Linux ensure eth0 exists."
    exit 1
  fi
  BIND_SCOPE="intranet"
elif [ "$TAILSCALE_ENABLED" -eq 1 ]; then
  if ! command -v tailscale >/dev/null 2>&1 || ! BIND_IP=$(tailscale ip -4) || [ -z "$BIND_IP" ]; then
    echo "Error: --tailscale requires a running Tailscale client with an IPv4 address."
    exit 1
  fi
  BIND_SCOPE="Tailscale"
else
  BIND_IP="127.0.0.1"
  BIND_SCOPE="local only; pass --intranet or --tailscale for remote access"
fi

echo "Preparing local dependencies..."
if [ "${LOCAL_DEPENDENCIES_READY:-0}" != 1 ]; then
  SHARED_DATA_DIR="$SHARED_DATA_DIR" node "$SCRIPT_DIR/scripts/local-services.mjs"
  set -a
  # shellcheck disable=SC1090
  . "$SHARED_DATA_DIR/dependencies.local"
  set +a
fi

echo "Ensuring immutable replay viewer..."
if [ -n "${REPLAY_VIEWER_BUILD_ID:-}" ]; then "$PNPM_BIN" run build:cards-manifest; fi
REPLAY_VIEWER_BUILD_ID="${REPLAY_VIEWER_BUILD_ID:-$(
  env \
    REPLAY_VIEWER_ROOT="$REPLAY_VIEWER_ROOT" \
    "$PNPM_BIN" run build:replay-viewer | tail -n 1
)}"
export GAME_BUILD_ID="${GAME_BUILD_ID:-$(git -C "$SCRIPT_DIR" rev-parse HEAD)}"
env REPLAY_VIEWER_ROOT="$REPLAY_VIEWER_ROOT" REPLAY_VIEWER_BUILD_ID="$REPLAY_VIEWER_BUILD_ID" "$PNPM_BIN" exec tsx scripts/upload-replay-viewer.ts

RESET_CONFIRMED=0
RESET_REASON=""
if [ "$DRAFT_ENABLED" -eq 1 ]; then
  RESET_REASON="--draft starts fixed dev rooms from the draft phase."
else
  RESET_REASONS=()
  if [ "$PARENTS_ENABLED" -eq 1 ]; then
    if [ "$DRAFT_ENABLED" -eq 1 ]; then
      MISSING_PARENT_ROOMS="$(dev_rooms_without_variant parents)"
    else
      MISSING_PARENT_ROOMS="$(dev_rooms_without_variant direct-parents)"
    fi
    if [ -n "$MISSING_PARENT_ROOMS" ]; then
      RESET_REASONS+=("existing fixed dev room(s) are not Parent Cards games: $MISSING_PARENT_ROOMS.")
    fi
  fi
  if [ "$SEASONS_ENABLED" -eq 1 ]; then
    MISSING_SEASONS_ROOMS="$(dev_rooms_without_variant seasons)"
    if [ -n "$MISSING_SEASONS_ROOMS" ]; then
      RESET_REASONS+=("existing fixed dev room(s) are not Through the Seasons games: $MISSING_SEASONS_ROOMS.")
    fi
  fi
  if [ "$MOOR_ENABLED" -eq 1 ]; then
    MISSING_MOOR_ROOMS="$(dev_rooms_without_variant moor)"
    if [ -n "$MISSING_MOOR_ROOMS" ]; then
      RESET_REASONS+=("existing fixed dev room(s) are not Farmers of the Moor games: $MISSING_MOOR_ROOMS.")
    fi
  fi
  if [ "$IRRIGATION_ENABLED" -eq 1 ]; then
    MISSING_IRRIGATION_ROOMS="$(dev_rooms_without_variant irrigation)"
    if [ -n "$MISSING_IRRIGATION_ROOMS" ]; then
      RESET_REASONS+=("existing fixed dev room(s) are not Irrigation games: $MISSING_IRRIGATION_ROOMS.")
    fi
  fi
  if [ "$SNAKE_ENABLED" -eq 1 ]; then
    MISSING_SNAKE_ROOMS="$(dev_rooms_without_variant snake)"
    if [ -n "$MISSING_SNAKE_ROOMS" ]; then
      RESET_REASONS+=("existing fixed dev room(s) are not Snake Opening games: $MISSING_SNAKE_ROOMS.")
    fi
  fi
  if [ "${#RESET_REASONS[@]}" -gt 0 ]; then
    RESET_REASON="${RESET_REASONS[*]}"
  fi
fi

if [ -n "$RESET_REASON" ]; then
  confirm_dev_room_reset "$RESET_REASON"
  RESET_CONFIRMED=1
fi

echo "Binding to: $BIND_IP ($BIND_SCOPE)"
if [ "$TAILSCALE_ENABLED" -eq 1 ]; then
  PUBLIC_API_BASE="http://$BIND_IP:$BACKEND_PORT"
else
  PUBLIC_API_BASE="${PUBLIC_API_BASE:-http://$BIND_IP:$BACKEND_PORT}"
fi
FRONTEND_API_BASE="http://$BIND_IP:$BACKEND_PORT"
FRONTEND_WS_BASE="ws://$BIND_IP:$BACKEND_PORT/ws"
FRONTEND_API_ENV=()
# Isolated prerelease rehearsals retain explicit HTTPS origins.
if [ "${RELEASE_CHANNEL:-stable}" = "prerelease" ]; then
  : "${PUBLIC_APP_ORIGIN:?Explicit HTTPS prerelease app origin is required}"
  : "${PUBLIC_API_BASE:?Explicit HTTPS prerelease API origin is required}"
  : "${CORS_ORIGIN:?Explicit HTTPS prerelease browser origin is required}"
  FRONTEND_API_BASE="$(node --input-type=module - "$PUBLIC_APP_ORIGIN" "$PUBLIC_API_BASE" "$CORS_ORIGIN" <<'JS'
const [app, api, cors] = process.argv.slice(2).map(value => new URL(value));
if ([app, api, cors].some(url => url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
  || app.origin !== api.origin || app.origin !== cors.origin || api.pathname !== '/' || cors.pathname !== '/') {
  throw Error('Prerelease local rehearsal requires one explicit HTTPS app/API/browser origin');
}
process.stdout.write(api.origin);
JS
)"
  FRONTEND_WS_BASE="${FRONTEND_API_BASE/https:/wss:}/ws"
  FRONTEND_API_ENV=("VITE_API_BASE=$FRONTEND_API_BASE")
else
  PUBLIC_APP_ORIGIN="http://$BIND_IP:${FRONTEND_PORT:-5173}"
  CORS_ORIGIN="$PUBLIC_APP_ORIGIN"
fi

echo "Stopping existing processes..."
if [ -n "$OWNED_PROCESSES_FILE" ]; then
  stop_owned_processes
  require_port_released "$FRONTEND_PORT" "frontend"
  require_port_released "$BACKEND_PORT" "backend"
else
  stop_port_listeners "$FRONTEND_PORT" "frontend"
  stop_port_listeners "$BACKEND_PORT" "backend"
fi

if [ "$RESET_CONFIRMED" -eq 1 ]; then
  echo "Resetting fixed dev rooms..."
  reset_persisted_dev_rooms
fi

if [ "$PREVIEW_ENABLED" -eq 1 ]; then
  echo "Building frontend preview bundle..."
  env \
    VITE_API_BASE="$FRONTEND_API_BASE" \
    VITE_WS_BASE="$FRONTEND_WS_BASE" \
    VITE_ENABLE_DEV_AUTH_SHORTCUTS=1 \
    "$PNPM_BIN" run build
fi

echo "Starting backend (port $BACKEND_PORT on $BIND_IP, dev2/dev3/dev4/dev5/dev6 recorded in PostgreSQL/S3)..."
start_and_wait "backend" "$BACKEND_PORT" "$BACKEND_LOG" env "${BACKEND_IDENTITY_ENV[@]}" \
  NODE_ENV=development \
  APP_INSTANCES="$APP_INSTANCES" \
  BACKEND_PORT="$BACKEND_PORT" \
  ALLOW_ANONYMOUS_WS="${ALLOW_ANONYMOUS_WS:-true}" \
  ENABLE_AUTH_TEST_HELPERS=1 \
  BACKEND_HOST="$BIND_IP" \
  CORS_ORIGIN="$CORS_ORIGIN" \
  PUBLIC_API_BASE="$PUBLIC_API_BASE" \
  PUBLIC_APP_ORIGIN="$PUBLIC_APP_ORIGIN" \
  DEV_ENABLE_PARENT_CARDS="$([ "$PARENTS_ENABLED" -eq 1 ] && echo true || echo false)" \
  DEV_DRAFT_PARENTS="$([ "$PARENTS_ENABLED" -eq 1 ] && [ "$DRAFT_ENABLED" -eq 0 ] && echo false || echo true)" \
  DEV_ENABLE_THROUGH_THE_SEASONS="$([ "$SEASONS_ENABLED" -eq 1 ] && echo true || echo false)" \
  DEV_ENABLE_FARMERS_OF_THE_MOOR="$([ "$MOOR_ENABLED" -eq 1 ] && echo true || echo false)" \
  DEV_ALLOW_INCOMPLETE_FARMERS_OF_THE_MOOR_MINOR_DEAL="$([ "$MOOR_ENABLED" -eq 1 ] && echo true || echo false)" \
  DEV_ENABLE_IRRIGATION="$([ "$IRRIGATION_ENABLED" -eq 1 ] && echo true || echo false)" \
  DEV_ENABLE_SNAKE_OPENING="$([ "$SNAKE_ENABLED" -eq 1 ] && echo true || echo false)" \
  DEV_DRAFT_MODE="$([ "$DRAFT_ENABLED" -eq 1 ] && echo simultaneous || echo none)" \
  DEV_DRAFT_POOL_SIZE=7 \
  REPLAY_VIEWER_BUILD_ID="$REPLAY_VIEWER_BUILD_ID" \
  REPLAY_VIEWER_ROOT="$REPLAY_VIEWER_ROOT" \
  GAME_BUILD_ID="$GAME_BUILD_ID" \
  COMMUNITY_DATA_DIR="${COMMUNITY_DATA_DIR:-$SHARED_DATA_DIR/community}" \
  "$BACKEND_BIN" "$SCRIPT_DIR/scripts/local-backend.ts"

if [[ "${OBSERVABILITY_ENABLED:-true}" == "true" && -n "${OBSERVABILITY_METRICS_TOKEN:-}" ]]; then
  SHARED_DATA_DIR="$SHARED_DATA_DIR" BACKEND_HOST="$BIND_IP" BACKEND_PORT="$BACKEND_PORT" PUBLIC_API_BASE="http://$BIND_IP:$BACKEND_PORT" \
    node "$SCRIPT_DIR/scripts/observability.mjs"
fi

if [ "$PREVIEW_ENABLED" -eq 1 ]; then
  echo "Starting frontend preview (port $FRONTEND_PORT on $BIND_IP)..."
  start_and_wait "frontend" "$FRONTEND_PORT" "$FRONTEND_LOG" env \
    VITE_API_BASE="$FRONTEND_API_BASE" \
    VITE_WS_BASE="$FRONTEND_WS_BASE" \
    VITE_ENABLE_DEV_AUTH_SHORTCUTS=1 \
    "$FRONTEND_BIN" preview --host "$BIND_IP" --port "$FRONTEND_PORT" --strictPort
else
  echo "Starting frontend (port $FRONTEND_PORT on $BIND_IP)..."
  start_and_wait "frontend" "$FRONTEND_PORT" "$FRONTEND_LOG" env "${FRONTEND_API_ENV[@]}" \
    NODE_ENV=development \
    BACKEND_HOST="$BIND_IP" \
    VITE_WS_BASE="$FRONTEND_WS_BASE" \
    VITE_ENABLE_DEV_AUTH_SHORTCUTS=1 \
    "$FRONTEND_BIN" --host "$BIND_IP" --port "$FRONTEND_PORT" --strictPort
fi
record_owned_processes

echo ""
echo "Persistent dev state: PostgreSQL + private S3"
echo "  SHARED_DATA_DIR    = $SHARED_DATA_DIR"
echo "  VIEWER_BUILD_CACHE = $REPLAY_VIEWER_ROOT"
echo "  REPLAY_VIEWER_ID   = $REPLAY_VIEWER_BUILD_ID"
echo "  FRONTEND_MODE      = $([ "$PREVIEW_ENABLED" -eq 1 ] && echo preview || echo dev)"
[ "$SCRIPT_DIR" != "$MAIN_REPO_DIR" ] && echo "  (running from worktree; anchored to main repo: $MAIN_REPO_DIR)"
echo ""
echo "=== Open Agricola ==="
echo ""
echo "WS persistent dev rooms (each survives backend restart):"
DEV_ROOM_QUERY_SUFFIX=""
if [ "$PARENTS_ENABLED" -eq 1 ]; then
  DEV_ROOM_QUERY_SUFFIX="${DEV_ROOM_QUERY_SUFFIX}&enableParentCards=true"
  if [ "$DRAFT_ENABLED" -eq 0 ]; then
    DEV_ROOM_QUERY_SUFFIX="${DEV_ROOM_QUERY_SUFFIX}&draftParents=false"
  fi
fi
if [ "$SEASONS_ENABLED" -eq 1 ]; then
  DEV_ROOM_QUERY_SUFFIX="${DEV_ROOM_QUERY_SUFFIX}&enableThroughTheSeasons=true"
fi
if [ "$MOOR_ENABLED" -eq 1 ]; then
  DEV_ROOM_QUERY_SUFFIX="${DEV_ROOM_QUERY_SUFFIX}&enableFarmersOfTheMoor=true&allowIncompleteFarmersOfTheMoorMinorDeal=true"
fi
if [ "$IRRIGATION_ENABLED" -eq 1 ]; then
  DEV_ROOM_QUERY_SUFFIX="${DEV_ROOM_QUERY_SUFFIX}&enableIrrigation=true"
fi
if [ "$SNAKE_ENABLED" -eq 1 ]; then
  DEV_ROOM_QUERY_SUFFIX="${DEV_ROOM_QUERY_SUFFIX}&enableSnakeOpening=true"
fi
if [ "$DRAFT_ENABLED" -eq 1 ]; then
  DEV_ROOM_QUERY_SUFFIX="${DEV_ROOM_QUERY_SUFFIX}&draftMode=simultaneous&draftPoolSize=7"
fi
DEV_ROOM_ASSIGNMENTS="$("$PNPM_BIN" exec tsx scripts/local-rooms.ts current)"
for n in 2 3 4 5 6; do
  room_id="$(printf '%s\n' "$DEV_ROOM_ASSIGNMENTS" | sed -n "s/^dev${n}=//p")"
  [ -n "$room_id" ] || room_id="dev$n"
  marker=""
  if [ "$PLAYERS" = "$n" ]; then
    marker="    <-- selected (--players $n)"
  fi
  echo "  ${n}-player room (room=${room_id})${marker}"
  for ((i = 1; i <= n; i += 1)); do
    echo "    P${i}: http://${BIND_IP}:${FRONTEND_PORT}/?player=p${i}&transport=ws&room=${room_id}&devMode=1${DEV_ROOM_QUERY_SUFFIX}"
  done
done
echo ""
echo "HTTP single-player (debug, non-persistent):"
echo "  http://${BIND_IP}:${FRONTEND_PORT}/?player=p1"
echo ""
echo "Platform / workshop testing:"
echo "  Logged-in dev workshop (auth shortcut as p1):"
echo "    http://${BIND_IP}:${FRONTEND_PORT}/?page=workshop&player=p1&devMode=1"
echo "  Login page (real account/session flow):"
echo "    http://${BIND_IP}:${FRONTEND_PORT}/?page=login"
echo "  Logged-in dev lobby (auth shortcut as p1):"
echo "    http://${BIND_IP}:${FRONTEND_PORT}/?player=p1&devMode=1"
echo ""
echo "Logs:"
echo "  tail -f \"$BACKEND_LOG\""
echo "  tail -f \"$FRONTEND_LOG\""
echo "====================="
