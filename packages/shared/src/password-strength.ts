export type PasswordStrengthLevel = 'weak' | 'medium' | 'strong';

export interface PasswordStrengthResult {
  level: PasswordStrengthLevel;
  label: 'Fraca' | 'Média' | 'Forte';
  score: number; // 0..4
  feedback: string;
}

const COMMON_WEAK_PATTERNS = [
  /^\d+$/, // apenas números (ex.: 12345678)
  /^(.)\1+$/, // mesmo caractere repetido (ex.: aaaaaaaa)
  /^(123456|12345678|123456789|qwerty|qwerty123|password|password123|senha|senha123|admin|admin123)$/i,
];

/**
 * Avalia a força de uma senha apenas para aviso informativo (nunca bloqueia o cadastro).
 */
export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const value = password ?? '';
  if (!value) {
    return {
      level: 'weak',
      label: 'Fraca',
      score: 0,
      feedback:
        'Senha fraca — recomendamos misturar letras maiúsculas, números ou símbolos, mas você pode continuar assim mesmo se preferir.',
    };
  }

  const hasLower = /[a-z]/.test(value);
  const hasUpper = /[A-Z]/.test(value);
  const hasDigit = /\d/.test(value);
  const hasSymbol = /[^a-zA-Z0-9]/.test(value);
  const varietyCount = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;
  const isTrivial = COMMON_WEAK_PATTERNS.some((rx) => rx.test(value));

  let score = 0;
  if (value.length >= 8) score += 1;
  if (value.length >= 12) score += 1;
  if (varietyCount >= 2) score += 1;
  if (varietyCount >= 3) score += 1;
  if (hasSymbol && value.length >= 10) score += 1;

  if (isTrivial || value.length < 8) {
    score = Math.min(score, 1);
  }

  if (score <= 1 || varietyCount <= 1) {
    return {
      level: 'weak',
      label: 'Fraca',
      score: 1,
      feedback:
        'Senha fraca — recomendamos misturar letras maiúsculas, números ou símbolos, mas você pode continuar assim mesmo se preferir.',
    };
  }

  if (score >= 4 && value.length >= 10 && varietyCount >= 3) {
    return {
      level: 'strong',
      label: 'Forte',
      score: 4,
      feedback: 'Boa senha! Combinação forte e segura.',
    };
  }

  return {
    level: 'medium',
    label: 'Média',
    score: 2,
    feedback: 'Senha média — adicionar símbolos ou mais caracteres deixa sua conta ainda mais segura.',
  };
}
