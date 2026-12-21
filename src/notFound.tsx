import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { StatusPage } from './components/StatusPage';
import './styles.css';

// The hosted 404 does not initialize account services or load the app's features.
createRoot(document.getElementById('root')!).render(
  <StrictMode><StatusPage kind="not-found" fullPage /></StrictMode>,
);
