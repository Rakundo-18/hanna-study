# ADR-0007: Service Worker の生成と更新の方式（ユーザーが押したときだけ更新する）

- ステータス: Proposed
- 日付: 2026-11-28
- 関連: C-901, C-902, C-904, deployment.md「更新（キャッシュ）の方針」, interaction-design.md「中断と再開」, ADR-0002

## 背景
PWA にはオフラインで起動するための Service Worker が要る（C-901）。新しい版を配信したとき、
学習の途中でページが勝手に再読み込みされると、画面の状態（答えを見たところ、など）が失われる。
また、実行時の依存は最小限にする方針（ADR-0002）。

## 選択肢
- A: vite-plugin-pwa の自動更新（registerType: 'autoUpdate'）— 簡単だが、学習中にも再読み込みが起きうる
- B: vite-plugin-pwa（generateSW, 'prompt'）＋ 付属の登録処理（`virtual:pwa-register`, workbox-window）— 標準的だが、実行時に workbox-window を読み込む
- C: vite-plugin-pwa（generateSW, 'prompt'）で Service Worker だけ作り、登録と更新の検出は自前の小さなモジュールで行う
- D: Service Worker を手書きする — プリキャッシュの一覧とファイル名のハッシュの管理を自分で持つことになる

## 決定
C を採用する。
- Service Worker は vite-plugin-pwa（開発用の依存）が作る。アプリ本体（問題データを含む JS）とアイコンをプリキャッシュする。起動画面の画像はキャッシュしない
- 登録は `src/app/pwa.ts`、更新の検出と適用は `src/services/app-update.ts`（React に依存しない。ブラウザの API は引数で受け取り、単体テストで偽物を渡す）
- 新しい版は Service Worker の「待機中」で止める。ホーム画面（と起動エラーの画面）にだけ「新しいバージョンがあります」を出し、ユーザーが「更新する」を押したら `SKIP_WAITING` を送り、切り替わったら再読み込みする
- 再読み込みするのは、その画面で更新を始めたときだけ。別のタブが更新しても再読み込みしない
- 登録は起動処理（問題データの検証・DB）より前に行う。起動に失敗する版を配信してしまっても、修正版を受け取れる
- 確認のタイミング: 起動時、アプリが前面に戻ったとき（前回から30分以上: `appConfig.updateCheckIntervalMinutes`）、設定画面の「新しいバージョンを確認」

## 理由
- 学習中の再読み込みが構造的に起きない（C-904・interaction-design.md）
- 実行時の依存が増えない。更新の判断が単体テストで確かめられる（PWA-01〜03）
- プリキャッシュの一覧は vite-plugin-pwa に任せるので、ファイル名のハッシュの管理を間違えない

## 影響
- 中断中のセッションは保存済みなので、更新後も「続きから」で再開できる
- vite-plugin-pwa が依存する workbox-build（ビルド時のみ）に npm audit の moderate の指摘がある（K-10）。配信物には含まれない
- 実機での確認（DEV-04）は配信先（U-15）が決まってから
