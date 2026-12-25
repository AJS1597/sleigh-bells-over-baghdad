import './style.css';
import { Game } from './game.js';

const game = new Game({
  canvas: document.getElementById('game'),
  uiRoot: document.getElementById('ui-root'),
  hud: document.getElementById('hud'),
  fade: document.getElementById('fade'),
  tooltip: document.getElementById('tooltip'),
});

game.init().catch((err) => {
  console.error('Failed to start the game:', err);
  const root = document.getElementById('ui-root');
  if (root) {
    root.classList.remove('hidden');
    root.innerHTML = `<section class="screen screen-loading"><div class="panel panel-compact"><h2>Could not start</h2><p class="hint">This browser needs WebGL to run the game. Try a newer browser or enable hardware acceleration.</p></div></section>`;
  }
});
