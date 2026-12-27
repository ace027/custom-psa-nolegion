"""Write or check the test values of our software rules. Runs only on a throwaway Windows machine:
.github/workflows/software-rules.yml starts it, because it installs and removes programs.

For each version range of a rule it installs an affected and a fixed version with winget, reads the
machine with the agent's own reader and keeps the programs under the rule's names. That is the
rule's evidence. A committed evidence file must say exactly the same, so nobody can write one by
hand that differs from a real install.

    python dev/rule_evidence.py --reader list_programs.exe FOLDER [NAME ...]

FOLDER holds `rules` and `evidence`; a NAME is a file in them, without .json. The job log shows each
evidence file as the machine saw it, ready to copy, whether it agrees with the committed one or
not."""

import argparse
import json
import re
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1]))

from app import software_rules as sr

INSTALL_SECONDS = 900
REMOVE_SECONDS = 180  # longer means that a window waits for a click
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
    if args[0] == "uninstall":
        return run(command, REMOVE_SECONDS, removes=True)
    return run(command, INSTALL_SECONDS)


def run(command: list[str] | str, seconds: int, removes: bool = False) -> int:
    """Run it. A removal has ended only when everything it started has ended too: many uninstallers
    go on in a copy of themselves after they have returned, and an install that starts meanwhile can
    hang. An installer may leave its program running."""
    print("$", command if isinstance(command, str) else " ".join(command), flush=True)
    deadline = time.monotonic() + seconds
    process = subprocess.Popen(command)
    family = {process.pid}
    try:
        code = process.wait(seconds)
        if not removes:
            return code
        while started_by(family, processes()):
            if time.monotonic() > deadline:
                raise subprocess.TimeoutExpired(command, seconds)
            time.sleep(1)
        return code
    except subprocess.TimeoutExpired:
        # What still runs would disturb the next install.
        for pid, name in started_by(family, processes()).items():
            print("  still running:", name, flush=True)
            subprocess.run(["taskkill", "/F", "/PID", str(pid)])
        raise Failed(f"not finished after {seconds} seconds: {command}") from None


def processes() -> list[dict]:
    """What runs now. Windows keeps the parent's number also when the parent has ended."""
    query = "Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, Name"
    shell = ["powershell", "-NoProfile", "-Command", f"ConvertTo-Json @({query})"]
    out = subprocess.run(shell, capture_output=True, timeout=60, check=True).stdout
    return json.loads(out)


def started_by(family: set[int], running: list[dict]) -> dict[int, str]:
    """The processes of this family that still run. Adds new children to the family, so that they
    count after their parent has ended."""
    while new := {p["ProcessId"] for p in running if p["ParentProcessId"] in family} - family:
        family |= new
    return {p["ProcessId"]: p["Name"] for p in running if p["ProcessId"] in family}


def quiet(uninstall: str) -> str:
    """The registered uninstall command, made silent. Windows also accepts a path with spaces that
    has no quotes around it; Popen would not."""
    if not uninstall.startswith('"') and (
        m := re.match(r"(.+?\.exe)(?=\s|$)(.*)", uninstall, re.I)
    ):
        uninstall = f'"{m[1]}"{m[2]}'
    return f"{uninstall} /S"


def loud_uninstallers(names: set[str]) -> list[str]:
    """The uninstall commands of these programs that winget would start with a window, because the
    program registered no silent one."""
    import winreg

    path = r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"
    found = []
    for root, view in (
        (winreg.HKEY_LOCAL_MACHINE, winreg.KEY_WOW64_64KEY),
        (winreg.HKEY_LOCAL_MACHINE, winreg.KEY_WOW64_32KEY),
        (winreg.HKEY_CURRENT_USER, 0),
    ):
        try:
            parent = winreg.OpenKey(root, path, 0, winreg.KEY_READ | view)
        except FileNotFoundError:
            continue
        for n in range(winreg.QueryInfoKey(parent)[0]):
            key = winreg.OpenKey(parent, winreg.EnumKey(parent, n))
            values = {}
            for i in range(winreg.QueryInfoKey(key)[1]):
                name, value, _ = winreg.EnumValue(key, i)
                values[name] = value
            command = values.get("UninstallString")
            silent = values.get("QuietUninstallString") or values.get("WindowsInstaller")
            if str(values.get("DisplayName")).strip() in names and command and not silent:
                found.append(command)
    return found


def covered(rule: sr.Rule, found: set[sr.Program]) -> tuple[sr.Program, ...]:
    """The programs under the rule's names, also when Windows shows no publisher."""
    return tuple(sorted((p for p in found if rule.covers(p) is not False), key=repr))


def remove(rule: sr.Rule, package: str, reader: str) -> set[sr.Program]:
    """Uninstall, and return what is left. Some uninstallers finish after they have returned."""
    if here := covered(rule, programs(reader)):
        # /S is what most of them use. One that ignores it runs into the time limit.
        for command in (loud := loud_uninstallers({p.name for p in here})):
            run(quiet(command), REMOVE_SECONDS, removes=True)
        if not loud:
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
    parser.add_argument("folder", type=Path)
    parser.add_argument("names", nargs="*")
    args = parser.parse_args()
    rules, evidence = sr.read(args.folder)
    failed = []
    for name in args.names or sorted(rules):
        rule = rules.get(name)
        if rule is None or rule.not_applicable:
            problem = "evidence without a rule that needs it" if name in evidence else None
        else:
            try:
                seen = record(rule, args.reader)
            except (Failed, subprocess.SubprocessError) as e:
                problem = str(e)
            else:
                print(f"evidence/{name}.json:\n{seen.model_dump_json(indent=2)}")
                if not sr.proves(rule, seen):
                    problem = "these installs do not prove the rule"
                elif name not in evidence:
                    problem = "no evidence committed yet; copy the file above"
                elif evidence[name] != seen:
                    problem = "the committed evidence differs from the file above"
                else:
                    problem = None
        print(f"{name}: {problem or 'ok'}", flush=True)
        if problem:
            failed.append(name)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
