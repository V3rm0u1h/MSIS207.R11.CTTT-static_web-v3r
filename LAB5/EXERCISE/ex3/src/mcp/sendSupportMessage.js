// State-mutating WebMCP tool: posts a public appeal to a chat room as the
// signed-in user, but only after the human approves the exact text.
// Fail-closed: if requestUserInteraction is missing, rejects, or returns
// anything but true, nothing is sent.
import { postMessage } from "../api/messagesApi";
import { ROOM_IDS } from "../data/rooms";

export const MAX_MESSAGE_LENGTH = 1000;

export function createSendSupportMessageTool({ getIdToken }) {
  // Re-validates after approval, then posts with the user's own ID token.
  async function postMessageToApi(roomId, message) {
    if (!ROOM_IDS.includes(roomId)) throw new Error(`Unknown room: ${String(roomId)}`);
    const text = typeof message === 'string' ? message.trim() : '';
    if (text.length < 1 || text.length > MAX_MESSAGE_LENGTH) {
      throw new Error(`message must be 1-${MAX_MESSAGE_LENGTH} characters`);
    }
    const token = await getIdToken();
    if (!token) throw new Error('Sign in is required to post');

    const doc = await postMessage(roomId, text, token);
    return {
      content: [{ type: 'text', text: JSON.stringify({ posted: true, _id: doc._id, roomId: doc.roomId, createdAt: doc.createdAt }) }]
    };
  }

  return {
    name: 'sendSupportMessage',
    description:
      'Post a public appeal to a chat room as the signed-in user. Requires explicit human confirmation of the exact text.',
    parameters: {
      type: 'object',
      properties: {
        roomId: { type: 'string', enum: [...ROOM_IDS] },
        message: { type: 'string', minLength: 1, maxLength: MAX_MESSAGE_LENGTH }
      },
      required: ['roomId', 'message']
    },
    readOnlyHint: false,
    execute: async ({ roomId, message }) => {
      // Enforce Human Confirmation Modal for State Mutation
      const confirmed = await navigator.modelContext
        .requestUserInteraction({
          type: 'confirm',
          prompt: `Post public appeal to room ${roomId}: "${message}"?`
        });
      
      if (!confirmed) throw new Error('Action canceled by user');
      return await postMessageToApi(roomId, message);
    }
  };
}
