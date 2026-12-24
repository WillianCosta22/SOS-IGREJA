import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import './index.css';

function Root() {
  const [swUpdateAvailable, setSwUpdateAvailable] = useState(false);
  const [updateFn] = useState<(() => Promise<void>) | null>(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
    try {
      const updateSW = registerSW({
        immediate: true,
        onNeedRefresh() {
          setSwUpdateAvailable(true);
        },
        onOfflineReady() {
          // App shell cached and ready offline
        },
      });
      return () => updateSW(true);
    } catch {
      return null;
    }
  });

  return (
    <App
      swUpdateAvailable={swUpdateAvailable}
      onApplySwUpdate={() => {
        if (updateFn) void updateFn();
      }}
    />
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
