# threejs-html-in-canvas

用 [`html-in-canvas`](https://github.com/WICG/html-in-canvas)（Chrome 158、最新版 Edge 可用）改寫 AI 生成的 Three.js 場景，把 `ctx.fillText()` + `CanvasTexture` 硬畫的文字貼圖換成 HTML/CSS。

**技術筆記：** [NOTES.md](NOTES.md)（英文），整理改寫時踩到的坑。

**展示頁：** <https://iantpe.github.io/threejs-html-in-canvas/>（原始檔 [`index.html`](index.html)），七個場景的 Before / After 對照與即時版連結（英文）；`scenes/` 另有 0439 改寫範例。不支援 html-in-canvas 的瀏覽器會看到截圖，After 場景也會顯示提示而不會壞掉。本機預覽：`python3 -m http.server`，再開 <http://localhost:8000/>。

**實驗：** [`experiments/graph-view/`](experiments/graph-view/index.html)，類似 Obsidian 的 3D 筆記關係圖，每個節點都是 HTML 卡片，可拖曳、點選、搜尋（搜尋結果會反白在卡片貼圖裡）。

## 致謝與授權

場景改編自 [ccore/ThreeJS-3D-Scenes-v2](https://huggingface.co/datasets/ccore/ThreeJS-3D-Scenes-v2)（MIT License，Copyright (c) 2026 CCORE）。原授權檔見 [LICENSE-ccore](LICENSE-ccore)，取自該資料集 commit [`370b2cf`](https://huggingface.co/datasets/ccore/ThreeJS-3D-Scenes-v2/blob/370b2cf95727666a3ac570f7fdb3f63f4552d382/LICENSE)。

- [x] 放入原資料集的 MIT 授權檔與版權聲明（`LICENSE-ccore`）
本 repo 的程式碼與改寫內容同樣以 MIT License 釋出，見 [LICENSE](LICENSE)。
