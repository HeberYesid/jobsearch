#!/usr/bin/env python3
"""Supply-chain guards for the framework's riskiest surfaces.

Run from anywhere: python tools/security_guards.py

This repo ships pre-approved OpenCode permissions and CLI code that every
fork user executes. These guards make dangerous changes LOUD, not
impossible: a PR that intentionally needs one of them must update the
allowlists in this file in the same diff, so the change is explicit and
reviewable rather than buried.

Checks:
1. opencode.json — the ordered V2 permissions must match the reviewed policy.
   Catches widened approvals and changes to the last-matching-rule order.
2. .gitignore — the personal-data ignore rules must all still be present.
   Catches weakening that would make future users silently commit their
   profile, documents, or scraper state.
3. .opencode/**/package.json — no npm/bun lifecycle scripts (preinstall,
   install, postinstall, prepare, prepack) and no trustedDependencies.
   Catches code execution smuggled into `bun install`.

Stdlib only. Exit 0 on success, 1 with a failure list otherwise.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
errors: list[str] = []

# A PR that changes a shipped shell permission must update this policy too.
REVIEWED_SHELL_PERMISSIONS = {
    "*": "ask",
    "git status *": "allow",
    "git diff *": "allow",
    "git log *": "allow",
    "git show *": "allow",
    "git add *": "allow",
    "git commit *": "ask",
    "git push *": "ask",
    "lualatex *": "allow",
    "xelatex *": "allow",
    "pdflatex *": "allow",
    "pdftotext *": "allow",
    "python *": "allow",
    "python3 *": "allow",
    "bun *": "allow",
    "node *": "allow",
    "npx *": "allow",
    "choco *": "allow",
    "openspec *": "allow",
    "mkdir *": "allow",
    "Test-Path *": "allow",
    "Get-ChildItem *": "allow",
    "Get-Content *": "allow",
    "New-Item *": "allow",
    "Remove-Item *": "ask",
}

REVIEWED_PERMISSIONS = [
    ("external_directory", "*", "ask"),
    ("skill", "*", "allow"),
    *(
        ("shell", resource, effect)
        for resource, effect in REVIEWED_SHELL_PERMISSIONS.items()
    ),
    *(
        (action, "*", "allow")
        for action in ("edit", "webfetch", "read", "glob", "grep", "list", "subagent")
    ),
]

# Personal-data ignore rules that must never disappear from .gitignore.
REQUIRED_IGNORE_RULES = [
    "profile/",
    "documents/cv/*",
    "documents/linkedin/*",
    "documents/diplomas/*",
    "documents/references/*",
    "documents/applications/*",
    "job_scraper/*",
    "job_search_tracker.csv",
    "app/dist/",
    "app/**/.scratch/",
    "cv/main_*.tex",
    "!cv/main_example.tex",
    "cover_letters/cover_*.tex",
    "!cover_letters/cover_example.tex",
]

FORBIDDEN_SCRIPTS = {"preinstall", "install", "postinstall", "prepare", "prepack"}


def reject_duplicate_keys(pairs: list[tuple[str, object]]) -> dict[str, object]:
    result: dict[str, object] = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate JSON key")
        result[key] = value
    return result


def load_permission_rules(path: Path) -> list[tuple[str, str, str]]:
    config = json.loads(
        path.read_text(encoding="utf-8"), object_pairs_hook=reject_duplicate_keys
    )
    if not isinstance(config, dict) or not isinstance(config.get("permissions"), list):
        raise ValueError("expected 'permissions' to be a V2 array")
    if "permission" in config or "tools" in config:
        raise ValueError("legacy permission or tools overlays are not allowed")

    rules = []
    fields = ("action", "resource", "effect")
    for index, rule in enumerate(config["permissions"]):
        if (
            not isinstance(rule, dict)
            or set(rule) != set(fields)
            or any(
                not isinstance(rule[field], str) or not rule[field] for field in fields
            )
            or rule["effect"] not in {"allow", "ask", "deny"}
        ):
            raise ValueError(f"invalid permission rule at index {index}")
        rules.append((rule["action"], rule["resource"], rule["effect"]))
    if not rules:
        raise ValueError("the permissions array must not be empty")
    return rules


def check_permissions() -> None:
    path = ROOT / "opencode.json"
    try:
        rules = load_permission_rules(path)
    except (OSError, ValueError) as exc:
        errors.append(f"opencode.json: {exc}")
        return

    if rules != REVIEWED_PERMISSIONS:
        errors.append(
            "opencode.json: permissions differ from the reviewed policy or order. "
            "Review the change alongside REVIEWED_PERMISSIONS in tools/security_guards.py."
        )


def check_gitignore() -> None:
    path = ROOT / ".gitignore"
    try:
        rules = {line.strip() for line in path.read_text(encoding="utf-8").splitlines()}
    except OSError as exc:
        errors.append(f".gitignore: unreadable: {exc}")
        return
    for rule in REQUIRED_IGNORE_RULES:
        if rule not in rules:
            errors.append(
                f".gitignore: required personal-data rule missing: {rule!r}. "
                "These rules keep fork users from committing personal data. If the rule moved "
                "or was renamed intentionally, update REQUIRED_IGNORE_RULES in "
                "tools/security_guards.py in the same PR."
            )


def check_package_manifests() -> None:
    manifests = [
        p
        for p in ROOT.glob(".opencode/**/package.json")
        if "node_modules" not in p.parts
    ]
    manifests.extend(ROOT.glob("app/package.json"))
    if not manifests:
        # Not an error — some forks may not have CLI tools
        print("note: no package.json files found under .opencode/")
        return
    for manifest in manifests:
        relpath = manifest.relative_to(ROOT)
        try:
            data = json.loads(manifest.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            errors.append(f"{relpath}: unreadable or invalid JSON: {exc}")
            continue
        bad = FORBIDDEN_SCRIPTS & set(data.get("scripts", {}))
        if bad:
            errors.append(
                f"{relpath}: lifecycle script(s) {sorted(bad)} are forbidden - they execute "
                "arbitrary code during `bun install` on every fork user's machine."
            )
        if "trustedDependencies" in data:
            errors.append(
                f"{relpath}: trustedDependencies is forbidden - it re-enables dependency "
                "lifecycle scripts that bun blocks by default."
            )


def main() -> int:
    check_permissions()
    check_gitignore()
    check_package_manifests()
    if errors:
        print(f"security_guards: {len(errors)} failure(s)")
        for err in errors:
            print(f"  - {err}")
        return 1
    print(
        "security_guards: OK (permissions allowlist, gitignore rules, package manifests)"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
