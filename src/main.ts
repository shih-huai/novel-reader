import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { renderShelf } from './shelf';
import { renderReader } from './reader';
import { applyTheme, loadSettings } from './settings';

registerSW({ immediate: true });
applyTheme(loadSettings());

const root = document.getElementById('app')!;

// 網址記住目前畫面：#/read/書名 或書架
function route(): void {
  const m = location.hash.match(/^#\/read\/(.+)$/);
  if (m) renderReader(root, decodeURIComponent(m[1]), () => (location.hash = ''));
  else renderShelf(root, (title) => (location.hash = `#/read/${encodeURIComponent(title)}`));
}
window.addEventListener('hashchange', route);
route();
