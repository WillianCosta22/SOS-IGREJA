import { Building2, Camera, Loader2, Trash2, User } from 'lucide-react';
import { useRef, useState } from 'react';
import { compressImageFile } from '../utils/image';

interface ImageUploadFieldProps {
  value: string | null | undefined;
  onChange: (nextValue: string | null) => Promise<void> | void;
  variant: 'avatar' | 'logo';
  fallbackText?: string;
  label?: string;
  helperText?: string;
  disabled?: boolean;
  compact?: boolean;
}

export function ImageUploadField({
  value,
  onChange,
  variant,
  fallbackText,
  label,
  helperText,
  disabled = false,
  compact = false,
}: ImageUploadFieldProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const isAvatar = variant === 'avatar';
  const sizeClass = compact ? 'w-14 h-14' : 'w-16 h-16';
  const shapeClass = isAvatar ? 'rounded-full' : 'rounded-2xl';
  const initial = (fallbackText || (isAvatar ? 'S' : 'I')).trim().charAt(0).toUpperCase();

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError('');
    setBusy(true);
    try {
      const compressed = await compressImageFile(file, {
        maxSize: 256,
        cropSquare: isAvatar,
      });
      await onChange(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível enviar a imagem.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove() {
    setError('');
    setBusy(true);
    try {
      await onChange(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível remover a imagem.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      {label && <div className="text-sm font-semibold text-[#0F172A]">{label}</div>}
      <div className="flex items-center gap-3.5">
        <div
          className={`${sizeClass} ${shapeClass} bg-[#EAF2FC] border border-slate-200 text-[#102A4C] font-bold text-xl flex items-center justify-center overflow-hidden shrink-0 relative`}
        >
          {value ? (
            <img
              src={value}
              alt={isAvatar ? 'Foto de perfil' : 'Logo da igreja'}
              className="w-full h-full object-cover"
            />
          ) : isAvatar ? (
            fallbackText ? (
              <span>{initial}</span>
            ) : (
              <User className="w-6 h-6 text-[#102A4C]" />
            )
          ) : (
            <Building2 className="w-6 h-6 text-[#102A4C]" />
          )}
          {busy && (
            <div className="absolute inset-0 bg-white/75 flex items-center justify-center">
              <Loader2 className="w-5 h-5 text-[#0A58CA] animate-spin" />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={disabled || busy}
            onChange={(e) => void handleFileSelect(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={disabled || busy}
            onClick={() => inputRef.current?.click()}
            className="h-9 px-3 rounded-xl bg-[#EAF2FC] hover:bg-[#dce9fa] text-[#0A58CA] font-semibold text-xs inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
          >
            <Camera className="w-3.5 h-3.5" />
            {value ? (isAvatar ? 'Trocar foto' : 'Trocar logo') : isAvatar ? 'Enviar foto' : 'Enviar logo'}
          </button>

          {value && (
            <button
              type="button"
              disabled={disabled || busy}
              onClick={() => void handleRemove()}
              className="h-9 px-3 rounded-xl border border-slate-200 hover:bg-red-50 hover:border-red-200 hover:text-red-700 text-slate-600 font-semibold text-xs inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Remover
            </button>
          )}
        </div>
      </div>
      {helperText && <p className="text-xs text-slate-500">{helperText}</p>}
      {error && <p className="text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}
