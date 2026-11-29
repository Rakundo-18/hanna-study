import { createContext, useContext, useSyncExternalStore } from 'react';
import { createDisabledUpdater, type AppUpdater, type UpdateStatus } from '../services/app-update';

/** アプリの更新の状態。App.tsx が用意する（起動に失敗した画面でも使う） */
export const AppUpdateContext = createContext<AppUpdater>(createDisabledUpdater('disabled'));

export function useAppUpdate(): { readonly status: UpdateStatus; readonly updater: AppUpdater } {
  const updater = useContext(AppUpdateContext);
  const status = useSyncExternalStore(
    (listener) => updater.subscribe(listener),
    () => updater.getStatus(),
  );
  return { status, updater };
}
