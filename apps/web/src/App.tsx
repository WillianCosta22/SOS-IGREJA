import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { AppProvider, useApp } from './context/AppContext';
import { AccountPage } from './pages/AccountPage';
import { AdminPage } from './pages/AdminPage';
import { DiagnosticPage } from './pages/DiagnosticPage';
import { HistoryPage } from './pages/HistoryPage';
import { HomePage } from './pages/HomePage';
import { NewOccurrencePage } from './pages/NewOccurrencePage';
import { OccurrenceDetailPage } from './pages/OccurrenceDetailPage';
import { ProfilePage } from './pages/ProfilePage';
import { SectorDetailPage } from './pages/SectorDetailPage';
import { SectorsPage } from './pages/SectorsPage';
import { SimplifiedAccessPage } from './pages/SimplifiedAccessPage';
import { WelcomePage } from './pages/WelcomePage';

function AppRoutes({
  swUpdateAvailable,
  onApplySwUpdate,
}: {
  swUpdateAvailable: boolean;
  onApplySwUpdate: () => void;
}) {
  const { ready, profile } = useApp();

  if (!ready) {
    return (
      <div className="min-h-dvh hero-gradient flex items-center justify-center text-white p-6">
        <div className="text-center space-y-2">
          <div className="text-2xl font-bold tracking-tight">SOS Igreja</div>
          <div className="text-sm text-blue-100">Preparando recursos offline...</div>
        </div>
      </div>
    );
  }

  return (
    <Routes>
      {/* Onboarding / Access flows */}
      <Route path="/boas-vindas" element={<WelcomePage />} />
      <Route path="/acesso-simplificado" element={<SimplifiedAccessPage />} />
      <Route path="/conta" element={<AccountPage />} />

      {/* Guided Diagnostic (no bottom nav for full focus during worship service) */}
      <Route
        path="/diagnostico/:sessionId"
        element={
          <AppShell hideBottomNav swUpdateAvailable={swUpdateAvailable} onApplySwUpdate={onApplySwUpdate}>
            <DiagnosticPage />
          </AppShell>
        }
      />

      {/* Main App Shell */}
      <Route
        path="/"
        element={
          !profile.onboardingCompleted ? (
            <Navigate to="/boas-vindas" replace />
          ) : (
            <AppShell swUpdateAvailable={swUpdateAvailable} onApplySwUpdate={onApplySwUpdate}>
              <HomePage />
            </AppShell>
          )
        }
      />
      <Route
        path="/setores"
        element={
          <AppShell swUpdateAvailable={swUpdateAvailable} onApplySwUpdate={onApplySwUpdate}>
            <SectorsPage />
          </AppShell>
        }
      />
      <Route
        path="/setores/:id"
        element={
          <AppShell swUpdateAvailable={swUpdateAvailable} onApplySwUpdate={onApplySwUpdate}>
            <SectorDetailPage />
          </AppShell>
        }
      />
      <Route
        path="/ocorrencias/nova"
        element={
          <AppShell swUpdateAvailable={swUpdateAvailable} onApplySwUpdate={onApplySwUpdate}>
            <NewOccurrencePage />
          </AppShell>
        }
      />
      <Route
        path="/ocorrencias/:id"
        element={
          <AppShell swUpdateAvailable={swUpdateAvailable} onApplySwUpdate={onApplySwUpdate}>
            <OccurrenceDetailPage />
          </AppShell>
        }
      />
      <Route
        path="/historico"
        element={
          <AppShell swUpdateAvailable={swUpdateAvailable} onApplySwUpdate={onApplySwUpdate}>
            <HistoryPage />
          </AppShell>
        }
      />
      <Route
        path="/perfil"
        element={
          <AppShell swUpdateAvailable={swUpdateAvailable} onApplySwUpdate={onApplySwUpdate}>
            <ProfilePage />
          </AppShell>
        }
      />
      <Route
        path="/admin"
        element={
          <AppShell swUpdateAvailable={swUpdateAvailable} onApplySwUpdate={onApplySwUpdate}>
            <AdminPage />
          </AppShell>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export function App({
  swUpdateAvailable = false,
  onApplySwUpdate = () => undefined,
}: {
  swUpdateAvailable?: boolean;
  onApplySwUpdate?: () => void;
}) {
  return (
    <AppProvider>
      <BrowserRouter>
        <AppRoutes swUpdateAvailable={swUpdateAvailable} onApplySwUpdate={onApplySwUpdate} />
      </BrowserRouter>
    </AppProvider>
  );
}
