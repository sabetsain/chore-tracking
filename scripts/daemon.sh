#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

ENV_FILE="${REPO_ROOT}/.env"
BACKUP_DIR="${REPO_ROOT}/backups"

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
COMPOSE_FILES=()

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
        COMPOSE_FILES=(-f compose.daemon.yaml -f compose.podman.yaml)
    else
        COMPOSE_CMD=(docker compose)
        COMPOSE_FILES=(-f compose.daemon.yaml)
    fi
}

run_compose() {
    "${COMPOSE_CMD[@]}" "${COMPOSE_FILES[@]}" "$@"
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
(compose.daemon.yaml + compose.podman.yaml when using Podman).

Commands:
  start [--no-build]   Validate .env / JWT_SECRET and start the daemon stack
                       (default: up -d --build; pass --no-build to skip rebuild)
  stop                 Stop and remove daemon containers (data volume preserved)
  restart [service]    Restart the daemon stack (or a single named service)
  status               Show detected engine, container states, /healthz, and /readyz
  logs [service]       Follow container logs (--tail=100) for all or one service
  backup               Stream a timestamped pg_dump.sql.gz into ./backups/
  install              Install and enable OS login auto-start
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

cmd_start() {
    local build_flag=(--build)
    for arg in "$@"; do
        case "$arg" in
            --no-build)
                build_flag=()
                ;;
            --build)
                build_flag=(--build)
                ;;
            *)
                echo "Error: Unknown option for 'start': ${arg}" >&2
                exit 1
                ;;
        esac
    done

    check_env_and_secret
    detect_engine

    echo "Starting daemon stack with ${ENGINE} (${COMPOSE_FILES[*]})..."
    run_compose up -d ${build_flag[@]+"${build_flag[@]}"}
    echo "Daemon stack started on http://127.0.0.1:${APP_PORT}"
}

cmd_stop() {
    detect_engine
    echo "Stopping daemon stack (${ENGINE})..."
    run_compose down
    echo "Daemon stack stopped. (Volume postgres_daemon_data preserved)"
}

cmd_restart() {
    check_env_and_secret
    detect_engine
    if [ "$#" -gt 0 ]; then
        echo "Restarting service(s) $* (${ENGINE})..."
        run_compose restart "$@"
    else
        echo "Restarting daemon stack (${ENGINE})..."
        run_compose down
        run_compose up -d
    fi
    echo "Daemon stack restarted."
}

cmd_status() {
    detect_engine
    echo "Engine: ${ENGINE}"
    echo "Compose: ${COMPOSE_CMD[*]} ${COMPOSE_FILES[*]}"
    echo "App URL: http://127.0.0.1:${APP_PORT}"
    echo ""
    run_compose ps
    probe_endpoint "http://127.0.0.1:${APP_PORT}/healthz" "Liveness /healthz"
    probe_endpoint "http://127.0.0.1:${APP_PORT}/readyz" "Readiness /readyz"
}

cmd_logs() {
    detect_engine
    run_compose logs -f --tail=100 "$@"
}

cmd_backup() {
    detect_engine
    mkdir -p "$BACKUP_DIR"

    local pg_user pg_db timestamp backup_file tmp_file
    pg_user="$(get_config "POSTGRES_USER" "chores")"
    pg_db="$(get_config "POSTGRES_DB" "chores_db")"
    timestamp="$(date -u +"%Y%m%dT%H%M%SZ")"
    backup_file="${BACKUP_DIR}/chore_tracking_${timestamp}.sql.gz"
    tmp_file="${backup_file}.tmp"

    trap 'rm -f "$tmp_file"' RETURN

    echo "Streaming pg_dump from 'db' container (${pg_db}) to ${backup_file}..."
    run_compose exec -T db pg_dump -U "$pg_user" -d "$pg_db" | gzip -c > "$tmp_file"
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
                start_cmd="podman machine start || true; '${REPO_ROOT}/scripts/daemon.sh' start --no-build"
            else
                start_cmd="'${REPO_ROOT}/scripts/daemon.sh' start --no-build"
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
    <string>${REPO_ROOT}</string>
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
WorkingDirectory=${REPO_ROOT}
Environment=CONTAINER_ENGINE=${ENGINE}
ExecStart=${REPO_ROOT}/scripts/daemon.sh start --no-build
ExecStop=${REPO_ROOT}/scripts/daemon.sh stop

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
        cmd_start "$@"
        ;;
    stop)
        cmd_stop
        ;;
    restart)
        cmd_restart "$@"
        ;;
    status)
        cmd_status
        ;;
    logs)
        cmd_logs "$@"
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
