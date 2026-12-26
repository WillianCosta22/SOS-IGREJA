import { PasswordStrengthMeter } from '../components/PasswordStrengthMeter';
import { ArrowLeft, CheckCircle2, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { forgotPassword, resetPassword } from '../services/api';

const RESEND_SECONDS = 60;

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const [email, setEmail] = useState((searchParams.get('email') ?? '').trim().toLowerCase());
  const [code, setCode] = useState((searchParams.get('code') ?? '').replace(/\D/g, '').slice(0, 6));
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const sentNotice = searchParams.get('enviado') === '1';
  const stateMessage = (location.state as { message?: string } | null)?.message;
  const [infoMsg, setInfoMsg] = useState(
    sentNotice
      ? (stateMessage ?? 'Se o e-mail estiver cadastrado, enviamos um código de recuperação.') +
          ' O código vale por 30 minutos.'
      : '',
  );
  const [countdown, setCountdown] = useState(sentNotice ? RESEND_SECONDS : 0);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setTimeout(() => setCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  useEffect(() => {
    if (!success) return;
    const timer = setTimeout(() => navigate('/conta?senha=redefinida', { replace: true }), 3500);
    return () => clearTimeout(timer);
  }, [success, navigate]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!/^\d{6}$/.test(code)) {
      setError('Digite o código de 6 dígitos enviado por e-mail.');
      return;
    }
    if (newPassword.length < 8) {
      setError('A nova senha deve ter pelo menos 8 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('As senhas não conferem. Digite a mesma senha nos dois campos.');
      return;
    }
    setLoading(true);
    try {
      const res = await resetPassword(email.trim().toLowerCase(), code, newPassword);
      setInfoMsg('');
      setSuccess(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível redefinir a senha.');
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    setError('');
    if (!email.trim()) {
      setError('Informe o e-mail da sua conta.');
      return;
    }
    setResending(true);
    try {
      const res = await forgotPassword(email.trim().toLowerCase());
      setInfoMsg(res.message + ' O código anterior não vale mais.');
      setCountdown(RESEND_SECONDS);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível reenviar o código.');
    } finally {
      setResending(false);
    }
  }

  return (
    <div className="min-h-dvh bg-[#F7F9FC]">
      <header className="flex items-center gap-3 px-4 py-4 bg-white border-b border-slate-200 sticky top-0 z-10">
        <button
          type="button"
          aria-label="Voltar"
          onClick={() => navigate('/conta')}
          className="w-9 h-9 rounded-xl flex items-center justify-center text-[#102A4C] hover:bg-slate-100 cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-lg font-bold text-[#0F172A] leading-tight">Redefinir senha</h1>
          <p className="text-xs text-slate-500">Use o código recebido por e-mail</p>
        </div>
      </header>

      <div className="w-full max-w-md mx-auto px-4 py-6 space-y-5">
        {success ? (
          <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs">
            <div className="flex items-start gap-3 rounded-xl bg-green-50 border border-green-200 p-3 text-sm text-[#137333] font-medium">
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
              <p>{success}</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/conta?senha=redefinida', { replace: true })}
              className="w-full h-12 rounded-xl bg-[#102A4C] text-white font-semibold text-base cursor-pointer"
            >
              Ir para o login
            </button>
          </div>
        ) : (
          <>
            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700 font-medium">
                {error}
              </div>
            )}
            {infoMsg && (
              <div className="rounded-xl bg-[#EAF2FC] border border-[#BFDBFE] p-3 text-sm text-[#102A4C] font-medium">
                {infoMsg}
              </div>
            )}

            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs"
            >
              <div className="space-y-1.5">
                <label htmlFor="reset-email" className="text-sm font-semibold text-[#0F172A]">
                  E-mail
                </label>
                <input
                  id="reset-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="voce@suaigreja.org"
                  className="w-full h-12 px-4 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="reset-code" className="text-sm font-semibold text-[#0F172A]">
                  Código de 6 dígitos
                </label>
                <input
                  id="reset-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]*"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full h-14 px-4 rounded-xl border border-slate-200 text-center text-2xl font-bold tracking-[0.5em] focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="reset-password" className="text-sm font-semibold text-[#0F172A]">
                  Nova senha
                </label>
                <input
                  id="reset-password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mínimo 8 caracteres"
                  className="w-full h-12 px-4 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30"
                />
                  <PasswordStrengthMeter password={newPassword} />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="reset-confirm" className="text-sm font-semibold text-[#0F172A]">
                  Confirmar nova senha
                </label>
                <input
                  id="reset-confirm"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repita a nova senha"
                  className="w-full h-12 px-4 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-12 rounded-xl bg-[#102A4C] hover:bg-[#1a3d6e] text-white font-semibold text-base transition cursor-pointer disabled:opacity-60"
              >
                {loading ? 'Salvando...' : 'Redefinir senha'}
              </button>

              <button
                type="button"
                disabled={resending || countdown > 0}
                onClick={() => void handleResend()}
                className="w-full h-11 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#102A4C] font-semibold text-sm cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {resending
                  ? 'Reenviando...'
                  : countdown > 0
                    ? 'Reenviar código em ' + countdown + 's'
                    : 'Reenviar código'}
              </button>
            </form>

            <div className="text-center text-sm">
              <Link to="/conta" className="font-semibold text-[#0A58CA]">
                Voltar para o login
              </Link>
            </div>

            <div className="rounded-2xl bg-white border border-slate-200 p-4 flex items-start gap-3 text-xs text-slate-600">
              <ShieldCheck className="w-5 h-5 text-[#0A58CA] shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Ao redefinir a senha, as sessões abertas em outros dispositivos serão encerradas.
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
