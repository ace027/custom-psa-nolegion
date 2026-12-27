"""The scripts behind the Windows job that tests software rules, with a made-up machine."""

import importlib.util
import json
from pathlib import Path

import pytest

from app import software_rules as sr
from tests.test_software_rules import RULE, write

HERE = Path(__file__).parent


def load(name):
    spec = importlib.util.spec_from_file_location(name, HERE.parent / "dev" / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


CVE = RULE["cve"]
RULE_FILE = f"backend/app/software_rules/rules/{CVE}.json"
OTHERS = "backend/app/software_rules/not_programs.json"
PROOF_FILE = f"backend/app/software_rules/evidence/{CVE}.json"


@pytest.mark.parametrize(
    ("paths", "expected"),
    [
        ([RULE_FILE, PROOF_FILE], ([CVE], False, [])),
        ([RULE_FILE, "README.md"], ([CVE], False, ["README.md"])),
        (["backend/dev/rule_changes.py", "README.md"], ([], True, [])),
        (["backend/app/software_rules/rules/.gitkeep"], ([], False, [])),
        ([RULE_FILE, OTHERS], ([CVE], False, [])),
        ([RULE_FILE.replace(CVE, f"{CVE}.zip")], ([f"{CVE}.zip"], False, [])),
        ([OTHERS, "README.md"], ([], False, ["README.md"])),
        (
            [RULE_FILE, "backend/app/software_rules/rules/x.json"],
            ([CVE], False, ["backend/app/software_rules/rules/x.json"]),
        ),
    ],
)
def test_rules_come_in_a_pull_request_of_their_own(paths, expected):
    assert load("rule_changes").changes(paths) == expected


class Machine:
    """Stands in for winget and the reader. `broken` versions don't install."""

    def __init__(self, broken=(), name="Contoso Zip 2 (x64)"):
        self.broken, self.name = broken, name
        self.other = sr.Program(name="Browser", version="1", publisher="Fabrikam")
        # As on a CI machine that comes with the program.
        self.installed = sr.Program(name="Contoso Zip 1", version="9", publisher="Contoso")

    def programs(self, _reader):
        return {self.other} | ({self.installed} if self.installed else set())

    def winget(self, verb, *args):
        if verb == "uninstall":
            self.installed = None
            return 0
        version = args[args.index("--version") + 1]
        if version in self.broken:
            return -1978335212
        self.installed = sr.Program(name=self.name, version=version, publisher="Contoso Ltd.")
        # Something else on the machine updates itself meanwhile.
        self.other = sr.Program(name="Browser", version=version, publisher="Fabrikam")
        return 0


@pytest.fixture
def run(tmp_path, monkeypatch, capsys):
    script = load("rule_evidence")
    monkeypatch.setattr(script, "SETTLE_SECONDS", -1)
    monkeypatch.setattr(script.time, "sleep", lambda _: None)

    def go(machine, *cves):
        monkeypatch.setattr(script, "programs", machine.programs)
        monkeypatch.setattr(script, "winget", machine.winget)
        monkeypatch.setattr(script, "loud_uninstallers", lambda names: [])
        args = ["x", "--reader", "r", str(tmp_path), *cves]
        monkeypatch.setattr("sys.argv", args)
        return script.main(), capsys.readouterr().out

    write(tmp_path, "rules", CVE, RULE)
    return go


def test_evidence_must_be_what_a_real_install_shows(run, tmp_path):
    code, out = run(Machine())
    assert code == 1 and "copy the file above" in out

    seen = json.loads(out.split(f"evidence/{CVE}.json:")[1].split(f"{CVE}: ")[0])
    assert [p["fixed"][0]["version"] for p in seen["installs"]] == ["2.4", "3.1.2"]
    write(tmp_path, "evidence", CVE, seen)
    assert run(Machine())[0] == 0

    # Would prove the rule, but no install shows it.
    seen["installs"][0]["affected"][0]["version"] = "2.2"
    write(tmp_path, "evidence", CVE, seen)
    code, out = run(Machine())
    assert code == 1 and "differs" in out


def test_what_cannot_be_tested_fails(run, tmp_path):
    code, out = run(Machine(broken={"3.0"}))
    assert code == 1 and "Contoso.Zip 3.0 did not install (winget ended with 0x8a150014)" in out
    code, out = run(Machine(name="Zip by Contoso"))
    assert code == 1 and "covers nothing" in out and "Zip by Contoso" in out


@pytest.mark.parametrize(
    ("registered", "silent"),
    [
        (r"C:\Program Files\WinRAR\uninstall.exe", r'"C:\Program Files\WinRAR\uninstall.exe" /S'),
        (r'"C:\Program Files\A\un.exe" /x', r'"C:\Program Files\A\un.exe" /x /S'),
        (r"C:\A B\UN.EXE -a b.exe", r'"C:\A B\UN.EXE" -a b.exe /S'),
    ],
)
def test_an_uninstaller_without_a_silent_command_is_made_silent(registered, silent):
    assert load("rule_evidence").quiet(registered) == silent


def process(pid, parent, name="x.exe"):
    return {"ProcessId": pid, "ParentProcessId": parent, "Name": name}


def test_what_an_uninstaller_leaves_running_is_waited_for(monkeypatch):
    script = load("rule_evidence")
    monkeypatch.setattr(script.time, "sleep", lambda _: None)
    monkeypatch.setattr(script.subprocess, "Popen", lambda c: Started())
    # The uninstaller has ended; its copy runs, then only what the copy started.
    moments = [
        [process(1, 0), process(8, 7, "copy.exe")],
        [process(1, 0), process(9, 8), process(8, 7, "copy.exe")],
        [process(1, 0), process(9, 8)],
        [process(1, 0)],
    ]
    monkeypatch.setattr(script, "processes", lambda: moments.pop(0))
    assert script.run("install", 60) == 0 and len(moments) == 4
    assert script.run("uninstall", 60, removes=True) == 0 and moments == []


class Started:
    pid = 7

    def wait(self, seconds):
        return 0


def test_what_does_not_finish_is_stopped(monkeypatch, capsys):
    script = load("rule_evidence")
    stopped = []
    monkeypatch.setattr(script.subprocess, "Popen", lambda c: Started())
    monkeypatch.setattr(script.subprocess, "run", stopped.append)
    running = [process(1, 0), process(8, 7, "copy.exe")]
    monkeypatch.setattr(script, "processes", lambda: running)
    with pytest.raises(script.Failed, match="not finished after -1"):
        script.run("uninstall", -1, removes=True)
    assert stopped == [["taskkill", "/F", "/PID", "8"]]
    assert "still running: copy.exe" in capsys.readouterr().out


def test_evidence_needs_a_rule(run, tmp_path):
    write(
        tmp_path,
        "evidence",
        "CVE-2026-0009",
        {"installs": []}
        | {"installs": [{"affected": [{"name": "Abc"}], "fixed": [{"name": "Abc"}]}]},
    )
    assert run(Machine(), "CVE-2026-0009")[0] == 1
    # A pull request that removes a rule with its evidence has nothing left to test.
    assert run(Machine(), "CVE-2026-0010")[0] == 0


def test_the_queue_leaves_out_what_was_looked_at(monkeypatch):
    queue = load("rule_queue")

    def entry(cve, product, day):
        return {"cve_id": cve, "vendor": "V", "product": product, "added_on": day}

    monkeypatch.setattr(sr, "read", lambda: ({CVE: sr.Rule.model_validate(RULE)}, {}))
    monkeypatch.setattr(sr, "not_programs", lambda: ({("V", "Router")}, {"CVE-2025-3"}))
    old, new = entry("CVE-2021-1", "Zip", "2021-01-01"), entry("CVE-2026-2", "Zip", "2026-01-01")
    still = entry("CVE-2025-3", "Router", "2025-01-01")
    left = queue.waiting(
        [old, still, entry(CVE, "Zip", "2026-02-01"), entry("C", "Router", "2026"), new]
    )
    assert left == [new, still, old]
    assert queue.record("CVE-2025-0411").endswith("/2025/0xxx/CVE-2025-0411.json")
    assert queue.record("CVE-2026-125350").endswith("/2026/125xxx/CVE-2026-125350.json")
