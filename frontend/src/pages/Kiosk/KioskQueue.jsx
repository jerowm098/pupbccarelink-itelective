import { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle, Clock, User, Users } from 'lucide-react';
import api from '../../services/api';
import KioskLayout from '../../layouts/KioskLayout';

const DEMO_QUEUE_DATA = {
  now_serving: { queue_number: 'R-004' },
  queue: [
    { id: 'demo-1', status: 'waiting' },
    { id: 'demo-2', status: 'waiting' },
    { id: 'demo-checkin', status: 'waiting' },
  ],
};

const KioskQueue = ({ checkin, onDone, demoMode = false }) => {
  const isPriority = checkin.queue_type === 'priority';
  const [queueData, setQueueData] = useState(null);
  const [countdown, setCountdown] = useState(30);
  const queueRequestPending = useRef(false);

  useEffect(() => {
    if (demoMode) {
      setQueueData(DEMO_QUEUE_DATA);
      const cInterval = setInterval(() => {
        setCountdown((prev) => Math.max(0, prev - 1));
      }, 1000);
      return () => clearInterval(cInterval);
    }
    fetchQueue();
    const qInterval = setInterval(fetchQueue, 10000);
    const cInterval = setInterval(() => {
      setCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => { clearInterval(qInterval); clearInterval(cInterval); };
  }, [demoMode]);

  useEffect(() => {
    if (countdown <= 0) {
      onDone();
    }
  }, [countdown, onDone]);

  const fetchQueue = async () => {
    if (queueRequestPending.current || document.hidden) return;
    queueRequestPending.current = true;
    try {
      const res = await api.get('/kiosk/queue');
      if (res.data.success) setQueueData(res.data.data);
    } catch { /* Keep the last known queue visible during a connection failure. */ }
    finally { queueRequestPending.current = false; }
  };

  const position = queueData?.queue?.findIndex(q => q.id === checkin.id) ?? -1;
  const aheadCount = position < 0 ? 0 : queueData.queue.slice(0, position).filter(q => q.status === 'waiting').length;
  const waitTime = aheadCount * 5;

  return (
    <KioskLayout>
      <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}
        className="w-full max-w-lg mx-auto text-center">

        <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', delay: 0.2 }}
          className="w-20 h-20 bg-emerald-50 rounded-full flex items-center justify-center mx-auto mb-4 border-2 border-emerald-200">
          <CheckCircle className="w-10 h-10 text-emerald-600" />
        </motion.div>

        <h1 className="text-2xl md:text-3xl font-bold text-slate-900 mb-2">Checked In!</h1>
        <p className="text-slate-600 mb-6">Please wait for your number to be called</p>

        <motion.div
          initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 200, delay: 0.4 }}
          className={`rounded-[15px] p-8 md:p-10 mb-6 border-2 relative overflow-hidden shadow-sm ${
            isPriority ? 'bg-maroon-50 border-maroon-300' : 'bg-white border-maroon-200'
          }`}>
          <p className="text-slate-500 text-sm font-medium mb-2 relative z-10">Your Queue Number</p>
          <p className="text-7xl md:text-9xl font-black tracking-wider tabular-nums relative z-10 text-maroon-800">
            {checkin.queue_number}
          </p>
          <span className={`inline-block px-4 py-1.5 rounded-full text-sm font-semibold mt-3 relative z-10 ${
            isPriority ? 'bg-maroon-800 text-white' : 'bg-maroon-50 text-maroon-800 border border-maroon-200'
          }`}>
            {checkin.priority} Priority
          </span>
        </motion.div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-6">
          <div className="bg-white rounded-[15px] p-4 border border-maroon-100 shadow-sm">
            <User className="w-5 h-5 text-maroon-700 mx-auto mb-1" />
            <p className="text-slate-500 text-xs">Patient</p>
            <p className="text-slate-900 text-sm font-semibold truncate">{checkin.student_id}</p>
          </div>
          <div className="bg-white rounded-[15px] p-4 border border-maroon-100 shadow-sm">
            <Users className="w-5 h-5 text-maroon-700 mx-auto mb-1" />
            <p className="text-slate-500 text-xs">Ahead</p>
            <p className="text-slate-900 text-sm font-semibold tabular-nums">{aheadCount} patient{aheadCount !== 1 ? 's' : ''}</p>
          </div>
          <div className="bg-white rounded-[15px] p-4 border border-maroon-100 shadow-sm">
            <Clock className="w-5 h-5 text-maroon-700 mx-auto mb-1" />
            <p className="text-slate-500 text-xs">Est. Wait</p>
            <p className="text-slate-900 text-sm font-semibold tabular-nums">~{waitTime} min</p>
          </div>
        </div>

        {queueData?.now_serving && (
          <div className="bg-emerald-50 rounded-[15px] p-4 mb-6 border border-emerald-200 flex items-center justify-between">
            <span className="text-emerald-800 text-sm font-bold">NOW SERVING</span>
            <span className="text-emerald-900 text-xl font-extrabold tabular-nums">{queueData.now_serving.queue_number}</span>
          </div>
        )}

        <p className="text-slate-500 text-xs mb-4 tabular-nums">
          Screen resets in {countdown}s
        </p>

        <button
          type="button"
          onClick={onDone}
          className="inline-flex min-h-16 w-full cursor-pointer items-center justify-center rounded-[15px] bg-maroon-800 px-12 py-4 text-lg font-extrabold text-white shadow-lg shadow-maroon-900/15 hover:bg-maroon-900"
        >
          Done
        </button>
      </motion.div>
    </KioskLayout>
  );
};

export default KioskQueue;
