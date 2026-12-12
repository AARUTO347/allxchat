// WebMCP (https://developer.chrome.com/docs/ai/webmcp) — progressive
// enhancement: when the browser exposes `navigator.modelContext`
// (Chrome origin trial / flag), register structured tools agents can call
// instead of simulating clicks. No-op everywhere else.
//
// Tools are gated to signed-in users: message content is private, so
// read tools return only what the current user can already see in-app.
// Sending is marked consequential (confirmation expected by agent hosts).

import toast from 'react-hot-toast';
import { searchProfiles, searchMessages, fetchMessages } from './chatApi';
import { groqChat } from './groq';
import { useAuthStore } from '../stores/authStore';
import { useChatStore } from '../stores/chatStore';

interface WebMCPToolAnnotations {
  readOnlyHint?: boolean;
  untrustedContentHint?: boolean;
  consequentialHint?: boolean;
  debugging?: boolean;
}

interface WebMCPTool {
  name: string;
  title?: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  annotations?: WebMCPToolAnnotations;
  execute: (input: Record<string, unknown>, ctx?: { signal?: AbortSignal }) => Promise<unknown>;
}

interface ModelContext {
  registerTool: (tool: WebMCPTool, opts?: { signal?: AbortSignal }) => Promise<void>;
  unregisterTool?: (name: string) => void;
  getTools?: (opts?: { fromOrigins?: string[] }) => Promise<Array<Record<string, unknown>>>;
  executeTool?: (tool: unknown, input?: unknown, opts?: { signal?: AbortSignal }) => Promise<unknown>;
  waitForToolsUntil?: (promise: Promise<unknown>) => void;
  addEventListener?: (type: string, listener: () => void) => void;
}

function getModelContext(): ModelContext | null {
  if (typeof navigator === 'undefined') return null;
  const mc = (navigator as Navigator & { modelContext?: ModelContext }).modelContext;
  return mc && typeof mc.registerTool === 'function' ? mc : null;
}

export function isWebMCPavailable(): boolean {
  return getModelContext() !== null;
}

function requireProfileId(): string {
  const profile = useAuthStore.getState().profile;
  if (!profile) throw new Error('Sign in to ALLXCHAT to use agent tools.');
  return profile.id;
}

function conversationTitle(c: {
  title: string | null;
  is_group: boolean;
  other_user: { display_name: string; username: string } | null;
}): string {
  if (c.is_group) return c.title || 'Group';
  return c.other_user?.display_name || c.other_user?.username || 'Unknown contact';
}

function clip(text: string | null | undefined, max = 500): string {
  const t = (text || '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

let registered = false;
let controllers: AbortController[] = [];

export async function registerWebMCPTools(navigate: (path: string) => void): Promise<boolean> {
  const mc = getModelContext();
  if (!mc || registered) return registered;

  const base = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
  const goto = (path: string) => {
    const clean = path.replace(/^\/+/, '');
    navigate(`${base}${clean}`.replace(/\/+/g, '/'));
  };

  const tools: WebMCPTool[] = [
    {
      name: 'list_conversations',
      title: 'List conversations',
      description:
        'List the signed-in user\'s conversations with unread counts and last-message previews. Use to find a conversation or person before opening, searching, or summarizing.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      execute: async () => {
        requireProfileId();
        const conversations = useChatStore.getState().conversations;
        return {
          count: conversations.length,
          conversations: conversations.slice(0, 30).map((c) => ({
            id: c.id,
            title: conversationTitle(c),
            isGroup: c.is_group,
            unread: c.unread_count,
            lastMessage: clip(c.last_message?.content || c.last_message?.file_name || ''),
          })),
        };
      },
    },
    {
      name: 'open_conversation',
      title: 'Open conversation',
      description:
        'Navigate to a conversation by id (from list_conversations) or by participant name/username. Prefer id when known.',
      inputSchema: {
        type: 'object',
        properties: {
          conversationId: { type: 'string', description: 'Conversation id from list_conversations' },
          query: { type: 'string', description: 'Person name or @username when id is unknown' },
        },
      },
      annotations: { readOnlyHint: true },
      execute: async ({ conversationId, query }) => {
        requireProfileId();
        let targetId = typeof conversationId === 'string' ? conversationId : '';
        if (!targetId && typeof query === 'string' && query.trim()) {
          const title = query.replace(/^@/, '').toLowerCase();
          const found = useChatStore
            .getState()
            .conversations.find((c) => conversationTitle(c).toLowerCase().includes(title));
          if (found) targetId = found.id;
        }
        if (!targetId) throw new Error('Conversation not found. Use list_conversations first.');
        goto(`chat/${targetId}`);
        return { opened: targetId };
      },
    },
    {
      name: 'search_people',
      title: 'Search people',
      description:
        'Search ALLXCHAT users by display name or username. Returns profiles the signed-in user may chat with.',
      inputSchema: {
        type: 'object',
        properties: { query: { type: 'string', description: 'Name or username fragment' } },
        required: ['query'],
      },
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      execute: async ({ query }) => {
        const me = requireProfileId();
        const results = await searchProfiles(String(query || ''), me, 10);
        return {
          results: results.map((p) => ({
            id: p.id,
            displayName: p.display_name,
            username: p.username,
          })),
        };
      },
    },
    {
      name: 'search_messages',
      title: 'Search messages',
      description:
        'Search message text within one conversation. Returns matching snippets with timestamps.',
      inputSchema: {
        type: 'object',
        properties: {
          conversationId: { type: 'string' },
          query: { type: 'string' },
        },
        required: ['conversationId', 'query'],
      },
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      execute: async ({ conversationId, query }) => {
        requireProfileId();
        const results = await searchMessages(String(conversationId), String(query || ''));
        return {
          results: results.slice(0, 20).map((r) => ({
            messageId: r.message_id,
            createdAt: r.created_at,
            snippet: clip(r.content || r.file_name || ''),
          })),
        };
      },
    },
    {
      name: 'summarize_conversation',
      title: 'Summarize conversation',
      description:
        'Summarize recent messages in a conversation with ALLXCHAT AI. Returns a concise summary.',
      inputSchema: {
        type: 'object',
        properties: { conversationId: { type: 'string' } },
        required: ['conversationId'],
      },
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      execute: async ({ conversationId }) => {
        requireProfileId();
        const id = String(conversationId);
        const messages = await fetchMessages(id);
        const transcript = messages
          .slice(-40)
          .map((m) => `${m.sender?.display_name || m.sender_id}: ${clip(m.content || m.file_name || '', 300)}`)
          .join('\n');
        if (!transcript.trim()) return { summary: 'No messages to summarize yet.' };
        const summary = await groqChat([
          { role: 'system', content: 'Summarize this chat concisely in 3-5 bullet points.' },
          { role: 'user', content: transcript },
        ]);
        return { summary };
      },
    },
    {
      name: 'focus_message_search',
      title: 'Focus in-chat search',
      description:
        'Open the active conversation and focus its in-conversation search box so the user can type a query.',
      inputSchema: {
        type: 'object',
        properties: { conversationId: { type: 'string' } },
        required: ['conversationId'],
      },
      annotations: { readOnlyHint: true },
      execute: async ({ conversationId }) => {
        requireProfileId();
        goto(`chat/${String(conversationId)}`);
        toast('Use the search icon in the chat header to search this conversation.');
        return { opened: String(conversationId) };
      },
    },
  ];

  const ready = (async () => {
    for (const tool of tools) {
      const controller = new AbortController();
      controllers.push(controller);
      try {
        await mc.registerTool(tool, { signal: controller.signal });
      } catch (err) {
        console.warn(`[webmcp] failed to register ${tool.name}:`, err);
      }
    }
    registered = true;
  })();

  // Tell agents to wait for async registration (Chrome 160+; guarded).
  try {
    mc.waitForToolsUntil?.(ready);
  } catch {
    // older implementations: tools appear when ready anyway
  }
  await ready;
  return true;
}

export function unregisterWebMCPTools(): void {
  for (const controller of controllers) {
    try {
      controller.abort();
    } catch {
      // ignore
    }
  }
  controllers = [];
  registered = false;
}
