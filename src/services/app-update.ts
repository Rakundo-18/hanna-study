/**
 * アプリの更新（Service Worker）の検出と適用（deployment.md「更新（キャッシュ）の方針」）。
 *
 * - 新しい版は Service Worker の「待機中」で止めておき、**ユーザーが「更新する」を押したときだけ**適用する。
 *   学習中に勝手に再読み込みしない（interaction-design.md「中断と再開」）。
 * - 再読み込みするのは、この画面で適用を始めたときだけ。別のタブが適用した場合は再読み込みしない。
 * - React に依存しない。ブラウザの API は引数で受け取り、テストでは偽物を渡す。
 */

/** 'disabled' = 開発中など登録しない / 'unsupported' = Service Worker が使えない（HTTP など） */
export type UpdateStatus = 'disabled' | 'unsupported' | 'checking' | 'current' | 'ready' | 'applying' | 'failed';

export interface WorkerLike {
  readonly state: string;
  postMessage(message: unknown): void;
  addEventListener(type: 'statechange', listener: () => void): void;
}

export interface RegistrationLike {
  readonly waiting: WorkerLike | null;
  readonly installing: WorkerLike | null;
  addEventListener(type: 'updatefound', listener: () => void): void;
  update(): Promise<unknown>;
}

export interface ContainerLike {
  readonly controller: unknown;
  register(url: string, options: { scope: string }): Promise<RegistrationLike>;
  addEventListener(type: 'controllerchange', listener: () => void): void;
}

export interface AppUpdateEnv {
  /** `navigator.serviceWorker`。使えない環境では undefined */
  readonly container: ContainerLike | undefined;
  readonly swUrl: string;
  readonly scope: string;
  readonly reload: () => void;
  /** アプリが前面に戻ったときに呼ぶ（ホーム画面アプリは閉じずに再開されることが多いため） */
  readonly onResume: (callback: () => void) => void;
  readonly now: () => number;
  /** 前面に戻ったときの確認の最短間隔 */
  readonly resumeCheckIntervalMs: number;
}

export interface AppUpdater {
  getStatus(): UpdateStatus;
  subscribe(listener: () => void): () => void;
  /** 新しい版があるか確認する（オフラインなどの失敗は無視する） */
  check(): Promise<void>;
  /** 待機中の新しい版を適用して再読み込みする。'ready' のときだけ動く */
  apply(): void;
}

/** vite-plugin-pwa（generateSW, registerType: 'prompt'）が作る Service Worker はこのメッセージで待機を解く */
export const SKIP_WAITING_MESSAGE = { type: 'SKIP_WAITING' } as const;

export function createDisabledUpdater(status: 'disabled' | 'unsupported'): AppUpdater {
  return {
    getStatus: () => status,
    subscribe: () => () => {},
    check: async () => {},
    apply: () => {},
  };
}

/** Service Worker を登録し、更新を見張る。登録に失敗しても例外は投げず 'failed' にする */
export function startAppUpdater(env: AppUpdateEnv): AppUpdater {
  const container = env.container;
  if (container === undefined) return createDisabledUpdater('unsupported');

  let status: UpdateStatus = 'checking';
  let registration: RegistrationLike | null = null;
  let applying = false;
  let lastCheckAt = env.now();
  const listeners = new Set<() => void>();

  const setStatus = (next: UpdateStatus) => {
    if (status === next) return;
    status = next;
    for (const listener of listeners) listener();
  };

  // 新しい版が「待機中」になったら知らせる。controller がない = 初めての導入なので更新ではない
  const watchInstalling = (worker: WorkerLike | null) => {
    if (worker === null) return;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && container.controller !== null && container.controller !== undefined) {
        setStatus('ready');
      }
    });
  };

  container.addEventListener('controllerchange', () => {
    if (applying) env.reload();
  });

  const check = async () => {
    lastCheckAt = env.now();
    if (registration === null) return;
    try {
      await registration.update();
    } catch {
      // オフラインなどで確認できないときは、今の版のまま使い続ける
    }
  };

  container.register(env.swUrl, { scope: env.scope }).then(
    (reg) => {
      registration = reg;
      const hasController = container.controller !== null && container.controller !== undefined;
      if (reg.waiting !== null && hasController) setStatus('ready');
      else setStatus('current');
      watchInstalling(reg.installing);
      reg.addEventListener('updatefound', () => watchInstalling(reg.installing));
    },
    () => setStatus('failed'),
  );

  env.onResume(() => {
    if (env.now() - lastCheckAt >= env.resumeCheckIntervalMs) void check();
  });

  return {
    getStatus: () => status,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    check,
    apply() {
      if (status !== 'ready' || registration === null) return;
      const waiting = registration.waiting;
      applying = true;
      setStatus('applying');
      if (waiting === null) {
        env.reload();
        return;
      }
      waiting.postMessage(SKIP_WAITING_MESSAGE);
    },
  };
}
