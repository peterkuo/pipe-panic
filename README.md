# Pipe Panic（管線危機）

極簡懷舊接水管益智反應遊戲（極簡懷舊小遊戲系列 `#13`）。

## 特色
- 7×7 盤面、8.5 秒倒數開流、5 格預覽佇列與漸進式液體流動動畫
- 十字雙通管（`X`）支援橫豎雙向穿越並觸發 250 分迴路加分
- `Fast ×4` 加速沖流模式（`F` 鍵）享雙倍計分；多關卡漸進加速
- GEO（極簡幾何）與 LCD（單色掌機）雙主題、無盡與每日同種子挑戰
- 支援 18 種語言、PWA 安裝、與單檔離線 `offline.html` 下載

## 本機開發與驗證
```bash
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/state-test.mjs
node tools/verify.mjs
```

## 授權
MIT License © 2026 TaiOne
