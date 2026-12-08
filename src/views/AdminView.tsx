import React, { useRef, useState } from 'react';
import { Download, Upload, RotateCcw, Plus } from 'lucide-react';
import { useSession } from '../context/AppSessionContext';
import { dataService, useList, useSave } from '../services/dataService';
import { downloadCsv, downloadJson, formatDateTime } from '../utils/erpHelpers';
import { PascoLogo, PASCO_IDENTITY } from '../components/brand/PascoLogo';
import {
  Button,
  Card,
  DivisionText,
  INPUT_CLS,
  LABEL_CLS,
  PageHeader,
  SELECT_CLS,
  StatusIndicator,
  SubTabs,
} from '../components/ui/Primitives';

export function AdminView() {
  const { backend, company, referenceDate, can, notify } = useSession();

  const { data: users } = useList('User', { limit: 100 });
  const { data: categories } = useList('Work Category', { limit: 200 });
  const { data: auditLogs } = useList('Audit Log', { orderBy: 'timestamp desc', limit: 200 });

  const catSave = useSave('Work Category');
  const userSave = useSave('User');

  const [tab, setTab] = useState<'company' | 'categories' | 'users' | 'audit'>('company');
  const [newCat, setNewCat] = useState({
    category_name: '',
    arabic_name: '',
    division: 'Construction & Renovations' as 'Construction & Renovations' | 'Facility Management',
  });
  const fileRef = useRef<HTMLInputElement>(null);

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCat.category_name.trim()) return;
    await catSave.insert({
      docstatus: 0,
      category_name: newCat.category_name.trim(),
      arabic_name: newCat.arabic_name.trim() || newCat.category_name.trim(),
      division: newCat.division,
      enabled: true,
    });
    setNewCat({ ...newCat, category_name: '', arabic_name: '' });
    notify('Added work category.', 'success');
  };

  const handleExportBackup = async () => {
    const snap = await dataService.callMethod('pasco.api.export_backup');
    downloadJson(snap, `PASCO_ERP_Backup_${referenceDate}.json`);
    notify('Downloaded full JSON backup snapshot.', 'success');
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await dataService.callMethod('pasco.api.import_backup', { snapshot: parsed });
      notify('Backup restored successfully.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Invalid backup file.', 'error');
    }
    e.target.value = '';
  };

  const handleResetDemo = async () => {
    await dataService.callMethod('pasco.api.reset_demo_data');
    notify('Reset demo workspace to initial Qatar dataset.', 'info');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Admin & Audit"
        subtitle="Company registration details, editable work categories, ERPNext roles, full audit trail, and backups."
      />

      <SubTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'company', label: 'Company & Backups' },
          { id: 'categories', label: 'Work Categories', count: categories.length },
          { id: 'users', label: 'Users & Roles', count: users.length },
          { id: 'audit', label: 'Audit Log', count: auditLogs.length },
        ]}
      />

      {tab === 'company' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card title="Company Registration (Qatar)" subtitle="Printed on official PASCO letterhead & WPS headers">
            <div className="mb-4 pb-4 border-b border-[#E4E4E7]">
              <PascoLogo size="md" />
            </div>
            <dl className="grid grid-cols-2 gap-3 text-[12.5px]">
              <div className="col-span-2">
                <dt className="text-[11px] uppercase text-zinc-500 font-semibold">Legal Name</dt>
                <dd className="font-bold text-zinc-900 mt-0.5">{company?.company_name || PASCO_IDENTITY.legalName}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase text-zinc-500 font-semibold">CR Number</dt>
                <dd className="font-semibold amount-num">{company?.cr_number || PASCO_IDENTITY.crNumber}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase text-zinc-500 font-semibold">Tax / TIN No.</dt>
                <dd className="font-semibold amount-num">{company?.tin_number || PASCO_IDENTITY.tinNumber}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase text-zinc-500 font-semibold">Entity No.</dt>
                <dd className="font-semibold amount-num">{company?.entity_no || PASCO_IDENTITY.entityNo}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase text-zinc-500 font-semibold">PO Box</dt>
                <dd className="font-semibold amount-num">{company?.po_box || PASCO_IDENTITY.poBox}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[11px] uppercase text-zinc-500 font-semibold">Registered Address</dt>
                <dd className="text-zinc-700 mt-0.5">{company?.address_display || PASCO_IDENTITY.address}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase text-zinc-500 font-semibold">Phones</dt>
                <dd className="text-zinc-700 amount-num">{company?.phone_no || PASCO_IDENTITY.phones}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase text-zinc-500 font-semibold">Website</dt>
                <dd className="text-zinc-700">{company?.website || PASCO_IDENTITY.website}</dd>
              </div>
            </dl>
          </Card>

          <Card
            title="Data Backend & Backups"
            subtitle={
              backend === 'frappe'
                ? 'Connected to ERPNext v16 / Frappe REST API.'
                : 'Running LocalDataService demo mode (set VITE_DATA_BACKEND=frappe for live ERPNext).'
            }
          >
            <div className="space-y-3 text-[13px] text-zinc-600">
              <div className="rounded-lg bg-zinc-50 border border-[#E4E4E7] p-3 flex items-center justify-between">
                <span>Active Data Layer</span>
                <StatusIndicator
                  label={backend === 'frappe' ? 'ERPNext v16 (Frappe API)' : 'Local Demo Storage'}
                  tone={backend === 'frappe' ? 'success' : 'info'}
                />
              </div>

              {backend === 'local' && can('manage_backups') && (
                <div className="flex flex-wrap gap-2 pt-2">
                  <Button variant="primary" size="sm" onClick={handleExportBackup}>
                    <Download className="w-3.5 h-3.5" />
                    Export JSON Backup
                  </Button>
                  <input ref={fileRef} type="file" accept=".json" onChange={handleImportBackup} className="hidden" />
                  <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                    <Upload className="w-3.5 h-3.5" />
                    Restore Backup
                  </Button>
                  <Button variant="danger" size="sm" onClick={handleResetDemo}>
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Demo Data
                  </Button>
                </div>
              )}
            </div>
          </Card>
        </div>
      )}

      {tab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <Card title="Add Work Category" subtitle="Editable without a developer">
            <form onSubmit={handleAddCategory} className="space-y-3">
              <div>
                <label className={LABEL_CLS}>Division</label>
                <select
                  value={newCat.division}
                  onChange={(e) => setNewCat({ ...newCat, division: e.target.value as typeof newCat.division })}
                  className={SELECT_CLS}
                >
                  <option value="Construction & Renovations">Construction &amp; Renovations</option>
                  <option value="Facility Management">Facility Management</option>
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Category Name (English) *</label>
                <input
                  type="text"
                  required
                  value={newCat.category_name}
                  onChange={(e) => setNewCat({ ...newCat, category_name: e.target.value })}
                  placeholder="e.g. Firefighting"
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Arabic Label</label>
                <input
                  type="text"
                  dir="rtl"
                  value={newCat.arabic_name}
                  onChange={(e) => setNewCat({ ...newCat, arabic_name: e.target.value })}
                  className={`${INPUT_CLS} font-arabic`}
                />
              </div>
              <Button type="submit" variant="primary" size="sm" disabled={!can('manage_categories') || catSave.saving}>
                <Plus className="w-3.5 h-3.5" />
                Add Category
              </Button>
            </form>
          </Card>

          <Card title="Configured Categories" className="lg:col-span-2" noPad>
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-3">Arabic</th>
                  <th className="py-2.5 px-3">Division</th>
                  <th className="py-2.5 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {categories.map((c) => (
                  <tr key={c.name}>
                    <td className="py-2.5 px-4 font-medium text-zinc-900">{c.category_name}</td>
                    <td className="py-2.5 px-3 font-arabic text-zinc-600">{c.arabic_name}</td>
                    <td className="py-2.5 px-3"><DivisionText code={c.division} /></td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        disabled={!can('manage_categories')}
                        onClick={() => catSave.update(c.name, { enabled: !c.enabled })}
                        className="text-[12px] font-medium text-[#B3121F] hover:underline cursor-pointer disabled:opacity-50"
                      >
                        {c.enabled ? 'Active' : 'Disabled'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {tab === 'users' && (
        <Card title="Staff Users & ERPNext Roles" noPad>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                  <th className="py-2.5 px-4">User</th>
                  <th className="py-2.5 px-3">Title</th>
                  <th className="py-2.5 px-3">ERPNext Roles</th>
                  <th className="py-2.5 px-3">Divisions</th>
                  <th className="py-2.5 px-4 text-right">Remote VPN</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {users.map((u) => (
                  <tr key={u.name}>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-zinc-900">{u.full_name}</div>
                      <div className="text-[11px] text-zinc-500">{u.email}</div>
                    </td>
                    <td className="py-3 px-3 text-zinc-700">{u.role_title}</td>
                    <td className="py-3 px-3 text-[11.5px] text-zinc-600">{u.roles.join(', ')}</td>
                    <td className="py-3 px-3">
                      <div className="flex flex-wrap gap-1">
                        {u.allowed_divisions.length === 5 ? (
                          <DivisionText code="ALL" />
                        ) : (
                          u.allowed_divisions.map((d) => <DivisionText key={d} code={d} />)
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        disabled={!can('manage_users')}
                        onClick={() => userSave.update(u.name, { remote_access_approved: !u.remote_access_approved })}
                        className="cursor-pointer disabled:opacity-60"
                      >
                        <StatusIndicator
                          label={u.remote_access_approved ? 'Approved' : 'Office only'}
                          tone={u.remote_access_approved ? 'success' : 'neutral'}
                        />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'audit' && (
        <Card
          title="Audit Trail"
          subtitle="Immutable log of document inserts, updates, approvals, and credit overrides"
          action={
            <Button
              variant="outline"
              size="xs"
              onClick={() =>
                downloadCsv(
                  ['Timestamp', 'User', 'Role', 'Division', 'Module', 'Action', 'Document', 'Details'],
                  auditLogs.map((a) => [a.timestamp, a.user_name, a.role_title, a.division, a.module, a.action, a.reference_name, a.details]),
                  `PASCO_Audit_Log_${referenceDate}.csv`
                )
              }
            >
              <Download className="w-3 h-3" />
              Export CSV
            </Button>
          }
          noPad
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[10.5px] font-semibold uppercase text-zinc-500">
                  <th className="py-2 px-4">Timestamp</th>
                  <th className="py-2 px-3">User</th>
                  <th className="py-2 px-3">Division</th>
                  <th className="py-2 px-3">Action / Doc</th>
                  <th className="py-2 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {auditLogs.map((a) => (
                  <tr key={a.name}>
                    <td className="py-2 px-4 amount-num text-zinc-500 whitespace-nowrap">{formatDateTime(a.timestamp)}</td>
                    <td className="py-2 px-3 font-medium text-zinc-900 whitespace-nowrap">{a.user_name}</td>
                    <td className="py-2 px-3"><DivisionText code={a.division} /></td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <span className="font-semibold text-zinc-800">{a.action}</span>
                      <span className="text-zinc-500 ml-1 amount-num">{a.reference_name}</span>
                    </td>
                    <td className="py-2 px-4 text-zinc-600">{a.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
