import React from 'react';
import { createRoot } from 'react-dom/client';
import './i18n';
import App from './App.jsx';
import { ThemeProvider } from './theme.jsx';
import { UIProvider } from './components/UIProvider.jsx';
import '@fontsource/noto-sans/400.css';
import '@fontsource/noto-sans/500.css';
import '@fontsource/noto-sans/600.css';
import '@fontsource/noto-sans-arabic/arabic-400.css';
import '@fontsource/noto-sans-arabic/arabic-500.css';
import '@fontsource/noto-sans-arabic/arabic-600.css';
import './styles.css';

createRoot(document.getElementById('root')).render(
  <ThemeProvider>
    <UIProvider>
      <App />
    </UIProvider>
  </ThemeProvider>
);
