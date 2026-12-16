import tempfile, unittest
from pathlib import Path
from scripts.account import *

class AccountTest(unittest.TestCase):
    def test_host_locked(self):
        with self.assertRaises(SetupError):
            parse_config("YUNFAN_OA_URL=http://other.invalid", "sample-local")
    def test_mismatch(self):
        with self.assertRaises(SetupError):
            parse_config("YUNFAN_OA_KEY=other-key", "sample-local")
    def test_plain_or_json(self):
        for data in ('export YUNFAN_KB_KEY="example-kb"\nUNKNOWN=X\n','{"env":{"YUNFAN_KB_KEY":"example-kb"}}'):
            cfg = parse_config(data, 'sample-local')
            self.assertEqual(set(cfg), {OA, KB, *URLS})
            self.assertEqual(cfg[KB], 'example-kb')
    def test_no_execution(self):
        for fragment in ('$(echo hello)','test; echo xyz','a b c d'):
            with self.assertRaises(SetupError):
                parse_config(MODEL+"="+fragment, "sample-local")
    def test_private(self):
        with tempfile.TemporaryDirectory() as tmp:
            f=Path(tmp)/"yunfan.env"
            cfg = parse_config('','sample-local')
            save(cfg, f)
            self.assertEqual(f.stat().st_mode & 0o777,0o600)
            self.assertEqual(load(f), cfg)
            f.chmod(0o644)
            with self.assertRaises(SetupError): load(f)
