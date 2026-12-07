import React from 'react';
import {
  Award,
  BookOpen,
  Compass,
  Globe,
  Landmark,
  Music2,
  Scale,
  Sparkles,
  Sun,
  Trophy,
} from 'lucide-react';
import type { CategoryId } from '../types/game';

interface QuestionVisualBadgeProps {
  questionId: string;
  category: CategoryId;
}

/**
 * Thematic editorial illustration shown ONLY AFTER answer reveal so it never spoils the question.
 */
export const QuestionVisualBadge: React.FC<QuestionVisualBadgeProps> = ({
  questionId,
  category,
}) => {
  if (questionId === 'A01') {
    // 32-ray golden sun emblem for Kazakhstan State Flag
    return (
      <div
        className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-[#E9BC64]/45 bg-[#091326]/80 shadow-inner"
        title="32 шапақ"
      >
        <svg viewBox="0 0 64 64" className="h-12 w-12" fill="none">
          <circle cx="32" cy="32" r="11" fill="#E9BC64" />
          {Array.from({ length: 32 }).map((_, i) => {
            const angle = (i * Math.PI * 2) / 32;
            const x1 = 32 + Math.cos(angle) * 14;
            const y1 = 32 + Math.sin(angle) * 14;
            const x2 = 32 + Math.cos(angle) * 24;
            const y2 = 32 + Math.sin(angle) * 24;
            return (
              <line
                key={i}
                x1={x1.toFixed(1)}
                y1={y1.toFixed(1)}
                x2={x2.toFixed(1)}
                y2={y2.toFixed(1)}
                stroke="#E9BC64"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            );
          })}
        </svg>
      </div>
    );
  }

  if (questionId === 'G01') {
    return (
      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-[#10C5C7]/40 bg-[#091326]/80">
        <svg viewBox="0 0 48 48" className="h-10 w-10" fill="none">
          <circle cx="24" cy="24" r="17" stroke="#10C5C7" strokeWidth="1.5" />
          <ellipse cx="24" cy="24" rx="8" ry="17" stroke="#10C5C7" strokeWidth="1" strokeOpacity="0.55" />
          <line x1="5" y1="24" x2="43" y2="24" stroke="#E9BC64" strokeWidth="2.2" />
        </svg>
      </div>
    );
  }

  if (questionId === 'W06') {
    return (
      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-[#E9BC64]/40 bg-[#091326]/80">
        <svg viewBox="0 0 48 48" className="h-10 w-10" fill="none">
          <polygon points="24,8 42,38 6,38" stroke="#E9BC64" strokeWidth="1.6" fill="#E9BC64" fillOpacity="0.12" />
          <line x1="24" y1="8" x2="29" y2="38" stroke="#E9BC64" strokeWidth="1.1" strokeOpacity="0.7" />
        </svg>
      </div>
    );
  }

  if (questionId === 'A05') {
    return (
      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-[#10C5C7]/45 bg-[#091326]/80">
        <svg viewBox="0 0 48 48" className="h-10 w-10" fill="none">
          <circle cx="24" cy="24" r="16" stroke="#10C5C7" strokeWidth="1.8" />
          <ellipse cx="24" cy="24" rx="16" ry="6" stroke="#E9BC64" strokeWidth="1.2" />
          <ellipse cx="24" cy="24" rx="6" ry="16" stroke="#10C5C7" strokeWidth="1.1" strokeOpacity="0.6" />
        </svg>
      </div>
    );
  }

  const iconMap: Record<string, React.ReactNode> = {
    W01: <Compass className="h-6 w-6 text-[#10C5C7]" />,
    W02: <Compass className="h-6 w-6 text-[#10C5C7]" />,
    W03: <Compass className="h-6 w-6 text-[#10C5C7]" />,
    W04: <Compass className="h-6 w-6 text-[#10C5C7]" />,
    W07: <Trophy className="h-6 w-6 text-[#E9BC64]" />,
    A02: <Music2 className="h-6 w-6 text-[#E9BC64]" />,
    A03: <Sparkles className="h-6 w-6 text-[#E9BC64]" />,
    A06: <Trophy className="h-6 w-6 text-[#E9BC64]" />,
    A07: <Trophy className="h-6 w-6 text-[#E9BC64]" />,
    H02: <BookOpen className="h-6 w-6 text-[#E9BC64]" />,
    H03: <BookOpen className="h-6 w-6 text-[#E9BC64]" />,
    L01: <Scale className="h-6 w-6 text-[#E9BC64]" />,
    L03: <Scale className="h-6 w-6 text-[#E9BC64]" />,
    A08: <Landmark className="h-6 w-6 text-[#E9BC64]" />,
    A09: <BookOpen className="h-6 w-6 text-[#E9BC64]" />,
    A10: <Landmark className="h-6 w-6 text-[#E9BC64]" />,
  };

  if (iconMap[questionId]) {
    return (
      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-[#E9BC64]/35 bg-[#091326]/80">
        {iconMap[questionId]}
      </div>
    );
  }

  const categoryIcon: Record<CategoryId, React.ReactNode> = {
    'world-history': <Landmark className="h-6 w-6 text-[#E9BC64]" />,
    geography: <Compass className="h-6 w-6 text-[#10C5C7]" />,
    'kazakhstan-history': <Award className="h-6 w-6 text-[#E9BC64]" />,
    law: <Scale className="h-6 w-6 text-[#E9BC64]" />,
    'independent-kazakhstan': <Sun className="h-6 w-6 text-[#E9BC64]" />,
  };

  return (
    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-[#E9BC64]/35 bg-[#091326]/80">
      {categoryIcon[category] ?? <Globe className="h-6 w-6 text-[#10C5C7]" />}
    </div>
  );
};
