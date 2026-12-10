import { createRoot } from 'react-dom/client';
import { StrictMode } from 'react';
import { App } from './App';
import { store } from './store/store';
import { flushDrafts } from './editor/models';
import './styles/app.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

void store.boot();

window.addEventListener('beforeunload', () => {
  flushDrafts();
  store.flushPersist();
});
