"""SEC-003: make_test_session.py refuses to run against a non-local MONGO_URL."""

import os
import subprocess
import sys

BACKEND_DIR = os.path.join(os.path.dirname(__file__), "..")


def _run(env_overrides: dict) -> subprocess.CompletedProcess:
    env = os.environ.copy()
    env.update(env_overrides)
    return subprocess.run(
        [sys.executable, "make_test_session.py"],
        cwd=BACKEND_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=30,
    )


def test_refuses_non_local_mongo_url():
    result = _run({"MONGO_URL": "mongodb+srv://prod.example/x"})
    assert result.returncode != 0, result.stdout + result.stderr
    assert "Refusing to create test sessions" in (result.stdout + result.stderr)


def test_succeeds_with_default_local_env():
    # No MONGO_URL override -> loads backend/.env which points at localhost.
    env = os.environ.copy()
    env.pop("MONGO_URL", None)
    result = subprocess.run(
        [sys.executable, "make_test_session.py"],
        cwd=BACKEND_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    assert "judge: doj_session=test-judge-session-token" in result.stdout
