/**
 * 小さなハッシュルーター（technical-stack.md: 画面遷移は自作）。
 * ホーム画面アプリには戻るボタンがないため、画面内に必ず移動手段を置く。
 */
import { useSyncExternalStore } from 'react';

export type Route =
  | { readonly name: 'home' }
  | { readonly name: 'select' }
  | { readonly name: 'learn'; readonly sessionId: string }
  | { readonly name: 'stats' }
  | { readonly name: 'settings' }
  | { readonly name: 'statsCategories' }
  | { readonly name: 'statsQuestions'; readonly questionId?: string };

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, '');
  if (path === '/select') return { name: 'select' };
  if (path === '/stats') return { name: 'stats' };
  if (path === '/settings') return { name: 'settings' };
  if (path === '/stats/categories') return { name: 'statsCategories' };
  if (path === '/stats/questions') return { name: 'statsQuestions' };
  const question = /^\/stats\/questions\/([^/]+)$/.exec(path);
  if (question?.[1] !== undefined) return { name: 'statsQuestions', questionId: decodeURIComponent(question[1]) };
  const learn = /^\/learn\/([^/]+)$/.exec(path);
  if (learn?.[1] !== undefined) {
    return { name: 'learn', sessionId: decodeURIComponent(learn[1]) };
  }
  return { name: 'home' };
}

export function routeToHash(route: Route): string {
  switch (route.name) {
    case 'home':
      return '#/';
    case 'select':
      return '#/select';
    case 'learn':
      return `#/learn/${encodeURIComponent(route.sessionId)}`;
    case 'stats':
      return '#/stats';
    case 'settings':
      return '#/settings';
    case 'statsCategories':
      return '#/stats/categories';
    case 'statsQuestions':
      return route.questionId === undefined ? '#/stats/questions' : `#/stats/questions/${encodeURIComponent(route.questionId)}`;
  }
}

export function navigate(route: Route): void {
  window.location.hash = routeToHash(route);
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return parseRoute(hash);
}
