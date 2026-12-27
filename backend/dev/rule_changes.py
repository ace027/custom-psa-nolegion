"""Which software rules a pull request changes, for .github/workflows/software-rules.yml.

    python dev/rule_changes.py BASE HEAD

Prints the names of the changed rules, and whether the job must test itself. Fails when a
pull request changes rules together with anything else: the daily run that drafts rules may touch
nothing but rule files. A pull request could also change this check, so the reviewer still looks at
the list of changed files before merging a rule."""

import re
import subprocess
import sys

FILE = re.compile(
    r"backend/app/software_rules/(?:rules|evidence)/(CVE-\d{4}-\d{4,12}(?:\.[a-z0-9-]{1,40})?)\.json"
)
LISTS = "backend/app/software_rules/not_programs.json"
JOB = (
    "backend/app/software_rules/__init__.py",
    "backend/dev/rule_",
    "backend/tests/software_rule_sample/",
    ".github/workflows/software-rules.yml",
)


def changes(paths: list[str]) -> tuple[list[str], bool, list[str]]:
    """The changed rules, whether the job itself changed, and the files that don't belong."""
    names = sorted({m[1] for p in paths if (m := FILE.fullmatch(p))})
    rules = [p for p in paths if FILE.fullmatch(p) or p == LISTS]
    other = [p for p in paths if p not in rules]
    return names, any(p.startswith(JOB) for p in other), other if rules else []


def main() -> int:
    # --no-renames: a file moved out of the rules counts as a change on both sides.
    diff = ["git", "diff", "--name-only", "--no-renames", "-z", *sys.argv[1:3]]
    out = subprocess.run(diff, capture_output=True, text=True, check=True).stdout
    names, sample, other = changes([p for p in out.split("\0") if p])
    if other:
        print("Rules must be in a pull request of their own. Also changed:", other, file=sys.stderr)
        return 1
    print(f"names={' '.join(names)}")
    print(f"sample={str(sample).lower()}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
