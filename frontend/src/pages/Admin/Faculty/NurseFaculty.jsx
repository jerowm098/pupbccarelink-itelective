import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { History, Pill, Stethoscope, Users, X } from 'lucide-react';
import api from '../../../services/api';
import NursePageSkeleton from '../../../components/NursePageSkeleton';
import NursePageTitle from '../../../components/NursePageTitle';
import { NurseToast } from '../../../components/NurseFeedback';
import useNurseSync from '../../../hooks/useNurseSync';
import { ModalShell } from '../Academic/AcademicFormModal';
import { focus } from '../Students/directoryOptions';
import ConsultationForm from './ConsultationForm';
import DispenseForm from './DispenseForm';
import DispensingHistory from './DispensingHistory';
import FacultyDetails from './FacultyDetails';
import FacultyDirectory from './FacultyDirectory';

/*
 * Faculty: clean directory-first layout. Consultation, Dispense Medicine, and
 * Dispensing History open in organized modals so the page stays uncluttered.
 */
const EMPTY_ROSTER = { list: [], stats: { total: 0 } };

const NurseFaculty = () => {
  const [params, setParams] = useSearchParams();
  const memberId = params.get('member') || '';
  const [roster, setRoster] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('success');
  // Active quick-action modal: null | 'consultation' | 'dispense' | 'history'
  const [modal, setModal] = useState(() => {
    const t = params.get('tab');
    return ['consultation', 'dispense', 'history'].includes(t) ? t : null;
  });
  const [historyFaculty, setHistoryFaculty] = useState(() => params.get('faculty') || '');

  const notify = useCallback((text, type = 'success') => { setMessageType(type); setMessage(text); }, []);
  const go = useCallback(next => setParams(next), [setParams]);

  const loadRoster = useCallback(async (signal, silent = false) => {
    try {
      const list = [];
      let first = null;
      for (let page = 1; page <= 10; page += 1) {
        const { data } = await api.get('/nurse/faculty', { params: { per_page: 100, page }, signal });
        if (signal?.aborted) return;
        if (!first) first = data;
        list.push(...(data.data?.data || []));
        if (page >= (data.data?.last_page || 1)) break;
      }
      setRoster({ list, stats: first.stats || EMPTY_ROSTER.stats });
      setError('');
    } catch (err) {
      if (signal?.aborted || err.code === 'ERR_CANCELED') return;
      if (silent) throw err;
      setError('Failed to load faculty.');
      setRoster(current => current || EMPTY_ROSTER);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadRoster(controller.signal);
    return () => controller.abort();
  }, [loadRoster]);

  useNurseSync(['faculty'], signal => loadRoster(signal, true));

  const closeModal = () => {
    setModal(null);
    if (params.get('tab') || params.get('faculty')) {
      const next = new URLSearchParams(params);
      next.delete('tab');
      next.delete('faculty');
      setParams(next, { replace: true });
    }
  };

  if (!roster) return <NursePageSkeleton variant="cards" label="Loading faculty" />;

  const { stats } = roster;
  const active = roster.list.filter(member => member.status === 'active');

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <NursePageTitle path="/nurse/faculty" />

      {error && <p role="alert" className="rounded-[10px] bg-red-50 p-3 text-center text-sm font-medium text-red-700 dark:bg-red-900/20 dark:text-red-400">{error}</p>}

      <NurseToast message={message} type={messageType} onClose={() => setMessage('')} />

      {memberId ? (
        <FacultyDetails
          key={memberId}
          id={memberId}
          onBack={() => go({})}
          onNotify={notify}
          onViewHistory={id => {
            go({});
            setHistoryFaculty(id);
            setModal('history');
          }}
        />
      ) : (
        <>
          {/* Compact summary + quick modal actions bar */}
          <section
            aria-label="Faculty overview and quick actions"
            className="flex flex-col gap-4 rounded-[10px] border border-gray-100 bg-white p-4 sm:flex-row sm:items-center sm:justify-between lg:px-6 dark:border-gray-700 dark:bg-gray-800"
          >
            <div className="flex items-center gap-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-maroon-50 text-maroon-800 dark:bg-maroon-900/30 dark:text-maroon-300">
                <Users size={20} aria-hidden="true" />
              </span>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Registered Faculty</p>
                <p className="text-xl font-bold tabular-nums text-gray-900 dark:text-white">
                  {stats.total} <span className="text-xs font-normal text-gray-500 dark:text-gray-400">({active.length} active)</span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setModal('consultation')}
                className={`inline-flex h-10 items-center gap-2 rounded-[10px] bg-maroon-800 px-4 text-sm font-semibold text-white transition hover:bg-maroon-900 ${focus}`}
              >
                <Stethoscope className="h-4 w-4" aria-hidden="true" />
                Record Consultation
              </button>
              <button
                type="button"
                onClick={() => setModal('dispense')}
                className={`inline-flex h-10 items-center gap-2 rounded-[10px] border border-maroon-200 bg-white px-4 text-sm font-semibold text-maroon-800 transition hover:bg-maroon-50 dark:border-maroon-800 dark:bg-transparent dark:text-maroon-300 dark:hover:bg-maroon-900/20 ${focus}`}
              >
                <Pill className="h-4 w-4" aria-hidden="true" />
                Dispense Medicine
              </button>
              <button
                type="button"
                onClick={() => { setHistoryFaculty(''); setModal('history'); }}
                className={`inline-flex h-10 items-center gap-2 rounded-[10px] border border-gray-200 bg-white px-4 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 dark:border-gray-600 dark:bg-transparent dark:text-gray-200 dark:hover:bg-gray-700 ${focus}`}
              >
                <History className="h-4 w-4" aria-hidden="true" />
                Dispensing History
              </button>
            </div>
          </section>

          <FacultyDirectory
            onView={id => go({ member: id })}
            onChanged={() => loadRoster(undefined, true).catch(() => {})}
            onNotify={notify}
          />
        </>
      )}

      {modal === 'consultation' && (
        <ModalShell labelledBy="faculty-consult-modal-title" onClose={closeModal} busy={false} width="max-w-2xl">
          <header className="flex items-start gap-3 border-b border-gray-100 px-5 py-4 dark:border-gray-700 sm:px-6">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-maroon-50 text-maroon-800 dark:bg-maroon-900/20 dark:text-maroon-300">
              <Stethoscope size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="faculty-consult-modal-title" className="font-bold text-gray-900 dark:text-white">Record Faculty Consultation</h2>
              <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">Log a clinic visit for a faculty member. It will appear on their record.</p>
            </div>
            <button type="button" onClick={closeModal} aria-label="Close" className={`rounded-full p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-700 ${focus}`}>
              <X size={20} />
            </button>
          </header>
          <div className="overflow-y-auto px-5 py-5 sm:px-6">
            {active.length === 0 ? (
              <p className="rounded-[10px] bg-gray-50 p-4 text-sm text-gray-600 dark:bg-gray-700/40 dark:text-gray-300">
                There is no active faculty member yet. Add one in the Faculty Directory first.
              </p>
            ) : (
              <ConsultationForm
                facultyOptions={active}
                onCancel={closeModal}
                onDone={text => {
                  notify(text);
                  closeModal();
                  loadRoster(undefined, true).catch(() => {});
                }}
              />
            )}
          </div>
        </ModalShell>
      )}

      {modal === 'dispense' && (
        <ModalShell labelledBy="faculty-dispense-modal-title" onClose={closeModal} busy={false} width="max-w-2xl">
          <header className="flex items-start gap-3 border-b border-gray-100 px-5 py-4 dark:border-gray-700 sm:px-6">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-maroon-50 text-maroon-800 dark:bg-maroon-900/20 dark:text-maroon-300">
              <Pill size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="faculty-dispense-modal-title" className="font-bold text-gray-900 dark:text-white">Dispense Medicine to Faculty</h2>
              <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">Stock is automatically deducted from clinic inventory using first-expiry first.</p>
            </div>
            <button type="button" onClick={closeModal} aria-label="Close" className={`rounded-full p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-700 ${focus}`}>
              <X size={20} />
            </button>
          </header>
          <div className="overflow-y-auto px-5 py-5 sm:px-6">
            {active.length === 0 ? (
              <p className="rounded-[10px] bg-gray-50 p-4 text-sm text-gray-600 dark:bg-gray-700/40 dark:text-gray-300">
                There is no active faculty member yet. Add one in the Faculty Directory first.
              </p>
            ) : (
              <DispenseForm
                facultyOptions={active}
                onCancel={closeModal}
                onDone={text => {
                  notify(text);
                  closeModal();
                  loadRoster(undefined, true).catch(() => {});
                }}
              />
            )}
          </div>
        </ModalShell>
      )}

      {modal === 'history' && (
        <ModalShell labelledBy="faculty-history-modal-title" onClose={closeModal} busy={false} width="max-w-5xl">
          <header className="flex items-start gap-3 border-b border-gray-100 px-5 py-4 dark:border-gray-700 sm:px-6">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-maroon-50 text-maroon-800 dark:bg-maroon-900/20 dark:text-maroon-300">
              <History size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="faculty-history-modal-title" className="font-bold text-gray-900 dark:text-white">Faculty Dispensing History</h2>
              <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">All medicines released to faculty members from the clinic inventory.</p>
            </div>
            <button type="button" onClick={closeModal} aria-label="Close" className={`rounded-full p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-700 ${focus}`}>
              <X size={20} />
            </button>
          </header>
          <div className="overflow-y-auto p-5 sm:p-6">
            <DispensingHistory
              faculty={roster.list}
              facultyId={historyFaculty}
              onFacultyId={setHistoryFaculty}
            />
          </div>
        </ModalShell>
      )}
    </div>
  );
};

export default NurseFaculty;
