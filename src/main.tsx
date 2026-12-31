import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import { FONT_URL } from './lib/font-url';

// Posée ici et non dans `index.html` : une feuille de style y bloque le premier
// affichage, donc tout l'écran attendait Google, même sans accès à Internet.
const fonts = document.createElement('link');
fonts.rel = 'stylesheet';
fonts.href = FONT_URL;
document.head.append(fonts);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
