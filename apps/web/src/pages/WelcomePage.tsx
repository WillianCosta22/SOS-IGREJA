import { LifeBuoy, ShieldCheck, WifiOff, Wrench } from 'lucide-react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';

export function WelcomePage() {
  const navigate = useNavigate();
  const { isAuthenticated } = useApp();

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="min-h-dvh hero-gradient flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-md flex flex-col justify-between min-h-[calc(100dvh-2rem)] sm:min-h-[680px] text-white py-8 px-4 sm:px-6">
        {/* Top brand header */}
        <div className="flex items-center gap-3.5 mt-4">
          <div className="w-14 h-14 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center backdrop-blur-sm shrink-0">
            <LifeBuoy className="w-7 h-7 text-white" strokeWidth={2.2} />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight leading-none">SOS Igreja</h1>
            <p className="text-sm text-blue-100/90 mt-1">Apoio técnico para equipes de igreja</p>
          </div>
        </div>

        {/* Hero message */}
        <div className="my-10 space-y-6">
          <div className="space-y-4">
            <h2 className="text-[32px] sm:text-4xl font-bold leading-[1.15] tracking-tight">
              Um problema técnico no meio do culto? Vamos resolver juntos.
            </h2>
            <p className="text-base text-blue-100/90 leading-relaxed">
              Apoio técnico para sua igreja, na hora em que você precisa.
            </p>
          </div>

          <ul className="space-y-4 pt-2">
            <li className="flex items-start gap-3.5">
              <Wrench className="w-5 h-5 text-blue-200 mt-0.5 shrink-0" />
              <span className="text-[15px] text-blue-50 leading-snug">
                Orientações passo a passo para cada setor da igreja.
              </span>
            </li>
            <li className="flex items-start gap-3.5">
              <WifiOff className="w-5 h-5 text-blue-200 mt-0.5 shrink-0" />
              <span className="text-[15px] text-blue-50 leading-snug">
                Funciona mesmo sem internet, direto no seu celular.
              </span>
            </li>
            <li className="flex items-start gap-3.5">
              <ShieldCheck className="w-5 h-5 text-blue-200 mt-0.5 shrink-0" />
              <span className="text-[15px] text-blue-50 leading-snug">
                Linguagem simples, sem termos técnicos complicados.
              </span>
            </li>
          </ul>
        </div>

        {/* Actions */}
        <div className="space-y-3 pb-2">
          <button
            type="button"
            onClick={() => navigate('/conta?tab=login')}
            className="w-full h-[54px] rounded-2xl bg-[#EEF3F9] hover:bg-white text-[#102A4C] font-bold text-base transition cursor-pointer shadow-sm active:scale-[0.99]"
          >
            Entrar na minha conta
          </button>
          <button
            type="button"
            onClick={() => navigate('/conta?tab=register')}
            className="w-full h-[54px] rounded-2xl border border-white/40 hover:bg-white/10 text-white font-semibold text-base transition cursor-pointer active:scale-[0.99]"
          >
            Criar conta gratuita
          </button>
          <p className="text-center text-xs text-blue-100/80 pt-2 leading-relaxed">
            Seu login fica salvo neste dispositivo (inclusive offline) até você sair da conta.
          </p>
        </div>
      </div>
    </div>
  );
}
