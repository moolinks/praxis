"""Executes one learner snippet and, optionally, judges test cases.

Reads one JSON object on stdin:
  { "code": str, "stdin": str, "tests": [...], "timeout_ms": int }
Writes one JSON object on stdout (nothing else).

Isolation: fresh temp dir, `-I` (isolated) + `-X utf8`, clean env, wall-clock
timeout. No network blocking, no memory cap - this runs locally for one learner.
"""
import base64
import json
import os
import subprocess
import sys
import tempfile
import time

SAVE_FIGURES = '''
try:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    os.makedirs("figs", exist_ok=True)
    for _i, _n in enumerate(plt.get_fignums()):
        plt.figure(_n).savefig(os.path.join("figs", "fig%d.png" % _i), dpi=110, bbox_inches="tight")
except Exception:
    pass
'''

HARNESS = r'''
import json as _json
_cases = _json.loads(__TESTS__)
_res = []
_ns = dict(globals())
_fn = _ns.get("solve")
_obj = None
if _fn is None and "Solution" in _ns:
    _obj = _ns["Solution"]()
for _c in _cases:
    try:
        if _obj is not None:
            _f = getattr(_obj, _c.get("method") or "solve")
        else:
            _f = _fn
        _got = _f(*(_c.get("args") or []))
        _ok = bool(_got == _c.get("expect"))
        if not _ok:
            try:
                _ok = abs(float(_got) - float(_c.get("expect"))) < 1e-9
            except Exception:
                pass
        _res.append({"name": _c.get("name"), "pass": _ok,
                     "got": repr(_got)[:300], "expect": repr(_c.get("expect"))[:300]})
    except Exception as _e:  # noqa: BLE001 - any learner exception is a failed case
        _res.append({"name": _c.get("name"), "pass": False,
                     "got": "%s: %s" % (type(_e).__name__, _e),
                     "expect": repr(_c.get("expect"))[:300]})
print("__CASES__" + _json.dumps(_res, ensure_ascii=False))
'''


def run(spec: dict) -> dict:
    code = spec.get("code") or ""
    stdin_data = spec.get("stdin") or ""
    tests = spec.get("tests") or []
    timeout_ms = spec.get("timeout_ms") or 5000
    timeout = max(1.0, min(30.0, float(timeout_ms) / 1000.0))
    started = time.time()

    with tempfile.TemporaryDirectory(prefix="praxis_") as workdir:
        harness = ""
        if tests:
            harness = "\n" + HARNESS.replace(
                "__TESTS__", json.dumps(json.dumps(tests, ensure_ascii=False))
            )
        source = "import os, sys\n" + code + "\n" + SAVE_FIGURES + harness
        entry = os.path.join(workdir, "main.py")
        with open(entry, "w", encoding="utf-8") as fh:
            fh.write(source)

        env = {k: v for k, v in os.environ.items() if not k.startswith("PYTHON")}
        env["MPLBACKEND"] = "Agg"

        try:
            proc = subprocess.run(
                [sys.executable, "-I", "-X", "utf8", entry],
                input=stdin_data,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=timeout,
                cwd=workdir,
                env=env,
            )
            stdout, stderr, code_rc = proc.stdout or "", proc.stderr or "", proc.returncode
            timed_out = False
        except subprocess.TimeoutExpired as exc:
            out = exc.stdout if isinstance(exc.stdout, str) else ""
            stdout, stderr, code_rc, timed_out = out, "执行超时（>%.0f 秒）" % timeout, 124, True

        cases = None
        if "__CASES__" in stdout:
            head, _, tail = stdout.partition("__CASES__")
            stdout = head
            try:
                cases = json.loads(tail.strip().splitlines()[0])
            except Exception:
                cases = None

        images = []
        figures = os.path.join(workdir, "figs")
        if os.path.isdir(figures):
            for name in sorted(os.listdir(figures))[:4]:
                with open(os.path.join(figures, name), "rb") as fh:
                    images.append(base64.b64encode(fh.read()).decode("ascii"))

        return {
            "stdout": stdout[-20000:],
            "stderr": stderr[-8000:],
            "exit": code_rc,
            "durationMs": int((time.time() - started) * 1000),
            "cases": cases,
            "images": images,
            "timedOut": timed_out,
        }


def main() -> None:
    try:
        raw = sys.stdin.buffer.read().decode("utf-8", "replace") or "{}"
        result = run(json.loads(raw))
    except Exception as exc:  # noqa: BLE001 - surface every failure as JSON
        result = {
            "stdout": "",
            "stderr": "%s: %s" % (type(exc).__name__, exc),
            "exit": 1,
            "durationMs": 0,
            "cases": None,
            "images": [],
        }
    sys.stdout.buffer.write(json.dumps(result, ensure_ascii=False).encode("utf-8"))
    sys.stdout.buffer.flush()


if __name__ == "__main__":
    main()
