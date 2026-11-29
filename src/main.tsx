import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { getAppUpdater } from './app/pwa';
import './styles/index.css';

const root = document.getElementById('root');
if (root === null) throw new Error('#root が見つかりません');

// Service Worker は起動処理より先に登録する（起動に失敗する版でも修正版を受け取れるように）
getAppUpdater();

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
