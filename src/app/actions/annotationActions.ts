// Legacy server actions disabled: mutations run via authenticated Firebase client SDK + Firestore Security Rules.
export async function createAnnotation(): Promise<{ success: boolean; error?: string }> {
  return { success: false, error: 'Direct server actions are disabled.' };
}
