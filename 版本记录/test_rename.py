"""用临时 Git 仓库验证版本页的差异，不改动实际项目。"""
import importlib.util
import subprocess
import tempfile
import unittest
from pathlib import Path


spec = importlib.util.spec_from_file_location('compare', Path(__file__).with_name('生成对比.py'))
compare = importlib.util.module_from_spec(spec)
spec.loader.exec_module(compare)


class RenameTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name)
        self.addCleanup(setattr, compare, 'root', compare.root)
        compare.root = self.base
        self.git('init', '-q')
        self.git('config', 'diff.renames', 'false')

    def git(self, *args):
        subprocess.run(['/usr/bin/git', '-c', 'user.name=Test', '-c',
                        'user.email=test@example.invalid', '-c', 'commit.gpgsign=false',
                        '-c', 'core.hooksPath=/dev/null', *args], cwd=self.base,
                       check=True, capture_output=True)

    def save(self):
        self.git('add', '-A')
        self.git('commit', '-qm', 'fixture')

    def test_mixed_commit(self):
        (self.base/'旧目录').mkdir()
        before = self.base/'旧目录/旧 [版本].txt'
        after = self.base/'新目录/新 [版本].txt'
        lines = [f'line {i}\n' for i in range(150)]
        before.write_text(''.join(lines))
        only = self.base/'旧目录/原名.txt'
        only.write_text('unchanged\n')
        (self.base/'待删除').write_text('removed\n')
        (self.base/'原路径').write_text('before\n')
        self.save()

        after.parent.mkdir()
        before.rename(after)
        only.rename(after.parent/'新名.txt')
        lines[5] = 'changed\n'
        after.write_text(''.join(lines))
        (self.base/'待删除').unlink()
        (self.base/'原路径').write_text('after\n')
        (self.base/'新增').write_text('created\n')
        self.save()

        rows = compare.gitdiff('HEAD^', 'HEAD')
        self.assertEqual(len(rows), 5)
        self.assertCountEqual([r['kind'] for r in rows], ['R','R','A','D','M'])
        files = {r['path']:r for r in rows}
        renamed = files['新目录/新名.txt']
        self.assertTrue(renamed['onlyRename'])
        self.assertEqual(renamed['lines'], '')
        self.assertEqual(renamed['oldPath'], '旧目录/原名.txt')
        changed = files['新目录/新 [版本].txt']
        self.assertFalse(changed['onlyRename'])
        self.assertEqual(changed['oldPath'], '旧目录/旧 [版本].txt')
        self.assertEqual((changed['add'],changed['sub']), ('1','1'))
        self.assertIn('-line 5\n+changed', changed['lines'])
        self.assertNotIn('line 149', changed['lines'])
        self.assertEqual(compare.gitdiff('HEAD', None), [])

    def test_staged_move_and_unstaged_edit(self):
        old = '有空格\t和制表符'
        new = '带换行\n文件'
        (self.base/old).write_text('old content\n'*30)
        self.save()
        self.git('mv', '--', old, new)
        row, = compare.gitdiff('HEAD', None)
        self.assertEqual((row['kind'], row['oldPath'], row['path']), ('R', old, new))
        self.assertTrue(row['onlyRename'])
        (self.base/new).write_text('old content\n'*30 + 'extra line\n')
        row, = compare.gitdiff('HEAD', None)
        self.assertFalse(row['onlyRename'])
        self.assertEqual((row['add'], row['sub']), ('1','0'))
        self.assertIn('+extra line', row['lines'])

    def test_private_paths_are_hidden_in_both_directions(self):
        old = self.base/'local.env'
        public = self.base/'sample.txt'
        old.write_text('sensitive value\n'*30)
        self.save()
        old.rename(public)
        public.write_text('sensitive value\n'*30 + 'extra\n')
        self.save()
        for a,b in [('HEAD^','HEAD'),('HEAD','HEAD^')]:
            row, = compare.gitdiff(a,b)
            self.assertEqual(row['kind'],'R')
            self.assertEqual(row['lines'], '文件内容未展开')

    def test_mode_change_and_binary_move(self):
        self.git('config','core.filemode','true')
        old = self.base/'old.sh'
        new = self.base/'new.sh'
        old.write_text('echo demo\n')
        (self.base/'a.bin').write_bytes(b'\x00\x02\x03')
        self.save()
        old.rename(new)
        new.chmod(0o755)
        (self.base/'a.bin').rename(self.base/'b.bin')
        self.save()
        files = {r['path']:r for r in compare.gitdiff('HEAD^', 'HEAD')}
        self.assertTrue(files['b.bin']['onlyRename'])
        self.assertFalse(files['new.sh']['onlyRename'])
        self.assertIn('100644 → 100755',files['new.sh']['lines'])


if __name__ == '__main__':
    unittest.main()
