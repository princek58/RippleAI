import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ChatPanelContent } from '../features/chat/ChatPanelContent.js';
import { offlineAnswer } from '../features/chat/glossary.js';

vi.mock('../lib/projectContext.js', () => ({
  useProjects: () => ({
    selectedProjectId: null,
    selectedProject: null,
  }),
}));

vi.mock('../features/chat/ChatProvider.js', () => ({
  registerChatModules: () => {},
  useChatSafe: () => ({
    isOpen: true,
    setIsOpen: vi.fn(),
    messages: [],
    busy: false,
    lang: 'en',
    setLang: vi.fn(),
    aiStatus: { configured: false, provider: null, model: null, demo_mode: false },
    aiSettings: null,
    sendMessage: vi.fn(),
    stopRequest: vi.fn(),
    retryLastMessage: vi.fn(),
    clearChat: vi.fn(),
    isMinimized: false,
    toggleMinimized: vi.fn(),
    panelCoords: null,
    setPanelCoords: vi.fn(),
    resetPosition: vi.fn(),
    isDragging: false,
    setIsDragging: vi.fn(),
  }),
}));

describe('Chat Panel Built-in Product Knowledge UI & Offline Routing', () => {
  afterEach(() => {
    cleanup();
  });

  it('shows built-in product help status badge instead of "Offline help only" when no AI key is set', () => {
    render(
      <MemoryRouter>
        <ChatPanelContent />
      </MemoryRouter>
    );

    const badge = screen.getByTestId('chat-status-badge');
    expect(badge.textContent).toBe('Product help (no AI key)');
    expect(badge.getAttribute('title')).toContain('built-in product knowledge');
    expect(badge.className).toContain('truncate');
  });

  it('routes offline product questions & unsupported queries to canonical product knowledge in EN & Hinglish', () => {
    const priv = offlineAnswer('Can Ripple AI scan private repos?', { screen: 'overview' }, 'en');
    expect(priv).toContain('Not supported');

    const ollamaHi = offlineAnswer('Kya Ollama chalega?', { screen: 'overview' }, 'hi');
    expect(ollamaHi).toContain('Supported nahi');

    const tourEn = offlineAnswer('How does Project Tour work?', { screen: 'overview' }, 'en');
    expect(tourEn).toContain('Tour');

    // Classic glossary behavior stays intact
    const classic = offlineAnswer('What is a circular dependency?', { screen: 'graph' }, 'en');
    expect(classic).toContain('Circular dependency');
  });
});
