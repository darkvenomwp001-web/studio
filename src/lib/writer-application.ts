import type { WriterApplicationConfig, WriterApplicationQuestion } from '@/types';

export const WRITER_APPLICATION_DOC_PATH = ['platformConfig', 'writerApplication'] as const;

export const WRITER_GENRE_OPTIONS = [
  'Fantasy',
  'Romance',
  'Mystery & Thriller',
  'Sci-Fi',
  'Drama & Slice of Life',
  'Horror & Dark Fiction',
  'Poetry & Essays',
  'Historical Fiction',
] as const;

export const WRITER_EXPERIENCE_OPTIONS = [
  'New to publishing stories',
  'Hobbyist writer (drafted offline)',
  'Experienced online serialized author',
  'Published / editorial contributor',
] as const;

export const DEFAULT_WRITER_QUESTIONS: WriterApplicationQuestion[] = [
  {
    id: 'q-why-write',
    label: 'Why would you like to publish stories on DVHIDEOUT?',
    placeholder: 'Share what draws you to storytelling and what readers can expect from your voice...',
    type: 'long_text',
    required: true,
  },
  {
    id: 'q-schedule',
    label: 'What kind of story world or update cadence do you plan to share?',
    placeholder: 'e.g., Weekly fantasy serials, short gothic tales, completed novellas...',
    type: 'short_text',
    required: true,
  },
  {
    id: 'q-originality',
    label: 'Confirm your submissions are original works (or authorized translations) following community safety standards.',
    placeholder: 'Type your confirmation or any note about your originality & content warnings...',
    type: 'short_text',
    required: true,
  },
];

export const DEFAULT_WRITER_APPLICATION_CONFIG: WriterApplicationConfig = {
  isOpen: true,
  heading: 'Apply for Writer Access',
  description:
    'Every new account starts as a Reader. Submit your writer request below for @arnv to review your story concept, sample, and questionnaire answers.',
  guidelines:
    '1. Submit original work written by you.\n2. Disclose mature or sensitive themes clearly.\n3. Respect fellow readers and creators across comments and chapters.',
  requireSample: true,
  samplePrompt: 'Share a short opening scene or excerpt (around 25+ words) showcasing your writing voice.',
  minSampleWords: 20,
  questions: DEFAULT_WRITER_QUESTIONS,
};

export function normalizeWriterApplicationConfig(
  raw?: Partial<WriterApplicationConfig> | null
): WriterApplicationConfig {
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_WRITER_APPLICATION_CONFIG;
  }

  const questions = Array.isArray(raw.questions) && raw.questions.length > 0
    ? raw.questions
        .filter((q): q is WriterApplicationQuestion => Boolean(q && typeof q.label === 'string' && q.label.trim()))
        .map((q, idx) => ({
          id: q.id || `q-${idx + 1}`,
          label: q.label.trim().slice(0, 220),
          placeholder: (q.placeholder || 'Write your answer...').slice(0, 220),
          type: q.type === 'short_text' ? ('short_text' as const) : ('long_text' as const),
          required: q.required !== false,
        }))
    : DEFAULT_WRITER_QUESTIONS;

  return {
    isOpen: raw.isOpen !== false,
    heading: typeof raw.heading === 'string' && raw.heading.trim() ? raw.heading.trim().slice(0, 100) : DEFAULT_WRITER_APPLICATION_CONFIG.heading,
    description: typeof raw.description === 'string' && raw.description.trim() ? raw.description.trim().slice(0, 400) : DEFAULT_WRITER_APPLICATION_CONFIG.description,
    guidelines: typeof raw.guidelines === 'string' ? raw.guidelines.slice(0, 800) : DEFAULT_WRITER_APPLICATION_CONFIG.guidelines,
    requireSample: raw.requireSample !== false,
    samplePrompt: typeof raw.samplePrompt === 'string' && raw.samplePrompt.trim() ? raw.samplePrompt.trim().slice(0, 240) : DEFAULT_WRITER_APPLICATION_CONFIG.samplePrompt,
    minSampleWords: typeof raw.minSampleWords === 'number' && Number.isFinite(raw.minSampleWords)
      ? Math.max(0, Math.min(500, Math.round(raw.minSampleWords)))
      : DEFAULT_WRITER_APPLICATION_CONFIG.minSampleWords,
    questions,
    updatedAt: raw.updatedAt,
    updatedBy: raw.updatedBy,
  };
}
