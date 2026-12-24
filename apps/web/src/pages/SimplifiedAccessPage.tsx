import { ArrowLeft, Info, User, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';

export function SimplifiedAccessPage() {
  const { profile, updateProfile } = useApp();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [churchName, setChurchName] = useState(profile.churchName);
  const [saving, setSaving] = useState(false);

  async function handleContinue(skipFields = false) {
    setSaving(true);
    try {
      await updateProfile({
        displayName: skipFields ? '' : displayName.trim(),
        churchName: skipFields ? '' : churchName.trim(),
        mode: 'simplified',
        onboardingCompleted: true,
      });
      navigate('/', { replace: true });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-dvh bg-[#F7F9FC] flex flex-col">
      <div className="w-full max-w-md mx-auto flex-1 flex flex-col bg-white sm:bg-transparent">
        {/* Top bar */}
        <header className="flex items-center gap-3 px-4 py-4 bg-white border-b border-slate-200 sticky top-0 z-10">
          <button
            type="button"
            aria-label="Voltar"
            onClick={() => navigate('/boas-vindas')}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[#102A4C] hover:bg-slate-100 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-lg font-bold text-[#0F172A] leading-tight">Acesso simplificado</h1>
            <p className="text-xs text-slate-500">Informações opcionais</p>
          </div>
        </header>

        <div className="p-4 sm:p-6 space-y-5 flex-1">
          {/* Info box */}
          <div className="rounded-2xl bg-[#EAF2FC] border border-[#C7DCF7] p-4 flex items-start gap-3">
            <Info className="w-5 h-5 text-[#0A58CA] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-[#102A4C]">Como funciona este acesso</h2>
              <p className="text-sm text-slate-700 leading-relaxed">
                O acesso simplificado permite consultar orientações e registrar diagnósticos neste
                dispositivo, sem cadastro. Você pode preencher seus dados agora ou depois.
              </p>
            </div>
          </div>

          {/* Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleContinue(false);
            }}
            className="space-y-5"
          >
            <div className="space-y-2">
              <label htmlFor="displayName" className="block text-sm font-semibold text-[#0F172A]">
                Nome ou apelido (opcional)
              </label>
              <input
                id="displayName"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ex.: Equipe de Mídia"
                maxLength={80}
                className="w-full h-12 px-4 rounded-xl bg-white border border-slate-200 text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30 focus:border-[#0A58CA]"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="churchName" className="block text-sm font-semibold text-[#0F172A]">
                Nome da igreja (opcional)
              </label>
              <input
                id="churchName"
                type="text"
                value={churchName}
                onChange={(e) => setChurchName(e.target.value)}
                placeholder="Ex.: Primeira Igreja Batista"
                maxLength={140}
                className="w-full h-12 px-4 rounded-xl bg-white border border-slate-200 text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30 focus:border-[#0A58CA]"
              />
            </div>

            {/* Offline privacy notice */}
            <div className="rounded-2xl bg-[#F1F5F9] border border-slate-200 p-4 flex items-start gap-3">
              <WifiOff className="w-5 h-5 text-[#0A58CA] shrink-0 mt-0.5" />
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                No acesso simplificado, suas informações e registros ficam armazenados somente neste
                dispositivo. Isso não significa autenticação em uma conta de igreja.
              </p>
            </div>

            <div className="space-y-3 pt-2">
              <button
                type="submit"
                disabled={saving}
                className="w-full h-[52px] rounded-xl bg-[#102A4C] hover:bg-[#1a3d6e] disabled:opacity-60 text-white font-semibold text-base flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <User className="w-4 h-4" />
                {saving ? 'Abrindo...' : 'Continuar'}
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => void handleContinue(true)}
                className="w-full h-11 rounded-xl text-[#102A4C] hover:bg-slate-100 font-semibold text-sm transition cursor-pointer"
              >
                Preencher depois
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
