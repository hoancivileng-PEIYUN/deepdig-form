# 深開挖巡檢電子表單

離線可用的手機表單（PWA，v1.2），套印高雄市土木技師公會／工務局官方空白表，匯出後可用 iOS 分享到 pCloud。

資料只存在你的手機，網站上只有空白表與程式，沒有巡檢內容。

## 使用

1. 用 iPhone 的 Safari 打開本頁。
2. 分享鈕 →「加入主畫面」。
3. 先到右上角「設定」手寫或上傳一次電子簽名。
4. 新增巡檢 → 填表、拍照 → 產生 PDF →「分享到 pCloud」。

建議把檔案放到 pCloud：`/02｜Work/公會事務/07_巡檢/{民國日期}_{階段}_{工地簡稱}/`

## GitHub Pages

若本檔在 `hoancivileng-PEIYUN/deepdig-form` 的 main 分支根目錄：

1. 打開 https://github.com/hoancivileng-PEIYUN/deepdig-form/settings/pages
2. Build and deployment → Source 選 **Deploy from a branch**
3. Branch 選 **main**、資料夾選 **/ (root)** → Save
4. 等一兩分鐘，網址會是：  
   https://hoancivileng-PEIYUN.github.io/deepdig-form/

第一次請用這個網址打開（含 `/deepdig-form/`），離線快取才會正確。

## 字型

產出的 PDF 會嵌入「全字庫正楷體」（TW-Kai）子集，各裝置看起來都是楷書，文字可選取、複製。字型由數位發展部提供，授權見 `fonts/FONT-LICENSE.txt`（政府資料開放授權條款或 SIL OFL 1.1，可擇一）。

簽名請用「全螢幕手寫簽名」，手機橫過來比較好簽。
