import { Suspense } from 'react';
import ChapterEditorClient from './ChapterEditorClient';

export default async function ChapterEditorPage(props: {
  searchParams: Promise<{ storyId?: string; chapterId?: string }>;
}) {
  const { storyId = '', chapterId = '' } = await props.searchParams;
  return (
    <Suspense>
      <ChapterEditorClient storyId={storyId} chapterId={chapterId} />
    </Suspense>
  );
}
