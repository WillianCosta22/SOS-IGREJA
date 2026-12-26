import { describe, expect, it } from 'vitest';
import { evaluatePasswordStrength } from './password-strength.js';

describe('evaluatePasswordStrength', () => {
  it('classifica senhas simples ou triviais como fracas', () => {
    expect(evaluatePasswordStrength('12345678').level).toBe('weak');
    expect(evaluatePasswordStrength('aaaaaaaa').level).toBe('weak');
    expect(evaluatePasswordStrength('abcdefgh').level).toBe('weak');
    expect(evaluatePasswordStrength('senha123').level).toBe('weak');
    expect(evaluatePasswordStrength('12345678').label).toBe('Fraca');
  });

  it('classifica senhas razoáveis como médias', () => {
    const res = evaluatePasswordStrength('igreja2026');
    expect(res.level).toBe('medium');
    expect(res.label).toBe('Média');
  });

  it('classifica senhas longas e variadas como fortes', () => {
    const res = evaluatePasswordStrength('SomIgreja#2026!');
    expect(res.level).toBe('strong');
    expect(res.label).toBe('Forte');
  });
});
