import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { 
  Bell, 
  Check, 
  Plus, 
  Calendar, 
  Clock,
  Tag, 
  X,
  CreditCard,
  CheckCircle,
  AlertTriangle,
  Repeat,
  Phone,
  Mail
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import Card from '../components/UI/Card';
import Button from '../components/UI/Button';

const Reminders = () => {
  const { user } = useAuth();
  const [reminders, setReminders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [emailStatus, setEmailStatus] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);

  const [showAddForm, setShowAddForm] = useState(false);
  const [title, setTitle] = useState('');
  const [type, setType] = useState('Credit Card Due Date');
  const [dueDate, setDueDate] = useState('');
  const [isRecurring, setIsRecurring] = useState(false);
  const [amount, setAmount] = useState('');
  const [priority, setPriority] = useState('Medium');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [phone, setPhone] = useState('');
  const [savingPhone, setSavingPhone] = useState(false);
  const [testingSms, setTestingSms] = useState(false);

  const reminderTypes = [
    'Credit Card Due Date',
    'Subscription Renewal',
    'EMI Due Date',
    'Insurance Renewal',
    'Passport Expiry',
    'Driving Licence Renewal'
  ];

  const fetchReminders = async () => {
    try {
      const res = await axios.get('/api/reminders');
      if (res.data.success) {
        const records = Array.isArray(res.data.reminders) ? res.data.reminders : [];
        setReminders(records.map((reminder) => ({
          ...reminder,
          title: reminder.title || 'Untitled reminder',
          amount: Number(reminder.amount) || 0,
          dueDate: reminder.dueDate || new Date().toISOString()
        })));
      }
    } catch (err) {
      console.error('Error fetching reminders:', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReminders();
  }, []);

  const handleComplete = async (id) => {
    try {
      const res = await axios.put(`/api/reminders/${id}/complete`);
      if (res.data.success) {
        fetchReminders();
      }
    } catch (err) {
      console.error('Error dismissing reminder:', err.message);
    }
  };

  const handleTomorrow = async (id) => {
    await axios.put(`/api/reminders/${id}/tomorrow`);
    fetchReminders();
  };

  const handleSnooze = async (id) => {
    const value = window.prompt('Remind me again at (YYYY-MM-DDTHH:mm):');
    if (!value) return;
    try {
      await axios.put(`/api/reminders/${id}/snooze`, { snoozeUntil: new Date(value).toISOString() });
      fetchReminders();
    } catch (err) {
      setFormError(err.response?.data?.message || 'Could not snooze reminder.');
    }
  };

  const savePhone = async (e) => {
    e.preventDefault();
    setSavingPhone(true);
    try {
      await axios.put('/api/auth/me', {
        phone,
        reminderSettings: { channels: { sms: true } }
      });
    } finally {
      setSavingPhone(false);
    }
  };

  const testEmail = async () => {
    setSendingEmail(true);
    setEmailStatus('');
    try {
      const res = await axios.post('/api/reminders/test-email');
      setEmailStatus(res.data.message);
    } catch (err) {
      setEmailStatus(err.response?.data?.message || 'Could not send test email.');
    } finally {
      setSendingEmail(false);
    }
  };

  const resendVerification = async () => {
    setSendingEmail(true);
    setEmailStatus('');
    try {
      const res = await axios.post('/api/auth/resend-verification');
      setEmailStatus(res.data.message);
    } catch (err) {
      setEmailStatus(err.response?.data?.message || 'Could not resend verification email.');
    } finally {
      setSendingEmail(false);
    }
  };

  const testSms = async () => {
    setTestingSms(true);
    try {
      const res = await axios.post('/api/reminders/test-sms');
      setFormError(res.data.mocked ? 'Test SMS logged only. Add Twilio settings for real phone delivery.' : 'Test SMS sent successfully.');
    } catch (err) {
      setFormError(err.response?.data?.message || 'Could not send test SMS.');
    } finally {
      setTestingSms(false);
    }
  };

  // Create custom reminder
  const handleCreate = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!title || !dueDate) {
      return setFormError('Please fill in all fields.');
    }

    setSubmitting(true);
    try {
      const res = await axios.post('/api/reminders', { 
        title, 
        type, 
        dueDate,
        isRecurring,
        amount: amount ? parseFloat(amount) : 0,
        priority
      });
      if (res.data.success) {
        setShowAddForm(false);
        setTitle('');
        setType('Credit Card Due Date');
        setDueDate('');
        setIsRecurring(false);
        setAmount('');
        setPriority('Medium');
        fetchReminders();
      }
    } catch (err) {
      setFormError(err.response?.data?.message || 'Error creating reminder.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8 relative">
      
      {/* Title Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between space-y-4 sm:space-y-0">
        <div>
          <h1 className="text-3xl font-display font-extrabold text-white tracking-tight flex items-center space-x-2">
            <Bell className="h-7 w-7 text-indigo-400" />
            <span>Reminder Engine</span>
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            Track expirations, loan EMIs, and custom subscription due dates.
          </p>
        </div>
        <Button variant="primary" icon={Plus} onClick={() => setShowAddForm(true)}>
          Create Custom Reminder
        </Button>
      </div>

      {/* Main notification body */}
      {loading ? (
        <div className="text-center py-20">
          <div className="relative w-12 h-12 mx-auto">
            <div className="absolute inset-0 rounded-full border-4 border-indigo-500/20"></div>
            <div className="absolute inset-0 rounded-full border-4 border-t-indigo-500 border-r-indigo-500 animate-spin"></div>
          </div>
          <p className="mt-4 text-slate-400 font-display text-sm">Querying active triggers...</p>
        </div>
      ) : reminders.filter(r => ['PENDING', 'SNOOZED', 'Pending', 'Sent'].includes(r.status)).length === 0 ? (
        <Card className="text-center py-16 border-dashed border-slate-800">
          <CheckCircle className="h-12 w-12 text-emerald-500 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-slate-205 font-display">You're All Caught Up!</h3>
          <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">
            All documents and payment alerts are currently clear. You will receive dashboard notices before deadlines arrive.
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {reminders
            .filter(r => ['PENDING', 'SNOOZED', 'Pending', 'Sent'].includes(r.status))
            .map((rem) => {
              const isOverdue = new Date(rem.dueDate) < new Date();
              return (
                <div 
                  key={rem._id}
                  className="glass-panel rounded-2xl p-5 border border-slate-800 flex flex-col md:flex-row md:items-center md:justify-between gap-4 transition-all hover:border-slate-700"
                >
                  <div className="flex items-start space-x-3.5 min-w-0">
                    <div className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 shadow-md
                      ${isOverdue 
                        ? 'bg-rose-500/10 text-rose-400 border border-rose-500/10' 
                        : 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/10'
                      }
                    `}>
                      <Bell className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center space-x-2">
                        <h3 className="text-sm sm:text-base font-semibold text-slate-200">{rem.title}</h3>
                        {rem.isRecurring && (
                          <span className="flex items-center text-[10px] text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/15">
                            <Repeat className="h-2.5 w-2.5 mr-1" /> Recurring
                          </span>
                        )}
                        <span className={`text-[9px] font-bold px-2 py-0.5 rounded border ${
                          rem.priority === 'High' 
                            ? 'bg-rose-500/10 text-rose-400 border-rose-500/20' 
                            : rem.priority === 'Medium'
                            ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                            : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}>
                          {rem.priority} Priority
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 mt-1.5 text-[10px] text-slate-500">
                        <span className="font-semibold bg-slate-900 px-2 py-0.5 rounded border border-slate-850">
                          {rem.type}
                        </span>
                        {rem.amount > 0 && (
                          <span className="font-semibold text-indigo-400 bg-indigo-500/5 px-2 py-0.5 rounded border border-indigo-500/10">
                            ₹{rem.amount.toLocaleString()}
                          </span>
                        )}
                        {rem.document && (
                          <span className="flex items-center text-slate-400 italic">
                            Linked: <span className="underline ml-1 font-sans">{rem.document.name}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between md:justify-end md:space-x-6">
                    <div className="text-left md:text-right shrink-0">
                      <p className={`text-xs font-bold flex items-center ${isOverdue ? 'text-red-400' : 'text-slate-350'}`}>
                        {isOverdue && <AlertTriangle className="h-3 w-3 mr-1 text-red-400 shrink-0" />}
                        {new Date(rem.dueDate).toLocaleDateString()}
                      </p>
                      <p className="text-[9px] text-slate-500 mt-0.5">{isOverdue ? 'Overdue!' : 'Deadline Date'}</p>
                    </div>

                    <div className="flex flex-wrap justify-end gap-2">
                      <Button variant="secondary" size="sm" onClick={() => handleComplete(rem._id)} icon={Check}>Completed</Button>
                      <Button variant="secondary" size="sm" onClick={() => handleTomorrow(rem._id)} icon={Calendar}>Tomorrow</Button>
                      <Button variant="secondary" size="sm" onClick={() => handleSnooze(rem._id)} icon={Clock}>Snooze</Button>
                    </div>
                  </div>
                </div>
              );
            })}
        </div>
      )}

      <Card className="border-[var(--forest)]/20">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex items-start gap-3">
            <Mail className="h-5 w-5 text-[var(--forest)] mt-0.5 shrink-0" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Registered Reminder Email
              </p>
              <p className="text-sm font-bold text-[var(--ink)] mt-0.5 flex items-center gap-2 flex-wrap">
                <span>{user?.email || 'No email'}</span>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${user?.isVerified ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                  {user?.isVerified ? 'Verified' : 'Unverified — verify to receive emails'}
                </span>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {!user?.isVerified && (
              <Button type="button" variant="primary" size="sm" loading={sendingEmail} onClick={resendVerification}>
                Resend Verification Email
              </Button>
            )}
            <Button type="button" variant="secondary" size="sm" loading={sendingEmail} onClick={testEmail}>
              Test Email
            </Button>
          </div>
        </div>
        {emailStatus && (
          <p className="text-xs text-[var(--forest)] font-medium mt-3 p-2.5 rounded-lg bg-[#eef5f1] border border-[var(--forest)]/20">
            {emailStatus}
          </p>
        )}
      </Card>

      <Card className="border-emerald-500/10">
        <form onSubmit={savePhone} className="flex flex-col md:flex-row md:items-end gap-3">
          <div className="flex-1">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              SMS phone number
            </label>
            <div className="relative">
              <Phone className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 9876543210" className="w-full rounded-xl border border-slate-800 bg-slate-900/70 pl-10 pr-3 py-2.5 text-sm text-slate-100" />
            </div>
          </div>
          <div className="flex gap-2">
            <Button type="submit" variant="secondary" loading={savingPhone}>Save SMS number</Button>
            <Button type="button" variant="secondary" loading={testingSms} onClick={testSms}>Test SMS</Button>
          </div>
        </form>
        <p className="text-[10px] text-slate-500 mt-2">SMS is sent three days before due date, then after five hours if unanswered, up to three notifications.</p>
      </Card>

      {/* CREATE REMINDER MODAL */}
      {showAddForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-[#080a12]/80 backdrop-blur-sm">
          <div className="w-full max-w-md glass-panel rounded-2xl overflow-hidden shadow-2xl border-slate-800">
            <div className="p-6 border-b border-slate-850 flex items-center justify-between">
              <h3 className="font-display font-bold text-lg text-slate-100">Create Custom Reminder</h3>
              <button 
                onClick={() => setShowAddForm(false)} 
                className="text-slate-500 hover:text-slate-300 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="p-6 space-y-5">
              {formError && (
                <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-medium">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Reminder Description
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="block w-full px-3.5 py-2.5 bg-slate-900/60 border border-slate-800 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  placeholder="e.g. Netflix Monthly subscription renewal"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                    Reminder Type
                  </label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value)}
                    className="block w-full px-3.5 py-2.5 bg-slate-900/60 border border-slate-800 rounded-xl text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    {reminderTypes.map((t) => (
                      <option key={t} value={t} className="bg-white">{t}</option>
                    ))}
                  </select>
                </div>

                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                    Due Date
                  </label>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="block w-full px-3.5 py-2.5 bg-slate-900 border border-slate-800 rounded-xl text-xs text-slate-250 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                    Payment Amount (₹)
                  </label>
                  <input
                    type="number"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="block w-full px-3.5 py-2.5 bg-slate-900/60 border border-slate-800 rounded-xl text-sm text-slate-100 placeholder-slate-650 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    placeholder="0"
                    min="0"
                  />
                </div>

                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                    Priority
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                    className="block w-full px-3.5 py-2.5 bg-slate-900/60 border border-slate-800 rounded-xl text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    <option value="Low" className="bg-white">Low</option>
                    <option value="Medium" className="bg-white">Medium</option>
                    <option value="High" className="bg-white">High</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center space-x-3.5 py-1">
                <input
                  type="checkbox"
                  id="isRecurring"
                  checked={isRecurring}
                  onChange={(e) => setIsRecurring(e.target.checked)}
                  className="h-4.5 w-4.5 rounded border-slate-800 bg-slate-900 text-indigo-600 focus:ring-indigo-500/30"
                />
                <label htmlFor="isRecurring" className="text-xs font-medium text-slate-300 cursor-pointer select-none">
                  Repeat Monthly (loops automatically upon dismissal)
                </label>
              </div>

              <div className="flex space-x-3 pt-3 border-t border-slate-850">
                <Button variant="secondary" className="flex-1" onClick={() => setShowAddForm(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" loading={submitting} className="flex-1">
                  Save Reminder
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Reminders;
