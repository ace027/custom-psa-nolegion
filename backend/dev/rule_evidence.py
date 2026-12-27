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

# Firefox's installer sets up a task that watches the default browser. That step can hang, and it
# has no part in what Windows lists.
NO_AGENT = "/RegisterDefaultAgent=false"
INSTALLER_OPTIONS = {"Mozilla.Firefox": NO_AGENT, "Mozilla.Firefox.ESR": NO_AGENT}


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
    return run(command, REMOVE_SECONDS if args[0] == "uninstall" else INSTALL_SECONDS)


def run(command: list[str] | str, seconds: int) -> int:
    print("$", command if isinstance(command, str) else " ".join(command), flush=True)
    process = subprocess.Popen(command)
    try:
        return process.wait(seconds)
    except subprocess.TimeoutExpired:
        try:
            for name in family(process.pid, processes()):
                print("  still running:", name, flush=True)
        finally:
            # With its children: an installer that still runs would disturb the next one.
            subprocess.run(["taskkill", "/T", "/F", "/PID", str(process.pid)])
        raise Failed(f"not finished after {seconds} seconds: {command}") from None


def processes() -> list[dict]:
    query = "Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, Name"
    shell = ["powershell", "-NoProfile", "-Command", f"ConvertTo-Json @({query})"]
    out = subprocess.run(shell, capture_output=True, timeout=60, check=True).stdout
    return json.loads(out)


def family(pid: int, running: list[dict]) -> list[str]:
    """The names of this process and of all it started. The last one is what the others wait for."""
    ids = [pid]
    for parent in ids:
        children = [p["ProcessId"] for p in running if p["ParentProcessId"] == parent]
        ids += [i for i in children if i not in ids]  # Windows uses numbers again
    names = {p["ProcessId"]: p["Name"] for p in running}
    return [names[i] for i in ids if i in names]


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
            run(quiet(command), REMOVE_SECONDS)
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
    options = ["--custom", INSTALLER_OPTIONS[package]] if package in INSTALLER_OPTIONS else []
    code = winget(
        "install", "--id", package, "--version", version, "--accept-package-agreements", *options
    )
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
