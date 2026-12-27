"""Matching installed programs against our own rules. All programs here are made up."""

import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from app import software_rules as sr

RULE = {
    "cve": "CVE-2026-0001",
    "source": "https://example.test/advisory",
    "programs": [{"name": "Contoso Zip *", "publisher": "Contoso*"}],
    "affected": [{"fixed": "2.4"}, {"start": "3.0", "fixed": "3.1.2"}],
    "tests": [
        {"package": "Contoso.Zip", "affected": "2.3", "fixed": "2.4"},
        {"package": "Contoso.Zip", "affected": "3.0", "fixed": "3.1.2"},
    ],
}


def rule(**kw) -> sr.Rule:
    return sr.Rule.model_validate(RULE | kw)


def program(version: str | None, name="Contoso Zip 2 (x64)", publisher="Contoso Ltd."):
    return sr.Program(name=name, version=version, publisher=publisher)


@pytest.mark.parametrize(
    ("value", "parsed"),
    [
        ("24.09", (24, 9)),
        (" 1.2.0.0 ", (1, 2)),
        ("0", ()),
        ("24.09 beta", None),
        ("v1", None),
        ("1..2", None),
        ("", None),
        (None, None),
        ("²", None),
    ],
)
def test_only_plain_versions_are_compared(value, parsed):
    assert sr.parse_version(value) == parsed


@pytest.mark.parametrize(
    ("version", "fixed"),
    [
        ("0.9", "2.4"),
        ("2.3.9999", "2.4"),
        ("2.4", None),
        ("2.4.0.0", None),
        ("2.10", None),
        ("3", "3.1.2"),
        ("3.1.1", "3.1.2"),
        ("3.1.2", None),
    ],
)
def test_affected_versions(version, fixed):
    result = sr.check([rule()], [program(version)])
    assert [f.fixed for f in result.affected] == ([fixed] if fixed else [])
    assert result.unclear == ()


def test_a_version_that_cannot_be_compared_is_unclear_not_safe():
    result = sr.check([rule()], [program(None), program("2.5-rc1")])
    assert result.affected == ()
    assert [f.version for f in result.unclear] == [None, "2.5-rc1"]


@pytest.mark.parametrize(
    "other",
    [
        program("1.0", name="My Contoso Zip 2"),
        program("1.0", publisher="Fabrikam"),
        program("1.0", name="Contoso Zipper"),
    ],
)
def test_other_programs_are_not_covered(other):
    assert sr.check([rule()], [other]) == sr.Result()


@pytest.mark.parametrize("publisher", [None, "", "  "])
def test_a_missing_publisher_is_unclear_not_safe(publisher):
    result = sr.check([rule()], [program(v, publisher=publisher) for v in ("1.0", "beta", "2.4")])
    assert result.affected == ()
    assert [(f.version, f.fixed) for f in result.unclear] == [("1.0", "2.4"), ("beta", None)]
    other = program("1.0", name="Fabrikam Zip", publisher=publisher)
    assert sr.check([rule()], [other]) == sr.Result()


def test_spaces_around_names_do_not_matter():
    exact = rule(programs=[{"name": "Contoso Zip", "publisher": "Contoso Ltd."}])
    spaced = program("1.0 ", name=" Contoso Zip ", publisher=" Contoso Ltd.\u00a0")
    assert sr.check([exact], [spaced]).affected


def test_evidence_must_prove_every_range_with_a_publisher():
    def proven(*pairs, **kw):
        installs = [
            {"affected": [program(bad, **kw).model_dump()], "fixed": [program(good).model_dump()]}
            for bad, good in pairs
        ]
        return sr.proves(rule(), sr.Evidence.model_validate({"installs": installs}))

    assert proven(("2.3", "2.4"), ("3.0", "3.1.2"))
    assert not proven(("2.3", "2.4"))
    assert not proven(("2.3", "2.4"), ("2.2", "2.4"))
    assert not proven(("2.3", "2.4"), ("3.0", "3.1"))
    assert not proven(("2.3", "2.4"), ("3.0", "3.1.2"), publisher=None)
    with pytest.raises(ValidationError):
        proven()


def test_case_does_not_matter_and_signs_are_not_patterns():
    assert sr.check([rule()], [program("1", name="CONTOSO ZIP X")]).affected
    dotted = rule(programs=[{"name": "A.B+ (x64)", "publisher": "Contoso"}])
    assert dotted.covers(program("1", name="a.b+ (x64)", publisher="contoso"))
    assert not dotted.covers(program("1", name="aXb+ (x64)", publisher="contoso"))


@pytest.mark.parametrize(
    "change",
    [
        {"cve": "CVE-1"},
        {"cve": "CVE-2026-0001\n"},
        {"source": "http://example.test"},
        {"programs": [{"name": "*", "publisher": "Contoso"}]},
        {"programs": [{"name": "Contoso Zip", "publisher": "*a*"}]},
        {"programs": []},
        {"affected": []},
        {"affected": [{"fixed": "next"}]},
        {"affected": [{"start": "x", "fixed": "2"}]},
        {"affected": [{"start": "2.0", "fixed": "2"}]},
        {"affected": [{"fixed": "2"}, {"fixed": "3"}]},
        {"affected": [{"start": "3", "fixed": "4"}, {"start": "1", "fixed": "2"}]},
        {"tests": RULE["tests"][:1]},
        {"tests": [RULE["tests"][0], {"package": "--source", "affected": "1", "fixed": "2"}]},
        {"tests": [RULE["tests"][0], {"package": "A.B", "affected": "1 --force", "fixed": "2"}]},
        {"not_applicable": "A router"},
        {"run": "cmd.exe"},
    ],
)
def test_a_careless_rule_is_refused(change):
    with pytest.raises(ValidationError):
        rule(**change)


def write(folder, kind, name, data):
    (folder / kind).mkdir(exist_ok=True)
    (folder / kind / f"{name}.json").write_text(json.dumps(data))


def test_only_proven_rules_are_used(tmp_path, monkeypatch):
    def seen(version):
        return program(version).model_dump()

    def add(n, bad, good, **more):
        name = f"CVE-2026-000{n}"
        cve = name.split(".")[0]
        one = more | {"cve": cve, "affected": [{"fixed": "2.4"}], "tests": RULE["tests"][:1]}
        write(tmp_path, "rules", name, RULE | one)
        if bad:
            pair = {"affected": [seen(bad)], "fixed": [seen(good)]}
            write(tmp_path, "evidence", name, {"installs": [pair]})

    add(1, "2.3", "2.4")
    add(2, None, None)
    add(3, "2.5", "2.6")  # does not flag the affected install
    add(4, "2.2", "2.3")  # flags the fixed install as well
    add(5, "2.3", "next")  # can't tell that the fixed install is fine
    skipped = {"cve": "CVE-2026-0006", "source": "https://a.test/", "not_applicable": "A router"}
    write(tmp_path, "rules", "CVE-2026-0006", skipped)
    # Two programs with their own fixed versions: the entry is finished when both are proven.
    for name, bad in (("7.a", "2.3"), ("7.b", "2.3"), ("8.a", "2.3"), ("8.b", None)):
        add(name, bad, "2.4")
    add(9, "2.3", "2.4", missing="Contoso Mail")  # used, but not finished
    rules, evidence = sr.read(tmp_path)
    monkeypatch.setattr(sr, "read", lambda: (rules, evidence))
    sr.active.cache_clear()
    try:
        used, done = sr.active()
    finally:
        sr.active.cache_clear()
    assert [r.cve[-1] for r in used] == ["1", "7", "7", "8", "9"]
    assert done == {"CVE-2026-0001", "CVE-2026-0006", "CVE-2026-0007"}


def test_a_file_under_another_entrys_name_is_refused(tmp_path):
    write(tmp_path, "rules", "CVE-2026-0007", RULE)
    with pytest.raises(ValueError, match="is about CVE-2026-0001"):
        sr.read(tmp_path)


def test_a_file_name_without_a_plain_program_is_refused(tmp_path):
    write(tmp_path, "rules", f"{RULE['cve']}.Zip x", RULE)
    with pytest.raises(ValueError, match="is about CVE-2026-0001"):
        sr.read(tmp_path)


@pytest.mark.parametrize("folder", [sr.DIR, Path(__file__).parent / "software_rule_sample"])
def test_the_rules_in_the_repository_hold(folder):
    """Reads every file, so a bad one fails here. Evidence must belong to a rule and prove it."""
    rules, evidence = sr.read(folder)
    wrong = [n for n, e in evidence.items() if n not in rules or not sr.proves(rules[n], e)]
    assert wrong == []
    sr.not_programs()


def test_products_that_are_no_programs(tmp_path):
    assert sr.not_programs(tmp_path) == (set(), set())
    folder = tmp_path / "list"
    folder.mkdir()
    group = {"reason": "Router firmware", "products": [{"vendor": "V", "product": "P"}]}
    group["still_open"] = [{"cve": "CVE-2026-0001", "reason": "Needs a setting"}]
    (folder / "not_programs.json").write_text(json.dumps([group]))
    assert sr.not_programs(folder) == ({("V", "P")}, {"CVE-2026-0001"})
