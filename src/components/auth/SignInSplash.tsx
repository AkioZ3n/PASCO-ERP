import React, { useEffect, useState } from 'react';
import { ArrowRight, Lock, Mail, AlertCircle } from 'lucide-react';
import { PascoGradientBar, PascoLogo, PASCO_IDENTITY } from '../brand/PascoLogo';
import type { UserDoc } from '../../types/erpnext';

export function SignInSplash({
  users,
  backend,
  onSignIn,
}: {
  users: UserDoc[];
  backend: 'local' | 'frappe';
  onSignIn: (usr: string, pwd: string) => Promise<void>;
}) {
  const [selectedEmail, setSelectedEmail] = useState(users[0]?.email || 'aman@pascoholding.com');
  const [password, setPassword] = useState(backend === 'local' ? '••••••••••••' : '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (backend === 'local' && users.length > 0 && !users.some((u) => u.email === selectedEmail)) {
      setSelectedEmail(users[0].email);
    }
  }, [backend, users, selectedEmail]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!selectedEmail.trim()) {
      setError('Enter your PASCO work email.');
      return;
    }
    if (backend === 'frappe' && !password) {
      setError('Enter your ERPNext password.');
      return;
    }
    setSubmitting(true);
    try {
      await onSignIn(selectedEmail.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in. Please check your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#1C1C1F] flex flex-col justify-between">
      <PascoGradientBar />

      <div className="flex-1 flex items-center justify-center p-5">
        <div className="w-full max-w-[420px]">
          <div className="bg-white rounded-xl border border-[#E4E4E7] shadow-2xl overflow-hidden">
            <div className="px-7 pt-7 pb-5 border-b border-[#E4E4E7] flex flex-col items-center text-center">
              <PascoLogo size="lg" align="center" />
              <p className="text-[12px] text-zinc-500 mt-3 font-medium">
                Unified Operations ERP · Five Divisions
              </p>
            </div>

            <form onSubmit={handleSubmit} className="p-7 space-y-4">
              {error && (
                <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-[12px] text-[#B3121F] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-zinc-600 uppercase tracking-wide mb-1.5">
                  {backend === 'local' ? 'Staff Account' : 'Work Email / Username'}
                </label>
                {backend === 'local' && users.length > 0 ? (
                  <div className="relative">
                    <Mail className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <select
                      value={selectedEmail}
                      onChange={(e) => setSelectedEmail(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 text-[13px] rounded-lg border border-[#E4E4E7] bg-white text-zinc-900 focus:border-[#B3121F] focus:ring-1 focus:ring-[#B3121F] outline-none"
                    >
                      {users.map((u) => (
                        <option key={u.name} value={u.email}>
                          {u.full_name} — {u.role_title}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="relative">
                    <Mail className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={selectedEmail}
                      onChange={(e) => setSelectedEmail(e.target.value)}
                      placeholder="name@pascoholding.com"
                      autoComplete="username"
                      className="w-full pl-9 pr-3 py-2.5 text-[13px] rounded-lg border border-[#E4E4E7] bg-white text-zinc-900 focus:border-[#B3121F] focus:ring-1 focus:ring-[#B3121F] outline-none"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-zinc-600 uppercase tracking-wide mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={backend === 'local' ? 'Demo access enabled' : 'Enter password'}
                    autoComplete="current-password"
                    className="w-full pl-9 pr-3 py-2.5 text-[13px] rounded-lg border border-[#E4E4E7] bg-white text-zinc-900 focus:border-[#B3121F] focus:ring-1 focus:ring-[#B3121F] outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full mt-2 inline-flex items-center justify-center gap-2 bg-[#B3121F] hover:bg-[#7A0A12] text-white font-semibold text-[13px] py-2.5 px-4 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                <span>{submitting ? 'Signing in…' : 'Sign in to PASCO ERP'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              {backend === 'local' && (
                <p className="text-[11px] text-zinc-500 text-center pt-1">
                  Qatar demo workspace · Switch roles anytime from the top bar.
                </p>
              )}
            </form>

            <PascoGradientBar />
          </div>

          <p className="text-center text-[11px] text-zinc-400 mt-5">
            CR {PASCO_IDENTITY.crNumber} · TIN {PASCO_IDENTITY.tinNumber} · PO Box {PASCO_IDENTITY.poBox}, Doha, Qatar
          </p>
        </div>
      </div>

      <footer className="py-3 text-center text-[11px] text-zinc-500">
        {PASCO_IDENTITY.website} · {PASCO_IDENTITY.phones}
      </footer>
    </div>
  );
}
