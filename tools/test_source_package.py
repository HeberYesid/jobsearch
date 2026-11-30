"""Source distribution and shipped permissions checks (no personal fixtures)."""

import json
import subprocess
import unittest
from pathlib import Path
from unittest.mock import patch

import security_guards

ROOT = Path(__file__).resolve().parent.parent


class PermissionsGuardTest(unittest.TestCase):
    def check_config(self, config):
        with (
            patch.object(Path, "read_text", return_value=config),
            patch.object(security_guards, "errors", []),
        ):
            security_guards.check_permissions()
            return security_guards.errors

    def test_shipped_permissions_are_approved(self):
        config = (ROOT / "opencode.json").read_text(encoding="utf-8")
        self.assertEqual(self.check_config(config), [])

    def test_invalid_permission_config_is_rejected(self):
        cases = {
            "invalid JSON": '{"permissions": [}',
            "non-object root": "[]",
            "omitted permissions": "{}",
            "legacy-only permissions": '{"permission": {"bash": {"*": "ask"}}}',
            "null permissions": '{"permissions": null}',
            "object instead of array": '{"permissions": {}}',
            "empty permissions": '{"permissions": []}',
            "null rule": '{"permissions": [null]}',
            "missing field": '{"permissions": [{"action": "shell", "effect": "ask"}]}',
            "wrong field type": '{"permissions": [{"action": "shell", "resource": 1, "effect": "ask"}]}',
            "invalid effect": '{"permissions": [{"action": "shell", "resource": "*", "effect": "approve"}]}',
        }
        for name, config in cases.items():
            with self.subTest(case=name):
                self.assertTrue(self.check_config(config))

    def test_shipped_policy_cannot_be_changed_or_omitted_silently(self):
        config = json.loads((ROOT / "opencode.json").read_text(encoding="utf-8"))
        rules = config["permissions"]
        first_shell = next(
            i for i, rule in enumerate(rules) if rule["action"] == "shell"
        )
        external = next(
            i for i, rule in enumerate(rules) if rule["action"] == "external_directory"
        )
        cases = {
            "missing shell fallback": rules[:first_shell] + rules[first_shell + 1 :],
            "missing external approval": rules[:external] + rules[external + 1 :],
            "reordered shell fallback": rules[:first_shell]
            + rules[first_shell : first_shell + 2][::-1]
            + rules[first_shell + 2 :],
            "changed shell approval": rules[:first_shell]
            + [dict(rules[first_shell], effect="allow")]
            + rules[first_shell + 1 :],
            "extra shell rule": rules
            + [{"action": "shell", "resource": "example *", "effect": "allow"}],
            "extra wildcard action": rules
            + [{"action": "sh*", "resource": "*", "effect": "allow"}],
            "duplicate rule": rules + [rules[first_shell]],
        }
        for name, changed in cases.items():
            with self.subTest(case=name):
                self.assertTrue(
                    self.check_config(json.dumps(dict(config, permissions=changed)))
                )

    def test_legacy_overlays_and_duplicate_keys_are_rejected(self):
        config = (ROOT / "opencode.json").read_text(encoding="utf-8")
        for name, prefix in (
            ("legacy permissions", '"permission": {},'),
            ("legacy tools", '"tools": {},'),
            ("duplicate permissions key", '"permissions": [],'),
        ):
            with self.subTest(case=name):
                self.assertTrue(self.check_config(config.replace("{", "{" + prefix, 1)))


class SourcePackageTest(unittest.TestCase):
    def ignored(self, path):
        result = subprocess.run(
            ["git", "check-ignore", "--no-index", "-q", path],
            cwd=ROOT,
            capture_output=True,
            text=True,
        )
        self.assertIn(result.returncode, (0, 1), result.stderr)
        return result.returncode == 0

    def test_cli_sources_are_eligible_and_private_files_are_excluded(self):
        for manifest in ROOT.glob(".opencode/skills/*/cli/package.json"):
            for name in ("package.json", "bun.lock"):
                relative = (manifest.parent / name).relative_to(ROOT).as_posix()
                self.assertTrue((ROOT / relative).is_file(), relative)
                self.assertFalse(self.ignored(relative), relative)
        self.assertFalse(self.ignored(".opencode/.gitignore"))
        for private in (
            ".opencode/package.json",
            ".opencode/bun.lock",
            ".opencode/skills/example/cli/node_modules/example.js",
            "profile/example.md",
            "job_scraper/local/app.sqlite",
            "job_search_tracker.csv",
            "app/dist/server.js",
            "app/.scratch/runtime-verify/app.sqlite",
            "app/app/.scratch/runtime-verify/app.sqlite",
        ):
            self.assertTrue(self.ignored(private), private)


if __name__ == "__main__":
    unittest.main()
