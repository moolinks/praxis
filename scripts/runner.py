"""Runs one learner snippet and streams what happens.

stdin : one JSON object
        {"code": str, "stdin": str, "tests": [...], "timeout_ms": int, "workdir": str}
stdout: NDJSON, one event per line
        {"type":"start"}
        {"type":"out","text":"..."}      learner stdout
        {"type":"err","text":"..."}      learner stderr
        {"type":"end","code":0,"durationMs":1,"cases":[...],"images":[...],"timedOut":false}

The parent process owns cancellation: it kills this process tree, which takes
pytest-style grandchildren with it.
"""
import base64
import json
import os
import subprocess
import sys
import tempfile
import threading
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
_cases = _json.loads(open("cases_in.json", encoding="utf-8").read())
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
    except Exception as _e:  # noqa: BLE001
        _res.append({"name": _c.get("name"), "pass": False,
                     "got": "%s: %s" % (type(_e).__name__, _e),
                     "expect": repr(_c.get("expect"))[:300]})
with open("cases_out.json", "w", encoding="utf-8") as _fh:
    _json.dump(_res, _fh, ensure_ascii=False)
'''


def emit(payload: dict) -> None:
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def kill_tree(pid: int) -> None:
    """Terminate the learner process only.

    The Node parent owns the process group (it spawns us detached), so this
    must never signal a group: on POSIX that could reach the server process.
    """
    try:
        if os.name == "nt":
            subprocess.run(["taskkill", "/F", "/T", "/PID", str(pid)],
                           capture_output=True, timeout=10)
        else:
            os.kill(pid, 9)
    except Exception:
        pass


def pump(stream, kind: str, proc, done: threading.Event) -> None:
    try:
        for line in iter(stream.readline, ""):
            if line:
                emit({"type": kind, "text": line})
    except Exception:
        pass
    finally:
        try:
            stream.close()
        except Exception:
            pass


def main() -> None:
    raw = sys.stdin.buffer.read().decode("utf-8", "replace") or "{}"
    spec = json.loads(raw)

    code = spec.get("code") or ""
    stdin_data = spec.get("stdin") or ""
    tests = spec.get("tests") or []
    timeout = max(1.0, min(30.0, float(spec.get("timeout_ms") or 5000) / 1000.0))
    workdir = spec.get("workdir") or tempfile.mkdtemp(prefix="praxis_")
    os.makedirs(workdir, exist_ok=True)

    harness = ""
    if tests:
        with open(os.path.join(workdir, "cases_in.json"), "w", encoding="utf-8") as fh:
            json.dump(tests, fh, ensure_ascii=False)
        harness = "\n" + HARNESS

    source = "import os, sys\n" + code + "\n" + SAVE_FIGURES + harness
    entry = os.path.join(workdir, "main.py")
    with open(entry, "w", encoding="utf-8") as fh:
        fh.write(source)

    env = {k: v for k, v in os.environ.items() if not k.startswith("PYTHON")}
    env["MPLBACKEND"] = "Agg"
    env["PYTHONIOENCODING"] = "utf-8"

    emit({"type": "start"})
    started = time.time()

    proc = subprocess.Popen(
        [sys.executable, "-I", "-u", "-X", "utf8", entry],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        bufsize=1,
        cwd=workdir,
        env=env,
    )

    if stdin_data:
        try:
            proc.stdin.write(stdin_data)
            proc.stdin.close()
        except Exception:
            pass
    else:
        try:
            proc.stdin.close()
        except Exception:
            pass

    done = threading.Event()
    t_out = threading.Thread(target=pump, args=(proc.stdout, "out", proc, done), daemon=True)
    t_err = threading.Thread(target=pump, args=(proc.stderr, "err", proc, done), daemon=True)
    t_out.start()
    t_err.start()

    timed_out = False
    try:
        proc.wait(timeout=timeout)
    except subprocess.TimeoutExpired:
        timed_out = True
        kill_tree(proc.pid)

    try:
        proc.wait(timeout=3)
    except subprocess.TimeoutExpired:
        kill_tree(proc.pid)
        proc.kill()

    done.set()
    t_out.join(timeout=2)
    t_err.join(timeout=2)

    cases = None
    cases_path = os.path.join(workdir, "cases_out.json")
    if os.path.exists(cases_path):
        try:
            with open(cases_path, encoding="utf-8") as fh:
                cases = json.load(fh)
        except Exception:
            cases = None

    images = []
    figures = os.path.join(workdir, "figs")
    if os.path.isdir(figures):
        for name in sorted(os.listdir(figures))[:4]:
            with open(os.path.join(figures, name), "rb") as fh:
                images.append(base64.b64encode(fh.read()).decode("ascii"))

    emit({
        "type": "end",
        "code": 124 if timed_out else (proc.returncode if proc.returncode is not None else 1),
        "durationMs": int((time.time() - started) * 1000),
        "cases": cases,
        "images": images,
        "timedOut": timed_out,
    })


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # noqa: BLE001
        emit({"type": "err", "text": "%s: %s\n" % (type(exc).__name__, exc)})
        emit({"type": "end", "code": 1, "durationMs": 0, "cases": None, "images": [], "timedOut": False})
