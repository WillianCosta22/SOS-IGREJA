import { ArrowLeft, MailCheck, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import {
 ApiError,
 getRetryAfterSeconds,
 resendVerification,
 setStoredTokens,
 verifyEmail,
} from '../services/api';
import {
 resetLocalDataIfDifferentUser,
 saveAuthenticatedProfile,
 shouldChooseChurch,
} from '../utils/auth-session';

const RESEND_SECONDS = 60;

export function VerifyEmailPage() {
 const navigate = useNavigate();
 const [searchParams] = useSearchParams();
 const { updateProfile, triggerSync } = useApp();

 const emailFromUrl = (searchParams.get('email') ?? '').trim().toLowerCase();
 const codeFromUrl = (searchParams.get('code') ?? '').replace(/\D/g, '').slice(0, 6);

 const [email, setEmail] = useState(emailFromUrl);
 const [code, setCode] = useState(codeFromUrl);
 const [loading, setLoading] = useState(false);
 const [resending, setResending] = useState(false);
 const [error, setError] = useState('');
 const [alreadyVerified, setAlreadyVerified] = useState(false);
 const [infoMsg, setInfoMsg] = useState(
 emailFromUrl ? 'Enviamos um código de 6 dígitos para o seu e-mail. Ele vale por 30 minutos.' : '',
  );
 const [countdown, setCountdown] = useState(emailFromUrl && !codeFromUrl ? RESEND_SECONDS : 0);
 const autoSubmitted = useRef(false);

 useEffect(() => {
 if (countdown <= 0) return;
 const timer = setTimeout(() => setCountdown((c) => Math.max(0, c - 1)), 1000);
 return () => clearTimeout(timer);
  }, [countdown]);

 const submit = useCallback(
 async (emailValue: string, codeValue: string) => {
 setError('');
 setAlreadyVerified(false);
 if (!emailValue.trim()) {
 setError('Informe o e-mail usado no cadastro.');
 return;
      }
 if (!/^\d{6}$/.test(codeValue)) {
 setError('Digite o código de 6 dígitos enviado por e-mail.');
 return;
      }
 setLoading(true);
 try {
 const auth = await verifyEmail(emailValue.trim().toLowerCase(), codeValue);
 setStoredTokens(auth.accessToken, auth.refreshToken);
 await resetLocalDataIfDifferentUser(auth.user.id);

 if (await shouldChooseChurch(auth)) {
          // Sessão salva; a tela de conta mostra a escolha de igreja.
 await saveAuthenticatedProfile(auth, null, (patch) =>
 updateProfile(patch as Parameters<typeof updateProfile>[0]),
          );
 navigate('/conta', { replace: true });
 return;
        }

 const church = auth.churches[0] ?? null;
 await saveAuthenticatedProfile(auth, church, (patch) =>
 updateProfile(patch as Parameters<typeof updateProfile>[0]),
        );
 void triggerSync(true);
 navigate('/', { replace: true });
      } catch (err) {
 if (err instanceof ApiError && err.code === 'EMAIL_ALREADY_VERIFIED') {
 setAlreadyVerified(true);
        }
 setError(err instanceof Error ? err.message : 'Não foi possível confirmar o e-mail.');
      } finally {
 setLoading(false);
      }
    },
    [navigate, triggerSync, updateProfile],
  );

  // Link do e-mail traz e-mail + código: confirma automaticamente uma única vez.
 useEffect(() => {
 if (autoSubmitted.current) return;
 if (emailFromUrl && /^\d{6}$/.test(codeFromUrl)) {
 autoSubmitted.current = true;
 void submit(emailFromUrl, codeFromUrl);
    }
  }, [emailFromUrl, codeFromUrl, submit]);

 async function handleResend() {
 setError('');
 setInfoMsg('');
 if (!email.trim()) {
 setError('Informe o e-mail usado no cadastro.');
 return;
    }
 setResending(true);
 try {
 const res = await resendVerification(email.trim().toLowerCase());
 setInfoMsg(
 res.emailDelivered === false
          ? 'Geramos um novo código, mas não foi possível enviar o e-mail agora. Tente novamente em instantes.'
          : 'Enviamos um novo código para o seu e-mail. O código anterior não vale mais.',
      );
 setCode('');
 setCountdown(RESEND_SECONDS);
    } catch (err) {
 const retry = getRetryAfterSeconds(err);
 if (retry) setCountdown(retry);
 setError(err instanceof Error ? err.message : 'Não foi possível reenviar o código.');
    } finally {
 setResending(false);
    }
  }

 return (
    <div className="min-h-dvh bg-[#FAF8FD]">
      <header className="flex items-center gap-3 px-4 py-4 bg-white border-b border-[#E1E2EC] sticky top-0 z-10">
        <button
 type="button"
 aria-label="Voltar"
 onClick={() => navigate('/conta')}
 className="w-9 h-9 rounded-[10px] flex items-center justify-center text-[#001840] hover:bg-[#F5F3F7] cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-lg font-bold text-[#1B1B1F] leading-tight">Confirmar e-mail</h1>
          <p className="text-xs text-[#44464F]">Digite o código de 6 dígitos que enviamos</p>
        </div>
      </header>

      <div className="w-full max-w-md mx-auto px-4 py-6 space-y-5">
        <div className="flex items-start gap-3 rounded-[14px] bg-white border border-[#E1E2EC] p-4">
          <MailCheck className="w-6 h-6 text-[#001840] shrink-0 mt-0.5" />
          <p className="text-sm text-[#44464F] leading-relaxed">
 Para ativar sua conta, confirme seu e-mail. Você também pode tocar no link que enviamos
 na mensagem.
          </p>
        </div>

        {error && (
          <div className="rounded-[10px] bg-red-50 border border-red-200 p-3 text-sm text-red-700 font-medium space-y-2">
            <p>{error}</p>
            {alreadyVerified && (
              <Link to="/conta" className="inline-block font-bold text-[#001840] underline">
 Ir para o login
              </Link>
            )}
          </div>
        )}
        {infoMsg && (
          <div className="rounded-[10px] bg-[#F5F3F7] border border-[#BFDBFE] p-3 text-sm text-[#001840] font-medium">
            {infoMsg}
          </div>
        )}

        <form
 onSubmit={(e) => {
 e.preventDefault();
 void submit(email, code);
          }}
 className="rounded-[14px] bg-white border border-[#E1E2EC] p-5 space-y-4 "
        >
          <div className="space-y-1.5">
            <label htmlFor="verify-email" className="text-sm font-semibold text-[#1B1B1F]">
 E-mail
            </label>
            <input
 id="verify-email"
 type="email"
 required
 autoComplete="email"
 value={email}
 onChange={(e) => setEmail(e.target.value)}
 placeholder="voce@suaigreja.org"
 className="w-full h-12 px-4 rounded-[10px] border border-[#E1E2EC] text-sm focus:outline-none focus:ring-2 focus:ring-[#001840]/30"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="verify-code" className="text-sm font-semibold text-[#1B1B1F]">
 Código de 6 dígitos
            </label>
            <input
 id="verify-code"
 type="text"
 inputMode="numeric"
 autoComplete="one-time-code"
 pattern="[0-9]*"
 maxLength={6}
 value={code}
 onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
 placeholder="000000"
 className="w-full h-14 px-4 rounded-[10px] border border-[#E1E2EC] text-center text-2xl font-bold tracking-[0.5em] focus:outline-none focus:ring-2 focus:ring-[#001840]/30"
            />
          </div>

          <button
 type="submit"
 disabled={loading}
 className="w-full h-12 rounded-[10px] bg-[#001840] hover:bg-[#162D59] text-white font-semibold text-base transition cursor-pointer disabled:opacity-60"
          >
            {loading ? 'Confirmando...' : 'Confirmar e-mail'}
          </button>

          <button
 type="button"
 disabled={resending || countdown > 0}
 onClick={() => void handleResend()}
 className="w-full h-11 rounded-[10px] border border-[#E1E2EC] bg-white hover:bg-[#FAF8FD] text-[#001840] font-semibold text-sm cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {resending
              ? 'Reenviando...'
              : countdown > 0
                ? 'Reenviar código em ' + countdown + 's'
                : 'Reenviar código'}
          </button>
        </form>

        <div className="text-center text-sm">
          <Link to="/conta" className="font-semibold text-[#001840]">
 Voltar para o login
          </Link>
        </div>

        <div className="rounded-[14px] bg-white border border-[#E1E2EC] p-4 flex items-start gap-3 text-xs text-[#44464F]">
          <ShieldCheck className="w-5 h-5 text-[#001840] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
 Não encontrou o e-mail? Confira a caixa de spam ou lixo eletrônico. O código vale por 30
 minutos.
          </p>
        </div>
      </div>
    </div>
  );
}
