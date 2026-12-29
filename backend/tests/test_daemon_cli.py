from __future__ import annotations

import json
import os
import shutil
import stat
import subprocess
from pathlib import Path
from typing import Any

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
DAEMON_SH_SRC = REPO_ROOT / "scripts" / "daemon.sh"
COMPOSE_DAEMON_SRC = REPO_ROOT / "compose.daemon.yaml"
COMPOSE_PODMAN_SRC = REPO_ROOT / "compose.podman.yaml"
COMPOSE_TEST_SRC = REPO_ROOT / "compose.daemon.test.yaml"

STUB_ENGINE_SCRIPT = """#!{python}
import json
import os
import sys

tool = os.path.basename(sys.argv[0])
args = sys.argv[1:]
log_file = os.environ["STUB_LOG_FILE"]

record = {{
    "tool": tool,
    "args": args,
    "cwd": os.getcwd(),
    "env": {{
        "TEST_BACKEND_CONTEXT": os.environ.get("TEST_BACKEND_CONTEXT"),
        "TEST_FRONTEND_CONTEXT": os.environ.get("TEST_FRONTEND_CONTEXT"),
        "APP_GIT_REF": os.environ.get("APP_GIT_REF"),
        "APP_PORT": os.environ.get("APP_PORT"),
        "CONTAINER_ENGINE": os.environ.get("CONTAINER_ENGINE"),
    }},
}}
with open(log_file, "a", encoding="utf-8") as fh:
    fh.write(json.dumps(record) + "\\n")

if tool == "podman" and args == ["info"]:
    sys.exit(0 if os.environ.get("STUB_PODMAN_ACTIVE", "1") == "1" else 1)

if args[:2] == ["compose", "version"]:
    print(f"{{tool}} compose version 1.5.0")
    sys.exit(0)

if args and args[0] == "ps":
    has_all = "-a" in args or "--all" in args
    running = [
        item.strip()
        for item in os.environ.get("STUB_RUNNING_CONTAINERS", "").split(",")
        if item.strip()
    ]
    exited = [
        item.strip()
        for item in os.environ.get("STUB_EXITED_CONTAINERS", "").split(",")
        if item.strip()
    ]
    items = running + (exited if has_all else [])
    if "--format" in args:
        for name in items:
            print(name)
    else:
        print("CONTAINER ID  IMAGE  COMMAND  CREATED  STATUS  PORTS  NAMES")
        for name in items:
            print(f"abc123  img:latest  cmd  1m ago  Up 1m  127.0.0.1:3000->8080/tcp  {{name}}")
    sys.exit(0)

if args and args[0] == "compose":
    # Find the compose subcommand (first arg after top-level flags)
    subcmd = None
    i = 1
    while i < len(args):
        tok = args[i]
        if tok in ("-f", "-p", "--env-file", "--project-name"):
            i += 2
            continue
        if tok.startswith("-"):
            i += 1
            continue
        subcmd = tok
        break

    fail_subcmd = os.environ.get("STUB_FAIL_COMPOSE_SUBCMD", "")
    if subcmd and subcmd == fail_subcmd:
        sys.stderr.write(f"simulated failure on compose {{subcmd}}\\n")
        sys.exit(2)

    if subcmd == "exec" and "pg_dump" in args:
        sys.stdout.write("-- simulated pg_dump SQL\\nSELECT 1;\\n")
        sys.exit(0)

    sys.exit(0)

sys.exit(0)
"""

STUB_GENERIC_SCRIPT = """#!{python}
import json
import os
import sys

tool = os.path.basename(sys.argv[0])
args = sys.argv[1:]
log_file = os.environ["STUB_LOG_FILE"]

record = {{
    "tool": tool,
    "args": args,
    "cwd": os.getcwd(),
    "env": {{}},
}}
with open(log_file, "a", encoding="utf-8") as fh:
    fh.write(json.dumps(record) + "\\n")

if tool == "curl":
    # Last arg is URL; -w $'\\n%{{http_code}}' format expected by probe_endpoint
    sys.stdout.write('{{"status":"ok","app_mode":"test"}}\\n200')
    sys.exit(0)

if tool == "uname":
    if args == ["-s"] and os.environ.get("STUB_UNAME_S"):
        print(os.environ["STUB_UNAME_S"])
        sys.exit(0)
    import shutil
    real_uname = shutil.which("uname", path="/usr/bin:/bin") or "/bin/uname"
    os.execv(real_uname, ["uname"] + args)

sys.exit(0)
"""


def _write_executable(path: Path, content: str) -> None:
    path.write_text(content, encoding="utf-8")
    path.chmod(path.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)


def _git(cwd: Path, *args: str) -> str:
    proc = subprocess.run(
        ["git", *args],
        cwd=cwd,
        check=True,
        capture_output=True,
        text=True,
    )
    return proc.stdout.strip()


def _populate_repo(
    repo_dir: Path,
    *,
    include_test_overlay: bool = True,
    env_content: str | None = (
        "ENVIRONMENT=production\n"
        "APP_PORT=3000\n"
        "JWT_SECRET=super_secret_test_value_1234567890\n"
        "POSTGRES_USER=chores\n"
        "POSTGRES_DB=chores_db\n"
    ),
) -> None:
    (repo_dir / "scripts").mkdir(parents=True, exist_ok=True)
    (repo_dir / "backend").mkdir(parents=True, exist_ok=True)
    (repo_dir / "frontend").mkdir(parents=True, exist_ok=True)

    (repo_dir / ".gitignore").write_text(".env\nbackups/\n", encoding="utf-8")
    shutil.copy2(DAEMON_SH_SRC, repo_dir / "scripts" / "daemon.sh")
    (repo_dir / "scripts" / "daemon.sh").chmod(0o755)
    shutil.copy2(COMPOSE_DAEMON_SRC, repo_dir / "compose.daemon.yaml")
    shutil.copy2(COMPOSE_PODMAN_SRC, repo_dir / "compose.podman.yaml")
    if include_test_overlay and COMPOSE_TEST_SRC.exists():
        shutil.copy2(COMPOSE_TEST_SRC, repo_dir / "compose.daemon.test.yaml")

    (repo_dir / "backend" / "Dockerfile").write_text("FROM python:3.12-slim\n", encoding="utf-8")
    (repo_dir / "frontend" / "Dockerfile").write_text("FROM nginx:alpine\n", encoding="utf-8")
    if env_content is not None:
        (repo_dir / ".env").write_text(env_content, encoding="utf-8")


def _init_git_repo(repo_dir: Path, branch: str = "main") -> str:
    _git(repo_dir, "init", "-b", branch)
    _git(repo_dir, "config", "user.email", "test@example.com")
    _git(repo_dir, "config", "user.name", "Test User")
    _git(repo_dir, "add", ".")
    _git(repo_dir, "commit", "-m", "initial commit")
    return _git(repo_dir, "rev-parse", "--short", "HEAD")


def _make_stub_env(
    tmp_path: Path,
    *,
    home_dir: Path | None = None,
    podman_active: bool = False,
    running_containers: str = "",
    exited_containers: str = "",
    fail_compose_subcmd: str = "",
    uname_s: str = "",
    extra_env: dict[str, str] | None = None,
) -> tuple[dict[str, str], Path]:
    import sys

    stub_bin = tmp_path / "stub_bin"
    stub_bin.mkdir(parents=True, exist_ok=True)
    log_file = tmp_path / "stub_calls.jsonl"
    if log_file.exists():
        log_file.unlink()

    py = sys.executable
    for engine in ("podman", "docker"):
        _write_executable(stub_bin / engine, STUB_ENGINE_SCRIPT.format(python=py))
    for tool in ("curl", "systemctl", "launchctl", "uname"):
        _write_executable(stub_bin / tool, STUB_GENERIC_SCRIPT.format(python=py))

    env = os.environ.copy()
    env["PATH"] = f"{stub_bin}:{env.get('PATH', '')}"
    env["STUB_LOG_FILE"] = str(log_file)
    env["STUB_PODMAN_ACTIVE"] = "1" if podman_active else "0"
    env["STUB_RUNNING_CONTAINERS"] = running_containers
    env["STUB_EXITED_CONTAINERS"] = exited_containers
    env["STUB_FAIL_COMPOSE_SUBCMD"] = fail_compose_subcmd
    if uname_s:
        env["STUB_UNAME_S"] = uname_s
    else:
        env.pop("STUB_UNAME_S", None)
    if home_dir is not None:
        home_dir.mkdir(parents=True, exist_ok=True)
        env["HOME"] = str(home_dir)
    if extra_env:
        env.update(extra_env)
    return env, log_file


def _read_calls(log_file: Path) -> list[dict[str, Any]]:
    if not log_file.exists():
        return []
    return [
        json.loads(line)
        for line in log_file.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]


def _compose_calls(calls: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [
        c
        for c in calls
        if c["tool"] in ("podman", "docker")
        and c["args"][:1] == ["compose"]
        and c["args"][:2] != ["compose", "version"]
    ]


def _compose_subcommand(call: dict[str, Any]) -> str | None:
    args = call["args"]
    i = 1
    while i < len(args):
        tok = args[i]
        if tok in ("-f", "-p", "--env-file", "--project-name"):
            i += 2
            continue
        if tok.startswith("-"):
            i += 1
            continue
        return tok
    return None


def _run_daemon(
    script: Path,
    *args: str,
    cwd: Path,
    env: dict[str, str],
) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["bash", str(script), *args],
        cwd=cwd,
        env=env,
        capture_output=True,
        text=True,
    )


def test_worktree_anchoring_for_prod_test_and_install(tmp_path: Path) -> None:
    primary = tmp_path / "primary"
    primary.mkdir()
    _populate_repo(primary)
    _init_git_repo(primary)

    wt = primary / ".worktrees" / "feat-test"
    _git(primary, "worktree", "add", "-b", "feat/test-mode", str(wt))
    # Worktree has no .env of its own -> must fall back to primary/.env
    assert not (wt / ".env").exists()
    wt_sha = _git(wt, "rev-parse", "--short", "HEAD")

    home_dir = tmp_path / "home"
    env, log_file = _make_stub_env(tmp_path, home_dir=home_dir, podman_active=False, uname_s="Linux")

    # 1) test from worktree anchors prod `down` to primary, test contexts to worktree
    res_test = _run_daemon(wt / "scripts" / "daemon.sh", "test", cwd=wt, env=env)
    assert res_test.returncode == 0, res_test.stderr
    calls = _compose_calls(_read_calls(log_file))
    subcmds = [_compose_subcommand(c) for c in calls]
    assert subcmds == ["config", "build", "down", "up"]

    prod_down = calls[2]
    assert Path(prod_down["cwd"]).resolve() == primary.resolve()
    assert "-p" not in prod_down["args"]
    assert str(primary / ".env") in prod_down["args"]

    test_up = calls[3]
    assert "-p" in test_up["args"] and "chores-daemon-test" in test_up["args"]
    assert test_up["env"]["TEST_BACKEND_CONTEXT"] == str((wt / "backend").resolve())
    assert test_up["env"]["TEST_FRONTEND_CONTEXT"] == str((wt / "frontend").resolve())
    assert test_up["env"]["APP_GIT_REF"] == f"feat/test-mode@{wt_sha}"

    # 2) prod from worktree anchors prod `up` to primary
    log_file.unlink()
    res_prod = _run_daemon(wt / "scripts" / "daemon.sh", "prod", cwd=wt, env=env)
    assert res_prod.returncode == 0, res_prod.stderr
    prod_calls = _compose_calls(_read_calls(log_file))
    assert [_compose_subcommand(c) for c in prod_calls] == ["down", "up"]
    assert "chores-daemon-test" in prod_calls[0]["args"]
    assert Path(prod_calls[1]["cwd"]).resolve() == primary.resolve()
    assert "--build" not in prod_calls[1]["args"]

    # 3) install (Linux) from worktree anchors systemd unit to primary
    log_file.unlink()
    res_inst_linux = _run_daemon(wt / "scripts" / "daemon.sh", "install", cwd=wt, env=env)
    assert res_inst_linux.returncode == 0, res_inst_linux.stderr
    unit = (home_dir / ".config" / "systemd" / "user" / "chore-tracking.service").read_text(
        encoding="utf-8"
    )
    assert f"WorkingDirectory={primary.resolve()}" in unit
    assert f"ExecStart={primary.resolve()}/scripts/daemon.sh start --no-build" in unit

    # 4) install (Darwin + Podman) from worktree anchors LaunchAgent plist to primary
    env_mac, log_file = _make_stub_env(
        tmp_path, home_dir=home_dir, podman_active=True, uname_s="Darwin"
    )
    res_inst_mac = _run_daemon(wt / "scripts" / "daemon.sh", "install", cwd=wt, env=env_mac)
    assert res_inst_mac.returncode == 0, res_inst_mac.stderr
    plist = (home_dir / "Library" / "LaunchAgents" / "com.sabetsain.chore-tracking.plist").read_text(
        encoding="utf-8"
    )
    assert f"<string>{primary.resolve()}</string>" in plist
    assert f"'{primary.resolve()}/scripts/daemon.sh' start --no-build" in plist
    assert "podman machine start || true" in plist


def test_env_fallback_app_port_and_missing_env_file(tmp_path: Path) -> None:
    primary = tmp_path / "primary"
    primary.mkdir()
    _populate_repo(
        primary,
        env_content=(
            "ENVIRONMENT=production\n"
            "APP_PORT=4123\n"
            "JWT_SECRET=primary_secret_value_1234567890\n"
        ),
    )
    _init_git_repo(primary)

    wt = primary / ".worktrees" / "wt-env"
    _git(primary, "worktree", "add", "-b", "feat/env", str(wt))

    env, log_file = _make_stub_env(tmp_path, running_containers="chores-daemon-test-frontend")
    res_status = _run_daemon(wt / "scripts" / "daemon.sh", "status", cwd=wt, env=env)
    assert res_status.returncode == 0, res_status.stderr
    assert "App URL: http://127.0.0.1:4123" in res_status.stdout
    curl_calls = [c for c in _read_calls(log_file) if c["tool"] == "curl"]
    assert any("127.0.0.1:4123/healthz" in arg for c in curl_calls for arg in c["args"])

    # Worktree .env overrides primary .env
    (wt / ".env").write_text(
        "ENVIRONMENT=production\nAPP_PORT=4567\nJWT_SECRET=wt_secret_value_1234567890\n",
        encoding="utf-8",
    )
    log_file.unlink()
    res_status_wt = _run_daemon(wt / "scripts" / "daemon.sh", "status", cwd=wt, env=env)
    assert res_status_wt.returncode == 0, res_status_wt.stderr
    assert "App URL: http://127.0.0.1:4567" in res_status_wt.stdout

    # Without any .env, stop / status / test-reset still succeed and omit --env-file
    (wt / ".env").unlink()
    (primary / ".env").unlink()
    for subcmd in ("stop", "status", "test-reset"):
        log_file.unlink()
        res = _run_daemon(wt / "scripts" / "daemon.sh", subcmd, cwd=wt, env=env)
        assert res.returncode == 0, f"{subcmd} failed without .env: {res.stderr}"
        for c in _compose_calls(_read_calls(log_file)):
            assert "--env-file" not in c["args"], f"--env-file passed unexpectedly on {subcmd}"

    # Commands requiring .env fail cleanly when .env is missing
    for subcmd in ("test", "prod", "start", "restart"):
        res = _run_daemon(wt / "scripts" / "daemon.sh", subcmd, cwd=wt, env=env)
        assert res.returncode != 0


def test_preflight_validation_and_build_failure_abort_before_stopping_prod(tmp_path: Path) -> None:
    repo = tmp_path / "repo"
    repo.mkdir()
    _populate_repo(repo)
    _init_git_repo(repo)

    # 1) Invalid flags
    env, log_file = _make_stub_env(tmp_path, running_containers="chores-daemon-frontend")
    for cmd_args in (
        ("test", "--bogus"),
        ("test", "--source"),
        ("prod", "--bogus"),
        ("start", "--bogus"),
    ):
        log_file.unlink(missing_ok=True)
        res = _run_daemon(repo / "scripts" / "daemon.sh", *cmd_args, cwd=repo, env=env)
        assert res.returncode != 0
        down_calls = [c for c in _compose_calls(_read_calls(log_file)) if _compose_subcommand(c) == "down"]
        assert down_calls == []

    # 2) Non-existent --source
    res_missing_src = _run_daemon(
        repo / "scripts" / "daemon.sh", "test", "--source", str(tmp_path / "nope"), cwd=repo, env=env
    )
    assert res_missing_src.returncode != 0
    assert [c for c in _compose_calls(_read_calls(log_file)) if _compose_subcommand(c) == "down"] == []

    # 3) Source missing backend/Dockerfile or frontend/Dockerfile
    bad_src = tmp_path / "bad_src"
    (bad_src / "backend").mkdir(parents=True)
    (bad_src / "frontend").mkdir(parents=True)
    (bad_src / "backend" / "Dockerfile").write_text("FROM python:3.12\n", encoding="utf-8")
    res_missing_df = _run_daemon(
        repo / "scripts" / "daemon.sh", "test", "--source", str(bad_src), cwd=repo, env=env
    )
    assert res_missing_df.returncode != 0
    assert [c for c in _compose_calls(_read_calls(log_file)) if _compose_subcommand(c) == "down"] == []

    # 4) Failing compose config aborts before stopping prod
    env_fail_cfg, log_file = _make_stub_env(tmp_path, fail_compose_subcmd="config")
    res_cfg = _run_daemon(repo / "scripts" / "daemon.sh", "test", cwd=repo, env=env_fail_cfg)
    assert res_cfg.returncode != 0
    subcmds = [_compose_subcommand(c) for c in _compose_calls(_read_calls(log_file))]
    assert "down" not in subcmds
    assert "up" not in subcmds

    # 5) Failing compose build aborts before stopping prod
    env_fail_bld, log_file = _make_stub_env(tmp_path, fail_compose_subcmd="build")
    res_bld = _run_daemon(repo / "scripts" / "daemon.sh", "test", cwd=repo, env=env_fail_bld)
    assert res_bld.returncode != 0
    subcmds = [_compose_subcommand(c) for c in _compose_calls(_read_calls(log_file))]
    assert "config" in subcmds
    assert "build" in subcmds
    assert "down" not in subcmds
    assert "up" not in subcmds


def test_test_command_source_git_ref_reset_db_and_no_build(tmp_path: Path) -> None:
    repo = tmp_path / "repo"
    repo.mkdir()
    _populate_repo(repo)
    _init_git_repo(repo, branch="main")

    # Detached HEAD + dirty in external source git repo
    ext_git = tmp_path / "ext_git"
    ext_git.mkdir()
    # Intentionally omit compose.daemon.test.yaml in ext_git to verify fallback to primary overlay
    _populate_repo(ext_git, include_test_overlay=False, env_content=None)
    sha = _init_git_repo(ext_git, branch="feat/ext")
    _git(ext_git, "checkout", "--detach", "HEAD")
    (ext_git / "untracked.txt").write_text("dirty\n", encoding="utf-8")

    env, log_file = _make_stub_env(tmp_path)
    # Relative --source path from tmp_path
    res = _run_daemon(
        repo / "scripts" / "daemon.sh",
        "test",
        "--source",
        "ext_git",
        "--reset-db",
        cwd=tmp_path,
        env=env,
    )
    assert res.returncode == 0, res.stderr
    calls = _compose_calls(_read_calls(log_file))
    subcmds = [_compose_subcommand(c) for c in calls]
    assert subcmds == ["config", "build", "down", "down", "up"]

    prod_down, test_reset_down, test_up = calls[2], calls[3], calls[4]
    assert "-p" not in prod_down["args"]
    assert "-v" not in prod_down["args"]
    assert "chores-daemon-test" in test_reset_down["args"] and "-v" in test_reset_down["args"]
    assert "chores-daemon-test" in test_up["args"] and "--no-build" in test_up["args"]
    assert str(repo / "compose.daemon.test.yaml") in test_up["args"]
    assert test_up["env"]["TEST_BACKEND_CONTEXT"] == str((ext_git / "backend").resolve())
    assert test_up["env"]["TEST_FRONTEND_CONTEXT"] == str((ext_git / "frontend").resolve())
    assert test_up["env"]["APP_GIT_REF"] == f"detached@{sha}+dirty"

    # Non-git --source + --no-build
    non_git = tmp_path / "non_git"
    non_git.mkdir()
    _populate_repo(non_git, include_test_overlay=False, env_content=None)
    log_file.unlink()
    res_nb = _run_daemon(
        repo / "scripts" / "daemon.sh",
        "test",
        "--source",
        str(non_git),
        "--no-build",
        cwd=repo,
        env=env,
    )
    assert res_nb.returncode == 0, res_nb.stderr
    calls_nb = _compose_calls(_read_calls(log_file))
    assert [_compose_subcommand(c) for c in calls_nb] == ["config", "down", "up"]
    assert calls_nb[2]["env"]["APP_GIT_REF"] == ""


def test_prod_start_and_test_reset_commands(tmp_path: Path) -> None:
    repo = tmp_path / "repo"
    repo.mkdir()
    _populate_repo(repo)
    _init_git_repo(repo)

    env, log_file = _make_stub_env(tmp_path)

    # prod defaults to --no-build
    res_prod = _run_daemon(repo / "scripts" / "daemon.sh", "prod", cwd=repo, env=env)
    assert res_prod.returncode == 0, res_prod.stderr
    calls = _compose_calls(_read_calls(log_file))
    assert [_compose_subcommand(c) for c in calls] == ["down", "up"]
    assert "chores-daemon-test" in calls[0]["args"] and "-v" not in calls[0]["args"]
    assert "-p" not in calls[1]["args"] and "--build" not in calls[1]["args"]

    # prod --build builds prod
    log_file.unlink()
    res_prod_b = _run_daemon(repo / "scripts" / "daemon.sh", "prod", "--build", cwd=repo, env=env)
    assert res_prod_b.returncode == 0, res_prod_b.stderr
    calls = _compose_calls(_read_calls(log_file))
    assert "--build" in calls[1]["args"]

    # start defaults to --build
    log_file.unlink()
    res_start = _run_daemon(repo / "scripts" / "daemon.sh", "start", cwd=repo, env=env)
    assert res_start.returncode == 0, res_start.stderr
    calls = _compose_calls(_read_calls(log_file))
    assert [_compose_subcommand(c) for c in calls] == ["down", "up"]
    assert "chores-daemon-test" in calls[0]["args"]
    assert "-p" not in calls[1]["args"] and "--build" in calls[1]["args"]

    # start --no-build skips --build
    log_file.unlink()
    res_start_nb = _run_daemon(
        repo / "scripts" / "daemon.sh", "start", "--no-build", cwd=repo, env=env
    )
    assert res_start_nb.returncode == 0, res_start_nb.stderr
    calls = _compose_calls(_read_calls(log_file))
    assert "--build" not in calls[1]["args"]

    # test-reset wipes only chores-daemon-test volume
    log_file.unlink()
    res_reset = _run_daemon(repo / "scripts" / "daemon.sh", "test-reset", cwd=repo, env=env)
    assert res_reset.returncode == 0, res_reset.stderr
    calls = _compose_calls(_read_calls(log_file))
    assert [_compose_subcommand(c) for c in calls] == ["down"]
    assert "chores-daemon-test" in calls[0]["args"] and "-v" in calls[0]["args"]


@pytest.mark.parametrize("podman_active", [True, False])
def test_running_only_mode_detection_and_podman_docker_parity(
    tmp_path: Path, podman_active: bool
) -> None:
    repo = tmp_path / "repo"
    repo.mkdir()
    _populate_repo(repo)
    _init_git_repo(repo)

    expected_engine = "podman" if podman_active else "docker"

    # Exited test containers MUST NOT trigger Mode: test (guards against podman-compose ps -a bug)
    env_exited, log_file = _make_stub_env(
        tmp_path,
        podman_active=podman_active,
        running_containers="",
        exited_containers="chores-daemon-test-db,chores-daemon-test-backend,chores-daemon-test-frontend",
    )
    res_stopped = _run_daemon(repo / "scripts" / "daemon.sh", "status", cwd=repo, env=env_exited)
    assert res_stopped.returncode == 0, res_stopped.stderr
    assert "Mode: stopped" in res_stopped.stdout
    assert f"Engine: {expected_engine}" in res_stopped.stdout
    all_calls = _read_calls(log_file)
    ps_calls = [c for c in all_calls if c["tool"] == expected_engine and c["args"][:1] == ["ps"]]
    assert ps_calls, "expected direct engine ps call"
    for ps_call in ps_calls:
        assert "-a" not in ps_call["args"] and "--all" not in ps_call["args"]

    # Running test containers report Mode: test
    env_test, log_file = _make_stub_env(
        tmp_path,
        podman_active=podman_active,
        running_containers="chores-daemon-test-db,chores-daemon-test-backend,chores-daemon-test-frontend",
    )
    res_test = _run_daemon(repo / "scripts" / "daemon.sh", "status", cwd=repo, env=env_test)
    assert res_test.returncode == 0, res_test.stderr
    assert "Mode: test" in res_test.stdout
    assert "chores-daemon-test-frontend" in res_test.stdout

    # Running prod containers report Mode: production and check compose.podman.yaml layering
    env_prod, log_file = _make_stub_env(
        tmp_path,
        podman_active=podman_active,
        running_containers="chores-daemon-db,chores-daemon-backend,chores-daemon-frontend",
    )
    res_prod = _run_daemon(repo / "scripts" / "daemon.sh", "status", cwd=repo, env=env_prod)
    assert res_prod.returncode == 0, res_prod.stderr
    assert "Mode: production" in res_prod.stdout

    # Verify compose.podman.yaml layering on start/test
    log_file.unlink()
    _run_daemon(repo / "scripts" / "daemon.sh", "test", "--no-build", cwd=repo, env=env_prod)
    compose_up = _compose_calls(_read_calls(log_file))[-1]
    assert compose_up["tool"] == expected_engine
    has_podman_file = any("compose.podman.yaml" in a for a in compose_up["args"])
    assert has_podman_file is podman_active


def test_mode_aware_stop_restart_and_logs(tmp_path: Path) -> None:
    repo = tmp_path / "repo"
    repo.mkdir()
    _populate_repo(repo)
    _init_git_repo(repo)

    # stop stops both stacks without removing volumes
    env, log_file = _make_stub_env(tmp_path)
    res_stop = _run_daemon(repo / "scripts" / "daemon.sh", "stop", cwd=repo, env=env)
    assert res_stop.returncode == 0, res_stop.stderr
    calls = _compose_calls(_read_calls(log_file))
    assert [_compose_subcommand(c) for c in calls] == ["down", "down"]
    assert "chores-daemon-test" in calls[0]["args"] and "-v" not in calls[0]["args"]
    assert "-p" not in calls[1]["args"] and "-v" not in calls[1]["args"]

    # restart in test mode runs in-place restart on test stack (no down/up)
    env_test, log_file = _make_stub_env(
        tmp_path,
        running_containers="chores-daemon-test-db,chores-daemon-test-backend,chores-daemon-test-frontend",
    )
    res_restart_test = _run_daemon(repo / "scripts" / "daemon.sh", "restart", cwd=repo, env=env_test)
    assert res_restart_test.returncode == 0, res_restart_test.stderr
    calls = _compose_calls(_read_calls(log_file))
    assert [_compose_subcommand(c) for c in calls] == ["restart"]
    assert "chores-daemon-test" in calls[0]["args"]

    log_file.unlink()
    res_restart_svc = _run_daemon(
        repo / "scripts" / "daemon.sh", "restart", "backend", cwd=repo, env=env_test
    )
    assert res_restart_svc.returncode == 0, res_restart_svc.stderr
    calls = _compose_calls(_read_calls(log_file))
    assert calls[0]["args"][-2:] == ["restart", "backend"]
    assert "chores-daemon-test" in calls[0]["args"]

    # logs in test mode targets test stack
    log_file.unlink()
    res_logs_test = _run_daemon(
        repo / "scripts" / "daemon.sh", "logs", "backend", cwd=repo, env=env_test
    )
    assert res_logs_test.returncode == 0, res_logs_test.stderr
    calls = _compose_calls(_read_calls(log_file))
    assert [_compose_subcommand(c) for c in calls] == ["logs"]
    assert "chores-daemon-test" in calls[0]["args"]
    assert calls[0]["args"][-1] == "backend"

    # restart and logs in production mode target prod stack
    env_prod, log_file = _make_stub_env(
        tmp_path,
        running_containers="chores-daemon-db,chores-daemon-backend,chores-daemon-frontend",
    )
    res_restart_prod = _run_daemon(repo / "scripts" / "daemon.sh", "restart", cwd=repo, env=env_prod)
    assert res_restart_prod.returncode == 0, res_restart_prod.stderr
    calls = _compose_calls(_read_calls(log_file))
    assert [_compose_subcommand(c) for c in calls] == ["down", "up"]
    assert "-p" not in calls[0]["args"] and "-p" not in calls[1]["args"]

    log_file.unlink()
    res_logs_prod = _run_daemon(repo / "scripts" / "daemon.sh", "logs", cwd=repo, env=env_prod)
    assert res_logs_prod.returncode == 0, res_logs_prod.stderr
    calls = _compose_calls(_read_calls(log_file))
    assert [_compose_subcommand(c) for c in calls] == ["logs"]
    assert "-p" not in calls[0]["args"]


def test_backup_refuses_when_prod_db_stopped_and_anchors_to_primary_when_running(
    tmp_path: Path,
) -> None:
    primary = tmp_path / "primary"
    primary.mkdir()
    _populate_repo(primary)
    _init_git_repo(primary)

    wt = primary / ".worktrees" / "wt-backup"
    _git(primary, "worktree", "add", "-b", "feat/backup", str(wt))

    # 1) Refuses when test DB is running (prod DB stopped)
    env_test, log_file = _make_stub_env(
        tmp_path,
        running_containers="chores-daemon-test-db,chores-daemon-test-backend,chores-daemon-test-frontend",
    )
    res_refuse = _run_daemon(wt / "scripts" / "daemon.sh", "backup", cwd=wt, env=env_test)
    assert res_refuse.returncode != 0
    assert "chores-daemon-db" in res_refuse.stderr
    assert not (primary / "backups").exists()
    assert not (wt / "backups").exists()
    exec_calls = [c for c in _compose_calls(_read_calls(log_file)) if _compose_subcommand(c) == "exec"]
    assert exec_calls == []

    # 2) Succeeds and writes to primary/backups when prod DB is running
    env_prod, log_file = _make_stub_env(
        tmp_path,
        running_containers="chores-daemon-db,chores-daemon-backend,chores-daemon-frontend",
    )
    res_ok = _run_daemon(wt / "scripts" / "daemon.sh", "backup", cwd=wt, env=env_prod)
    assert res_ok.returncode == 0, res_ok.stderr
    backups = list((primary / "backups").glob("chore_tracking_*.sql.gz"))
    assert len(backups) == 1
    assert not (wt / "backups").exists()


def test_help_documents_mode_switching_commands(tmp_path: Path) -> None:
    env, _ = _make_stub_env(tmp_path)
    res = _run_daemon(DAEMON_SH_SRC, "--help", cwd=REPO_ROOT, env=env)
    assert res.returncode == 0
    for token in ("test", "--source", "--reset-db", "--no-build", "prod", "test-reset"):
        assert token in res.stdout


def test_bash32_syntax_and_compatibility() -> None:
    proc = subprocess.run(
        ["bash", "-n", str(DAEMON_SH_SRC)],
        capture_output=True,
        text=True,
    )
    assert proc.returncode == 0, proc.stderr

    src = DAEMON_SH_SRC.read_text(encoding="utf-8")
    for forbidden in ("declare -A", "mapfile", "readarray", "${var,,}", "grep -P"):
        assert forbidden not in src
    assert ",," not in src
    assert "^^" not in src

