import './ui/styles.css';
import { App } from './app/App';

const gameRoot = document.getElementById('game-root');
const uiRoot = document.getElementById('ui-root');

if (!gameRoot || !uiRoot) {
  throw new Error('ROUTEBOUND: missing #game-root or #ui-root container.');
}

const app = new App({ gameRoot, uiRoot });
app.start();

// Expose for debug/manual smoke checks in devtools.
(window as unknown as { __routebound?: App }).__routebound = app;
