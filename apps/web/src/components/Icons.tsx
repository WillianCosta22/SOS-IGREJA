import {
  Activity,
  AlertTriangle,
  AudioLines,
  BatteryCharging,
  Cable,
  Camera,
  Eye,
  Gauge,
  Headphones,
  HelpCircle,
  KeyRound,
  Layers,
  Lightbulb,
  Monitor,
  Plug,
  Power,
  Projector,
  Radio,
  Router,
  ShieldAlert,
  SlidersHorizontal,
  Sun,
  Video,
  Volume2,
  VolumeX,
  Wifi,
  Wrench,
} from 'lucide-react';

export function DynamicIcon({
  name,
  className = 'w-5 h-5',
}: {
  name: string;
  className?: string;
}) {
  switch (name) {
    case 'audio-lines':
      return <AudioLines className={className} />;
    case 'radio':
      return <Radio className={className} />;
    case 'projector':
      return <Projector className={className} />;
    case 'camera':
      return <Camera className={className} />;
    case 'lightbulb':
      return <Lightbulb className={className} />;
    case 'wifi':
      return <Wifi className={className} />;
    case 'power':
      return <Power className={className} />;
    case 'battery':
      return <BatteryCharging className={className} />;
    case 'cable':
      return <Cable className={className} />;
    case 'sliders':
      return <SlidersHorizontal className={className} />;
    case 'gauge':
      return <Gauge className={className} />;
    case 'volume':
      return <Volume2 className={className} />;
    case 'volume-x':
      return <VolumeX className={className} />;
    case 'alert-triangle':
      return <AlertTriangle className={className} />;
    case 'plug':
      return <Plug className={className} />;
    case 'activity':
      return <Activity className={className} />;
    case 'headphones':
      return <Headphones className={className} />;
    case 'eye':
      return <Eye className={className} />;
    case 'video':
      return <Video className={className} />;
    case 'monitor':
      return <Monitor className={className} />;
    case 'key':
      return <KeyRound className={className} />;
    case 'layers':
      return <Layers className={className} />;
    case 'router':
      return <Router className={className} />;
    case 'sun':
      return <Sun className={className} />;
    case 'shield-alert':
      return <ShieldAlert className={className} />;
    case 'wrench':
      return <Wrench className={className} />;
    default:
      return <HelpCircle className={className} />;
  }
}
