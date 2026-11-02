import React from 'react';
import ReactDOM from 'react-dom/client';
import '../web/styles.css';
import { App } from './app/App';

const previewPage =
  window.location.pathname === '/'
    ? '/design-preview/about.html'
    : window.location.pathname === '/about'
      ? '/design-preview/index.html'
      : window.location.pathname === '/ar'
        ? '/design-preview/ar/about.html'
        : window.location.pathname === '/ar/about'
          ? '/design-preview/ar/index.html'
          : null;

if (previewPage) {
  window.location.replace(previewPage);
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
