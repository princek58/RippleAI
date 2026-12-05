import unittest
from pkg.core import run

class TestCore(unittest.TestCase):
    def test_run(self):
        self.assertIsNone(run())
