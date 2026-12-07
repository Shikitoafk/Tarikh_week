import type {
  CategoryId,
  CategoryMeta,
  Question,
  QuestionAnswerImage,
  TeamEmblemId,
} from '../types/game';
import rawQuestionsBank from './questionsBank.json';

export const CATEGORIES: CategoryMeta[] = [
  {
    id: 'world-history',
    title: 'Дүниежүзі тарихы',
    order: 1,
  },
  {
    id: 'geography',
    title: 'География',
    order: 2,
  },
  {
    id: 'kazakhstan-history',
    title: 'Қазақстан тарихы',
    order: 3,
  },
  {
    id: 'law',
    title: 'Құқық',
    order: 4,
  },
  {
    id: 'independent-kazakhstan',
    title: 'ТӘУЕЛСІЗ ҚАЗАҚСТАН ЖӘНЕ ТУҒАН ӨЛКЕ',
    order: 5,
  },
];

export const VALID_CATEGORY_IDS = new Set<CategoryId>(
  CATEGORIES.map((c) => c.id),
);

export const CURRENT_STATE_VERSION = 3;

export const UPDATED_V3_QUESTION_IDS = [
  'L01',
  'L03',
  'A01',
  'A08',
  'A09',
  'A10',
] as const;

export const INITIAL_QUESTIONS: Question[] = rawQuestionsBank as Question[];

export const MIN_TEAMS = 2;
export const MAX_TEAMS = 12;
export const DEFAULT_TEAM_COUNT = 2;

export const TEAM_EMBLEMS: Array<{ id: TeamEmblemId; label: string }> = [
  { id: 'sun', label: 'Күн' },
  { id: 'eagle', label: 'Қыран' },
  { id: 'horse', label: 'Тұлпар' },
  { id: 'shield', label: 'Қалқан' },
  { id: 'crown', label: 'Тәж' },
  { id: 'flame', label: 'Жалын' },
  { id: 'star', label: 'Жұлдыз' },
  { id: 'compass', label: 'Бағдар' },
  { id: 'book', label: 'Кітап' },
  { id: 'mountain', label: 'Шың' },
  { id: 'crescent', label: 'Ай' },
  { id: 'diamond', label: 'Гауһар' },
];

export const DEFAULT_TEAM_PRESETS: Array<{
  name: string;
  color: string;
  emblem: TeamEmblemId;
}> = [
  { name: 'Алаш', color: '#10C5C7', emblem: 'sun' },
  { name: 'Барыс', color: '#E9BC64', emblem: 'crown' },
  { name: 'Тұлпар', color: '#F25F5C', emblem: 'horse' },
  { name: 'Сұңқар', color: '#2DD4A0', emblem: 'eagle' },
  { name: 'Жалын', color: '#A78BFA', emblem: 'flame' },
  { name: 'Мұра', color: '#38BDF8', emblem: 'book' },
  { name: 'Қыран', color: '#FB923C', emblem: 'shield' },
  { name: 'Самұрық', color: '#F472B6', emblem: 'star' },
  { name: 'Өркен', color: '#34D399', emblem: 'mountain' },
  { name: 'Шаңырақ', color: '#FACC15', emblem: 'compass' },
  { name: 'Зият', color: '#60A5FA', emblem: 'diamond' },
  { name: 'Даналық', color: '#C084FC', emblem: 'crescent' },
];

export const TEAM_COLOR_PALETTE: string[] = [
  '#10C5C7',
  '#E9BC64',
  '#F25F5C',
  '#2DD4A0',
  '#A78BFA',
  '#38BDF8',
  '#FB923C',
  '#F472B6',
  '#34D399',
  '#FACC15',
  '#60A5FA',
  '#C084FC',
];

export function validateQuestionBank(
  raw: unknown,
): { valid: true; questions: Question[] } | { valid: false; error: string } {
  if (!Array.isArray(raw)) {
    return { valid: false, error: 'JSON деректері сұрақтар массиві болуы тиіс.' };
  }
  if (raw.length === 0) {
    return { valid: false, error: 'Сұрақтар тізімі бос болмауы тиіс.' };
  }

  const seenIds = new Set<string>();
  const validated: Question[] = [];

  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object') {
      return { valid: false, error: `${i + 1}-сұрақ нысан пішімінде емес.` };
    }
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim() : '';
    const category = obj.category as CategoryId;
    const hint = typeof obj.hint === 'string' ? obj.hint.trim() : '';
    const question = typeof obj.question === 'string' ? obj.question.trim() : '';
    const answer = typeof obj.answer === 'string' ? obj.answer.trim() : '';

    if (!id) {
      return { valid: false, error: `${i + 1}-сұрақтың ID өрісі бос.` };
    }
    if (seenIds.has(id)) {
      return { valid: false, error: `Қайталанатын сұрақ ID табылды: ${id}` };
    }
    if (!VALID_CATEGORY_IDS.has(category)) {
      return {
        valid: false,
        error: `${id} сұрағында жарамсыз санат: ${String(obj.category)}`,
      };
    }
    if (!question) {
      return { valid: false, error: `${id} сұрағының мәтіні бос.` };
    }
    if (!answer) {
      return { valid: false, error: `${id} сұрағының жауабы бос.` };
    }

    const explanation =
      typeof obj.explanation === 'string' && obj.explanation.trim()
        ? obj.explanation.trim()
        : undefined;

    let answerImage: QuestionAnswerImage | undefined;
    if (obj.answerImage && typeof obj.answerImage === 'object') {
      const imgObj = obj.answerImage as Record<string, unknown>;
      const src = typeof imgObj.src === 'string' ? imgObj.src.trim() : '';
      const alt = typeof imgObj.alt === 'string' ? imgObj.alt.trim() : '';
      if (src && alt) {
        answerImage = {
          src,
          alt,
          ...(typeof imgObj.caption === 'string' && imgObj.caption.trim()
            ? { caption: imgObj.caption.trim() }
            : {}),
          ...(typeof imgObj.credit === 'string' && imgObj.credit.trim()
            ? { credit: imgObj.credit.trim() }
            : {}),
        };
      }
    }

    seenIds.add(id);
    validated.push({
      id,
      category,
      hint,
      question,
      answer,
      ...(explanation ? { explanation } : {}),
      ...(answerImage ? { answerImage } : {}),
      points: 10,
    });
  }

  return { valid: true, questions: validated };
}
