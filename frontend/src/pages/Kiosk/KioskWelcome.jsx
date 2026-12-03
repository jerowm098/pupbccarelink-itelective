import { useState, useEffect } from 'react';
import { Clock, Users, Stethoscope, Activity, AlertCircle } from 'lucide-react';
import clinicLogo from '../../assets/clinic-logo.webp';
import KioskLayout from '../../layouts/KioskLayout';
import { useKioskTimeGuardBypass } from '../../services/devTools';

export const isClinicOpenManila = (date = new Date()) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Manila',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date).map((part) => [part.type, part.value]),
  );
  const hour = Number(parts.hour) % 24;
  const minute = Number(parts.minute);
  const totalMinutes = hour * 60 + minute;
  return parts.weekday !== 'Sun' && totalMinutes >= 8 * 60 && totalMinutes < 17 * 60;
};

const getGreeting = (date) => {
  const hour = Number(
    new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', hour: '2-digit', hour12: false }).format(date),
  ) % 24;
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
};

const KioskWelcome = ({ onStart }) => {
  const [time, setTime] = useState(() => new Date());
  const timeGuardBypassed = useKioskTimeGuardBypass();

  useEffect(() => {
    const timer = setInterval(() => {
      setTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const greeting = getGreeting(time);
  const clinicOpen = timeGuardBypassed || isClinicOpenManila(time);

  const featureCards = [
    { icon: Clock, title: 'Quick Check-In', desc: 'Complete your clinic registration in seconds.' },
    { icon: Users, title: 'Smart Queue', desc: 'Real-time tracking with priority assignment.' },
    { icon: Stethoscope, title: 'Clinic Services', desc: 'Consultations, certificates, and healthcare.' },
  ];

  const formatDate = (date) => ({
    weekday: date.toLocaleDateString('en-US', { timeZone: 'Asia/Manila', weekday: 'long' }),
    fullDate: date.toLocaleDateString('en-US', { timeZone: 'Asia/Manila', month: 'long', day: 'numeric', year: 'numeric' }),
    timeStr: date.toLocaleTimeString('en-US', { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit', hour12: true }),
  });

  const dateInfo = formatDate(time);

  return (
    <KioskLayout contentClassName="flex-col items-center justify-center py-8 md:flex-row">
      <div className="z-20 mb-6 text-center md:absolute md:right-12 md:top-8 md:mb-0 md:text-right">
        <div className="mb-1 flex items-center justify-center gap-2 md:justify-end">
          <span className={`h-2 w-2 rounded-full ${clinicOpen ? 'bg-green-400' : 'bg-amber-400'}`} aria-hidden="true" />
          <span className={`text-xs font-medium uppercase tracking-widest ${clinicOpen ? 'text-green-300' : 'text-amber-300'}`}>
            {clinicOpen ? 'Live' : 'Closed'}
          </span>
        </div>
        <p className="text-4xl font-light leading-none tracking-wider text-white md:text-5xl">
          {dateInfo.timeStr}
        </p>
        <p className="mt-1 text-sm text-white/75">
          {dateInfo.weekday} • {dateInfo.fullDate}
        </p>
      </div>

      <div className="mx-auto w-full max-w-4xl space-y-5 px-4 text-center md:space-y-6">
        <img
          src={clinicLogo}
          alt="PUPBC CareLink logo"
          className="mx-auto h-28 w-28 rounded-full border border-white/20 bg-white/5 object-cover md:h-32 md:w-32"
        />

        <div>
          <p className="text-base font-medium text-yellow-300 md:text-lg">{greeting}</p>
          <h1 className="mt-1 text-5xl font-extrabold leading-none tracking-tight text-white md:text-6xl lg:text-7xl">
            PUPBC <span className="text-yellow-400">CareLink</span>
          </h1>
          <p className="mt-3 text-lg font-medium text-white/90 md:text-xl">Clinic Self-Service Kiosk</p>
        </div>

        <p className="mx-auto max-w-lg text-base leading-relaxed text-white/80">
          Welcome to the PUP Biñan Campus Clinic. Use this kiosk to check in, monitor your queue, and access clinic services.
        </p>

        <ul className="mx-auto grid max-w-3xl grid-cols-1 gap-x-8 gap-y-4 border-y border-white/15 py-5 text-left sm:grid-cols-3">
          {featureCards.map((card) => (
            <li key={card.title} className="flex items-start gap-3">
              <card.icon className="mt-0.5 h-5 w-5 shrink-0 text-yellow-300" aria-hidden="true" />
              <div>
                <p className="text-base font-semibold text-white">{card.title}</p>
                <p className="text-sm leading-snug text-white/75">{card.desc}</p>
              </div>
            </li>
          ))}
        </ul>

        {!clinicOpen && (
          <div
            role="status"
            className="mx-auto flex max-w-xl items-start gap-3 rounded-[15px] border border-amber-300/40 bg-amber-950/50 px-5 py-4 text-left text-amber-100"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold text-amber-200">Clinic Closed</p>
              <p className="mt-0.5 text-sm leading-snug text-amber-100/90">
                The PUP Biñan Campus Clinic is currently closed. Self-service check-in is open Monday to Saturday, 8:00 AM – 5:00 PM (closed on Sundays).
              </p>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={clinicOpen ? onStart : undefined}
          disabled={!clinicOpen}
          className={`inline-flex min-h-16 min-w-[240px] items-center justify-center rounded-[15px] px-12 py-4 text-xl font-extrabold shadow-lg focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-white ${
            clinicOpen
              ? 'cursor-pointer bg-yellow-400 text-maroon-950 shadow-yellow-400/20'
              : 'cursor-not-allowed border border-white/20 bg-white/10 text-white/60 shadow-none'
          }`}
        >
          {clinicOpen ? 'Tap to Start' : 'Clinic Closed'}
        </button>
      </div>

      <div className="absolute bottom-6 right-8 z-20 md:bottom-8 md:right-12">
        <div className="flex items-center gap-3 rounded-[15px] border border-white/15 bg-maroon-950/60 px-4 py-3">
          <Activity className={`h-5 w-5 ${clinicOpen ? 'text-green-300' : 'text-amber-300'}`} aria-hidden="true" />
          <div>
            <p className="text-sm font-medium text-white">{clinicOpen ? 'Clinic Open' : 'Clinic Closed'}</p>
            <p className="text-xs text-white/75">Mon–Sat • 8:00 AM – 5:00 PM</p>
          </div>
        </div>
      </div>
    </KioskLayout>
  );
};

export default KioskWelcome;