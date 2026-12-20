// Legacy server actions disabled: thread mutations run via authenticated Firebase client SDK + Firestore Security Rules.
const DISABLED_RESPONSE = {
  success: false,
  error: 'Direct server actions are disabled.',
};

export async function toggleArchiveThread() { return DISABLED_RESPONSE; }
export async function toggleIgnoreThread() { return DISABLED_RESPONSE; }
export async function togglePinThread() { return DISABLED_RESPONSE; }
export async function setThreadNickname() { return DISABLED_RESPONSE; }
export async function deleteMessageForMe() { return DISABLED_RESPONSE; }
export async function unsendMessage() { return DISABLED_RESPONSE; }
export async function editSentMessage() { return DISABLED_RESPONSE; }
export async function updateThreadPost() { return DISABLED_RESPONSE; }
