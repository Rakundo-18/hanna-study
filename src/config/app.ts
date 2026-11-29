/**
 * アプリの設定値。アルゴリズムのパラメータは src/algorithms/config.ts。
 */
export const appConfig = {
  /** 出題数の選択肢（C-601。初期候補 10 / 20 / 30 / 50 / 100。ここで変更できる） */
  questionCountOptions: [10, 20, 30, 50, 100],
  /** Phase 1 の出題数（出題設定画面は Phase 2）。PROPOSED */
  defaultQuestionCount: 10,
  /** 最後の回答からこの時間がたった中断セッションは終了扱いにする（PROPOSED: U-12） */
  sessionExpiryHours: 24,
  /** 画面の状態が変わった直後、新しく出たボタンへのタップを無視する時間（PROPOSED: interaction-design.md） */
  inputGuardMs: 250,
  /** アプリが前面に戻ったとき、前回の確認からこの時間がたっていれば新しい版を確認する（PROPOSED, Phase 4） */
  updateCheckIntervalMinutes: 30,
} as const;
