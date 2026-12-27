"""Write or check the test values of our software rules. Runs only on a throwaway Windows machine:
.github/workflows/software-rules.yml starts it, because it installs and removes programs.

For each version range of a rule it installs an affected and a fixed version with winget, reads the
machine with the agent's own reader and keeps the programs under the rule's names. That is the
rule's evidence. A committed evidence file must say exactly the same, so nobody can write one by
hand that differs from a real install.

    python dev/rule_evidence.py --reader list_programs.exe --out seen FOLDER [CVE ...]

FOLDER holds `rules` and `evidence`. The files it saw go to --out, whether they agree or not."""

import argparse
import json
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1]))

from app import software_rules as sr

INSTALL_SECONDS = 900
SETTLE_SECONDS = 90


class Failed(Exception):
    """This rule can't be tested as it is written."""


def programs(reader: str) -> set[sr.Program]:
    out = subprocess.run([reader], capture_output=True, timeout=60, check=True).stdout
    listed = json.loads(out)
    if listed["incomplete"]:
        raise Failed("the program list is incomplete")
    return {sr.Program(**p) for p in listed["programs"]}


def winget(*args: str) -> int:
    command = ["winget", *args, "--exact", "--source", "winget", "--silent"]
    command += ["--accept-source-agreements", "--disable-interactivity"]
    print("$", *command, flush=True)
    return subprocess.run(command, timeout=INSTALL_SECONDS).returncode


def covered(rule: sr.Rule, found: set[sr.Program]) -> tuple[sr.Program, ...]:
    """The programs under the rule's names, also when Windows shows no publisher."""
    return tuple(sorted((p for p in found if rule.covers(p) is not False), key=repr))


def remove(rule: sr.Rule, package: str, reader: str) -> set[sr.Program]:
    """Uninstall, and return what is left. Some uninstallers finish after they have returned."""
    if covered(rule, programs(reader)):
        winget("uninstall", "--id", package)
    deadline = time.monotonic() + SETTLE_SECONDS
    while covered(rule, left := programs(reader)):
        if time.monotonic() > deadline:
            raise Failed(f"still installed after removing {package}: {covered(rule, left)}")
        time.sleep(3)
    return left


def install(rule: sr.Rule, package: str, version: str, reader: str) -> tuple[sr.Program, ...]:
    before = remove(rule, package, reader)
    code = winget("install", "--id", package, "--version", version, "--accept-package-agreements")
    if code != 0:
        ended = f"winget ended with {code & 0xFFFFFFFF:#x}"
        raise Failed(f"{package} {version} did not install ({ended})")
    deadline = time.monotonic() + SETTLE_SECONDS
    while not (seen := covered(rule, after := programs(reader))):
        if time.monotonic() > deadline:
            added = f"{package} {version} added: {after - before}"
            raise Failed(f"the rule covers nothing that {added}")
        time.sleep(3)
    for p in after - before:
        print("  added:", p.model_dump_json(), "" if p in seen else "(not under the rule's names)")
    return seen


def record(rule: sr.Rule, reader: str) -> sr.Evidence:
    pairs = []
    for test in rule.tests:
        affected = install(rule, test.package, test.affected, reader)
        fixed = install(rule, test.package, test.fixed, reader)
        remove(rule, test.package, reader)
        pairs.append(sr.Pair(affected=affected, fixed=fixed))
    return sr.Evidence(installs=tuple(pairs))


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--reader", required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("folder", type=Path)
    parser.add_argument("cves", nargs="*")
    args = parser.parse_args()
    rules, evidence = sr.read(args.folder)
    by_cve = {r.cve: r for r in rules}
    args.out.mkdir(parents=True, exist_ok=True)
    failed = []
    for cve in args.cves or sorted(by_cve):
        rule = by_cve.get(cve)
        if rule is None or rule.not_applicable:
            problem = "evidence without a rule that needs it" if cve in evidence else None
        else:
            try:
                seen = record(rule, args.reader)
            except (Failed, subprocess.SubprocessError) as e:
                problem = str(e)
            else:
                (args.out / f"{cve}.json").write_text(
                    seen.model_dump_json(indent=2) + "\n", encoding="utf-8", newline="\n"
                )
                if not sr.proves(rule, seen):
                    problem = f"these installs do not prove the rule: {seen.model_dump_json()}"
                elif cve not in evidence:
                    problem = "no evidence committed yet; copy the file from this run"
                elif evidence[cve] != seen:
                    problem = f"the committed evidence differs from {seen.model_dump_json()}"
                else:
                    problem = None
        print(f"{cve}: {problem or 'ok'}", flush=True)
        if problem:
            failed.append(cve)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
