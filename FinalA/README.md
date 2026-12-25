# FinalA：生產者與消費者模擬

這是一個使用 C++17 與終端 curses 函式庫製作的文字介面模擬。Windows 使用 PDCurses；Linux 與 macOS 使用 ncurses。

專案也附有可在瀏覽器直接執行的互動網頁。開啟 [`index.html`](index.html) 即可使用；網頁沒有建置步驟或外部執行依賴。

上傳至 GitHub Pages 後，可使用 `https://<帳號>.github.io/<儲存庫>/FinalA/` 開啟網頁。也可以在 GitHub 的儲存庫 **Settings → Pages** 將來源設為 `main` 分支與 `/(root)`，發布後即可由網站網址進入。

## 功能

- 棋盤固定為 24×80，每個位置最多一隻生物；`.` 代表空格、`P` 代表生產者、`C` 代表消費者。
- 啟動時輸入兩種生物數量，輸入必須是非負整數，且總數不得超過 1,920。生物會隨機放在不同位置。
- 每 0.5 秒執行一個時間單位；完成該回合所有生物的行動後才更新棋盤、數量與時間顯示。
- 按 `P` 或空白鍵暫停／繼續；按 `Q` 或 `Esc` 離開。
- 終端至少需要 26 列、80 欄，才能完整顯示棋盤及操作提示。

## 回合規則與計時

1. 每回合開始時固定記下當時所有生物的行動清單，先依清單處理生產者，再處理消費者。每個清單中的生物最多行動一次。回合中新增的生物不在清單內，因此下一回合才會行動；已被吃掉或死亡的生物會跳過行動。
2. 八個方向是水平、垂直及對角線相鄰位置。超出棋盤的位置不列入可移動或繁殖的候選位置。棋盤邊緣的生物只會考慮仍在棋盤內的相鄰格。
3. 生產者每回合計時一次。週期的前三回合，若有空的相鄰格，便隨機移動到其中一格；沒有空格時留在原地。週期第 4 回合改為繁殖嘗試，不移動：若有空的相鄰格，隨機新增一隻生產者；若沒有空格，當回合既不移動也不繁殖。之後重新開始 4 回合週期。即使受阻，週期計時仍繼續。
4. 消費者每回合從當下可用的相鄰空格與生產者格中隨機選擇一格。選到空格就移動，但不算進食；選到生產者就吃掉牠並移入牠原來的位置。捕食後飢餓計時歸零，然後在消費者的新位置周圍隨機找一格空位繁殖；沒有空位就繁殖失敗。繁殖不會佔用消費者所在格。
5. 消費者若本回合沒有吃到生產者，飢餓計時加一。連續第 4 個未進食的回合結束時死亡，並釋出所在格；若在第 4 回合行動時捕食成功，飢餓計時會歸零，不會死亡。
6. 行動與棋盤更新立即生效，因此後續生物會看到先前生物已移動、捕食或繁殖後的狀態；畫面只在整個回合處理完後重畫。死亡個體不計入顯示數量。

## 需要的函式庫

- C++17 編譯器與 CMake 3.16 以上。
- Windows：PDCurses 開發檔（`curses.h` 與 PDCurses 函式庫）。
- Linux：ncurses 開發檔，例如 Debian／Ubuntu 的 `libncurses-dev`。
- macOS：ncurses（通常系統已提供）；可用 Homebrew 安裝 CMake，必要時也可安裝 ncurses。

## 編譯與執行

### Linux

以 Debian／Ubuntu 為例：

```sh
sudo apt install build-essential cmake libncurses-dev
cmake -S . -B build
cmake --build build --config Release
./build/producer_consumer
```

### macOS

```sh
brew install cmake ncurses
cmake -S . -B build
cmake --build build --config Release
./build/producer_consumer
```

若 CMake 找不到 Homebrew 安裝的 ncurses，請將其安裝前綴指定為 `CMAKE_PREFIX_PATH`，再執行 CMake 設定。例如 Apple Silicon 常見前綴為 `/opt/homebrew/opt/ncurses`：

```sh
cmake -S . -B build -DCMAKE_PREFIX_PATH=/opt/homebrew/opt/ncurses
```

### Windows

先安裝 Visual Studio C++ 工具、CMake 與 PDCurses，並確認知道 `curses.h` 所在資料夾及 PDCurses `.lib` 檔案的完整路徑。接著在 PowerShell 執行（替換兩個範例路徑）：

```powershell
cmake -S . -B build -A x64 `
  -DPDCURSES_INCLUDE_DIR="C:/deps/PDCurses/include" `
  -DPDCURSES_LIBRARY="C:/deps/PDCurses/wincon/pdcurses.lib"
cmake --build build --config Release
```

執行檔位於 `build\Release\producer_consumer.exe`：

```powershell
.\build\Release\producer_consumer.exe
```

如果使用 MinGW 或 Ninja，執行檔通常直接位於 `build\producer_consumer.exe`。PDCurses 的函式庫路徑需符合目前使用的編譯器與架構。
