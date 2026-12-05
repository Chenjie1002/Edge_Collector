from __future__ import annotations

import os
import unittest
from unittest.mock import patch

from app.main import legacy_db100_sync_enabled


class LegacyDb100SyncFlagTests(unittest.TestCase):
    def test_flag_defaults_to_false(self) -> None:
        env = os.environ.copy()
        env.pop("LEGACY_DB100_SYNC", None)
        with patch.dict(os.environ, env, clear=True):
            self.assertFalse(legacy_db100_sync_enabled())

    def test_flag_true_only_for_true_token(self) -> None:
        cases = {
            "true": True,
            "TRUE": True,
            "True": True,
            "false": False,
            "0": False,
            "1": False,
            "yes": False,
        }
        for raw, expected in cases.items():
            with self.subTest(raw=raw):
                with patch.dict(os.environ, {"LEGACY_DB100_SYNC": raw}, clear=False):
                    self.assertEqual(legacy_db100_sync_enabled(), expected)


if __name__ == "__main__":
    unittest.main()
