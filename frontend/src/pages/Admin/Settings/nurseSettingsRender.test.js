import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('ChatbotRemediesTab renders cleanly and NurseSettings renderPanel uses id consistently', async () => {
  globalThis.window = {
    location: { href: 'http://localhost/nurse/settings', origin: 'http://localhost' },
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
  };
  globalThis.location = globalThis.window.location;
  globalThis.localStorage = globalThis.window.localStorage;
  globalThis.sessionStorage = globalThis.window.sessionStorage;
  globalThis.document = {
    body: { nodeType: 1 },
    documentElement: { classList: { add: () => {}, remove: () => {} } },
  };

  const settingsSrc = fs.readFileSync(new URL('./NurseSettings.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(settingsSrc, /\btabId\b/);
  assert.match(settingsSrc, /if\s*\(\s*id\s*===\s*'chatbot'\s*\)/);

  const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { default: ChatbotRemediesTab } = await server.ssrLoadModule('/src/pages/Admin/Settings/ChatbotRemediesTab.jsx');
    const chatbotHtml = renderToStaticMarkup(
      React.createElement(ChatbotRemediesTab, { showToast: () => {} })
    );
    assert.match(chatbotHtml, /Test ML Symptom Classifier Live/);
    assert.match(chatbotHtml, /AI Chatbot/);
  } finally {
    await server.close();
  }
});
