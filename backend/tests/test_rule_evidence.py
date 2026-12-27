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
PROOF_FILE = f"backend/app/software_rules/evidence/{CVE}.json"


@pytest.mark.parametrize(
    ("paths", "expected"),
    [
        ([RULE_FILE, PROOF_FILE], ([CVE], False, [])),
        ([RULE_FILE, "README.md"], ([CVE], False, ["README.md"])),
        (["backend/dev/rule_changes.py", "README.md"], ([], True, [])),
        (["backend/app/software_rules/rules/.gitkeep"], ([], False, [])),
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
        args = ["x", "--reader", "r", "--out", str(tmp_path / "seen"), str(tmp_path), *cves]
        monkeypatch.setattr("sys.argv", args)
        return script.main(), capsys.readouterr().out

    write(tmp_path, "rules", CVE, RULE)
    return go


def test_evidence_must_be_what_a_real_install_shows(run, tmp_path):
    code, out = run(Machine())
    assert code == 1 and "copy the file from this run" in out

    seen = json.loads((tmp_path / "seen" / f"{CVE}.json").read_text())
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
