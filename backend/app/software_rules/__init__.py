"""Our own checks for programs with a weakness that attackers are known to use.

One file per entry of the public list: `rules/<CVE>.json` says which programs and versions are
affected, or why the entry has nothing to do with Windows programs. `evidence/<CVE>.json` holds what
the agent's own reader saw after a real install of an affected and of a fixed version. It is
recorded by a CI job or a named person, never by whoever drafted the rule, and never copied from a
client's program list. A rule without evidence is not used.

A version that can't be compared is never taken for a safe one."""

import re
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

DIR = Path(__file__).parent
CVE = re.compile(r"CVE-\d{4}-\d{4,12}")
_VERSION = re.compile(r"\d{1,18}(\.\d{1,18}){0,7}")

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


def parse_version(value: str | None) -> tuple[int, ...] | None:
    """A version made of numbers and dots, without trailing zeros, so 1.2 equals 1.2.0. None for
    anything else ("24.09 beta"): guessing could call an affected version safe."""
    if value is None or not _VERSION.fullmatch(value.strip()):
        return None
    parts = [int(p) for p in value.strip().split(".")]
    while parts and parts[-1] == 0:
        parts.pop()
    return tuple(parts)


def _matches(pattern: str, value: str | None) -> bool:
    """`*` stands for any text; the rest must be equal, ignoring case."""
    wanted = ".*".join(re.escape(p) for p in pattern.split("*"))
    return value is not None and re.fullmatch(wanted, value, re.IGNORECASE | re.DOTALL) is not None


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Program(_Strict):
    """A program as Windows lists it."""

    name: Text
    version: str | None = None
    publisher: str | None = None


class Pattern(_Strict):
    """Both must match, so another publisher's program with a similar name does not."""

    name: Text
    publisher: Text

    @model_validator(mode="after")
    def _specific(self) -> Self:
        for value in (self.name, self.publisher):
            if value.count("*") > 3 or len(value.replace("*", "").strip()) < 3:
                raise ValueError("a pattern needs at least 3 characters and at most 3 *")
        return self


class Range(_Strict):
    """Affected from `start` (every earlier version when null) up to, not including, `fixed`."""

    start: str | None = None
    fixed: str

    @model_validator(mode="after")
    def _ordered(self) -> Self:
        start, fixed = parse_version(self.start), parse_version(self.fixed)
        if fixed is None or (self.start is not None and start is None):
            raise ValueError("versions must be numbers and dots")
        if (start or ()) >= fixed:
            raise ValueError("start must be before fixed")
        return self


class Rule(_Strict):
    cve: Annotated[str, StringConstraints(pattern=f"^{CVE.pattern}$")]
    source: Annotated[str, StringConstraints(pattern=r"^https://\S+$", max_length=500)]
    programs: tuple[Pattern, ...] = ()
    affected: tuple[Range, ...] = ()
    not_applicable: Text | None = None

    @model_validator(mode="after")
    def _one_kind(self) -> Self:
        if self.not_applicable:
            if self.programs or self.affected:
                raise ValueError("an entry that does not apply has no programs or versions")
        elif not self.programs or not self.affected:
            raise ValueError("a rule needs programs and affected versions")
        return self

    def covers(self, p: Program) -> bool:
        return any(
            _matches(w.name, p.name) and _matches(w.publisher, p.publisher) for w in self.programs
        )

    def fixed_in(self, version: tuple[int, ...]) -> str | None:
        """The version that fixes this one; None when it is not affected."""
        for r in self.affected:
            if (parse_version(r.start) or ()) <= version < parse_version(r.fixed):
                return r.fixed
        return None


class Evidence(_Strict):
    recorded_by: Text
    affected: Program
    fixed: Program


class Finding(_Strict):
    cve: str
    program: str
    version: str | None
    fixed: str | None = Field(description="The version that fixes it; null when unknown.")


class Result(_Strict):
    """`unclear`: a rule covers the program but its version can't be compared."""

    affected: tuple[Finding, ...] = ()
    unclear: tuple[Finding, ...] = ()


def proves(rule: Rule, evidence: Evidence) -> bool:
    """The rule flags the affected install, and not the fixed one although it covers it."""
    bad, good = check([rule], [evidence.affected]), check([rule], [evidence.fixed])
    return bool(bad.affected) and rule.covers(evidence.fixed) and good == Result()


def check(rules: list[Rule], programs: list[Program]) -> Result:
    affected, unclear = [], []
    for p in programs:
        version = parse_version(p.version)
        for rule in rules:
            if not rule.covers(p):
                continue
            fixed = rule.fixed_in(version) if version is not None else None
            if version is not None and fixed is None:
                continue
            found = Finding(cve=rule.cve, program=p.name, version=p.version, fixed=fixed)
            (unclear if version is None else affected).append(found)
    return Result(affected=tuple(affected), unclear=tuple(unclear))


def read(folder: Path = DIR) -> tuple[list[Rule], dict[str, Evidence]]:
    """Every rule file and its evidence. A file under another entry's name is an error."""
    rules, evidence = [], {}
    for path in sorted((folder / "rules").glob("*.json")):
        rule = Rule.model_validate_json(path.read_bytes())
        if rule.cve != path.stem:
            raise ValueError(f"{path.name} is about {rule.cve}")
        rules.append(rule)
    for path in sorted((folder / "evidence").glob("*.json")):
        evidence[path.stem] = Evidence.model_validate_json(path.read_bytes())
    return rules, evidence


@lru_cache
def active() -> tuple[list[Rule], frozenset[str]]:
    """The rules in use, and every entry that somebody has looked at and finished: one with a
    proven rule, or one that does not apply."""
    rules, evidence = read()
    used = [r for r in rules if r.programs and r.cve in evidence and proves(r, evidence[r.cve])]
    done = {r.cve for r in used} | {r.cve for r in rules if r.not_applicable}
    return used, frozenset(done)
