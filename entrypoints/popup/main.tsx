import React from 'react';
import ReactDOM from 'react-dom/client';
import App from '../options/App';
import '../options/style.css';

// Same settings as the options page, compact, in the toolbar popup.
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App variant="popup" />
  </React.StrictMode>,
);
