import './index.css';
import {
  Component,
  Suspense,
  useEffect,
  lazy,
  type ComponentType,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { AppHeader, ThemeToggleButton } from './components/layout/Layout';
import { TokenView } from './views/TokenView';
import { BlogPublicView } from './views/BlogPublicView';
import { Loader2, RefreshCw } from 'lucide-react';
import { useAppStore } from './lib/store';

// --- Resilient Lazy Loader (handles stale Vite dep hashes / transient chunk errors) ---
function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  moduleKey: string
) {
  return lazy(async () => {
    const reloadFlagKey = `cfbnd_chunk_reload_${moduleKey}`;
    try {
      const mod = await importer();
      try {
        sessionStorage.removeItem(reloadFlagKey);
      } catch {
        // Ignore storage errors in restricted contexts
      }
      return mod;
    } catch (firstErr) {
      // Wait briefly and retry once in case Vite dev server was mid re-optimization
      await new Promise((resolve) => setTimeout(resolve, 350));
      try {
        const mod = await importer();
        try {
          sessionStorage.removeItem(reloadFlagKey);
        } catch {
          // Ignore storage errors
        }
        return mod;
      } catch (secondErr) {
        try {
          const alreadyReloaded = sessionStorage.getItem(reloadFlagKey);
          if (!alreadyReloaded) {
            sessionStorage.setItem(reloadFlagKey, '1');
            window.location.reload();
            return new Promise<{ default: T }>(() => {
              // Keep Suspense active while the browser reloads
            });
          }
          sessionStorage.removeItem(reloadFlagKey);
        } catch {
          // Ignore storage errors
        }
        throw secondErr ?? firstErr;
      }
    }
  });
}

// --- Lazy Load Views ---
const LandingView = lazyWithRetry(
  () => import('./views/LandingView').then((m) => ({ default: m.LandingView })),
  'LandingView'
);
const ServicesView = lazyWithRetry(
  () => import('./views/ServicesView').then((m) => ({ default: m.ServicesView })),
  'ServicesView'
);
const ClientsView = lazyWithRetry(
  () => import('./views/ClientsView').then((m) => ({ default: m.ClientsView })),
  'ClientsView'
);
const DocumentsView = lazyWithRetry(
  () => import('./views/DocumentsView').then((m) => ({ default: m.DocumentsView })),
  'DocumentsView'
);
const CotizadorView = lazyWithRetry(
  () => import('./views/CotizadorView').then((m) => ({ default: m.CotizadorView })),
  'CotizadorView'
);
const ThemeView = lazyWithRetry(
  () => import('./views/ThemeView').then((m) => ({ default: m.ThemeView })),
  'ThemeView'
);
const ConfigView = lazyWithRetry(
  () => import('./views/ConfigView').then((m) => ({ default: m.ConfigView })),
  'ConfigView'
);
const FinanceView = lazyWithRetry(
  () => import('./views/FinanceView').then((m) => ({ default: m.FinanceView })),
  'FinanceView'
);
const CodeFakerAppsView = lazyWithRetry(
  () => import('./views/CodeFakerAppsView').then((m) => ({ default: m.CodeFakerAppsView })),
  'CodeFakerAppsView'
);
const BlogArticleView = lazyWithRetry(
  () => import('./views/BlogArticleView').then((m) => ({ default: m.BlogArticleView })),
  'BlogArticleView'
);
const BlogManagerView = lazyWithRetry(
  () => import('./views/BlogManagerView').then((m) => ({ default: m.BlogManagerView })),
  'BlogManagerView'
);

// --- Error Boundary ---
interface ErrorBoundaryState {
  hasError: boolean;
}

class RouteErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Error al cargar la vista:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen w-full items-center justify-center bg-[#F5F5DC] px-4 text-[#2A2A2A]">
          <div className="max-w-md w-full rounded-3xl bg-[#FDFBF7] border border-[#641E1E]/15 p-8 text-center shadow-sm">
            <h1 className="font-belanosima text-2xl font-bold text-[#641E1E] mb-2">
              No se pudo cargar esta sección
            </h1>
            <p className="text-sm text-[#2A2A2A]/75 leading-relaxed mb-6">
              Hubo una actualización reciente de la plataforma. Recarga la página para obtener la
              versión más reciente.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#641E1E] text-[#FDFBF7] text-sm font-semibold hover:bg-[#521818] transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Recargar página
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// --- Components ---
const LoadingScreen = () => (
  <div className="flex h-screen w-full items-center justify-center bg-background text-muted-foreground">
    <Loader2 className="h-10 w-10 animate-spin" />
  </div>
);

const ProtectedLayout = ({ children }: { children?: ReactNode }) => {
  const isAuthenticated = useAppStore((state) => state.isAuthenticated);

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="min-h-screen bg-background text-foreground font-sans transition-colors duration-300 flex flex-col selection:bg-primary/30">
      <AppHeader />
      <main className="flex-grow container mx-auto px-4 py-8 flex flex-col">
        <Suspense fallback={<LoadingScreen />}>{children}</Suspense>
      </main>
      <ThemeToggleButton />
    </div>
  );
};

const App = () => {
  const initStore = useAppStore((state) => state.initStore);
  const isInitialized = useAppStore((state) => state.isInitialized);

  useEffect(() => {
    initStore();
  }, []);

  if (!isInitialized) {
    return <LoadingScreen />;
  }

  return (
    <ThemeProvider>
      <HashRouter>
        <RouteErrorBoundary>
          <Routes>
            {/* Public Routes */}
            <Route
              path="/"
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <LandingView />
                </Suspense>
              }
            />
            <Route path="/blog" element={<BlogPublicView />} />
            <Route
              path="/blog/:slug"
              element={
                <Suspense fallback={<LoadingScreen />}>
                  <BlogArticleView />
                </Suspense>
              }
            />
            <Route path="/login" element={<TokenView />} />

            {/* Protected Routes */}
            <Route
              path="/app/*"
              element={
                <ProtectedLayout>
                  <Routes>
                    <Route path="dashboard" element={<ServicesView />} />
                    <Route path="clientes" element={<ClientsView />} />
                    <Route path="documentos" element={<DocumentsView />} />
                    <Route path="cotizador" element={<CotizadorView />} />
                    <Route path="theme" element={<ThemeView />} />
                    <Route path="config" element={<ConfigView />} />
                    <Route path="finanzas" element={<FinanceView />} />
                    <Route path="codefaker" element={<CodeFakerAppsView />} />
                    <Route path="blog" element={<BlogManagerView />} />
                    {/* Default Redirect within app */}
                    <Route path="*" element={<Navigate to="dashboard" replace />} />
                  </Routes>
                </ProtectedLayout>
              }
            />

            {/* Catch all */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </RouteErrorBoundary>
      </HashRouter>
    </ThemeProvider>
  );
};

const root = createRoot(document.getElementById('root')!);
root.render(<App />);
