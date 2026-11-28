import { createContext, useContext } from 'react';
import type { AppContextValue } from '../services/bootstrap';

/** 起動処理で用意した問題データとサービス。画面はここからサービスを使う（database を直接呼ばない） */
export const AppContext = createContext<AppContextValue | null>(null);

export function useAppContext(): AppContextValue {
  const value = useContext(AppContext);
  if (value === null) throw new Error('AppContext が初期化されていません');
  return value;
}
