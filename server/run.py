"""Start one shared Meeting Desk workspace on loopback."""
import argparse
from copy import deepcopy
from getpass import getpass
import os
from pathlib import Path
import sys
from urllib.parse import urlsplit

from waitress import serve

from app import Site, Workspace
from photos import MAX_POST
from records import Problem

ROOT = Path(__file__).resolve().parents[1]


def https_origin(value):
    try:
        parts = urlsplit(value)
        port = parts.port
        if (parts.scheme == 'https' and parts.hostname and parts.username is None
                and value == 'https://' + parts.netloc and not parts.netloc.endswith(':')
                and port != 0 and not any(c.isspace() or c == '\\' for c in value)):
            return value
    except ValueError:
        pass
    raise argparse.ArgumentTypeError('Expected an HTTPS origin such as https://desk.example.org')


def setup_admin(accounts):
    if accounts.has_admin():
        return
    if not sys.stdin.isatty():
        raise SystemExit('Start once in an interactive terminal to create an administrator.')
    print('Create the first administrator. Use 2-30 characters for your name, e.g. taylor.')
    username = input('Username: ')
    password = getpass('Password (8-128 characters): ')
    if password != getpass('Repeat password: '):
        raise SystemExit('Passwords differ. Run setup again.')
    data = deepcopy(accounts.data)
    try:
        accounts.new_user(data, dict(username=username, password=password), 'LEAD', admin=True)
    except Problem as exc:
        messages = dict(username='Use letters, digits, underscores or . @ - after the first character.',
                        taken='Choose a different name. This name is reserved or already in use.',
                        password='Choose a nonblank password of 8-128 characters.')
        raise SystemExit(messages.get(exc.code, 'Invalid account. Run setup again.')) from None
    accounts.save(data)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=8765, help='local port (default 8765)')
    parser.add_argument('--origin', type=https_origin, help='public HTTPS origin of your reverse proxy')
    parser.add_argument('--data-dir', type=Path, help='private workspace folder outside the source tree')
    parser.add_argument('--demo', action='store_true', help='seed a new workspace with fictional items')
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error('Port must be between 1 and 65535.')
    origin = args.origin or f'http://127.0.0.1:{args.port}'
    folder = '.meeting-desk-demo' if args.demo else '.meeting-desk'
    directory = (args.data_dir or Path.home() / folder).expanduser().resolve()
    if directory.is_relative_to(ROOT):
        parser.error('Keep private meeting data outside the source tree.')
    bundle = ROOT / 'dist' / 'index.html.gz'
    seed = ROOT / ('dist/sample.json' if args.demo else 'examples/empty.json')
    if not bundle.is_file() or not seed.is_file():
        parser.error('Run pnpm run build:shared first.')
    os.umask(0o077)
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    site = Site(Workspace(directory, seed), {'manager': ''}, bundle.read_bytes(), origin)
    setup_admin(site.accounts)
    print(f'Open {origin}   |   Data: {directory}', flush=True)
    serve(site, host='127.0.0.1', port=args.port, threads=10, connection_limit=64,
          channel_timeout=30, max_request_header_size=16384,
          max_request_body_size=MAX_POST + 1024, expose_tracebacks=False, ident='MeetingDesk')


if __name__ == '__main__':
    main()
