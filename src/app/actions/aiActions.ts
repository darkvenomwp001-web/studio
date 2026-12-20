'use server';

import { improveWritingStyle as improveWritingStyleFlow, ImproveWritingStyleInput, ImproveWritingStyleOutput } from '@/ai/flows/improve-writing-style';
import { detectPlagiarism as detectPlagiarismFlow, DetectPlagiarismInput, DetectPlagiarismOutput } from '@/ai/flows/detect-plagiarism-flow';
import { matchStoryMood as matchStoryMoodFlow, MatchStoryMoodInput, MatchStoryMoodOutput } from '@/ai/flows/mood-matcher-flow';
import { generateConversationStarters as generateConversationStartersFlow, GenerateConversationStartersInput, GenerateConversationStartersOutput } from '@/ai/flows/generate-conversation-starters';
import { generateStatusCaption as generateStatusCaptionFlow, GenerateStatusCaptionInput, GenerateStatusCaptionOutput } from '@/ai/flows/generate-status-caption';
import { searchSongs as searchSongsFlow, SearchSongsInput, SearchSongsOutput } from '@/ai/flows/search-songs-flow';
import { draftLetter as draftLetterFlow, DraftLetterInput, DraftLetterOutput } from '@/ai/flows/draft-letter-flow';

const MAX_LONG_TEXT = 15000;
const MAX_SHORT_TEXT = 500;

export async function getWritingSuggestions(input: ImproveWritingStyleInput): Promise<ImproveWritingStyleOutput | { error: string }> {
  try {
    if (!input?.text || typeof input.text !== 'string' || input.text.length > MAX_LONG_TEXT) {
      return { error: 'Text must be between 1 and 15,000 characters.' };
    }
    return await improveWritingStyleFlow({ ...input, text: input.text.trim() });
  } catch (error) {
    console.error('Error in getWritingSuggestions AI action:', error);
    return { error: 'Unable to generate writing suggestions right now.' };
  }
}

export async function checkPlagiarism(input: DetectPlagiarismInput): Promise<DetectPlagiarismOutput | { error: string }> {
  try {
    if (!input?.text || typeof input.text !== 'string' || input.text.length > MAX_LONG_TEXT) {
      return { error: 'Text must be between 1 and 15,000 characters.' };
    }
    return await detectPlagiarismFlow({ ...input, text: input.text.trim() });
  } catch (error) {
    console.error('Error in checkPlagiarism AI action:', error);
    return { error: 'Unable to run plagiarism check right now.' };
  }
}

export async function getStoryMood(input: MatchStoryMoodInput): Promise<MatchStoryMoodOutput | { error: string }> {
  try {
    if (!input?.title || typeof input.title !== 'string' || input.title.length > MAX_SHORT_TEXT) {
      return { error: 'Invalid story details provided.' };
    }
    return await matchStoryMoodFlow(input);
  } catch (error) {
    console.error('Error in getStoryMood AI action:', error);
    return { error: 'Unable to match story mood right now.' };
  }
}

export async function getConversationStarters(input: GenerateConversationStartersInput): Promise<GenerateConversationStartersOutput | { error: string }> {
  try {
    return await generateConversationStartersFlow(input);
  } catch (error) {
    console.error('Error in getConversationStarters AI action:', error);
    return { error: 'Unable to generate conversation starters right now.' };
  }
}

export async function getStatusCaptions(input: GenerateStatusCaptionInput): Promise<GenerateStatusCaptionOutput | { error: string }> {
  try {
    return await generateStatusCaptionFlow(input);
  } catch (error) {
    console.error('Error in getStatusCaptions AI action:', error);
    return { error: 'Unable to generate status captions right now.' };
  }
}

export async function searchSongs(input: SearchSongsInput): Promise<SearchSongsOutput | { error: string }> {
  try {
    if (!input?.query || typeof input.query !== 'string' || input.query.length > MAX_SHORT_TEXT) {
      return { error: 'Invalid song query.' };
    }
    return await searchSongsFlow({ ...input, query: input.query.trim() });
  } catch (error) {
    console.error('Error in searchSongs AI action:', error);
    return { error: 'Unable to search songs right now.' };
  }
}

export async function getMagicLetterDraft(input: DraftLetterInput): Promise<DraftLetterOutput | { error: string }> {
  try {
    if (!input?.context || typeof input.context !== 'string' || input.context.length > 4000) {
      return { error: 'Letter context must be between 1 and 4,000 characters.' };
    }
    return await draftLetterFlow({
      ...input,
      context: input.context.trim(),
      original_letter: typeof input.original_letter === 'string' ? input.original_letter.slice(0, 4000) : undefined,
      recipient_name: typeof input.recipient_name === 'string' ? input.recipient_name.slice(0, 120) : undefined,
      tone: typeof input.tone === 'string' ? input.tone.slice(0, 80) : undefined,
    });
  } catch (error) {
    console.error('Error in getMagicLetterDraft AI action:', error);
    return { error: 'Unable to draft letter right now.' };
  }
}
