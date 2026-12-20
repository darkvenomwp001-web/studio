// Legacy server actions disabled: mutations run via authenticated Firebase client SDK + Firestore Security Rules.
const DISABLED_RESPONSE = {
  success: false,
  error: 'Direct server actions are disabled.',
};

export async function createPrompt(): Promise<{ success: boolean; error?: string }> { return DISABLED_RESPONSE; }
export async function updatePrompt(): Promise<{ success: boolean; error?: string }> { return DISABLED_RESPONSE; }
export async function archivePrompt(): Promise<{ success: boolean; error?: string }> { return DISABLED_RESPONSE; }
export async function permanentlyDeletePrompt(): Promise<{ success: boolean; error?: string }> { return DISABLED_RESPONSE; }
