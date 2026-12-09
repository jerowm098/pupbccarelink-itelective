import { AlertTriangle, Clock, Mail, MapPin, PhoneCall } from 'lucide-react';

const Help = () => (
  <div className="max-w-2xl mx-auto space-y-5 animate-fadeInUp">
    <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Help &amp; Support</h1>

    <section aria-label="Emergency care guidance" className="rounded-[10px] border border-red-200 bg-red-50 p-5 dark:border-red-900/40 dark:bg-red-950/30">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="space-y-2 text-sm">
          <h2 className="text-base font-bold text-red-900 dark:text-red-200">Urgent Symptoms or Medical Emergency?</h2>
          <p className="text-red-800 dark:text-red-300">
            Do not wait for an online booking if you are experiencing trouble breathing, severe chest pain, heavy bleeding, fainting, seizures, or a severe allergic reaction.
          </p>
          <ul className="space-y-1.5 text-red-900 dark:text-red-200">
            <li className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /><span><strong>On Campus:</strong> Go directly to the <strong>PUP Biñan Campus Clinic (Ground Floor, Room 101, Main Academic Building)</strong> immediately or ask nearby staff/security for assistance.</span></li>
            <li className="flex items-start gap-2"><PhoneCall className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /><span><strong>Emergency Hotline (Philippines):</strong> Call <a href="tel:911" className="font-bold underline">911</a> or go to the nearest hospital emergency room if the clinic is closed.</span></li>
            <li className="flex items-start gap-2"><PhoneCall className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /><span><strong>24/7 Mental Health &amp; Crisis Hotline (NCMH):</strong> Call <a href="tel:1553" className="font-bold underline">1553</a> (Luzon landline toll-free) or <a href="tel:09178998727" className="font-bold underline">0917-899-8727</a> / <a href="tel:09663514518" className="font-bold underline">0966-351-4518</a>.</span></li>
            <li className="flex items-start gap-2"><Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /><span><strong>Clinic Hours:</strong> Monday to Saturday, 8:00 AM – 5:00 PM (including 12:00 PM – 1:00 PM; closed Sundays &amp; Philippine holidays).</span></li>
          </ul>
        </div>
      </div>
    </section>

    <div className="bg-white dark:bg-gray-800 rounded-[10px] p-6 border border-gray-100 dark:border-gray-700 space-y-4">
      <div>
        <h3 className="font-semibold text-gray-900 dark:text-white">How to book an appointment?</h3>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Go to Appointments, select a date (Monday to Saturday), pick an available time slot, choose a service, and confirm your booking.</p>
      </div>
      <div>
        <h3 className="font-semibold text-gray-900 dark:text-white">How to view my QR code and queue number?</h3>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Go to the My QR Code tab on the day of your approved appointment to view, download, or print your QR code and track your live queue number.</p>
      </div>
      <div>
        <h3 className="font-semibold text-gray-900 dark:text-white">Contact Clinic</h3>
        <p className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 mt-1">
          <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
          Visit the PUP Biñan Campus Clinic or email <a href="mailto:pupbinancarelink@gmail.com" className="text-maroon-800 underline dark:text-maroon-300">pupbinancarelink@gmail.com</a>.
        </p>
      </div>
    </div>
  </div>
);

export default Help;
