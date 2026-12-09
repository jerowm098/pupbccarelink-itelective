import pupbg from '../assets/pupbg.webp';

// Shared kiosk frame: clean clinical white canvas with subtle PUP maroon accents
// and a faint campus watermark so text and touch controls stay high-contrast.
const KioskLayout = ({ children, contentClassName = 'items-center py-8' }) => (
  <div className="relative flex min-h-screen w-full flex-col overflow-x-hidden bg-[#f8f5f3] text-slate-900">
    <div className="relative z-20 h-1.5 w-full bg-gradient-to-r from-maroon-900 via-maroon-800 to-maroon-700" aria-hidden="true" />
    <img src={pupbg} alt="" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-[0.05] grayscale" />
    <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-maroon-50/75 via-white/90 to-[#f8f5f3]" aria-hidden="true" />

    <div className={`relative z-10 flex flex-1 justify-center px-6 md:px-12 ${contentClassName}`}>
      {children}
    </div>

    <p className="relative z-10 mt-auto pb-4 pt-2 text-center text-xs font-medium text-slate-500">
      PUP Biñan Campus • Clinic Health Services
    </p>
  </div>
);

export default KioskLayout;
