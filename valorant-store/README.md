# 特戰英豪 每日商店 / 夜市 查詢

查詢自己帳號的：

- **每日商店**：4 把造型、價格、等級（精選／奢華／尊爵／限定／究極）、刷新倒數
- **夜市**：6 張牌，可點擊翻牌或「全部翻開」，顯示折扣％、折後價、結束倒數；沒開夜市時會顯示「夜市目前沒有開放」
- **精選組合包**、**錢包**（特戰點數／輻能點數／王國點數）
- 有預覽影片的造型會附「▶ 預覽影片」連結
- 支援繁中、簡中、英、日、韓

## 執行

需要 Node.js 18 以上，不用安裝任何套件：

```bash
cd valorant-store
node server.js
```

打開 http://localhost:3000 。沒有帳號也可以按「看示範畫面」看版面。

環境變數：`PORT`（預設 3000）、`HOST`（預設 127.0.0.1；要放到雲端主機時設成 `0.0.0.0`）。

## 使用方式

1. 按「開啟 Riot 登入頁」，用 Riot 帳號登入。
2. 登入後會跳到 `playvalorant.com/opt_in#access_token=...`，把整串網址複製起來。
3. 貼到輸入框，按「查詢商店」。

token 約 1 小時後失效，之後要重新登入一次。進階選項可以貼 `ssid` cookie 來免重新登入（這個值等同帳號登入憑證，不要給別人）。

## 為什麼需要後端

Riot 的商店 API（`pd.<shard>.a.pvp.net`）不允許瀏覽器直接跨網域呼叫，所以 `server.js` 負責轉送：

1. `entitlements.auth.riotgames.com` 取得 entitlements token
2. `auth.riotgames.com/userinfo` 取得玩家 ID 與名稱
3. `riot-geo.pas.si.riotgames.com` 判斷伺服器（有 id_token 時）
4. `POST pd.<shard>.a.pvp.net/store/v3/storefront/<puuid>` 取得商店（`BonusStore` 就是夜市）
5. `pd.<shard>.a.pvp.net/store/v1/wallet/<puuid>` 取得錢包

造型名稱、圖片、等級來自公開的 [valorant-api.com](https://valorant-api.com)，伺服器會快取 6 小時。

伺服器不會儲存或記錄 token；瀏覽器端只存在 sessionStorage（關掉分頁就清掉）。

## 注意

- 這是非官方工具，用的是遊戲用戶端的內部 API，不是 Riot 公開的開發者 API，Riot 隨時可能更改；技術上也不在 Riot 官方允許的使用範圍內，請自行評估。
- 只查詢、不會購買或修改帳號任何東西。
- 不要把 token 或 ssid 貼到你不信任的網站。若要讓別人使用，請自己架站，不要幫別人代查。
