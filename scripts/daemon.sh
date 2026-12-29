#!/usr/bin/env bash
set -euo pipefail

CALLER_PWD="$(pwd)"
SCRIPT_REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

resolve_primary_repo_root() {
    local script_root="$1"
    local common_dir=""
    if command -v git >/dev/null 2>&1; then
        common_dir="$(git -C "$script_root" rev-parse --git-common-dir 2>/dev/null || true)"
    fi
    if [ -n "$common_dir" ]; then
        if [ "${common_dir#/}" = "$common_dir" ]; then
            common_dir="$(cd "$script_root" && cd "$common_dir" && pwd)"
        else
            common_dir="$(cd "$common_dir" && pwd)"
        fi
        (cd "$common_dir/.." && pwd)
    else
        printf '%s' "$script_root"
    fi
}

PRIMARY_REPO_ROOT="$(resolve_primary_repo_root "$SCRIPT_REPO_ROOT")"

if [ -f "${SCRIPT_REPO_ROOT}/.env" ]; then
    ENV_FILE="${SCRIPT_REPO_ROOT}/.env"
elif [ -f "${PRIMARY_REPO_ROOT}/.env" ]; then
    ENV_FILE="${PRIMARY_REPO_ROOT}/.env"
else
    ENV_FILE="${PRIMARY_REPO_ROOT}/.env"
fi

BACKUP_DIR="${PRIMARY_REPO_ROOT}/backups"
TEST_PROJECT_NAME="chores-daemon-test"

LAUNCHD_LABEL="com.sabetsain.chore-tracking"
LAUNCHD_PLIST="${HOME}/Library/LaunchAgents/${LAUNCHD_LABEL}.plist"
SYSTEMD_UNIT_NAME="chore-tracking.service"
SYSTEMD_UNIT_FILE="${HOME}/.config/systemd/user/${SYSTEMD_UNIT_NAME}"

DEFAULT_DEV_JWT_SECRETS=(
    "dev_jwt_secret_key_change_in_production"
    "dev-secret-change-in-production"
)

# Read a single KEY=VALUE entry from .env without sourcing arbitrary shell syntax
# (safe for JSON values like CORS_ORIGINS=["http://localhost:3000"]).
read_env_var() {
    local key="$1"
    if [ ! -f "$ENV_FILE" ]; then
        return 0
    fi
    local line
    line="$(grep -E "^[[:space:]]*(export[[:space:]]+)?${key}=" "$ENV_FILE" | tail -n 1 || true)"
    if [ -z "$line" ]; then
        return 0
    fi
    local value="${line#*=}"
    # Strip trailing CR (CRLF safety)
    value="${value%$'\r'}"
    # Trim leading/trailing whitespace
    value="${value#"${value%%[![:space:]]*}"}"
    value="${value%"${value##*[![:space:]]}"}"
    # Strip matching surrounding quotes
    if [[ "$value" == \"*\" && "$value" == *\" ]]; then
        value="${value:1:${#value}-2}"
    elif [[ "$value" == \'*\' && "$value" == *\' ]]; then
        value="${value:1:${#value}-2}"
    fi
    printf '%s' "$value"
}

get_config() {
    local key="$1"
    local default_val="$2"
    local env_val="${!key-}"
    if [ -n "$env_val" ]; then
        printf '%s' "$env_val"
        return 0
    fi
    local file_val
    file_val="$(read_env_var "$key")"
    if [ -n "$file_val" ]; then
        printf '%s' "$file_val"
        return 0
    fi
    printf '%s' "$default_val"
}

APP_PORT="$(get_config "APP_PORT" "3000")"
ENGINE=""
COMPOSE_CMD=()
PROD_COMPOSE_FILES=()
TEST_COMPOSE_FILES=()

resolve_compose_file() {
    local preferred_root="$1"
    local filename="$2"
    if [ -f "${preferred_root}/${filename}" ]; then
        printf '%s/%s' "$preferred_root" "$filename"
    else
        printf '%s/%s' "$PRIMARY_REPO_ROOT" "$filename"
    fi
}

resolve_prod_compose_files() {
    local base_file="${PRIMARY_REPO_ROOT}/compose.daemon.yaml"
    local podman_file="${PRIMARY_REPO_ROOT}/compose.podman.yaml"
    if [ "$ENGINE" = "podman" ]; then
        PROD_COMPOSE_FILES=(-f "$base_file" -f "$podman_file")
    else
        PROD_COMPOSE_FILES=(-f "$base_file")
    fi
}

resolve_test_compose_files() {
    local source_root="${1:-$SCRIPT_REPO_ROOT}"
    local base_file podman_file test_file
    base_file="$(resolve_compose_file "$source_root" "compose.daemon.yaml")"
    podman_file="$(resolve_compose_file "$source_root" "compose.podman.yaml")"
    test_file="$(resolve_compose_file "$source_root" "compose.daemon.test.yaml")"

    if [ "$ENGINE" = "podman" ]; then
        TEST_COMPOSE_FILES=(-f "$base_file" -f "$podman_file" -f "$test_file")
    else
        TEST_COMPOSE_FILES=(-f "$base_file" -f "$test_file")
    fi
}

detect_engine() {
    local requested="${CONTAINER_ENGINE:-}"

    if [ -n "$requested" ]; then
        case "$requested" in
            podman)
                if ! command -v podman >/dev/null 2>&1 || ! podman compose version >/dev/null 2>&1; then
                    echo "Error: CONTAINER_ENGINE=podman requested, but 'podman compose' is not available." >&2
                    exit 1
                fi
                ENGINE="podman"
                ;;
            docker)
                if ! command -v docker >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
                    echo "Error: CONTAINER_ENGINE=docker requested, but 'docker compose' is not available." >&2
                    exit 1
                fi
                ENGINE="docker"
                ;;
            *)
                echo "Error: Invalid CONTAINER_ENGINE='${requested}'. Use 'podman' or 'docker'." >&2
                exit 1
                ;;
        esac
    else
        # Prefer Podman when installed, compose-capable, and active/usable.
        if command -v podman >/dev/null 2>&1 \
            && podman compose version >/dev/null 2>&1 \
            && podman info >/dev/null 2>&1; then
            ENGINE="podman"
        elif command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
            ENGINE="docker"
        else
            echo "Error: Neither an active 'podman compose' nor 'docker compose' was found." >&2
            echo "Install Docker Desktop / Docker Engine or Podman (with podman compose) and ensure it is running." >&2
            echo "You can override auto-detection with CONTAINER_ENGINE=podman or CONTAINER_ENGINE=docker." >&2
            exit 1
        fi
    fi

    if [ "$ENGINE" = "podman" ]; then
        COMPOSE_CMD=(podman compose)
    else
        COMPOSE_CMD=(docker compose)
    fi
    resolve_prod_compose_files
}

run_prod_compose() {
    local env_file_args=()
    if [ -f "$ENV_FILE" ]; then
        env_file_args=(--env-file "$ENV_FILE")
    fi
    (
        cd "$PRIMARY_REPO_ROOT"
        "${COMPOSE_CMD[@]}" ${env_file_args[@]+"${env_file_args[@]}"} "${PROD_COMPOSE_FILES[@]}" ${1+"$@"}
    )
}

run_test_compose() {
    local env_file_args=()
    if [ -f "$ENV_FILE" ]; then
        env_file_args=(--env-file "$ENV_FILE")
    fi
    (
        cd "$PRIMARY_REPO_ROOT"
        "${COMPOSE_CMD[@]}" -p "$TEST_PROJECT_NAME" ${env_file_args[@]+"${env_file_args[@]}"} "${TEST_COMPOSE_FILES[@]}" ${1+"$@"}
    )
}

list_running_chore_containers() {
    "${ENGINE}" ps --format '{{.Names}}' 2>/dev/null \
        | grep -E '^chores-daemon-(test-)?(db|backend|frontend)$' || true
}

detect_active_mode() {
    local running
    running="$(list_running_chore_containers)"
    if printf '%s\n' "$running" | grep -q '^chores-daemon-test-'; then
        printf 'test'
    elif printf '%s\n' "$running" | grep -q '^chores-daemon-'; then
        printf 'production'
    else
        printf 'stopped'
    fi
}

is_prod_db_running() {
    local running
    running="$("${ENGINE}" ps --format '{{.Names}}' 2>/dev/null || true)"
    printf '%s\n' "$running" | grep -qx 'chores-daemon-db'
}

resolve_git_ref() {
    local dir="$1"
    if ! command -v git >/dev/null 2>&1; then
        return 0
    fi
    if ! git -C "$dir" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
        return 0
    fi
    local sha branch dirty=""
    sha="$(git -C "$dir" rev-parse --short HEAD 2>/dev/null || true)"
    if [ -z "$sha" ]; then
        return 0
    fi
    branch="$(git -C "$dir" symbolic-ref --short HEAD 2>/dev/null || true)"
    if [ -z "$branch" ]; then
        branch="detached"
    fi
    if [ -n "$(git -C "$dir" status --porcelain 2>/dev/null || true)" ]; then
        dirty="+dirty"
    fi
    printf '%s@%s%s' "$branch" "$sha" "$dirty"
}

check_env_and_secret() {
    if [ ! -f "$ENV_FILE" ]; then
        echo "Error: Missing ${ENV_FILE}." >&2
        echo "" >&2
        echo "Create a .env file from .env.example and set a strong JWT_SECRET:" >&2
        echo "  cp .env.example .env" >&2
        echo "  openssl rand -hex 32" >&2
        echo "" >&2
        exit 1
    fi

    local jwt_secret
    jwt_secret="$(get_config "JWT_SECRET" "")"
    local is_invalid=0

    if [ -z "$jwt_secret" ]; then
        is_invalid=1
    else
        for default_secret in "${DEFAULT_DEV_JWT_SECRETS[@]}"; do
            if [ "$jwt_secret" = "$default_secret" ]; then
                is_invalid=1
                break
            fi
        done
    fi

    if [ "$is_invalid" -eq 1 ]; then
        echo "Error: JWT_SECRET in ${ENV_FILE} is empty or still set to a development default." >&2
        echo "" >&2
        echo "Generate a strong random secret and update JWT_SECRET in .env:" >&2
        echo "  openssl rand -hex 32" >&2
        echo "" >&2
        exit 1
    fi

    local vapid_pub vapid_priv vapid_sub vapid_sub_lower
    vapid_pub="$(get_config "VAPID_PUBLIC_KEY" "")"
    vapid_priv="$(get_config "VAPID_PRIVATE_KEY" "")"
    if [ -z "$vapid_pub" ] || [ -z "$vapid_priv" ]; then
        echo "Warning: VAPID_PUBLIC_KEY and/or VAPID_PRIVATE_KEY is empty in ${ENV_FILE}." >&2
        echo "  Web Push notifications will be disabled until both keys are configured." >&2
    fi
    vapid_sub="$(get_config "VAPID_CLAIMS_EMAIL" "mailto:admin@example.com")"
    vapid_sub_lower="$(printf '%s' "$vapid_sub" | tr '[:upper:]' '[:lower:]')"
    if [[ "$vapid_sub_lower" == *".local"* || "$vapid_sub_lower" == *"localhost"* || "$vapid_sub_lower" == http://* ]]; then
        echo "Warning: VAPID_CLAIMS_EMAIL ('${vapid_sub}') may be rejected by Apple APNs / py_vapid." >&2
        echo "  Use a routable mailto: address or an origin-only https:// URL." >&2
    fi
}

probe_endpoint() {
    local url="$1"
    local label="$2"

    echo ""
    echo "--- ${label} (${url}) ---"

    if command -v curl >/dev/null 2>&1; then
        local response http_code body
        if response="$(curl -sS --max-time 5 -w $'\n%{http_code}' "$url" 2>&1)"; then
            http_code="${response##*$'\n'}"
            body="${response%$'\n'*}"
            echo "HTTP ${http_code}"
            echo "$body"
        else
            echo "UNREACHABLE: ${response}"
        fi
    elif command -v python3 >/dev/null 2>&1; then
        python3 - "$url" <<'PY'
import sys, urllib.error, urllib.request
url = sys.argv[1]
try:
    with urllib.request.urlopen(url, timeout=5) as resp:
        print(f"HTTP {resp.status}")
        print(resp.read().decode("utf-8", errors="replace"))
except urllib.error.HTTPError as exc:
    print(f"HTTP {exc.code}")
    print(exc.read().decode("utf-8", errors="replace"))
except Exception as exc:
    print(f"UNREACHABLE: {exc}")
PY
    else
        echo "UNAVAILABLE: neither curl nor python3 is installed."
    fi
}

require_tailscale() {
    if ! command -v tailscale >/dev/null 2>&1; then
        echo "Error: 'tailscale' CLI not found on PATH." >&2
        echo "Install Tailscale from https://tailscale.com/download and sign in first." >&2
        exit 1
    fi
}

print_usage() {
    cat <<'EOF'
Usage: ./scripts/daemon.sh <command> [options]

Thin host lifecycle CLI for the Household Coordination container daemon stack
(compose.daemon.yaml + compose.podman.yaml when using Podman;
compose.daemon.test.yaml overlay for isolated test mode).

Commands:
  start [--build|--no-build]
                       Validate .env / JWT_SECRET, stop any test stack, and start
                       production (default: up -d --build)
  prod [--build|--no-build]
                       Switch back to production from test mode
                       (default: up -d --no-build for rapid rollback)
  test [--source <path>] [--reset-db] [--no-build]
                       Pre-flight validate & build isolated test stack, stop
                       production (preserving prod DB), and start chores-daemon-test
  test-reset           Remove test containers and chores-daemon-test_postgres_daemon_data
                       (production containers and volume untouched)
  stop                 Stop and remove both test and production daemon containers
                       (data volumes preserved)
  restart [service]    Restart the active stack (in-place in test mode) or a service
  status               Show active mode, engine, active containers, /healthz, /readyz
  logs [service]       Follow container logs (--tail=100) for the active stack
  backup               Stream a timestamped pg_dump.sql.gz of production DB into
                       ./backups/ (refuses unless chores-daemon-db is running)
  install              Install and enable OS login auto-start anchored to primary repo
                       (macOS launchd LaunchAgent or Linux systemd --user)
  uninstall            Disable and remove OS login auto-start unit
  tailscale-enable     Run 'tailscale serve --bg http://127.0.0.1:<APP_PORT>'
  tailscale-status     Show current 'tailscale serve status'
  tailscale-disable    Disable Tailscale Serve HTTPS proxy on port 443
  help, --help, -h     Show this help message

Environment overrides:
  CONTAINER_ENGINE     Force 'podman' or 'docker' (auto-detects Podman first)
  APP_PORT             Loopback host port mapped to frontend :8080 (default: 3000)
EOF
}

cmd_start_prod_common() {
    local default_build="$1"
    local cmd_name="$2"
    shift 2

    local build_flag=()
    if [ "$default_build" -eq 1 ]; then
        build_flag=(--build)
    fi

    while [ "$#" -gt 0 ]; do
        case "$1" in
            --no-build)
                build_flag=()
                shift
                ;;
            --build)
                build_flag=(--build)
                shift
                ;;
            *)
                echo "Error: Unknown option for '${cmd_name}': ${1}" >&2
                exit 1
                ;;
        esac
    done

    check_env_and_secret
    detect_engine
    resolve_test_compose_files "$SCRIPT_REPO_ROOT"

    echo "Ensuring test daemon stack is stopped (${TEST_PROJECT_NAME})..."
    run_test_compose down || true

    echo "Starting production daemon stack with ${ENGINE} (${PROD_COMPOSE_FILES[*]})..."
    run_prod_compose up -d ${build_flag[@]+"${build_flag[@]}"}
    echo "Daemon stack started on http://127.0.0.1:${APP_PORT}"
}

cmd_start() {
    cmd_start_prod_common 1 "start" ${1+"$@"}
}

cmd_prod() {
    cmd_start_prod_common 0 "prod" ${1+"$@"}
}

cmd_test() {
    local source_arg=""
    local reset_db=0
    local do_build=1

    while [ "$#" -gt 0 ]; do
        case "$1" in
            --source)
                if [ "$#" -lt 2 ] || [ -z "${2:-}" ]; then
                    echo "Error: '--source' requires a directory path." >&2
                    exit 1
                fi
                source_arg="$2"
                shift 2
                ;;
            --source=*)
                source_arg="${1#--source=}"
                if [ -z "$source_arg" ]; then
                    echo "Error: '--source=' requires a non-empty directory path." >&2
                    exit 1
                fi
                shift
                ;;
            --reset-db)
                reset_db=1
                shift
                ;;
            --no-build)
                do_build=0
                shift
                ;;
            *)
                echo "Error: Unknown option for 'test': ${1}" >&2
                exit 1
                ;;
        esac
    done

    local source_root
    if [ -n "$source_arg" ]; then
        if [ "${source_arg#/}" = "$source_arg" ]; then
            if [ ! -d "${CALLER_PWD}/${source_arg}" ]; then
                echo "Error: Source directory does not exist: ${source_arg}" >&2
                exit 1
            fi
            source_root="$(cd "${CALLER_PWD}/${source_arg}" && pwd)"
        else
            if [ ! -d "$source_arg" ]; then
                echo "Error: Source directory does not exist: ${source_arg}" >&2
                exit 1
            fi
            source_root="$(cd "$source_arg" && pwd)"
        fi
    else
        source_root="$SCRIPT_REPO_ROOT"
    fi

    if [ ! -f "${source_root}/backend/Dockerfile" ]; then
        echo "Error: Missing ${source_root}/backend/Dockerfile." >&2
        exit 1
    fi
    if [ ! -f "${source_root}/frontend/Dockerfile" ]; then
        echo "Error: Missing ${source_root}/frontend/Dockerfile." >&2
        exit 1
    fi

    check_env_and_secret
    detect_engine
    resolve_test_compose_files "$source_root"

    export TEST_BACKEND_CONTEXT="${source_root}/backend"
    export TEST_FRONTEND_CONTEXT="${source_root}/frontend"
    APP_GIT_REF="$(resolve_git_ref "$source_root")"
    export APP_GIT_REF

    echo "Validating test Compose configuration (${ENGINE})..."
    run_test_compose config >/dev/null

    if [ "$do_build" -eq 1 ]; then
        echo "Building test images from ${source_root} (production remains running)..."
        run_test_compose build
    fi

    echo "Stopping production daemon stack (chores_postgres_daemon_data preserved)..."
    run_prod_compose down || true

    if [ "$reset_db" -eq 1 ]; then
        echo "Resetting test database volume (chores-daemon-test_postgres_daemon_data)..."
        run_test_compose down -v
    fi

    echo "Starting test daemon stack (${TEST_PROJECT_NAME}) with ${ENGINE}..."
    run_test_compose up -d --no-build
    echo "Test daemon stack started on http://127.0.0.1:${APP_PORT} (APP_GIT_REF=${APP_GIT_REF:-none})"
}

cmd_test_reset() {
    if [ "$#" -gt 0 ]; then
        echo "Error: Unknown option for 'test-reset': ${1}" >&2
        exit 1
    fi
    detect_engine
    resolve_test_compose_files "$SCRIPT_REPO_ROOT"
    echo "Resetting test daemon stack and volume (${TEST_PROJECT_NAME})..."
    run_test_compose down -v
    echo "Test daemon stack and chores-daemon-test_postgres_daemon_data removed (production untouched)."
}

cmd_stop() {
    detect_engine
    resolve_test_compose_files "$SCRIPT_REPO_ROOT"
    echo "Stopping daemon stack (${ENGINE})..."
    run_test_compose down || true
    run_prod_compose down || true
    echo "Daemon stack stopped. (Volume postgres_daemon_data preserved)"
}

cmd_restart() {
    check_env_and_secret
    detect_engine
    local mode
    mode="$(detect_active_mode)"

    if [ "$mode" = "test" ]; then
        resolve_test_compose_files "$SCRIPT_REPO_ROOT"
        if [ "$#" -gt 0 ]; then
            echo "Restarting test service(s) $* in-place (${ENGINE})..."
            run_test_compose restart ${1+"$@"}
        else
            echo "Restarting test daemon stack in-place (${ENGINE})..."
            run_test_compose restart
        fi
        echo "Test daemon stack restarted."
    else
        if [ "$#" -gt 0 ]; then
            echo "Restarting service(s) $* (${ENGINE})..."
            run_prod_compose restart ${1+"$@"}
        else
            echo "Restarting daemon stack (${ENGINE})..."
            run_prod_compose down
            run_prod_compose up -d
        fi
        echo "Daemon stack restarted."
    fi
}

cmd_status() {
    detect_engine
    local mode
    mode="$(detect_active_mode)"
    echo "Mode: ${mode}"
    echo "Engine: ${ENGINE}"
    if [ "$mode" = "test" ]; then
        resolve_test_compose_files "$SCRIPT_REPO_ROOT"
        echo "Compose: ${COMPOSE_CMD[*]} -p ${TEST_PROJECT_NAME} ${TEST_COMPOSE_FILES[*]}"
    else
        echo "Compose: ${COMPOSE_CMD[*]} ${PROD_COMPOSE_FILES[*]}"
    fi
    echo "App URL: http://127.0.0.1:${APP_PORT}"
    echo ""
    if [ "$mode" = "stopped" ]; then
        echo "Active containers: none"
    else
        "${ENGINE}" ps --filter "name=chores-daemon-"
    fi
    probe_endpoint "http://127.0.0.1:${APP_PORT}/healthz" "Liveness /healthz"
    probe_endpoint "http://127.0.0.1:${APP_PORT}/readyz" "Readiness /readyz"
}

cmd_logs() {
    detect_engine
    local mode
    mode="$(detect_active_mode)"
    if [ "$mode" = "test" ]; then
        resolve_test_compose_files "$SCRIPT_REPO_ROOT"
        run_test_compose logs -f --tail=100 ${1+"$@"}
    else
        run_prod_compose logs -f --tail=100 ${1+"$@"}
    fi
}

cmd_backup() {
    detect_engine
    if ! is_prod_db_running; then
        local mode
        mode="$(detect_active_mode)"
        echo "Error: Production database container 'chores-daemon-db' is not running (current mode: ${mode})." >&2
        if [ "$mode" = "test" ]; then
            echo "Refusing to back up the test database into ${BACKUP_DIR}/." >&2
            echo "Switch back to production first with: ./scripts/daemon.sh prod" >&2
        else
            echo "Start production first with: ./scripts/daemon.sh start" >&2
        fi
        exit 1
    fi

    mkdir -p "$BACKUP_DIR"

    local pg_user pg_db timestamp backup_file tmp_file
    pg_user="$(get_config "POSTGRES_USER" "chores")"
    pg_db="$(get_config "POSTGRES_DB" "chores_db")"
    timestamp="$(date -u +"%Y%m%dT%H%M%SZ")"
    backup_file="${BACKUP_DIR}/chore_tracking_${timestamp}.sql.gz"
    tmp_file="${backup_file}.tmp"

    trap 'rm -f "${tmp_file:-}"' RETURN

    echo "Streaming pg_dump from 'chores-daemon-db' (${pg_db}) to ${backup_file}..."
    run_prod_compose exec -T db pg_dump -U "$pg_user" -d "$pg_db" | gzip -c > "$tmp_file"
    mv "$tmp_file" "$backup_file"

    echo "Backup complete: ${backup_file} ($(du -h "$backup_file" | awk '{print $1}'))"
}

cmd_install() {
    detect_engine
    local os_name
    os_name="$(uname -s)"

    case "$os_name" in
        Darwin)
            local start_cmd
            if [ "$ENGINE" = "podman" ]; then
                start_cmd="podman machine start || true; '${PRIMARY_REPO_ROOT}/scripts/daemon.sh' start --no-build"
            else
                start_cmd="'${PRIMARY_REPO_ROOT}/scripts/daemon.sh' start --no-build"
            fi

            mkdir -p "${HOME}/Library/LaunchAgents"
            cat > "$LAUNCHD_PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>${LAUNCHD_LABEL}</string>
    <key>ProgramArguments</key>
    <array>
        <string>/bin/bash</string>
        <string>-lc</string>
        <string>${start_cmd}</string>
    </array>
    <key>WorkingDirectory</key>
    <string>${PRIMARY_REPO_ROOT}</string>
    <key>RunAtLoad</key>
    <true/>
    <key>StandardOutPath</key>
    <string>${HOME}/Library/Logs/${LAUNCHD_LABEL}.out.log</string>
    <key>StandardErrorPath</key>
    <string>${HOME}/Library/Logs/${LAUNCHD_LABEL}.err.log</string>
</dict>
</plist>
EOF
            launchctl unload "$LAUNCHD_PLIST" >/dev/null 2>&1 || true
            launchctl load -w "$LAUNCHD_PLIST"
            echo "Installed macOS LaunchAgent: ${LAUNCHD_PLIST}"
            echo "Logs: ${HOME}/Library/Logs/${LAUNCHD_LABEL}.{out,err}.log"
            ;;
        Linux)
            mkdir -p "${HOME}/.config/systemd/user"
            cat > "$SYSTEMD_UNIT_FILE" <<EOF
[Unit]
Description=Household Coordination Container Daemon
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=${PRIMARY_REPO_ROOT}
Environment=CONTAINER_ENGINE=${ENGINE}
ExecStart=${PRIMARY_REPO_ROOT}/scripts/daemon.sh start --no-build
ExecStop=${PRIMARY_REPO_ROOT}/scripts/daemon.sh stop

[Install]
WantedBy=default.target
EOF
            systemctl --user daemon-reload
            systemctl --user enable --now "$SYSTEMD_UNIT_NAME"
            echo "Installed and enabled systemd user unit: ${SYSTEMD_UNIT_FILE}"
            echo "Tip: to start before interactive login, run: loginctl enable-linger \"\$USER\""
            ;;
        *)
            echo "Error: Unsupported OS '${os_name}' for 'install'. Only macOS (Darwin) and Linux are supported." >&2
            exit 1
            ;;
    esac
}

cmd_uninstall() {
    local os_name
    os_name="$(uname -s)"

    case "$os_name" in
        Darwin)
            if [ -f "$LAUNCHD_PLIST" ]; then
                launchctl unload "$LAUNCHD_PLIST" >/dev/null 2>&1 || true
                rm -f "$LAUNCHD_PLIST"
                echo "Removed macOS LaunchAgent: ${LAUNCHD_PLIST}"
            else
                echo "LaunchAgent not found at ${LAUNCHD_PLIST} (nothing to remove)."
            fi
            ;;
        Linux)
            if [ -f "$SYSTEMD_UNIT_FILE" ]; then
                systemctl --user disable --now "$SYSTEMD_UNIT_NAME" >/dev/null 2>&1 || true
                rm -f "$SYSTEMD_UNIT_FILE"
                systemctl --user daemon-reload >/dev/null 2>&1 || true
                echo "Removed systemd user unit: ${SYSTEMD_UNIT_FILE}"
            else
                echo "systemd user unit not found at ${SYSTEMD_UNIT_FILE} (nothing to remove)."
            fi
            ;;
        *)
            echo "Error: Unsupported OS '${os_name}' for 'uninstall'." >&2
            exit 1
            ;;
    esac
}

cmd_tailscale_enable() {
    require_tailscale
    local target="http://127.0.0.1:${APP_PORT}"
    echo "Enabling Tailscale Serve HTTPS proxy -> ${target}..."
    tailscale serve --bg "$target"

    local dns_name=""
    if command -v python3 >/dev/null 2>&1; then
        dns_name="$(tailscale status --json 2>/dev/null | python3 -c '
import json, sys
try:
    data = json.load(sys.stdin)
    print(data.get("Self", {}).get("DNSName", "").rstrip("."))
except Exception:
    pass
' || true)"
    fi

    if [ -n "$dns_name" ]; then
        echo "Tailscale Serve active at: https://${dns_name}"
    else
        echo "Tailscale Serve configured. Current status:"
        tailscale serve status || true
    fi
}

cmd_tailscale_status() {
    require_tailscale
    tailscale serve status
}

cmd_tailscale_disable() {
    require_tailscale
    echo "Disabling Tailscale Serve HTTPS proxy..."
    if ! tailscale serve --https=443 off; then
        tailscale serve reset
    fi
    echo "Tailscale Serve disabled."
}

CMD="${1:-help}"
if [ "$#" -gt 0 ]; then
    shift
fi

case "$CMD" in
    start)
        cmd_start ${1+"$@"}
        ;;
    prod)
        cmd_prod ${1+"$@"}
        ;;
    test)
        cmd_test ${1+"$@"}
        ;;
    test-reset)
        cmd_test_reset ${1+"$@"}
        ;;
    stop)
        cmd_stop
        ;;
    restart)
        cmd_restart ${1+"$@"}
        ;;
    status)
        cmd_status
        ;;
    logs)
        cmd_logs ${1+"$@"}
        ;;
    backup)
        cmd_backup
        ;;
    install)
        cmd_install
        ;;
    uninstall)
        cmd_uninstall
        ;;
    tailscale-enable)
        cmd_tailscale_enable
        ;;
    tailscale-status)
        cmd_tailscale_status
        ;;
    tailscale-disable)
        cmd_tailscale_disable
        ;;
    help|--help|-h)
        print_usage
        ;;
    *)
        echo "Error: Unknown command '${CMD}'." >&2
        echo "" >&2
        print_usage >&2
        exit 1
        ;;
esac
