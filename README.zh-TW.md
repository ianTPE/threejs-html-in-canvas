# threejs-html-in-canvas

[English](README.md) · **繁體中文**

用 [`html-in-canvas`](https://github.com/WICG/html-in-canvas)（Chrome 158、最新版 Edge 可用）改寫 AI 生成的 Three.js 場景，把 `ctx.fillText()` + `CanvasTexture` 硬畫的文字貼圖換成 HTML/CSS。

**瀏覽器支援：** 已在桌機和 Android 手機的 Chrome 158 上測試，所有場景、實驗和 WebGPU 測試頁在兩邊都能跑（Android 上的 WebGPU 還需要 Android 12 以上和支援的顯示晶片，所以 WebGL 2 能跑的手機比較多）。iPhone 和 iPad 目前不能跑：iOS 上所有瀏覽器（包括 Chrome）都用 Safari 的引擎，而它沒有 html-in-canvas。截至 2026 年 12 月，這個提案在 [WHATWG HTML 的 Stage 3](https://github.com/whatwg/html/issues/10650)。[WebKit](https://github.com/WebKit/standards-positions/issues/630) 8 月表示會標為「support」，API 的部分細節還在討論，但至今還沒加上標籤，也看不出開始實作。[Mozilla](https://github.com/mozilla/standards-positions/issues/1076) 還沒有正式立場，並提出了網頁指紋、隱私，以及鼓勵用 canvas 做複雜介面等疑慮。

**技術筆記：** [NOTES.md](NOTES.md)（英文），整理改寫時踩到的坑。

**展示頁：** <https://iantpe.github.io/threejs-html-in-canvas/>（原始檔 [`index.html`](index.html)），七個場景的 Before / After 對照與即時版連結（英文）；`scenes/` 另有 0439 改寫範例。不支援 html-in-canvas 的瀏覽器會看到截圖，After 場景也會顯示提示而不會壞掉。本機預覽：`python3 -m http.server`，再開 <http://localhost:8000/>。

**實驗：**

- [`experiments/graph-view/`](experiments/graph-view/index.html)，類似 Obsidian 的 3D 筆記關係圖，每個節點都是 HTML 卡片，可拖曳、點選、搜尋（搜尋結果會反白在卡片貼圖裡）。
- [`experiments/hn-thread/2d.html`](experiments/hn-thread/2d.html)（[線上版](https://iantpe.github.io/threejs-html-in-canvas/experiments/hn-thread/2d.html)），在 2D canvas 上讀 Hacker News 長討論串：每則留言是 HTML 卡片，回覆往右、同層往下；卡片上的 Up / Down 輪轉同層留言，Top 把點亮的那一列帶到第一排，Graph 切換成 3D 關係圖找路。右上角可切換英文／中文翻譯。預設顯示虛構的示範討論串（[`mock/make-thread.py`](experiments/hn-thread/mock/make-thread.py) 產生）。在右上角的輸入框貼上任何 HN 討論串的連結，或開啟 `2d.html?id=<item id>`，就會在瀏覽器裡從 HN 的公開 API 即時讀取那個討論串（[`hn-api.js`](experiments/hn-thread/hn-api.js)；不會儲存任何資料）。在本機也可以把 HN 頁面存成 `experiments/hn-thread/data/thread.html`（已列入 .gitignore），就會改讀它。
- [`experiments/node-editor/`](experiments/node-editor/index.html)（[線上版](https://iantpe.github.io/threejs-html-in-canvas/experiments/node-editor/index.html)），節點編輯器：每個節點都是 HTML，文字框、滑桿、下拉選單、下載連結都是瀏覽器原生元件。內容是虛構的文字生成圖片流程，同色圓點之間拖曳接線，Run 會真的依連線順序執行、檢查缺少的輸入、沿用快取，但圖片是依提示詞和 seed 畫出的假風景，不會呼叫任何模型。3D 模式把流程的每一步放在各自的一層，節點在 3D 裡照樣能操作。
- [`experiments/automation/`](experiments/automation/index.html)（[線上版](https://iantpe.github.io/threejs-html-in-canvas/experiments/automation/index.html)），自動化流程編輯器：沿用節點編輯器的畫布，改成資料一筆筆在節點間流動。Run 會把 8 筆虛構的表單資料送過 Filter、IF 等節點，每條線標出通過的筆數，IF 的 true / false 分支各有顏色。每個節點的 Output 是真正的 HTML 表格，可以選取、複製；把欄位名稱拖到其他節點的運算式欄位會插入 `{{ $json.name }}`，欄位下方即時預覽結果。3D 模式裡 IF 的 true 分支往上浮、false 往下沉，執行時資料變成小方塊沿線飛過去（被 Filter 擋掉的會掉落），每條線上立一根和筆數等高的柱子。不會送出任何訊息或信件。
- [`experiments/webgpu-kiosk/`](experiments/webgpu-kiosk/index.html)（[線上版](https://iantpe.github.io/threejs-html-in-canvas/experiments/webgpu-kiosk/index.html)），同樣的做法換成 WebGPU：用 three.js 的 `WebGPURenderer` 畫一個傾斜的平面，上面是訂位表單，用 `device.queue.drawElementImageToTexture()` 上傳，點擊判定用 `updateElementGeometry()`。除了 html-in-canvas 之外還需要 WebGPU。

## 致謝與授權

場景改編自 [ccore/ThreeJS-3D-Scenes-v2](https://huggingface.co/datasets/ccore/ThreeJS-3D-Scenes-v2)（MIT License，Copyright (c) 2026 CCORE）。原授權檔見 [LICENSE-ccore](LICENSE-ccore)，取自該資料集 commit [`370b2cf`](https://huggingface.co/datasets/ccore/ThreeJS-3D-Scenes-v2/blob/370b2cf95727666a3ac570f7fdb3f63f4552d382/LICENSE)。

本 repo 的程式碼與改寫內容同樣以 MIT License 釋出，見 [LICENSE](LICENSE)。
