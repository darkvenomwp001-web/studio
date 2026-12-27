import PageClient from './PageClient';

export default async function ReviewPreviewPage({
  params,
}: {
  params: Promise<{ reviewId: string }>;
}) {
  const { reviewId } = await params;
  return <PageClient reviewId={reviewId} />;
}
