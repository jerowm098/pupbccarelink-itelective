import { useLayoutEffect } from 'react';

// Dark mode has been removed to maintain one unified clinical/institutional light theme.
// Keep no-op exports for backward compatibility and clear any legacy dark-mode keys on boot.
export const darkModeKey = (portal = 'student') => `carelink.theme.${portal}.darkMode`;
export const readDarkMode = () => false;
export const saveDarkMode = () => {};

try {
  localStorage.removeItem('darkMode');
  localStorage.removeItem('carelink.theme.student.darkMode');
  localStorage.removeItem('carelink.theme.nurse.darkMode');
} catch { /* Storage blocked: light theme is already enforced. */ }

export default function useAccountTheme() {
  useLayoutEffect(() => {
    document.documentElement.classList.remove('dark');
  }, []);

  return { darkMode: false, toggleDarkMode: () => {} };
}
