import { ArrowLeft, KeyRound } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { forgotPassword } from '../services/api';

export function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState((searchParams.get('email') ?? '').trim().toLowerCase());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const normalized = email.trim().toLowerCase();
    setLoading(true);
    try {
      const res = await forgotPassword(normalized);
      navigate(
        '/redefinir-senha?email=' + encodeURIComponent(normalized) + '&enviado=1',
        { replace: true, state: { message: res.message } },
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível solicitar a recuperação.');
    } finally {
      setLoading(false);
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
          <h1 className="text-lg font-bold text-[#0F172A] leading-tight">Esqueci minha senha</h1>
          <p className="text-xs text-slate-500">Enviaremos um código para o seu e-mail</p>
        </div>
      </header>

      <div className="w-full max-w-md mx-auto px-4 py-6 space-y-5">
        <div className="flex items-start gap-3 rounded-2xl bg-white border border-slate-200 p-4">
          <KeyRound className="w-6 h-6 text-[#0A58CA] shrink-0 mt-0.5" />
          <p className="text-sm text-slate-600 leading-relaxed">
            Informe o e-mail da sua conta. Se ele estiver cadastrado, você receberá um código de 6
            dígitos para criar uma nova senha.
          </p>
        </div>

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700 font-medium">
            {error}
          </div>
        )}

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs"
        >
          <div className="space-y-1.5">
            <label htmlFor="forgot-email" className="text-sm font-semibold text-[#0F172A]">
              E-mail
            </label>
            <input
              id="forgot-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="voce@suaigreja.org"
              className="w-full h-12 px-4 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full h-12 rounded-xl bg-[#102A4C] hover:bg-[#1a3d6e] text-white font-semibold text-base transition cursor-pointer disabled:opacity-60"
          >
            {loading ? 'Enviando...' : 'Enviar código de recuperação'}
          </button>
        </form>

        <div className="text-center text-sm space-y-2">
          <div>
            <Link
              to={'/redefinir-senha' + (email ? '?email=' + encodeURIComponent(email.trim().toLowerCase()) : '')}
              className="font-semibold text-[#0A58CA]"
            >
              Já tenho um código
            </Link>
          </div>
          <div>
            <Link to="/conta" className="font-semibold text-slate-600">
              Voltar para o login
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
