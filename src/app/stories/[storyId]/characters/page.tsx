import CharactersPageClient from './CharactersPageClient';

export const dynamic = 'force-dynamic';

export default async function StoryCharactersPage({
  params,
}: {
  params: Promise<{ storyId: string }>;
}) {
  const { storyId } = await params;
  return <CharactersPageClient storyId={storyId} />;
}
