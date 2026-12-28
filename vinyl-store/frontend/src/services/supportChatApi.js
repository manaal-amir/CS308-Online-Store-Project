import { io } from "socket.io-client";
import { API_BASE_URL } from "./api.js";
import { authenticatedFetch } from "./authenticatedFetch.js";

const guestKey = "vinyl-support-chat-guest";
const starting = new Map();

function getGuestToken() {
  let token = sessionStorage.getItem(guestKey);
  if (!token) {
    token = crypto.randomUUID();
    sessionStorage.setItem(guestKey, token);
  }
  return token;
}

export function getChatQueue(token, signal) {
  return chatRequest(token, "queue", { signal });
}

export function getActiveChats(token) {
  return chatRequest(token, "active");
}

export function claimChat(token, id) {
  return chatRequest(token, `${id}/claim`, { method: "PATCH" });
}

export async function closeChat(token, id) {
  const chat = await chatRequest(token, `${id}/close`, { method: "PATCH" });
  if (chat.id !== id || chat.status !== "CLOSED") throw new Error("Could not confirm that the chat ended.");
}

export function releaseClosedGuestToken(guestToken) {
  if (guestToken && sessionStorage.getItem(guestKey) === guestToken) sessionStorage.removeItem(guestKey);
}

export async function startSupportChat(token) {
  const auth = token ? { token } : { guestToken: getGuestToken() };
  const key = token ? `customer:${token}` : `guest:${auth.guestToken}`;
  if (!starting.has(key)) {
    const request = authenticatedFetch(`${API_BASE_URL}/api/chat`, token, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify(token ? {} : { guestToken: auth.guestToken }),
    }).then(async (response) => {
      if (!response.ok) throw new Error("Could not open support chat. Please try again.");
      const conversation = await response.json();
      if (token && (conversation.customerId == null || conversation.guestToken)) {
        throw new Error("Support chat could not start for your account. Please try again later.");
      }
      if (!conversation.id || !Array.isArray(conversation.messages)
        || (!token && conversation.guestToken !== auth.guestToken)) {
        throw new Error("Support chat returned an invalid conversation.");
      }
      return { conversation, auth };
    }).finally(() => starting.delete(key));
    starting.set(key, request);
  }
  return starting.get(key);
}

export async function fetchChatAttachment({ token, guestToken }, path, signal) {
  if (!token && !guestToken) throw new Error("Attachment unavailable");
  const headers = token ? { Authorization: "Bearer " + token } : { "x-guest-token": guestToken };
  const options = { headers, signal, cache: "no-store", redirect: "error" };
  const url = API_BASE_URL + path;
  const response = token ? await authenticatedFetch(url, token, options) : await fetch(url, options);
  if (response.status !== 200) throw new Error("Attachment unavailable");
  return response.blob();
}

export async function uploadChatAttachment({ token, guestToken }, id, file, signal) {
  const body = new FormData();
  body.append("file", file);
  if (!token) {
    if (!guestToken) throw new Error("Guest session unavailable. Reopen chat to try again.");
    body.append("guestToken", guestToken);
  }
  const { message } = await chatRequest(token, `${id}/attachments`, { method: "POST", body, signal });
  if (message?.id == null || message.conversationId !== id || !message.attachmentUrl) {
    throw new Error("Upload could not be confirmed. Check the conversation before retrying.");
  }
  return message;
}

export function createSupportChatSocket(auth) {
  return io(API_BASE_URL || undefined, { auth, autoConnect: false });
}

async function chatRequest(token, path, options = {}) {
  const response = await authenticatedFetch(`${API_BASE_URL}/api/chat/${path}`, token, {
    ...options,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    const error = new Error(data?.error || "Chat request failed. Please try again.");
    error.status = response.status;
    throw error;
  }
  return data;
}
