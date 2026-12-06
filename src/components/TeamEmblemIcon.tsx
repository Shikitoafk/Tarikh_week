import React from 'react';
import {
  BookOpen,
  Compass,
  Crown,
  Feather,
  Flame,
  Gem,
  Moon,
  Mountain,
  Shield,
  Sparkles,
  Star,
  Sun,
} from 'lucide-react';
import type { TeamEmblemId } from '../types/game';

interface TeamEmblemIconProps {
  emblem?: TeamEmblemId | string;
  color?: string;
  className?: string;
}

export const TeamEmblemIcon: React.FC<TeamEmblemIconProps> = ({
  emblem = 'sun',
  color,
  className = 'h-4 w-4',
}) => {
  const style = color ? { color } : undefined;

  switch (emblem) {
    case 'eagle':
      return <Feather className={className} style={style} />;
    case 'horse':
      return <Sparkles className={className} style={style} />;
    case 'shield':
      return <Shield className={className} style={style} />;
    case 'crown':
      return <Crown className={className} style={style} />;
    case 'flame':
      return <Flame className={className} style={style} />;
    case 'star':
      return <Star className={className} style={style} />;
    case 'compass':
      return <Compass className={className} style={style} />;
    case 'book':
      return <BookOpen className={className} style={style} />;
    case 'mountain':
      return <Mountain className={className} style={style} />;
    case 'crescent':
      return <Moon className={className} style={style} />;
    case 'diamond':
      return <Gem className={className} style={style} />;
    case 'sun':
    default:
      return <Sun className={className} style={style} />;
  }
};
