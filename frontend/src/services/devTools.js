/*
 * Developer Tools have been removed across Student, Nurse, and Kiosk portals so
 * all portals always enforce real clinic hours, schedules, and patient data.
 *
 * These no-op exports remain only so existing callers do not need invasive
 * rewrites, and they also clean up any stale localStorage flags from earlier builds.
 */
const STALE_KEYS = [
  'carelink.student.dev.timeGuardBypass',
  'carelink.nurse.dev.timeGuardBypass',
  'carelink.kiosk.dev.timeGuardBypass',
];

if (typeof window !== 'undefined') {
  for (const key of STALE_KEYS) {
    try { localStorage.removeItem(key); } catch { /* ignore storage errors */ }
  }
}

const disabledState = async () => ({ available: false, time_guard_bypass: false });
const neverBypassed = () => false;

// Student portal
export const isTimeGuardBypassed = neverBypassed;
export const fetchDevTools = disabledState;
export const updateTimeGuardBypass = disabledState;
export const useTimeGuardBypass = neverBypassed;

// Nurse portal
export const fetchNurseDevTools = disabledState;
export const updateNurseTimeGuardBypass = disabledState;
export const useNurseTimeGuardBypass = neverBypassed;

// Kiosk
export const fetchKioskDevTools = disabledState;
export const updateKioskTimeGuardBypass = disabledState;
export const useKioskTimeGuardBypass = neverBypassed;
