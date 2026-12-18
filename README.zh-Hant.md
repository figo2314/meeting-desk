# Meeting Desk 會議工作區

[English](README.md) · [下載單機版 HTML](https://github.com/figo2314/meeting-desk/releases/download/v2.4.0/Meeting-Desk-2.4.0.html) · [下載完整套件 ZIP](https://github.com/figo2314/meeting-desk/releases/download/v2.4.0/Meeting-Desk-2.4.0.zip)

開會時逐項查看最新進度，收集回覆，確認下一步。結束主持後，先核對本次有更新或回覆的項目，再把英文會議紀錄存進「會議」。右上角可切換繁體中文和英文。

![共用版示範畫面，列出八個待跟進項目、更新日期與主持功能](docs/overview.png)

## 一個人先試用

下載 **Meeting-Desk-2.4.0.html**，直接用電腦瀏覽器開啟。免安裝、免登入，可離線使用。內含 12 個虛構項目和 3 次示範會議。

1. 點選項目查看歷史，或選「新增會議 → 載入範例 → 逐行整理」，核對後再儲存。
2. 修改只保留在目前瀏覽器。移動 HTML、更換瀏覽器或清除資料前，請從「本機試用 → 下載工作區備份」保存 JSON 檔。
3. 想從空白開始，先備份並解壓完整套件，再選「開啟工作區檔案」，載入 [examples/empty.json](examples/empty.json)，確認「取代本機版本」。

單機版可用檔案交換紀錄。多人即時協作時，由一人架設共用版，其他人用瀏覽器連上同一個網址。

## 架設共用版

到 [Releases](https://github.com/figo2314/meeting-desk/releases) 下載 **Meeting-Desk-2.4.0.zip** 並解壓。套件已編譯好前端。安裝 Python 3.12 後，在含有 `requirements.txt` 的資料夾開啟終端機。若下載的是原始碼，請先完成下方的前端建置。

**Windows PowerShell**

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe server/run.py --demo
```

**macOS 或 Linux**

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python server/run.py --demo
```

第一次執行時，在終端機建立管理員。使用者名稱可用 `taylor`，密碼為 8 至 128 個字元，輸入時不會顯示。開啟 [http://127.0.0.1:8765](http://127.0.0.1:8765) 登入。想在同一台電腦模擬兩人協作，可從「權限管理」建立邀請碼，再用無痕視窗開啟同一網址。

按 Ctrl+C 停止服務。重新執行最後一行並移除 `--demo`，就能建立獨立的空白工作區和管理員。下次執行相同命令會繼續使用原有紀錄。

### 邀請與主持

| 邀請類型 | 權限 |
| --- | --- |
| 主辦方 | 註冊後可管理項目、確認回覆、主持及儲存會議紀錄。 |
| 協作方 | 註冊後可回覆及附加圖片。 |
| 純唯讀 | 輸入邀請碼即可閱讀，無須註冊。 |

所有有效邀請碼都能唯讀查看，停用前不限使用次數。完整邀請碼只顯示一次，請妥善保存並私下分享。停用後會中止唯讀存取及新註冊。現有帳號可在「權限管理 → 帳號」另行停用。

主辦方按「開始主持」後，其他人按「跟隨」便會一起切換項目。自行瀏覽的人也能看到已儲存的更新。按「結束主持」後可核對本次回覆與進度，再確認儲存英文會議紀錄。

### 連線與備份

- 服務預設只供本機使用。其他裝置要連線時，請用 HTTPS 反向代理把網站根目錄轉到 `127.0.0.1:8765`，保留瀏覽器的 Origin 標頭，並允許長輪詢和圖片上傳。啟動時加上 `--origin https://desk.example.org`，換成實際對外網址，結尾不要加斜線。網域和 TLS 憑證需另外設定。
- 每個工作區只執行一個伺服器程序，無需 SQL。資料預設保存在使用者家目錄的 `.meeting-desk` 或 `.meeting-desk-demo`。可用 `--data-dir` 指定原始碼目錄以外的私人資料夾。伺服器日期按 UTC+8 計算。
- 備份或還原前請先停止服務，整個複製私人資料夾，保留帳號、圖片、草稿和初始化標記。只匯出清單無法還原全部內容。確認還原成功後再處理舊資料夾。

### 選用 AI

沒有模型也能手動編輯和逐行整理。支援裝置端模型的瀏覽器可提供本機 AI。共用版若要把中文或英文筆記潤飾成英文，需要自行準備相容的 Linux 執行檔 `server/ai/bin/llama-completion`、相依函式庫和 `server/ai/qwen2.5-1.5b-instruct-q4_k_m.gguf`。這些檔案各有授權，未隨套件提供。設定細節見 [server/assistant.py](server/assistant.py)。未設定時會顯示無法取得建議，可繼續編輯原文。套用或儲存前請核對內容，使用其他 AI 服務前請確認有權分享相關資料。

## 從原始碼建置

已測試 Node.js 24、pnpm 11 和 Python 3.12。在專案根目錄執行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm run build:shared
```

完成後按上方 Python 步驟啟動。後端測試使用虛擬環境的 Python 執行 `-m unittest discover -s test -p "test*.py"`。單機版使用 `pnpm run build` 產生 `dist/index.html`。每次建置會重建 `dist/`，要同時保留兩版，請先把單機版 HTML 複製到其他位置。

## 授權

[MIT](LICENSE) © 2026 figo2314。瀏覽器套件的授權見 [第三方聲明](THIRD_PARTY_NOTICES.md)。
