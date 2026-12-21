// Calcule les coups de l'automate hors du fil principal pour garder l'interface fluide.
import { chooseMove } from './ai.js';

self.onmessage = (event) => {
  const { id, state, level } = event.data;
  const move = chooseMove(state, level);
  self.postMessage({ id, move });
};
