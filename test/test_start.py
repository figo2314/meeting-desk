from pathlib import Path
import secrets
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'server'))
from run import ROOT, Site, Workspace, setup_admin


def open_site(directory):
    ws = Workspace(directory, ROOT / 'examples' / 'empty.json')
    return Site(ws, {'manager': ''}, b'test', 'http://127.0.0.1:8765')


class FirstRun(unittest.TestCase):
    def test_private_setup_and_restart(self):
        with TemporaryDirectory() as directory:
            site = open_site(directory)
            with patch('run.sys.stdin.isatty', return_value=False), self.assertRaises(SystemExit):
                setup_admin(site.accounts)
            with (patch('run.sys.stdin.isatty', return_value=True),
                  patch('builtins.input', return_value='Taylor'),
                  patch('run.getpass', return_value=secrets.token_urlsafe())):
                setup_admin(site.accounts)
            self.assertTrue(site.accounts.has_admin())
            self.assertEqual(site.accounts.data['users']['taylor']['team'], 'LEAD')
            self.assertEqual(site.workspace.state['board']['issues'], [])
            site.workspace.execute(dict(role='manager', username='Taylor', team='LEAD'), 'item',
                                   dict(issue='new', title='Trial', text='Ready', group='General',
                                        date='2026-12-01', version=1))
            reopened = open_site(directory)
            with patch('builtins.input', side_effect=AssertionError):
                setup_admin(reopened.accounts)
            self.assertEqual(reopened.accounts.data, site.accounts.data)
            self.assertEqual(reopened.workspace.state['board']['issues'][0]['no'], 1)
