"""The server kit with the real PSA: install, update, a broken update, backup, restore and undo.

The kit is in the RMM's repository; KIT_DIR is its server-kit folder. Needs root, Docker, age and
free ports 80 and 443, and the images psa-api:test and psa-web:test.
Run: sudo KIT_DIR=../custom-rmm/server-kit python3 -I deploy/tests/test_psa_server.py
"""

import json
import os
import re
import sys
import unittest
from pathlib import Path
from unittest import mock

DEPLOY = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(os.environ["KIT_DIR"]).resolve() / "tests"))
from harness import ServerTest, mspctl, sh  # noqa: E402

HOST = "psa.kit-test.example.com"
ADMIN = "admin@kit-test.example.com"
ANSWERS = {
    "psa_host": HOST,
    "BOOTSTRAP_ADMIN_EMAIL": ADMIN,
    "ENTRA_TENANT_ID": "00000000-0000-0000-0000-000000000001",
    "ENTRA_CLIENT_ID": "00000000-0000-0000-0000-000000000002",
    "ENTRA_CLIENT_SECRET": "a$b~c.d-e_f",
}


class PsaServer(ServerTest):
    app, host, deploy = "psa", HOST, DEPLOY
    images = {"psa-api": "psa-api:test", "psa-web": "psa-web:test"}
    database = ("db", "psa_owner", "psa")

    def service_env(self, service):
        ids = sh("docker", "ps", "-q", "--filter", "label=com.docker.compose.project=psa",
                 "--filter", f"label=com.docker.compose.service={service}").split()  # fmt: skip
        self.assertEqual(len(ids), 1, f"{service} is not running")
        return sh("docker", "exec", ids[0], "env")

    def test_settings_match_compose(self):
        app = json.loads((DEPLOY / "app.json").read_text())
        compose = (DEPLOY / app["compose"]).read_text()
        used = set(re.findall(r"\$\{(\w+)", compose)) - {"MSP_RELEASE"}
        self.assertEqual(used, {s["name"] for s in app["settings"]})
        self.assertNotRegex(compose, r"image: (?!\S+@sha256:|psa-)\S")

    def test_life_of_a_server(self):
        kit = self.kit
        # The scanner downloads signatures for minutes; the kit does not wait for it either.
        original = kit.compose

        def without_scanner(app, seq, *args, **kwargs):
            if args[-1] == "clamav":
                return mock.Mock(returncode=0)
            return original(app, seq, *args, **kwargs)

        kit.compose = without_scanner

        self.release(1)
        mspctl.setup_app(kit, "psa", mspctl.Prompts(ANSWERS))
        stamp = kit.state("psa")["last_backup"]
        # Caddy makes its first certificate just after it starts.
        first = self.curl("/", "--retry", "10", "--retry-delay", "1", "--retry-all-errors")
        self.assertIn("<!doctype html>", first.lower())
        self.assertEqual(self.sql("select email, role from users"), f"{ADMIN}|admin")
        self.assertIn(f"ENTRA_CLIENT_SECRET={ANSWERS['ENTRA_CLIENT_SECRET']}", self.service_env("worker"))
        self.assertEqual(
            self.sql("select rolsuper or rolbypassrls from pg_roles where rolname = 'psa_app'"), "f"
        )

        # The API sees the visitor, not an address that the visitor made up.
        self.assertIn("\n404", self.curl("/api/v1/nothing", "-H", "X-Forwarded-For: 198.51.100.7"))
        logs = sh("docker", "compose", "-p", "psa", "logs", "--no-color", "api")
        self.assertIn("/api/v1/nothing", logs)
        self.assertNotIn("198.51.100.7", logs)
        self.assertEqual(self.curl("/", "-D", "-").lower().count("strict-transport-security"), 1)

        # An administrator who was switched off stays off after an update.
        self.sql("update users set is_active = false")
        self.release(2)
        kit.update(["psa"])
        self.assertEqual(self.sql("select is_active from users"), "f")

        def broken(bundle):
            path = bundle / "app.json"
            app = json.loads(path.read_text())
            app["database"]["after_start"] = ["UPDATE users SET email = 'damaged'"]
            path.write_text(json.dumps(app))
            compose = bundle / "compose.prod.yaml"
            text = compose.read_text().replace("psa_app:${APP_DB_PASSWORD:?}", "psa_app:wrong")
            compose.write_text(text.replace("retries: 20", "retries: 5"))  # fail sooner

        self.release(3, broken)
        with self.assertRaises(mspctl.Problem):
            kit.update(["psa"])
        self.assertEqual((kit.state("psa")["current"], kit.state("psa")["failed"]), (2, [3]))
        self.assertEqual(self.sql("select email from users"), ADMIN)
        self.assertIn("\n200", self.curl("/"))

        with mock.patch("builtins.input", return_value="psa"):
            kit.restore("psa", stamp, self.key)
            self.assertEqual(self.sql("select is_active from users"), "t")
            # The restored tables still belong to the owner, and the app still has its limited rights.
            self.assertEqual(self.sql("select has_table_privilege('psa_app', 'audit_log', 'DELETE')"), "f")
            self.assertEqual(self.sql("select has_table_privilege('psa_app', 'audit_log', 'INSERT')"), "t")
            self.release(4)
            kit.update(["psa"])
            kit.undo_last("psa")
        self.assertEqual(kit.state("psa")["current"], 2)
        self.assertIn("\n200", self.curl("/"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
