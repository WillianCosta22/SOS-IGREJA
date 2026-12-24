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

export function OccurrenceStatusBadge({
  status,
  className = '',
}: {
  status: OccurrenceStatus;
  className?: string;
}) {
  const styles: Record<OccurrenceStatus, string> = {
    em_andamento: 'bg-[#D98A00] text-white',
    nao_resolvido: 'bg-[#C81E1E] text-white',
    resolvido: 'bg-[#198754] text-white',
    em_acompanhamento: 'bg-[#0A58CA] text-white',
    ajuda_especializada: 'bg-[#475569] text-white',
    cancelada: 'bg-slate-200 text-slate-700',
  };

  const icon = (() => {
    switch (status) {
      case 'resolvido':
        return <CheckCircle2 className="w-3.5 h-3.5" />;
      case 'nao_resolvido':
        return <XCircle className="w-3.5 h-3.5" />;
      case 'em_andamento':
      case 'em_acompanhamento':
        return <Clock className="w-3.5 h-3.5" />;
      case 'ajuda_especializada':
        return <AlertCircle className="w-3.5 h-3.5" />;
      case 'cancelada':
        return <Ban className="w-3.5 h-3.5" />;
    }
  })();

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${styles[status]} ${className}`}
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
      style: 'bg-[#E6F4EA] text-[#137333] border-[#CEEAD6]',
      icon: <Wifi className="w-3.5 h-3.5" />,
    },
    sincronizado: {
      label: 'Sincronizado',
      style: 'bg-[#E6F4EA] text-[#137333] border-[#CEEAD6]',
      icon: <CheckCircle2 className="w-3.5 h-3.5" />,
    },
    offline: {
      label: 'Disponível offline',
      style: 'bg-[#FDF6E7] text-[#9A5B00] border-[#F3DFB5]',
      icon: <WifiOff className="w-3.5 h-3.5" />,
    },
    pendente: {
      label: pendingCount > 0 ? `${pendingCount} alteraç${pendingCount === 1 ? 'ão pendente' : 'ões pendentes'}` : 'Alterações pendentes',
      style: 'bg-[#EAF2FC] text-[#0A58CA] border-[#BFDBFE]',
      icon: <CloudUpload className="w-3.5 h-3.5" />,
    },
    sincronizando: {
      label: 'Sincronizando',
      style: 'bg-[#EAF2FC] text-[#0A58CA] border-[#BFDBFE]',
      icon: <RefreshCw className="w-3.5 h-3.5 animate-spin" />,
    },
    falha: {
      label: 'Falha ao sincronizar',
      style: 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]',
      icon: <AlertCircle className="w-3.5 h-3.5" />,
    },
  };

  const current = config[indicator];
  const Comp = onClick ? 'button' : 'span';
  return (
    <Comp
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border transition ${current.style} ${onClick ? 'cursor-pointer hover:opacity-90' : ''}`}
    >
      {current.icon}
      {current.label}
    </Comp>
  );
}
