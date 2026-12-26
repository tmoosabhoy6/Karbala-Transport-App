import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './styles.css';
import './animations.css';
import { pointerEffects } from './fx.tsx';

pointerEffects();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
