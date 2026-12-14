import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/styles.css';
import './styles/typography.css';
import './styles/tokens.css';
import { App } from './app/App';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
