import { describe, expect, it } from 'vitest';
import {
  SKIP_WAITING_MESSAGE,
  startAppUpdater,
  type AppUpdateEnv,
  type ContainerLike,
  type RegistrationLike,
  type WorkerLike,
} from '../../../src/services/app-update';

class FakeWorker implements WorkerLike {
  state = 'installing';
  readonly messages: unknown[] = [];
  private readonly listeners: Array<() => void> = [];
  postMessage(message: unknown) {
    this.messages.push(message);
  }
  addEventListener(_type: 'statechange', listener: () => void) {
    this.listeners.push(listener);
  }
  setState(state: string) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
}

class FakeRegistration implements RegistrationLike {
  waiting: FakeWorker | null = null;
  installing: FakeWorker | null = null;
  updateCalls = 0;
  updateFails = false;
  private readonly listeners: Array<() => void> = [];
  addEventListener(_type: 'updatefound', listener: () => void) {
    this.listeners.push(listener);
  }
  async update() {
    this.updateCalls += 1;
    if (this.updateFails) throw new Error('offline');
  }
  /** 新しい版が見つかり、インストールが終わって待機中になる */
  deliverNewVersion(): FakeWorker {
    const worker = new FakeWorker();
    this.installing = worker;
    for (const listener of this.listeners) listener();
    worker.setState('installed');
    this.installing = null;
    this.waiting = worker;
    return worker;
  }
}

class FakeContainer implements ContainerLike {
  controller: unknown = {};
  registered: Array<{ url: string; scope: string }> = [];
  rejectRegister = false;
  private readonly listeners: Array<() => void> = [];
  readonly registration: FakeRegistration;
  constructor(registration: FakeRegistration) {
    this.registration = registration;
  }
  async register(url: string, options: { scope: string }) {
    this.registered.push({ url, scope: options.scope });
    if (this.rejectRegister) throw new Error('SecurityError');
    return this.registration;
  }
  addEventListener(_type: 'controllerchange', listener: () => void) {
    this.listeners.push(listener);
  }
  fireControllerChange() {
    for (const listener of this.listeners) listener();
  }
}

function setup(options: { controller?: unknown; waiting?: boolean } = {}) {
  const registration = new FakeRegistration();
  if (options.waiting === true) registration.waiting = new FakeWorker();
  const container = new FakeContainer(registration);
  container.controller = options.controller === undefined ? {} : options.controller;
  let now = 0;
  let reloads = 0;
  let resume: () => void = () => {};
  const env: AppUpdateEnv = {
    container,
    swUrl: '/sw.js',
    scope: '/',
    reload: () => {
      reloads += 1;
    },
    onResume: (callback) => {
      resume = callback;
    },
    now: () => now,
    resumeCheckIntervalMs: 1000,
  };
  const updater = startAppUpdater(env);
  return {
    updater,
    registration,
    container,
    advance: (ms: number) => {
      now += ms;
    },
    resume: () => resume(),
    reloads: () => reloads,
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('アプリの更新（PWA-01〜03）', () => {
  it('Service Worker がない環境では unsupported', () => {
    const updater = startAppUpdater({
      container: undefined,
      swUrl: '/sw.js',
      scope: '/',
      reload: () => {},
      onResume: () => {},
      now: () => 0,
      resumeCheckIntervalMs: 1000,
    });
    expect(updater.getStatus()).toBe('unsupported');
  });

  it('登録すると current になる。登録に失敗したら failed（例外は投げない）', async () => {
    const ok = setup();
    expect(ok.updater.getStatus()).toBe('checking');
    await flush();
    expect(ok.updater.getStatus()).toBe('current');
    expect(ok.container.registered).toEqual([{ url: '/sw.js', scope: '/' }]);

    const failed = (() => {
      const registration = new FakeRegistration();
      const container = new FakeContainer(registration);
      container.rejectRegister = true;
      return startAppUpdater({
        container,
        swUrl: '/sw.js',
        scope: '/',
        reload: () => {},
        onResume: () => {},
        now: () => 0,
        resumeCheckIntervalMs: 1000,
      });
    })();
    await flush();
    expect(failed.getStatus()).toBe('failed');
  });

  it('新しい版が待機中になると ready になり、購読者に知らせる。再読み込みはしない', async () => {
    const t = setup();
    await flush();
    let notified = 0;
    t.updater.subscribe(() => {
      notified += 1;
    });
    t.registration.deliverNewVersion();
    expect(t.updater.getStatus()).toBe('ready');
    expect(notified).toBe(1);
    expect(t.reloads()).toBe(0);
  });

  it('起動時にすでに待機中の版があれば ready', async () => {
    const t = setup({ waiting: true });
    await flush();
    expect(t.updater.getStatus()).toBe('ready');
  });

  it('初めての導入（controller がない）は更新として扱わない', async () => {
    const t = setup({ controller: null });
    await flush();
    t.registration.deliverNewVersion();
    expect(t.updater.getStatus()).toBe('current');
  });

  it('apply で待機中の版に SKIP_WAITING を送り、controllerchange で再読み込みする', async () => {
    const t = setup();
    await flush();
    const worker = t.registration.deliverNewVersion();
    t.updater.apply();
    expect(t.updater.getStatus()).toBe('applying');
    expect(worker.messages).toEqual([SKIP_WAITING_MESSAGE]);
    expect(t.reloads()).toBe(0);
    t.container.fireControllerChange();
    expect(t.reloads()).toBe(1);
  });

  it('自分で適用していない controllerchange（別のタブの更新）では再読み込みしない（学習中の保護）', async () => {
    const t = setup();
    await flush();
    t.registration.deliverNewVersion();
    t.container.fireControllerChange();
    expect(t.reloads()).toBe(0);
  });

  it('ready でないときの apply は何もしない', async () => {
    const t = setup();
    await flush();
    t.updater.apply();
    t.container.fireControllerChange();
    expect(t.updater.getStatus()).toBe('current');
    expect(t.reloads()).toBe(0);
  });

  it('前面に戻ったとき、間隔をあけて更新を確認する。確認の失敗（オフライン）は無視する', async () => {
    const t = setup();
    await flush();
    t.resume();
    expect(t.registration.updateCalls).toBe(0); // 直前に確認したばかり
    t.advance(1000);
    t.registration.updateFails = true;
    t.resume();
    await flush();
    expect(t.registration.updateCalls).toBe(1);
    expect(t.updater.getStatus()).toBe('current');
    await expect(t.updater.check()).resolves.toBeUndefined();
  });
});
