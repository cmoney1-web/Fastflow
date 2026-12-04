import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './index.css';

// Start at sign-in before React renders the first page.
if (window.location.pathname === '/') {
  window.history.replaceState(null, '', '/login' + window.location.search + window.location.hash);
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode><App /></React.StrictMode>,
);
