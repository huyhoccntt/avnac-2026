import { Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { LanguageProvider } from './i18n/LanguageContext.tsx';
import './index.css';

const RiftExpeditionDemoPage = lazy(() =>
  import('./components/riftExpedition/RiftExpeditionDemoPage.tsx').then((m) => ({
    default: m.RiftExpeditionDemoPage,
  }))
);

const normalizedPathname =
  typeof window !== 'undefined'
    ? (() => {
        const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
        const raw = window.location.pathname;
        return base && base !== '/' && raw.startsWith(base) ? raw.slice(base.length) || '/' : raw;
      })()
    : '/';

const isRiftExpeditionDemo = /^\/(?:demo\/)?rift-expedition\/?$/i.test(normalizedPathname);

createRoot(document.getElementById('root')!).render(
  <LanguageProvider>
    {isRiftExpeditionDemo ? (
      <Suspense
        fallback={
          <div className="flex h-dvh w-screen items-center justify-center bg-[#F8FAFC] font-mono-tech text-xs font-bold tracking-[0.2em] text-[#2563EB]">
            LOADING // RIFT EXPEDITION PROTOCOL…
          </div>
        }
      >
        <RiftExpeditionDemoPage />
      </Suspense>
    ) : (
      <App />
    )}
  </LanguageProvider>
);
