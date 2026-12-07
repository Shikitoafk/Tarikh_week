import React, { useEffect, useState } from 'react';
import { MapPin } from 'lucide-react';
import type { QuestionAnswerImage } from '../types/game';

interface RevealedAnswerMediaProps {
  questionId: string;
  image?: QuestionAnswerImage | null;
  compact?: boolean;
}

const LOCAL_MONUMENT_IDS = new Set(['A08', 'A09', 'A10']);

/**
 * Editorial photo or location footnote rendered strictly AFTER the correct answer is revealed.
 */
export const RevealedAnswerMedia: React.FC<RevealedAnswerMediaProps> = ({
  questionId,
  image,
  compact = false,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [image?.src]);

  if (image?.src && !imgFailed) {
    return (
      <figure className="mt-4 overflow-hidden rounded-xl border border-[#E9BC64]/30 bg-[#091326]/75 p-2.5">
        <img
          src={image.src}
          alt={image.alt}
          loading="lazy"
          onError={() => setImgFailed(true)}
          className={`w-full rounded-lg border border-[#E9BC64]/20 object-cover ${
            compact ? 'max-h-40' : 'max-h-56 sm:max-h-64'
          }`}
        />
        {(image.caption || image.credit) && (
          <figcaption className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-[#B6C7DE]">
            {image.caption && <span>{image.caption}</span>}
            {image.credit && (
              <span className="text-[#9BB0CE]/80">{image.credit}</span>
            )}
          </figcaption>
        )}
      </figure>
    );
  }

  if (LOCAL_MONUMENT_IDS.has(questionId)) {
    return (
      <div className="mt-3.5 border-t border-[#E9BC64]/25 pt-3">
        <div className="inline-flex items-center gap-2 text-xs font-medium tracking-wide text-[#D6E2F3]">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#E9BC64]" />
          <span>Өскемен қаласы · Туған өлке ескерткіші</span>
        </div>
      </div>
    );
  }

  return null;
};
