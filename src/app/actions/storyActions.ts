// Legacy server actions disabled: chapter votes run via authenticated Firebase client SDK + Firestore Security Rules.
export async function toggleChapterVote(): Promise<{ success: boolean; error?: string }> {
  return { success: false, error: 'Direct server actions are disabled.' };
}
