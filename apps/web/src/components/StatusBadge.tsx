import {
  OCCURRENCE_STATUS_LABELS,
  type NetworkSyncIndicator,
  type OccurrenceStatus,
} from '@sos-igreja/shared';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Clock,
  CloudUpload,
  RefreshCw,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import type React from 'react';

export function OccurrenceStatusBadge({
  status,
  className = '',
}: {
  status: OccurrenceStatus;
  className?: string;
}) {
  const styles: Record<OccurrenceStatus, string> = {
    em_andamento: 'bg-[#FEF3C7] text-[#78350F]',
    nao_resolvido: 'bg-[#FFDAD6] text-[#93000A]',
    resolvido: 'bg-[#DCFCE7] text-[#14532D]',
    em_acompanhamento: 'bg-[#EEF2FB] text-[#001840]',
    ajuda_especializada: 'bg-[#FFEDE8] text-[#5F1600]',
    cancelada: 'bg-[#EFEDF2] text-[#44464F]',
  };

  const icon = (() => {
    switch (status) {
      case 'resolvido':
        return <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />;
      case 'nao_resolvido':
        return <XCircle className="w-3.5 h-3.5 shrink-0" />;
      case 'em_andamento':
      case 'em_acompanhamento':
        return <Clock className="w-3.5 h-3.5 shrink-0" />;
      case 'ajuda_especializada':
        return <AlertCircle className="w-3.5 h-3.5 shrink-0" />;
      case 'cancelada':
        return <Ban className="w-3.5 h-3.5 shrink-0" />;
    }
  })();

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${styles[status]} ${className}`}
    >
      {icon}
      {OCCURRENCE_STATUS_LABELS[status]}
    </span>
  );
}

export function ConnectivityBadge({
  indicator,
  pendingCount = 0,
  onClick,
}: {
  indicator: NetworkSyncIndicator;
  pendingCount?: number;
  onClick?: () => void;
}) {
  const config: Record<NetworkSyncIndicator, { label: string; style: string; icon: React.ReactNode }> = {
    conectado: {
      label: 'Conectado',
      style: 'bg-[#DCFCE7] text-[#14532D]',
      icon: <Wifi className="w-3.5 h-3.5 shrink-0" />,
    },
    sincronizado: {
      label: 'Sincronizado',
      style: 'bg-[#DCFCE7] text-[#14532D]',
      icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />,
    },
    offline: {
      label: 'Disponível offline',
      style: 'bg-[#FEF3C7] text-[#78350F]',
      icon: <WifiOff className="w-3.5 h-3.5 shrink-0" />,
    },
    pendente: {
      label:
        pendingCount > 0
          ? `${pendingCount} alteraç${pendingCount === 1 ? 'ão pendente' : 'ões pendentes'}`
          : 'Alterações pendentes',
      style: 'bg-[#EEF2FB] text-[#001840]',
      icon: <CloudUpload className="w-3.5 h-3.5 shrink-0" />,
    },
    sincronizando: {
      label: 'Sincronizando',
      style: 'bg-[#EEF2FB] text-[#001840]',
      icon: <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />,
    },
    falha: {
      label: 'Falha ao sincronizar',
      style: 'bg-[#FFDAD6] text-[#93000A]',
      icon: <AlertCircle className="w-3.5 h-3.5 shrink-0" />,
    },
  };

  const current = config[indicator];
  const Comp = onClick ? 'button' : 'span';
  return (
    <Comp
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      role="status"
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold transition-opacity ${current.style} ${onClick ? 'cursor-pointer hover:opacity-85' : ''}`}
    >
      {current.icon}
      <span>{current.label}</span>
    </Comp>
  );
}
