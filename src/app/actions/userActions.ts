// Legacy server actions disabled: all mutations now run exclusively via authenticated Firebase client SDK + Firestore Security Rules.
const DISABLED_RESPONSE = {
  success: false,
  error: 'Direct server actions are disabled. Please sign in and retry in-app.',
};

export async function awardXP(): Promise<void> {}
export async function unlockAchievement(): Promise<void> {}
export async function updateUserRole(): Promise<{ success: boolean; error?: string }> { return DISABLED_RESPONSE; }
export async function toggleUserVerifiedStatus(): Promise<{ success: boolean; error?: string }> { return DISABLED_RESPONSE; }
export async function banUser(): Promise<{ success: boolean; error?: string }> { return DISABLED_RESPONSE; }
export async function deleteUserPermanently(): Promise<{ success: boolean; error?: string }> { return DISABLED_RESPONSE; }
export async function toggleCloseFriend(): Promise<{ success: boolean; error?: string }> { return DISABLED_RESPONSE; }
export async function askQuestion(): Promise<{ success: boolean; error?: string }> { return DISABLED_RESPONSE; }
export async function answerQuestion(): Promise<{ success: boolean; error?: string }> { return DISABLED_RESPONSE; }
export async function createPoll(): Promise<{ success: boolean; error?: string }> { return DISABLED_RESPONSE; }
export async function voteOnPoll(): Promise<{ success: boolean; error?: string }> { return DISABLED_RESPONSE; }