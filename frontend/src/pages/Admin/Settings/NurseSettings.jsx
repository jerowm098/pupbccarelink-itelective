import { clearSession, getUser, setUser } from '../../../services/session';
import { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Key, Lock, Save, Loader2, Eye, EyeOff, User, Mail, Bell, Building,
  CheckCircle, Wrench, Clock, LogOut, Moon, SlidersHorizontal, ChevronDown,
  CalendarCheck, GraduationCap, Plus, ShieldCheck, MapPin, Pencil, Trash2, X, Bot,
} from 'lucide-react';
import ChatbotRemediesTab from './ChatbotRemediesTab';
import api from '../../../services/api';
import authService from '../../../services/authService';
import { readDarkMode, saveDarkMode } from '../../../hooks/useAccountTheme';
import NursePageTitle from '../../../components/NursePageTitle';
import { fetchNurseDevTools, updateNurseTimeGuardBypass, useNurseTimeGuardBypass } from '../../../services/devTools';
import { NurseToast } from '../../../components/NurseFeedback';
import { ModalShell, cancelButton } from '../Academic/AcademicFormModal';
import { focus } from '../Students/directoryOptions';

const ToggleSwitch = ({ checked, onChange, label, description, icon: Icon, disabled = false }) => (
  <div className="flex items-center justify-between gap-4 rounded-[10px] border border-gray-100 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-700/50">
    <div className="flex min-w-0 items-start gap-3">
      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-white text-maroon-800 shadow-sm dark:bg-gray-800 dark:text-maroon-400">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-gray-800 dark:text-white">{label}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-gray-500 dark:text-gray-400">{description}</p>
      </div>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-maroon-500 disabled:opacity-60 ${
        checked ? 'bg-maroon-800' : 'bg-gray-300 dark:bg-gray-600'
      }`}
    >
      <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-[22px]' : 'translate-x-0.5'}`} />
    </button>
  </div>
);

const SectionTitle = ({ icon: Icon, children }) => (
  <h3 className="flex items-center space-x-2 font-bold text-gray-900 dark:text-white">
    <Icon className="h-5 w-5 text-maroon-800 dark:text-maroon-400" />
    <span>{children}</span>
  </h3>
);

const SETTINGS_TABS = [
  { id: 'general', icon: SlidersHorizontal, label: 'General' },
  { id: 'profile', icon: User, label: 'Profile' },
  { id: 'chatbot', icon: Bot, label: 'Chatbot Remedies' },
  { id: 'password', icon: Key, label: 'Password' },
  { id: 'developer', icon: Wrench, label: 'Developer Tools' },
  { id: 'system', icon: Building, label: 'System' },
];

const EMPTY_STAFF_FORM = {
  full_name: '',
  role_title: 'Campus Nurse',
  clinic_name: 'Campus Clinic · Medical Clinic',
  room: 'Room 101',
  license_number: '',
  is_on_duty: false,
};

const NurseSettings = () => {
  const user = getUser('nurse');
  const [params] = useSearchParams();
  const devToolsUnlocked = params.get('tab') === 'developer';
  const tabs = SETTINGS_TABS.filter((tab) => tab.id !== 'developer' || devToolsUnlocked);
  const [activeTab, setActiveTab] = useState(devToolsUnlocked ? 'developer' : 'general');
  const [darkMode, setDarkMode] = useState(() => readDarkMode('nurse'));
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('success');
  const [loading, setLoading] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [logoutLoading, setLogoutLoading] = useState(false);
  const [showCurrentPass, setShowCurrentPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);

  const showToast = useCallback((text, type = 'success') => {
    setMessageType(type);
    setMessage(text);
  }, []);

  useEffect(() => {
    const syncTheme = () => setDarkMode(readDarkMode('nurse'));
    window.addEventListener('darkModeChange', syncTheme);
    return () => window.removeEventListener('darkModeChange', syncTheme);
  }, []);

  const applyDarkMode = (value) => {
    setDarkMode(value);
    saveDarkMode(value, 'nurse');
    window.dispatchEvent(new Event('darkModeChange'));
  };

  // DB-backed general clinic settings (Enrollment Period + Notification preferences)
  const [generalSettings, setGeneralSettings] = useState({
    allow_academic_updates: false,
    email_notifications: true,
    appointment_alerts: true,
  });
  const [generalSavingKey, setGeneralSavingKey] = useState('');

  useEffect(() => {
    let active = true;
    api.get('/nurse/settings/general')
      .then(({ data }) => {
        if (active && data?.data) {
          setGeneralSettings(prev => ({ ...prev, ...data.data }));
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const updateGeneralSetting = async (key, value) => {
    if (generalSavingKey) return;
    const previous = generalSettings[key];
    setGeneralSettings(curr => ({ ...curr, [key]: value }));
    setGeneralSavingKey(key);
    try {
      const { data } = await api.put('/nurse/settings/general', { [key]: value });
      if (data?.data) setGeneralSettings(curr => ({ ...curr, ...data.data }));
      if (key === 'allow_academic_updates') {
        showToast(value ? 'Enrollment Period enabled: students can now update Year Level & Section.' : 'Enrollment Period turned off: student academic fields are locked.');
      } else {
        showToast('Settings saved.');
      }
    } catch (err) {
      setGeneralSettings(curr => ({ ...curr, [key]: previous }));
      showToast(err.response?.data?.message || 'Unable to save setting. Please try again.', 'error');
    } finally {
      setGeneralSavingKey('');
    }
  };

  // DB-backed On-Duty Clinic Staff profiles (shown under Profile tab)
  const [staffProfiles, setStaffProfiles] = useState([]);
  const [staffLoading, setStaffLoading] = useState(true);
  const [staffBusyId, setStaffBusyId] = useState('');
  const [staffModal, setStaffModal] = useState(null); // null | { mode: 'add' | 'edit', id?: string }
  const [staffForm, setStaffForm] = useState(EMPTY_STAFF_FORM);
  const [staffFormError, setStaffFormError] = useState('');
  const [staffSaving, setStaffSaving] = useState(false);

  const loadStaffProfiles = useCallback(async () => {
    try {
      const { data } = await api.get('/nurse/staff-profiles');
      setStaffProfiles(Array.isArray(data?.data) ? data.data : []);
      if (data?.user) setUser(data.user, 'nurse');
    } catch {
      // Keep existing list on transient error.
    } finally {
      setStaffLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStaffProfiles();
    api.get('/auth/me')
      .then(({ data }) => { if (data?.user) setUser(data.user, 'nurse'); })
      .catch(() => {});
  }, [loadStaffProfiles]);

  const openAddStaff = () => {
    setStaffForm({ ...EMPTY_STAFF_FORM, is_on_duty: staffProfiles.length === 0 });
    setStaffFormError('');
    setStaffModal({ mode: 'add' });
  };

  const openEditStaff = (profile) => {
    setStaffForm({
      full_name: profile.full_name || '',
      role_title: profile.role_title || 'Campus Nurse',
      clinic_name: profile.clinic_name || 'Campus Clinic · Medical Clinic',
      room: profile.room || 'Room 101',
      license_number: profile.license_number || '',
      is_on_duty: Boolean(profile.is_on_duty),
    });
    setStaffFormError('');
    setStaffModal({ mode: 'edit', id: profile.id });
  };

  const closeStaffModal = () => {
    if (!staffSaving) setStaffModal(null);
  };

  const submitStaffForm = async (e) => {
    e.preventDefault();
    if (staffSaving) return;
    if (!staffForm.full_name.trim()) {
      setStaffFormError('Nurse name is required.');
      return;
    }
    setStaffSaving(true);
    setStaffFormError('');
    try {
      const payload = {
        full_name: staffForm.full_name.trim(),
        role_title: staffForm.role_title.trim() || 'Campus Nurse',
        clinic_name: staffForm.clinic_name.trim() || 'Campus Clinic · Medical Clinic',
        room: staffForm.room.trim() || 'Room 101',
        license_number: staffForm.license_number.trim() || null,
        is_on_duty: Boolean(staffForm.is_on_duty),
      };
      const response = staffModal?.mode === 'edit'
        ? await api.put(`/nurse/staff-profiles/${staffModal.id}`, payload)
        : await api.post('/nurse/staff-profiles', payload);
      if (Array.isArray(response.data?.profiles)) {
        setStaffProfiles(response.data.profiles);
      } else {
        await loadStaffProfiles();
      }
      if (response.data?.user) setUser(response.data.user, 'nurse');
      setStaffModal(null);
      showToast(response.data?.message || (staffModal?.mode === 'edit' ? 'Nurse profile updated.' : 'Nurse profile added.'));
    } catch (err) {
      const firstErr = err.response?.data?.errors ? Object.values(err.response.data.errors).flat()[0] : null;
      setStaffFormError(firstErr || err.response?.data?.message || 'Unable to save nurse profile.');
    } finally {
      setStaffSaving(false);
    }
  };

  const selectOnDuty = async (profile) => {
    if (profile.is_on_duty || staffBusyId) return;
    setStaffBusyId(profile.id);
    try {
      const { data } = await api.patch(`/nurse/staff-profiles/${profile.id}/on-duty`);
      if (Array.isArray(data?.profiles)) setStaffProfiles(data.profiles);
      else await loadStaffProfiles();
      if (data?.user) setUser(data.user, 'nurse');
      showToast(data?.message || `${profile.full_name} is now on duty.`);
    } catch (err) {
      showToast(err.response?.data?.message || 'Unable to switch on-duty nurse.', 'error');
    } finally {
      setStaffBusyId('');
    }
  };

  const deleteStaffProfile = async (profile) => {
    if (staffBusyId || staffProfiles.length <= 1) return;
    if (!window.confirm(`Remove ${profile.full_name} from clinic staff profiles?`)) return;
    setStaffBusyId(profile.id);
    try {
      const { data } = await api.delete(`/nurse/staff-profiles/${profile.id}`);
      if (Array.isArray(data?.profiles)) setStaffProfiles(data.profiles);
      else await loadStaffProfiles();
      if (data?.user) setUser(data.user, 'nurse');
      showToast(data?.message || 'Nurse profile removed.');
    } catch (err) {
      showToast(err.response?.data?.message || 'Unable to remove nurse profile.', 'error');
    } finally {
      setStaffBusyId('');
    }
  };

  // Password change
  const [passwordForm, setPasswordForm] = useState({
    current_password: '',
    new_password: '',
    new_password_confirmation: '',
  });

  // Developer Tools → Remove time Guard
  const timeGuardOff = useNurseTimeGuardBypass();
  const [devToolsAvailable, setDevToolsAvailable] = useState(true);
  const [showDevPassword, setShowDevPassword] = useState(false);
  const [devPassword, setDevPassword] = useState('');
  const [devError, setDevError] = useState('');
  const [devSaving, setDevSaving] = useState(false);

  useEffect(() => {
    fetchNurseDevTools()
      .then((data) => setDevToolsAvailable(data?.available !== false))
      .catch(() => {});
  }, []);

  const handleTimeGuardToggle = async (turnOn) => {
    if (devSaving) return;
    setDevError('');
    if (turnOn) {
      setShowDevPassword(true);
      return;
    }
    if (showDevPassword && !timeGuardOff) {
      setShowDevPassword(false);
      setDevPassword('');
      return;
    }
    setDevSaving(true);
    try {
      const response = await updateNurseTimeGuardBypass(false);
      showToast(response?.message || 'Time guard restored.');
    } catch (err) {
      showToast(err.response?.data?.message || 'Could not restore the time guard.', 'error');
    } finally {
      setDevSaving(false);
    }
  };

  const confirmTimeGuardBypass = async (e) => {
    e.preventDefault();
    setDevSaving(true);
    setDevError('');
    try {
      const response = await updateNurseTimeGuardBypass(true, devPassword);
      setShowDevPassword(false);
      setDevPassword('');
      showToast(response?.message || 'Time guard removed.');
    } catch (err) {
      setDevError(err.response?.data?.errors?.password?.[0] || err.response?.data?.message || 'Could not remove the time guard.');
    } finally {
      setDevSaving(false);
    }
  };

  const getPasswordStrength = (password) => {
    let score = 0;
    if (password.length >= 8) score++;
    if (/[A-Z]/.test(password)) score++;
    if (/[a-z]/.test(password)) score++;
    if (/[0-9]/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;
    if (score <= 2) return { level: 'Weak', color: 'bg-red-500', textColor: 'text-red-600' };
    if (score <= 3) return { level: 'Fair', color: 'bg-orange-500', textColor: 'text-orange-600' };
    if (score <= 4) return { level: 'Good', color: 'bg-blue-500', textColor: 'text-blue-600' };
    return { level: 'Strong', color: 'bg-green-500', textColor: 'text-green-600' };
  };

  const passwordStrength = getPasswordStrength(passwordForm.new_password);

  const [systemInfo] = useState({
    version: '3.0.0',
    lastUpdated: 'December 2026',
    environment: 'Development',
  });

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    if (passwordForm.new_password !== passwordForm.new_password_confirmation) {
      showToast('New passwords do not match.', 'error');
      return;
    }
    if (passwordForm.new_password.length < 8) {
      showToast('Password must be at least 8 characters.', 'error');
      return;
    }
    setLoading(true);
    try {
      await api.post('/nurse/change-password', {
        email: user.email,
        current_password: passwordForm.current_password,
        new_password: passwordForm.new_password,
        new_password_confirmation: passwordForm.new_password_confirmation,
      });
      showToast('Password updated successfully!');
      setPasswordForm({ current_password: '', new_password: '', new_password_confirmation: '' });
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to update password.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => setShowLogoutConfirm(true);

  const confirmLogout = async () => {
    setLogoutLoading(true);
    try {
      await authService.logout('nurse');
      window.location.href = '/carelink-portal';
    } catch {
      clearSession('nurse');
      window.location.href = '/carelink-portal';
    } finally {
      setLogoutLoading(false);
    }
  };

  const inputClass = 'w-full border border-gray-200 dark:border-gray-600 rounded-[10px] px-4 py-3 text-sm dark:bg-gray-700 dark:text-white focus:ring-2 focus:ring-maroon-500 focus:outline-none';
  const labelClass = 'text-xs font-semibold text-gray-500 dark:text-gray-400 block mb-1.5';
  const primaryButton = 'w-full py-3 bg-maroon-800 text-white font-semibold rounded-[10px] hover:bg-maroon-900 transition flex items-center justify-center space-x-2 disabled:opacity-50';

  const renderPanel = (id) => {
    if (id === 'general') {
      return (
        <div className="space-y-6">
          <div className="space-y-4">
            <SectionTitle icon={Moon}>Appearance</SectionTitle>
            <ToggleSwitch
              icon={Moon}
              label="Dark mode"
              description="Switch between the light and dark theme."
              checked={darkMode}
              onChange={applyDarkMode}
            />
          </div>

          <div className="space-y-4 border-t border-gray-100 pt-5 dark:border-gray-700">
            <SectionTitle icon={GraduationCap}>Enrollment Period (Student Academic Updates)</SectionTitle>
            <ToggleSwitch
              icon={GraduationCap}
              label="Allow Year Level & Section Updates"
              description="Turn on during enrollment or end of school year so students can update their Year Level and Section while keeping all past health records intact."
              checked={Boolean(generalSettings.allow_academic_updates)}
              disabled={generalSavingKey === 'allow_academic_updates'}
              onChange={(value) => updateGeneralSetting('allow_academic_updates', value)}
            />
          </div>

          <div className="space-y-4 border-t border-gray-100 pt-5 dark:border-gray-700">
            <SectionTitle icon={Bell}>Notification Preferences</SectionTitle>
            <div className="space-y-3">
              {[
                { key: 'email_notifications', icon: Mail, label: 'Email Notifications', desc: 'Receive email notifications for clinic activity.' },
                { key: 'appointment_alerts', icon: CalendarCheck, label: 'Appointment Alerts', desc: 'Get notified for new student appointment bookings.' },
              ].map((item) => (
                <ToggleSwitch
                  key={item.key}
                  icon={item.icon}
                  label={item.label}
                  description={item.desc}
                  checked={Boolean(generalSettings[item.key])}
                  disabled={generalSavingKey === item.key}
                  onChange={(value) => updateGeneralSetting(item.key, value)}
                />
              ))}
            </div>
          </div>
        </div>
      );
    }

    if (id === 'profile') {
      return (
        <div className="space-y-5">
          <div>
            <SectionTitle icon={User}>Profile Information</SectionTitle>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Select who is currently on duty. The selected nurse and clinic room are automatically shown on the Student Appointments page.
            </p>
          </div>

          <div>
            <button
              type="button"
              onClick={openAddStaff}
              className={`inline-flex items-center gap-2 rounded-[10px] bg-maroon-800 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-maroon-900 ${focus}`}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Nurse Profile
            </button>
          </div>

          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">
              On-Duty Clinic Staff
            </p>

            {staffLoading ? (
              <div className="space-y-3">
                {[0, 1].map((i) => (
                  <div key={i} className="h-24 animate-pulse rounded-[10px] border border-gray-100 bg-gray-50 dark:border-gray-700 dark:bg-gray-700/40" />
                ))}
              </div>
            ) : staffProfiles.length === 0 ? (
              <div className="rounded-[10px] border border-dashed border-gray-200 p-6 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
                No clinic staff profiles yet. Click &ldquo;Add Nurse Profile&rdquo; to add one.
              </div>
            ) : (
              <div role="radiogroup" aria-label="On-duty clinic staff" className="space-y-3">
                {staffProfiles.map((staff) => {
                  const onDuty = Boolean(staff.is_on_duty);
                  const busy = staffBusyId === staff.id;
                  const locationLine = [staff.clinic_name, staff.room].filter(Boolean).join(' · ');
                  return (
                    <div
                      key={staff.id}
                      onClick={() => selectOnDuty(staff)}
                      role="radio"
                      aria-checked={onDuty}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          selectOnDuty(staff);
                        }
                      }}
                      className={`flex cursor-pointer flex-col gap-3 rounded-[10px] border p-4 transition sm:flex-row sm:items-center sm:justify-between ${
                        onDuty
                          ? 'border-maroon-800/75 bg-rose-50/40 dark:border-maroon-400/75 dark:bg-maroon-950/20'
                          : 'border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50/50 dark:border-gray-700 dark:bg-gray-800 dark:hover:border-gray-600'
                      } ${busy ? 'opacity-60' : ''}`}
                    >
                      <div className="flex min-w-0 items-start gap-3.5">
                        <span
                          aria-hidden="true"
                          className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition ${
                            onDuty
                              ? 'border-maroon-800 dark:border-maroon-400'
                              : 'border-gray-300 dark:border-gray-500'
                          }`}
                        >
                          {onDuty && <span className="h-2.5 w-2.5 rounded-full bg-maroon-800 dark:bg-maroon-400" />}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-bold text-gray-900 dark:text-white">{staff.full_name}</p>
                            {onDuty && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-maroon-800 px-2.5 py-0.5 text-xs font-semibold text-white">
                                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                On Duty
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
                            {staff.role_title || 'Campus Nurse'}
                            {staff.license_number ? ` · PRC Lic. No. ${staff.license_number}` : ''}
                          </p>
                          {locationLine && (
                            <p className="mt-1 flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                              <MapPin className="h-3.5 w-3.5 shrink-0 text-maroon-700 dark:text-maroon-400" aria-hidden="true" />
                              <span className="truncate">{locationLine}</span>
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2 pl-8 sm:pl-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => openEditStaff(staff)}
                          disabled={busy}
                          className={`inline-flex items-center gap-1.5 rounded-[10px] border border-gray-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700 ${focus}`}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          Edit Profile
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteStaffProfile(staff)}
                          disabled={busy || staffProfiles.length <= 1}
                          aria-label={`Remove ${staff.full_name}`}
                          title={staffProfiles.length <= 1 ? 'At least one profile must remain' : `Remove ${staff.full_name}`}
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-[10px] text-gray-400 transition hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-red-900/20 ${focus}`}
                        >
                          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-[10px] border border-gray-100 bg-gray-50 px-4 py-3 text-xs text-gray-500 dark:border-gray-700 dark:bg-gray-700/50 dark:text-gray-400">
            Account email: <strong className="font-semibold text-gray-700 dark:text-gray-200">{user.email || 'nurse@pupbc.edu.ph'}</strong>
          </div>
        </div>
      );
    }

    if (id === 'password') {
      return (
        <form onSubmit={handlePasswordChange} className="space-y-4">
          <SectionTitle icon={Key}>Change Password</SectionTitle>

          <div>
            <label className={labelClass}>Current Password</label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                className={`${inputClass} pl-10 pr-12`}
                type={showCurrentPass ? 'text' : 'password'}
                value={passwordForm.current_password}
                onChange={(e) => setPasswordForm({ ...passwordForm, current_password: e.target.value })}
                placeholder="Enter current password"
                required
              />
              <button type="button" onClick={() => setShowCurrentPass(!showCurrentPass)}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-[10px] p-1.5 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-600">
                {showCurrentPass ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className={labelClass}>New Password</label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                className={`${inputClass} pl-10 pr-12`}
                type={showNewPass ? 'text' : 'password'}
                value={passwordForm.new_password}
                onChange={(e) => setPasswordForm({ ...passwordForm, new_password: e.target.value })}
                placeholder="Min 8 characters"
                required
              />
              <button type="button" onClick={() => setShowNewPass(!showNewPass)}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-[10px] p-1.5 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-600">
                {showNewPass ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
              </button>
            </div>
            {passwordForm.new_password && (
              <div className="mt-2">
                <div className="mb-1 flex gap-1">
                  <div className={`h-1.5 flex-1 rounded-full ${passwordStrength.color}`} />
                  <div className={`h-1.5 flex-1 rounded-full ${passwordStrength.level === 'Weak' ? 'bg-gray-200' : passwordStrength.color}`} />
                  <div className={`h-1.5 flex-1 rounded-full ${['Weak', 'Fair'].includes(passwordStrength.level) ? 'bg-gray-200' : passwordStrength.color}`} />
                </div>
                <p className={`text-xs font-medium ${passwordStrength.textColor}`}>Strength: {passwordStrength.level}</p>
              </div>
            )}
          </div>

          <div>
            <label className={labelClass}>Confirm New Password</label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                className={`${inputClass} pl-10 ${
                  passwordForm.new_password_confirmation && passwordForm.new_password === passwordForm.new_password_confirmation
                    ? 'border-green-400 bg-green-50 dark:bg-green-900/10'
                    : passwordForm.new_password_confirmation && passwordForm.new_password !== passwordForm.new_password_confirmation
                      ? 'border-red-400 bg-red-50 dark:bg-red-900/10'
                      : ''
                }`}
                type="password"
                value={passwordForm.new_password_confirmation}
                onChange={(e) => setPasswordForm({ ...passwordForm, new_password_confirmation: e.target.value })}
                placeholder="Re-enter new password"
                required
              />
            </div>
            {passwordForm.new_password_confirmation && passwordForm.new_password === passwordForm.new_password_confirmation && (
              <p className="mt-1 flex items-center gap-1 text-xs text-green-600"><CheckCircle className="h-3 w-3" /> Passwords match</p>
            )}
            {passwordForm.new_password_confirmation && passwordForm.new_password !== passwordForm.new_password_confirmation && (
              <p className="mt-1 text-xs text-red-500">Passwords do not match</p>
            )}
          </div>

          <button type="submit" disabled={loading} className={primaryButton}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            <span>{loading ? 'Saving...' : 'Update Password'}</span>
          </button>
        </form>
      );
    }

    if (id === 'developer') {
      return (
        <div className="space-y-4">
          <SectionTitle icon={Wrench}>Developer Tools</SectionTitle>
          <p className="text-xs text-gray-500 dark:text-gray-400">Testing tools for the clinic flow. Applies to the whole nurse portal.</p>

          {!devToolsAvailable ? (
            <p className="rounded-[10px] bg-gray-50 p-4 text-sm text-gray-500 dark:bg-gray-700/50 dark:text-gray-400">
              Developer Tools are turned off on this server.
            </p>
          ) : (
            <>
              <ToggleSwitch
                icon={Clock}
                label="Remove time Guard"
                description={timeGuardOff
                  ? 'On: appointments do not auto-expire; queue deadlines and past reschedule, follow-up and medicine expiry dates are not enforced.'
                  : 'Off: normal nurse portal time rules apply.'}
                checked={timeGuardOff || showDevPassword}
                disabled={devSaving}
                onChange={handleTimeGuardToggle}
              />

              {showDevPassword && !timeGuardOff && (
                <form onSubmit={confirmTimeGuardBypass} className="space-y-3 rounded-[10px] border border-amber-200 bg-amber-50/60 p-4 dark:border-amber-900/60 dark:bg-amber-950/20">
                  <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                    Enter the developer password to remove the time guard.
                  </p>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                    <input
                      type="password"
                      autoComplete="off"
                      autoFocus
                      value={devPassword}
                      onChange={(e) => { setDevPassword(e.target.value); setDevError(''); }}
                      className={`${inputClass} pl-10`}
                      placeholder="Developer password"
                      aria-label="Developer password"
                      required
                    />
                  </div>
                  {devError && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{devError}</p>}
                  <div className="flex flex-wrap gap-2">
                    <button type="submit" disabled={devSaving || !devPassword}
                      className="inline-flex items-center space-x-2 rounded-[10px] bg-maroon-800 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-maroon-900 disabled:opacity-50">
                      {devSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wrench className="h-4 w-4" />}
                      <span>{devSaving ? 'Checking...' : 'Remove time guard'}</span>
                    </button>
                    <button type="button" disabled={devSaving}
                      onClick={() => { setShowDevPassword(false); setDevPassword(''); setDevError(''); }}
                      className="rounded-[10px] px-4 py-2.5 text-sm font-semibold text-gray-500 transition hover:bg-gray-100 disabled:opacity-50 dark:text-gray-400 dark:hover:bg-gray-700/50">
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      );
    }

    if (id === 'system') {
      return (
        <div className="space-y-6">
          <div className="space-y-4">
            <SectionTitle icon={Building}>System Information</SectionTitle>
            <div className="space-y-3 text-sm">
              {[
                ['Version', systemInfo.version],
                ['Last Updated', systemInfo.lastUpdated],
                ['Environment', systemInfo.environment],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between rounded-[10px] bg-gray-50 p-4 dark:bg-gray-700/50">
                  <span className="text-gray-500 dark:text-gray-400">{label}</span>
                  <span className="font-medium text-gray-700 dark:text-gray-200">{value}</span>
                </div>
              ))}
              <div className="flex justify-between rounded-[10px] bg-gray-50 p-4 dark:bg-gray-700/50">
                <span className="text-gray-500 dark:text-gray-400">Logged in as</span>
                <span className="font-medium capitalize text-maroon-700 dark:text-maroon-400">{user.role || 'Nurse'}</span>
              </div>
            </div>
          </div>

          <div className="space-y-4 border-t border-gray-100 pt-5 dark:border-gray-700">
            <SectionTitle icon={LogOut}>Session</SectionTitle>
            <button
              type="button"
              onClick={handleLogout}
              className="flex w-full items-center justify-center space-x-2 rounded-[10px] bg-red-50 py-3 font-semibold text-red-700 transition hover:bg-red-100 dark:bg-red-900/20 dark:text-red-400 dark:hover:bg-red-900/30"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      );
    }

    if (id === 'chatbot') {
      return <ChatbotRemediesTab showToast={showToast} />;
    }

    return null;
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <NursePageTitle path="/nurse/settings" />
      <NurseToast message={message} type={messageType} onClose={() => setMessage('')} />

      <div className="rounded-[10px] border border-gray-100 bg-white p-4 dark:border-gray-700 dark:bg-gray-800 lg:p-6">
        <div className="grid gap-5 md:grid-cols-[220px_minmax(0,1fr)]">
          {/* Mobile accordion */}
          <div className="space-y-2 md:hidden">
            {tabs.map((tab) => {
              const isOpen = activeTab === tab.id;
              return (
                <div key={tab.id} className="overflow-hidden rounded-[10px] border border-gray-200 dark:border-gray-700">
                  <button
                    type="button"
                    onClick={() => setActiveTab(isOpen ? '' : tab.id)}
                    aria-expanded={isOpen}
                    aria-controls={`nurse-settings-panel-${tab.id}`}
                    className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-semibold transition-colors ${
                      isOpen
                        ? 'bg-maroon-800 text-white'
                        : 'bg-white text-gray-600 hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700/50'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <tab.icon className="h-4 w-4 shrink-0" />
                      <span>{tab.label}</span>
                    </span>
                    <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                  </button>

                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        id={`nurse-settings-panel-${tab.id}`}
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.25, ease: 'easeInOut' }}
                        className="overflow-hidden"
                      >
                        <div className="border-t border-gray-100 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
                          {renderPanel(tab.id)}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>

          {/* Desktop vertical tab rail */}
          <nav aria-label="Settings sections" className="hidden md:flex md:flex-col">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-pressed={(activeTab || 'general') === tab.id}
                className={`flex w-full items-center gap-3 rounded-[10px] border-b border-gray-100 px-4 py-3 text-left text-sm font-semibold transition-colors last:border-b-0 dark:border-gray-700 ${
                  activeTab === tab.id ? 'bg-maroon-800 text-white' : 'text-gray-500 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-700/50'
                }`}
              >
                <tab.icon className="h-4 w-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            ))}
          </nav>

          {/* Desktop panel */}
          <div className="hidden min-w-0 md:block md:border-l md:border-gray-200 md:pl-6 dark:border-gray-700">
            {(activeTab || 'general') === 'chatbot' ? (
              renderPanel('chatbot')
            ) : (
              <div className="grid">
                {tabs.filter((t) => t.id !== 'chatbot').map((tab) => {
                  const shown = (activeTab || 'general') === tab.id;
                  return (
                    <div
                      key={tab.id}
                      aria-hidden={!shown}
                      className={`[grid-area:1/1] min-w-0 ${shown ? '' : 'invisible pointer-events-none'}`}
                    >
                      {renderPanel(tab.id)}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Add / Edit Nurse Staff Profile Modal */}
      {staffModal && (
        <ModalShell labelledBy="staff-profile-modal-title" onClose={closeStaffModal} busy={staffSaving} width="max-w-lg">
          <header className="flex items-start gap-3 border-b border-gray-100 px-5 py-4 dark:border-gray-700 sm:px-6">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-maroon-50 text-maroon-800 dark:bg-maroon-900/20 dark:text-maroon-300">
              <User size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="staff-profile-modal-title" className="font-bold text-gray-900 dark:text-white">
                {staffModal.mode === 'edit' ? 'Edit Nurse Profile' : 'Add Nurse Profile'}
              </h2>
              <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
                Details shown to students when this nurse is selected as On Duty.
              </p>
            </div>
            <button type="button" onClick={closeStaffModal} disabled={staffSaving} aria-label="Close" className={`rounded-full p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 disabled:opacity-50 dark:hover:bg-gray-700 ${focus}`}>
              <X size={20} />
            </button>
          </header>
          <form onSubmit={submitStaffForm} className="flex min-h-0 flex-col">
            <div className="space-y-4 overflow-y-auto px-5 py-5 sm:px-6">
              {staffFormError && (
                <p role="alert" className="rounded-[10px] bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300">
                  {staffFormError}
                </p>
              )}
              <div>
                <label htmlFor="staff-full-name" className={labelClass}>Full Name *</label>
                <input
                  id="staff-full-name"
                  className={inputClass}
                  value={staffForm.full_name}
                  onChange={(e) => {
                    const full_name = e.target.value.replace(/[^\p{L}\s\-'.]/gu, '');
                    setStaffForm(curr => ({ ...curr, full_name }));
                    setStaffFormError('');
                  }}
                  placeholder="e.g. Anne Masangkay"
                  maxLength={150}
                  autoFocus
                  required
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="staff-role-title" className={labelClass}>Role / Title</label>
                  <input
                    id="staff-role-title"
                    className={inputClass}
                    value={staffForm.role_title}
                    onChange={(e) => setStaffForm(curr => ({ ...curr, role_title: e.target.value }))}
                    placeholder="Campus Nurse"
                    maxLength={100}
                  />
                </div>
                <div>
                  <label htmlFor="staff-license-number" className={labelClass}>PRC / Nurse License No.</label>
                  <input
                    id="staff-license-number"
                    className={inputClass}
                    value={staffForm.license_number}
                    onChange={(e) => setStaffForm(curr => ({ ...curr, license_number: e.target.value }))}
                    placeholder="e.g. 0847291"
                    maxLength={64}
                  />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="staff-clinic-name" className={labelClass}>Clinic / Unit</label>
                  <input
                    id="staff-clinic-name"
                    className={inputClass}
                    value={staffForm.clinic_name}
                    onChange={(e) => setStaffForm(curr => ({ ...curr, clinic_name: e.target.value }))}
                    placeholder="Campus Clinic · Medical Clinic"
                    maxLength={150}
                  />
                </div>
                <div>
                  <label htmlFor="staff-room" className={labelClass}>Room</label>
                  <input
                    id="staff-room"
                    className={inputClass}
                    value={staffForm.room}
                    onChange={(e) => setStaffForm(curr => ({ ...curr, room: e.target.value }))}
                    placeholder="Room 101"
                    maxLength={60}
                  />
                </div>
              </div>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-[10px] border border-gray-100 p-3 text-sm dark:border-gray-700">
                <input
                  type="checkbox"
                  checked={Boolean(staffForm.is_on_duty)}
                  onChange={(e) => setStaffForm(curr => ({ ...curr, is_on_duty: e.target.checked }))}
                  className="h-4 w-4 accent-maroon-800"
                />
                <span className="font-medium text-gray-700 dark:text-gray-200">Set as currently On Duty</span>
              </label>
            </div>
            <footer className="flex justify-end gap-2 border-t border-gray-100 px-5 py-4 dark:border-gray-700 sm:px-6">
              <button type="button" onClick={closeStaffModal} disabled={staffSaving} className={cancelButton}>Cancel</button>
              <button type="submit" disabled={staffSaving} className={`inline-flex h-11 items-center gap-2 rounded-[10px] bg-maroon-800 px-5 text-sm font-semibold text-white transition hover:bg-maroon-900 disabled:opacity-60 ${focus}`}>
                {staffSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                <span>{staffSaving ? 'Saving...' : staffModal.mode === 'edit' ? 'Save Profile' : 'Add Profile'}</span>
              </button>
            </footer>
          </form>
        </ModalShell>
      )}

      {showLogoutConfirm && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" role="presentation">
          <section role="dialog" aria-modal="true" aria-labelledby="settings-logout-title" className="w-full max-w-sm rounded-[10px] bg-white p-6 shadow-2xl dark:bg-gray-800">
            <h2 id="settings-logout-title" className="text-lg font-bold text-gray-900 dark:text-white">Sign out?</h2>
            <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">Are you sure you want to end your nurse session?</p>
            <div className="mt-6 flex gap-3">
              <button type="button" onClick={() => setShowLogoutConfirm(false)} disabled={logoutLoading} className="flex-1 rounded-[10px] bg-gray-100 px-4 py-2.5 text-sm font-semibold text-gray-700 disabled:opacity-50 dark:bg-gray-700 dark:text-gray-200">Cancel</button>
              <button type="button" onClick={confirmLogout} disabled={logoutLoading} className="flex-1 rounded-[10px] bg-red-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{logoutLoading ? 'Signing out...' : 'Sign Out'}</button>
            </div>
          </section>
        </div>
      )}

      <p className="pb-8 text-center text-xs text-gray-400">
        PUPBC CareLink v{systemInfo.version} • PUP Biñan Campus Clinic
      </p>
    </div>
  );
};

export default NurseSettings;
