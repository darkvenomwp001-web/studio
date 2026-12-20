// Legacy server actions disabled: letters run via authenticated Firebase client SDK + Firestore Security Rules.
export async function deleteLetter(): Promise<{ success: boolean; error?: string }> {
  return { success: false, error: 'Direct server actions are disabled.' };
}
