import { useState } from 'react';
import KioskLayout from '../../layouts/KioskLayout';

const POLICIES = [
  {
    title: '1. Data Privacy',
    text: 'Your personal and health information is protected under RA 10173 (Data Privacy Act of 2012). We only collect what is necessary for your clinic visit.',
  },
  {
    title: '2. Accuracy of Information',
    text: 'Please ensure all information provided is accurate. False or incomplete details may affect the quality of care you receive from our clinic.',
  },
  {
    title: '3. Queue System',
    text: 'You will be assigned a queue number upon check-in. Priority may be given to emergency cases, PWDs, and pregnant students.',
  },
  {
    title: '4. Check-in Window',
    text: 'Check-in opens 15 minutes before your appointment and closes 30 minutes after. If you do not check in within this window, your appointment will expire.',
  },
  {
    title: '5. No-Show Policy',
    text: 'If you are absent when called, the nurse may skip your turn. Tell the nurse when you return. If you remain skipped after your original check-in deadline, your visit will be marked as no-show.',
  },
];

const KioskTerms = ({ onAgree, onBack }) => {
  const [accepted, setAccepted] = useState(false);

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!accepted) return;
    onAgree?.();
  };

  return (
    <KioskLayout contentClassName="items-center py-4 pb-8">
      <div className="w-full max-w-2xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900 md:text-3xl">Terms and Privacy</h1>
          <p className="mt-1 text-sm text-slate-600">Please review our clinic policies before proceeding.</p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-[15px] border border-maroon-100 bg-white shadow-sm"
        >
          <div className="divide-y divide-slate-100 px-5 sm:px-6">
            {POLICIES.map((policy) => (
              <section key={policy.title} className="py-3.5">
                <h2 className="text-sm font-bold text-maroon-900">{policy.title}</h2>
                <p className="mt-0.5 text-sm leading-snug text-slate-600">{policy.text}</p>
              </section>
            ))}
          </div>

          <div className="rounded-b-[15px] border-t border-maroon-100 bg-maroon-50/40 px-5 py-4 sm:px-6 space-y-5">
            <label className="flex cursor-pointer items-baseline gap-3.5 select-none">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(event) => setAccepted(event.target.checked)}
                className="h-4 w-4 shrink-0 cursor-pointer accent-maroon-800"
              />
              <span className="text-sm leading-snug text-slate-700">
                I have read and agree to the <strong className="font-semibold text-slate-900">Terms and Conditions</strong> and <strong className="font-semibold text-slate-900">Privacy Policy</strong>.
              </span>
            </label>

            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-center">
              <button
                type="button"
                onClick={onBack}
                className="min-h-14 w-full sm:w-auto rounded-[15px] border border-slate-300 bg-white px-6 py-3 text-[15px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={!accepted}
                className={`min-h-14 w-full sm:w-auto rounded-[15px] px-7 py-3 text-[15px] font-bold transition-colors ${
                  accepted
                    ? 'bg-maroon-800 text-white shadow-md shadow-maroon-900/15 hover:bg-maroon-900'
                    : 'cursor-not-allowed bg-slate-200 text-slate-400'
                }`}
              >
                Agree and Continue
              </button>
            </div>
          </div>
        </form>
      </div>
    </KioskLayout>
  );
};

export default KioskTerms;
