import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles/accessibility.css';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);


if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch((error) => {
    console.warn('No se pudieron preparar los recursos sin conexión.', error);
  });
}
