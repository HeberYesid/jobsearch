"""Source-distribution privacy and reproducibility contract (no personal fixtures)."""

import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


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
