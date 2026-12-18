# Meeting Desk

[繁體中文](README.zh-Hant.md) · [Download the offline app](https://github.com/figo2314/meeting-desk/releases/download/v2.4.0/Meeting-Desk-2.4.0.html) · [Download the full kit](https://github.com/figo2314/meeting-desk/releases/download/v2.4.0/Meeting-Desk-2.4.0.zip)

Run a meeting one item at a time. See the latest update, collect replies, agree on the next action and save minutes for the items discussed. Switch between English and Traditional Chinese in the header.

![The shared workspace showing eight open items, deadlines, progress and meeting controls, all with fictional data](docs/overview.png)

## Try it on your own

Download **Meeting-Desk-2.4.0.html** and open it in a desktop browser. No installation, sign-in or network connection is needed. The sample has 12 fictional items and three meetings.

1. Open an item to see its history, or choose **New meeting → Try example → Split by line**. Review the changes before saving.
2. Use **Local demo → Download workspace** to save a JSON backup. Edits live in this browser and can disappear when you move the HTML file, change browsers or clear site data.
3. To start fresh, extract the full kit. Choose **Open workspace file**, select [examples/empty.json](examples/empty.json) and confirm **Replace local copy** after backing up.

The offline app can exchange files. For live collaboration, run one shared workspace and give everyone its URL.

## Host a shared workspace

Download and extract **Meeting-Desk-2.4.0.zip** from [Releases](https://github.com/figo2314/meeting-desk/releases). It includes the compiled web app. Use Python 3.12 and run the commands from the extracted folder containing `requirements.txt`. If you cloned the repository instead, [build the shared app first](#build-from-source).

**Windows PowerShell**

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe server/run.py --demo
```

**macOS or Linux**

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python server/run.py --demo
```

Create the first administrator in the terminal. Choose a username such as `taylor` and a password of 8–128 characters. Password entry is hidden. Open [http://127.0.0.1:8765](http://127.0.0.1:8765) and sign in. To test collaboration on one computer, create an invitation under **Access** and open the same address in a private window.

Press Ctrl+C to stop. Run the last command without `--demo` to create a separate, empty workspace with its own administrator. Launching again reopens existing data.

### Work together

| Invitation | Access |
| --- | --- |
| Lead team | Register to manage items, confirm replies, host and save minutes. |
| Partner | Register to reply and attach images. |
| View only | Enter the code to read the workspace without registering. |

Every active code also allows **View only**. Codes are reusable until disabled. Save them when shown and share them privately. Disabling a code stops new registrations and guest access. Disable existing accounts separately under **Access → Accounts**.

Choose **Start hosting** to lead the review. Participants can select **Follow**. Saved changes sync even when people browse independently. Choose **End hosting** to review the session's replies and updates before saving English minutes under **Meetings**.

### Hosting and backups

- The Python server listens on loopback only. For other devices, put an HTTPS reverse proxy in front of `127.0.0.1:8765`. Forward the entire site at the domain root, preserve the browser's Origin header and allow long polling and image uploads. Start the app with `--origin https://desk.example.org` using your exact public origin without a trailing slash. The option does not configure DNS or TLS.
- One process serves one workspace. No SQL database is required. The private folder defaults to `~/.meeting-desk` or `~/.meeting-desk-demo`. Use `--data-dir` for a dedicated folder outside the source tree. Server calendar dates use UTC+8.
- Keep the folder private. To back up or restore, stop the server and copy the entire folder, including accounts, photos, drafts and marker files. A board export alone is incomplete. Keep the old folder until the restored copy is verified.

### Optional AI

Manual editing and splitting notes by line work without a model. A compatible browser may offer its own on-device model. For shared English suggestions from Chinese or English notes, the optional Linux adapter in [server/assistant.py](server/assistant.py) expects a compatible `server/ai/bin/llama-completion` executable with its libraries and `server/ai/qwen2.5-1.5b-instruct-q4_k_m.gguf`. These are separate downloads governed by their own licenses. Without them the server reports suggestions as unavailable. Review suggestions before applying or saving. Only paste a prompt into another service if you can share its contents.

## Build from source

Tested with Node.js 24, pnpm 11 and Python 3.12. Use the repository root.

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm run build:shared
```

Follow the Python setup above to start the server. To run the server tests, use the virtual environment's Python with `-m unittest discover -s test -p "test*.py"`. For the offline edition, `pnpm run build` writes a single self-contained `dist/index.html`. Each build replaces `dist/`, so copy the offline file out before building the shared edition.

## License

[MIT](LICENSE) © 2026 figo2314. See [third-party notices](THIRD_PARTY_NOTICES.md) for the bundled browser libraries.
