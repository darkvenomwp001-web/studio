// Legacy server actions disabled: mutations run via authenticated Firebase client SDK + Firestore Security Rules.
const DISABLED_RESPONSE = {
  success: false,
  error: 'Direct server actions are disabled.',
};

export async function updateAnnouncement(): Promise<{ success: boolean; error?: string }> { return DISABLED_RESPONSE; }
export async function deleteAnnouncement(): Promise<{ success: boolean; error?: string }> { return DISABLED_RESPONSE; }