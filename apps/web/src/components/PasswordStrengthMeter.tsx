import { evaluatePasswordStrength } from '@sos-igreja/shared';
import { ShieldAlert, ShieldCheck } from 'lucide-react';

/**
 * Indicador informativo de força de senha (apenas aviso; nunca bloqueia o envio).
 */
export function PasswordStrengthMeter({ password }: { password: string }) {
  if (!password) return null;

  const strength = evaluatePasswordStrength(password);

  const activeSegments =
    strength.level === 'strong' ? 3 : strength.level === 'medium' ? 2 : 1;

  const barColor =
    strength.level === 'strong'
      ? 'bg-emerald-500'
      : strength.level === 'medium'
        ? 'bg-amber-500'
        : 'bg-red-500';

  const textColor =
    strength.level === 'strong'
      ? 'text-[#137333]'
      : strength.level === 'medium'
        ? 'text-amber-700'
        : 'text-red-700';

  return (
    <div className="pt-1.5 space-y-1.5" aria-live="polite">
      <div className="flex items-center gap-1.5">
        {[1, 2, 3].map((seg) => (
          <div
            key={seg}
            className={`h-1.5 flex-1 rounded-full transition-colors ${
              seg <= activeSegments ? barColor : 'bg-slate-200'
            }`}
          />
        ))}
      </div>
      <div className={`flex items-start gap-1.5 text-xs ${textColor}`}>
        {strength.level === 'strong' ? (
          <ShieldCheck className="w-3.5 h-3.5 mt-0.5 shrink-0" />
        ) : (
          <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" />
        )}
        <p className="leading-snug">
          <span className="font-semibold">Força da senha: {strength.label}.</span>{' '}
          {strength.feedback}
        </p>
      </div>
    </div>
  );
}
