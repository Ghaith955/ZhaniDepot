import React from 'react';
import { createRoot } from 'react-dom/client';
import './i18n';
import App from './App.jsx';
import { ThemeProvider } from './theme.jsx';
import { UIProvider } from './components/UIProvider.jsx';
import './styles.css';

createRoot(document.getElementById('root')).render(
  <ThemeProvider>
    <UIProvider>
      <App />
    </UIProvider>
  </ThemeProvider>
);
