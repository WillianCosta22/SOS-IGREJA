import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { AppProvider, useApp } from './context/AppContext';
import { AccountPage } from './pages/AccountPage';
import { AdminPage } from './pages/AdminPage';
import { DiagnosticPage } from './pages/DiagnosticPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';
import { HistoryPage } from './pages/HistoryPage';
import { HomePage } from './pages/HomePage';
import { NewOccurrencePage } from './pages/NewOccurrencePage';
import { OccurrenceDetailPage } from './pages/OccurrenceDetailPage';
import { ProfilePage } from './pages/ProfilePage';
import { SectorDetailPage } from './pages/SectorDetailPage';
import { SectorsPage } from './pages/SectorsPage';
import { WelcomePage } from './pages/WelcomePage';

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useApp();
  if (!isAuthenticated) {
    return <Navigate to="/conta" replace />;
  }
  return <>{children}</>;
}

function AppRoutes({
  swUpdateAvailable,
  onApplySwUpdate,
}: {
  swUpdateAvailable: boolean;
  onApplySwUpdate: () => void;
}) {
  const { ready } = useApp();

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
      {/* Public Auth / Welcome routes (no guest/simplified access) */}
      <Route path="/boas-vindas" element={<WelcomePage />} />
      <Route path="/acesso-simplificado" element={<Navigate to="/conta" replace />} />
      <Route path="/conta" element={<AccountPage />} />
      <Route path="/verificar-email" element={<VerifyEmailPage />} />
      <Route path="/esqueci-senha" element={<ForgotPasswordPage />} />
      <Route path="/redefinir-senha" element={<ResetPasswordPage />} />

      {/* Guided Diagnostic (no bottom nav for full focus during worship service) */}
      <Route
        path="/diagnostico/:sessionId"
        element={
          <RequireAuth>
            <AppShell hideBottomNav swUpdateAvailable={swUpdateAvailable} onApplySwUpdate={onApplySwUpdate}>
              <DiagnosticPage />
            </AppShell>
          </RequireAuth>
        }
      />

      {/* Main App Shell — all routes require an authenticated account */}
      <Route
        path="/"
        element={
          <RequireAuth>
            <AppShell swUpdateAvailable={swUpdateAvailable} onApplySwUpdate={onApplySwUpdate}>
              <HomePage />
            </AppShell>
          </RequireAuth>
        }
      />
      <Route
        path="/setores"
        element={
          <RequireAuth>
            <AppShell swUpdateAvailable={swUpdateAvailable} onApplySwUpdate={onApplySwUpdate}>
              <SectorsPage />
            </AppShell>
          </RequireAuth>
        }
      />
      <Route
        path="/setores/:id"
        element={
          <RequireAuth>
            <AppShell swUpdateAvailable={swUpdateAvailable} onApplySwUpdate={onApplySwUpdate}>
              <SectorDetailPage />
            </AppShell>
          </RequireAuth>
        }
      />
      <Route
        path="/ocorrencias/nova"
        element={
          <RequireAuth>
            <AppShell swUpdateAvailable={swUpdateAvailable} onApplySwUpdate={onApplySwUpdate}>
              <NewOccurrencePage />
            </AppShell>
          </RequireAuth>
        }
      />
      <Route
        path="/ocorrencias/:id"
        element={
          <RequireAuth>
            <AppShell swUpdateAvailable={swUpdateAvailable} onApplySwUpdate={onApplySwUpdate}>
              <OccurrenceDetailPage />
            </AppShell>
          </RequireAuth>
        }
      />
      <Route
        path="/historico"
        element={
          <RequireAuth>
            <AppShell swUpdateAvailable={swUpdateAvailable} onApplySwUpdate={onApplySwUpdate}>
              <HistoryPage />
            </AppShell>
          </RequireAuth>
        }
      />
      <Route
        path="/perfil"
        element={
          <RequireAuth>
            <AppShell swUpdateAvailable={swUpdateAvailable} onApplySwUpdate={onApplySwUpdate}>
              <ProfilePage />
            </AppShell>
          </RequireAuth>
        }
      />
      <Route
        path="/admin"
        element={
          <RequireAuth>
            <AppShell swUpdateAvailable={swUpdateAvailable} onApplySwUpdate={onApplySwUpdate}>
              <AdminPage />
            </AppShell>
          </RequireAuth>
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
