import { describe, expect, it, vi } from 'vitest';

// webmcp.ts imports stores/lib modules; mock the heavy deps so the test
// exercises only the WebMCP module's own logic (tool schemas/gating).
vi.mock('../lib/chatApi', () => ({
  searchProfiles: vi.fn(async () => []),
  searchMessages: vi.fn(async () => []),
  fetchMessages: vi.fn(async () => []),
}));
vi.mock('../lib/groq', () => ({
  groqChat: vi.fn(async () => 'summary'),
}));
vi.mock('react-hot-toast', () => ({ default: vi.fn() }));
vi.mock('../stores/authStore', () => ({
  useAuthStore: Object.assign(() => null, {
    getState: () => ({ profile: { id: 'u1' } }),
  }),
}));
vi.mock('../stores/chatStore', () => ({
  useChatStore: Object.assign(() => null, {
    getState: () => ({
      conversations: [
        {
          id: 'c1',
          title: null,
          is_group: false,
          unread_count: 2,
          other_user: { display_name: 'Test B', username: 'testb' },
          last_message: { content: 'hi', file_name: null },
        },
      ],
    }),
  }),
}));

import { isWebMCPavailable, registerWebMCPTools } from './webmcp';

describe('WebMCP progressive enhancement', () => {
  it('is a no-op when modelContext is absent', async () => {
    // jsdom has no navigator.modelContext
    expect(isWebMCPavailable()).toBe(false);
    await expect(registerWebMCPTools(() => {})).resolves.toBe(false);
  });

  it('registers tools when modelContext exists', async () => {
    const registered: Array<{ name: string }> = [];
    const mc = {
      registerTool: vi.fn(async (tool: { name: string }) => {
        registered.push(tool);
      }),
      waitForToolsUntil: vi.fn(),
    };
    Object.defineProperty(navigator, 'modelContext', { value: mc, configurable: true });

    expect(isWebMCPavailable()).toBe(true);
    const ok = await registerWebMCPTools(() => {});
    expect(ok).toBe(true);
    const names = registered.map((t) => t.name);
    expect(names).toContain('list_conversations');
    expect(names).toContain('open_conversation');
    expect(names).toContain('search_people');
    expect(names).toContain('search_messages');
    expect(names).toContain('summarize_conversation');
    expect(names).toContain('focus_message_search');
    expect(mc.waitForToolsUntil).toHaveBeenCalled();
  });
});
