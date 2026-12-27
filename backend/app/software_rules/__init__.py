"""Our own checks for programs with a weakness that attackers are known to use.

One file per entry of the public list: `rules/<CVE>.json` says which programs and versions are
affected, or why the entry has nothing to do with Windows programs. Programs that are fixed in
different versions get a file each, `<CVE>.<program>.json`. `evidence` has a file of the same name
with what the agent's own reader saw after real installs: an affected and a fixed version for each
range.
Evidence is written by a CI job (backend/dev/rule_evidence.py), never by whoever drafted the rule,
and never copied from a client's program list. The job installs everything again for each changed
file and fails if the evidence is not what it sees. A rule without evidence is not used.

`not_programs.json` names the products of the list that no rule can ever cover, such as routers.
Only the exact vendor and product count, so a new product of the same vendor is still looked at.

A version or publisher that can't be compared is never taken for a safe one."""

import hashlib
import re
from functools import lru_cache
from itertools import pairwise
from pathlib import Path
from typing import Annotated, Self

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    TypeAdapter,
    field_validator,
    model_validator,
)

DIR = Path(__file__).parent
# Raise it when `check` starts to find more, so that older clean results stop counting.
MATCHING = 1
CVE = re.compile(r"CVE-\d{4}-\d{4,12}")
FILE = re.compile(rf"({CVE.pattern})(\.[a-z0-9-]{{1,40}})?")  # the name of a file, without .json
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

    @field_validator("publisher")
    @classmethod
    def _tidy(cls, value: str | None) -> str | None:
        return (value or "").strip() or None


class Pattern(_Strict):
    """Both must match, so another publisher's program with a similar name does not. A publisher
    that changed its name needs a second pattern."""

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


class Install(_Strict):
    """What the CI job installs to test one range: a winget package and two of its versions."""

    package: Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9][A-Za-z0-9._+-]{2,127}$")]
    affected: Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$")]
    fixed: Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$")]


class Rule(_Strict):
    cve: Annotated[str, StringConstraints(pattern=f"^{CVE.pattern}$")]
    source: Annotated[str, StringConstraints(pattern=r"^https://\S+$", max_length=500)]
    programs: tuple[Pattern, ...] = ()
    affected: tuple[Range, ...] = ()
    tests: tuple[Install, ...] = ()
    not_applicable: Text | None = None
    missing: Text | None = Field(
        None, description="Programs that the entry also affects and no rule covers yet."
    )

    @model_validator(mode="after")
    def _one_kind(self) -> Self:
        if self.not_applicable:
            if self.programs or self.affected or self.tests:
                raise ValueError("an entry that does not apply has no programs, versions or tests")
        elif not self.programs or not self.affected:
            raise ValueError("a rule needs programs and affected versions")
        elif len(self.tests) != len(self.affected):
            raise ValueError("a rule needs one test for each range of versions")
        for before, after in pairwise(self.affected):
            if (parse_version(after.start) or ()) < parse_version(before.fixed):
                raise ValueError("ranges must be in order and must not overlap")
        return self

    def covers(self, p: Program) -> bool | None:
        """None when the name matches but Windows shows no publisher."""
        named = [w for w in self.programs if _matches(w.name, p.name)]
        if named and p.publisher is None:
            return None
        return any(_matches(w.publisher, p.publisher) for w in named)

    def fixed_in(self, version: tuple[int, ...]) -> str | None:
        """The version that fixes this one; None when it is not affected."""
        for r in self.affected:
            if (parse_version(r.start) or ()) <= version < parse_version(r.fixed):
                return r.fixed
        return None


class Product(_Strict):
    """Vendor and product, spelled as in the public list."""

    vendor: Text
    product: Text


class StillOpen(_Strict):
    cve: Annotated[str, StringConstraints(pattern=f"^{CVE.pattern}$")]
    reason: Text


class NotPrograms(_Strict):
    reason: Text
    products: Annotated[tuple[Product, ...], Field(min_length=1)]
    still_open: tuple[StillOpen, ...] = Field(
        (), description="Entries of these products that the reason does not hold for."
    )


Seen = Annotated[tuple[Program, ...], Field(min_length=1)]


class Pair(_Strict):
    """The programs under the rule's names that each install left on the machine."""

    affected: Seen
    fixed: Seen


class Evidence(_Strict):
    installs: Annotated[tuple[Pair, ...], Field(min_length=1)]


class Finding(_Strict):
    cve: str
    program: str
    version: str | None
    fixed: str | None = Field(description="The version that fixes it; null when unknown.")


class Result(_Strict):
    """`unclear`: the program may be affected, but its version can't be compared or Windows shows
    no publisher for it."""

    affected: tuple[Finding, ...] = ()
    unclear: tuple[Finding, ...] = ()


def proves(rule: Rule, evidence: Evidence) -> bool:
    """Each range flags its own affected install, and no fixed install is flagged although the rule
    covers it."""
    if len(evidence.installs) != len(rule.affected):
        return False
    for wanted, pair in zip(rule.affected, evidence.installs, strict=True):
        bad, good = check([rule], list(pair.affected)), check([rule], list(pair.fixed))
        if bad.unclear or {f.fixed for f in bad.affected} != {wanted.fixed}:
            return False
        if good != Result() or not any(rule.covers(p) for p in pair.fixed):
            return False
    return True


def check(rules: list[Rule], programs: list[Program]) -> Result:
    affected, unclear = [], []
    for p in programs:
        version = parse_version(p.version)
        for rule in rules:
            covered = rule.covers(p)
            if covered is False:
                continue
            fixed = rule.fixed_in(version) if version is not None else None
            if version is not None and fixed is None:
                continue
            found = Finding(cve=rule.cve, program=p.name, version=p.version, fixed=fixed)
            (affected if covered and version is not None else unclear).append(found)
    return Result(affected=tuple(affected), unclear=tuple(unclear))


def read(folder: Path = DIR) -> tuple[dict[str, Rule], dict[str, Evidence]]:
    """Every rule and its evidence, by file name. A file under another entry's name is an error."""
    rules, evidence = {}, {}
    for path in sorted((folder / "rules").glob("*.json")):
        rule = Rule.model_validate_json(path.read_bytes())
        name = FILE.fullmatch(path.stem)
        if name is None or rule.cve != name[1]:
            raise ValueError(f"{path.name} is about {rule.cve}")
        rules[path.stem] = rule
    for path in sorted((folder / "evidence").glob("*.json")):
        evidence[path.stem] = Evidence.model_validate_json(path.read_bytes())
    return rules, evidence


@lru_cache
def not_programs(folder: Path = DIR) -> tuple[frozenset[tuple[str, str]], frozenset[str]]:
    """Every vendor and product that is no Windows program, and the entries that wait anyway."""
    file = folder / "not_programs.json"
    if not file.exists():  # then nothing is left out of what waits
        return frozenset(), frozenset()
    groups = TypeAdapter(list[NotPrograms]).validate_json(file.read_bytes())
    products = frozenset((p.vendor, p.product) for g in groups for p in g.products)
    return products, frozenset(e.cve for g in groups for e in g.still_open)


def is_no_program(cve: str, vendor: str, product: str) -> bool:
    products, still_open = not_programs()
    return (vendor, product) in products and cve not in still_open


@lru_cache
def active() -> tuple[list[Rule], frozenset[str]]:
    """The rules in use, and every entry that somebody has looked at and finished: all its rules are
    proven and none says that a program is missing, or it does not apply."""
    rules, evidence = read()
    used = {n: r for n, r in rules.items() if n in evidence and proves(r, evidence[n])}
    open_ = {r.cve for n, r in rules.items() if r.missing or not (n in used or r.not_applicable)}
    return list(used.values()), frozenset({r.cve for r in rules.values()} - open_)


@lru_cache
def version() -> str | None:
    """Changes with the rules in use, so a result can be told from an older one. None without rules:
    then nothing was checked."""
    used, _ = active()
    if not used:
        return None
    text = "\n".join([str(MATCHING), *(r.model_dump_json() for r in used)])
    return hashlib.sha256(text.encode()).hexdigest()[:16]
