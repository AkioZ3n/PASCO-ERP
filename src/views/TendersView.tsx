import React, { useMemo, useState } from 'react';
import { Plus, Download, Search, CheckSquare, Square, Paperclip, Trash2 } from 'lucide-react';
import { useSession } from '../context/AppSessionContext';
import { useList, useSave } from '../services/dataService';
import {
  DIVISION_NAMES,
  type DivisionName,
  type FileAttachment,
  type TenderDoc,
  type TenderStatus,
} from '../types/erpnext';
import { addDays, daysBetween, downloadCsv, formatDate, formatQAR } from '../utils/erpHelpers';
import {
  Button,
  Card,
  DivisionText,
  Drawer,
  EmptyState,
  FileAttachButton,
  INPUT_CLS,
  KpiCard,
  LABEL_CLS,
  PageHeader,
  SELECT_CLS,
  StatusIndicator,
  type StatusTone,
} from '../components/ui/Primitives';

const STATUS_TONE: Record<TenderStatus, StatusTone> = {
  Open: 'info',
  Submitted: 'warning',
  Won: 'success',
  Lost: 'neutral',
};

const DEFAULT_CHECKLIST = [
  'Technical Proposal & Methodology',
  'Priced BOQ / Commercial Offer',
  'Valid CR & Computer Card Copy',
  'Bid Bond / Tender Guarantee',
  'HSE & QA/QC Certificates',
];

export function TendersView() {
  const {
    activeUser,
    referenceDate,
    matchesDivision,
    allowedDivisions,
    selectedDivisionName,
    notify,
  } = useSession();

  const { data: tenders } = useList('Tender', { orderBy: 'submission_due asc', limit: 200 });
  const { insert, update, remove, saving } = useSave('Tender');

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<TenderStatus | 'ALL'>('ALL');
  const [activeTender, setActiveTender] = useState<TenderDoc | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [form, setForm] = useState({
    tender_no: '',
    title: '',
    portal: 'QatarEnergy Portal',
    customer: '',
    division: (selectedDivisionName || allowedDivisions[0] || 'Construction & Renovations') as DivisionName,
    submission_due: addDays(referenceDate, 14),
    status: 'Open' as TenderStatus,
    estimated_value: '',
    bid_bond: '',
    notes: '',
    docs_checklist: DEFAULT_CHECKLIST.map((label) => ({ label, submitted: false })),
    attachments: [] as FileAttachment[],
  });

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tenders.filter((t) => {
      if (!matchesDivision(t.division)) return false;
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.tender_no.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.customer.toLowerCase().includes(q) ||
        t.portal.toLowerCase().includes(q)
      );
    });
  }, [tenders, matchesDivision, statusFilter, query]);

  const stats = useMemo(() => {
    const scoped = tenders.filter((t) => matchesDivision(t.division));
    const open = scoped.filter((t) => t.status === 'Open');
    const submitted = scoped.filter((t) => t.status === 'Submitted');
    const won = scoped.filter((t) => t.status === 'Won');
    return {
      openCount: open.length,
      openVal: open.reduce((a, t) => a + t.estimated_value, 0),
      submittedCount: submitted.length,
      submittedVal: submitted.reduce((a, t) => a + t.estimated_value, 0),
      wonCount: won.length,
      wonVal: won.reduce((a, t) => a + t.estimated_value, 0),
      totalBonds: scoped
        .filter((t) => t.status === 'Open' || t.status === 'Submitted')
        .reduce((a, t) => a + (t.bid_bond || 0), 0),
    };
  }, [tenders, matchesDivision]);

  const openCreate = () => {
    setActiveTender(null);
    setForm({
      tender_no: '',
      title: '',
      portal: 'QatarEnergy Portal',
      customer: '',
      division: selectedDivisionName || allowedDivisions[0] || 'Construction & Renovations',
      submission_due: addDays(referenceDate, 14),
      status: 'Open',
      estimated_value: '',
      bid_bond: '',
      notes: '',
      docs_checklist: DEFAULT_CHECKLIST.map((label) => ({ label, submitted: false })),
      attachments: [],
    });
    setDrawerOpen(true);
  };

  const openEdit = (t: TenderDoc) => {
    setActiveTender(t);
    setForm({
      tender_no: t.tender_no,
      title: t.title,
      portal: t.portal,
      customer: t.customer,
      division: t.division,
      submission_due: t.submission_due,
      status: t.status,
      estimated_value: String(t.estimated_value || ''),
      bid_bond: String(t.bid_bond || ''),
      notes: t.notes || '',
      docs_checklist: t.docs_checklist.map((c) => ({ ...c })),
      attachments: [...(t.attachments || [])],
    });
    setDrawerOpen(true);
  };

  const handleSave = async () => {
    if (!form.tender_no.trim() || !form.title.trim()) {
      notify('Enter both Tender Number and Title.', 'error');
      return;
    }
    const payload: Partial<TenderDoc> = {
      tender_no: form.tender_no.trim(),
      title: form.title.trim(),
      portal: form.portal.trim() || 'Direct',
      customer: form.customer.trim() || 'TBD',
      division: form.division,
      submission_due: form.submission_due,
      status: form.status,
      estimated_value: Number(form.estimated_value) || 0,
      bid_bond: Number(form.bid_bond) || 0,
      notes: form.notes.trim(),
      docs_checklist: form.docs_checklist,
      attachments: form.attachments,
    };
    if (activeTender) {
      await update(activeTender.name, payload);
      notify(`Updated tender ${payload.tender_no}.`, 'success');
    } else {
      await insert({ docstatus: 0, ...payload });
      notify(`Registered tender ${payload.tender_no}.`, 'success');
    }
    setDrawerOpen(false);
  };

  const toggleChecklistQuick = async (t: TenderDoc, idx: number) => {
    const next = t.docs_checklist.map((item, i) =>
      i === idx ? { ...item, submitted: !item.submitted } : item
    );
    await update(t.name, { docs_checklist: next });
  };

  const exportCsv = () => {
    downloadCsv(
      ['Doc ID', 'Tender No', 'Title', 'Portal', 'Customer', 'Division', 'Due Date', 'Status', 'Estimated QAR', 'Bid Bond QAR'],
      filtered.map((t) => [
        t.name,
        t.tender_no,
        t.title,
        t.portal,
        t.customer,
        t.division,
        t.submission_due,
        t.status,
        t.estimated_value,
        t.bid_bond || 0,
      ]),
      `PASCO_Tenders_${referenceDate}.csv`
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Tenders"
        subtitle="Track QatarEnergy, Ashghal, Kahramaa, and direct tender submissions, checklists, and bid bonds."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={exportCsv}>
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </Button>
            <Button variant="primary" size="sm" onClick={openCreate}>
              <Plus className="w-3.5 h-3.5" />
              New Tender
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard label="Open tenders" value={stats.openCount} sub={formatQAR(stats.openVal)} tone={stats.openCount > 0 ? 'info' : 'default'} />
        <KpiCard label="Submitted / pending" value={stats.submittedCount} sub={formatQAR(stats.submittedVal)} tone="warning" />
        <KpiCard label="Awarded / won" value={stats.wonCount} sub={formatQAR(stats.wonVal)} tone="success" />
        <KpiCard label="Active bid bonds (QAR)" value={formatQAR(stats.totalBonds, false)} sub="Open & submitted tenders" />
      </div>

      <Card
        title="Tender Register"
        action={
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search tender no, portal…"
                className="pl-8 pr-3 py-1.5 text-[12px] rounded-lg border border-[#E4E4E7] bg-white w-52 focus:border-[#B3121F] outline-none"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as TenderStatus | 'ALL')}
              className="text-[12px] rounded-lg border border-[#E4E4E7] bg-white px-2.5 py-1.5 focus:border-[#B3121F] outline-none"
            >
              <option value="ALL">All statuses</option>
              <option value="Open">Open</option>
              <option value="Submitted">Submitted</option>
              <option value="Won">Won</option>
              <option value="Lost">Lost</option>
            </select>
          </div>
        }
        noPad
      >
        {filtered.length === 0 ? (
          <EmptyState
            title="No tenders match the current filter"
            description="Register a new tender submission or switch the top division filter."
            action={
              <Button variant="primary" size="sm" onClick={openCreate}>
                <Plus className="w-3.5 h-3.5" />
                Register Tender
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  <th className="py-2.5 px-4">Tender No. &amp; Title</th>
                  <th className="py-2.5 px-3">Portal / Client</th>
                  <th className="py-2.5 px-3">Division</th>
                  <th className="py-2.5 px-3">Due Date</th>
                  <th className="py-2.5 px-3">Documents</th>
                  <th className="py-2.5 px-3 text-right">Est. Value</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {filtered.map((t) => {
                  const daysLeft = daysBetween(referenceDate, t.submission_due);
                  const done = t.docs_checklist.filter((c) => c.submitted).length;
                  const urgent = t.status === 'Open' && daysLeft <= 7;
                  return (
                    <tr key={t.name} className="hover:bg-zinc-50/70 align-top">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-zinc-900 amount-num">{t.tender_no}</div>
                        <div className="text-[12px] text-zinc-600 mt-0.5 max-w-xs">{t.title}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="text-zinc-800 font-medium">{t.customer}</div>
                        <div className="text-[11px] text-zinc-500">{t.portal}</div>
                      </td>
                      <td className="py-3 px-3">
                        <DivisionText code={t.division} />
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className={`amount-num ${urgent ? 'text-[#B3121F] font-semibold' : 'text-zinc-800'}`}>
                          {formatDate(t.submission_due)}
                        </div>
                        {t.status === 'Open' && (
                          <div className={`text-[11px] ${urgent ? 'text-[#B3121F]' : 'text-zinc-500'}`}>
                            {daysLeft < 0 ? `${Math.abs(daysLeft)}d overdue` : `${daysLeft}d left`}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="text-[12px] font-medium text-zinc-700 amount-num">
                          {done}/{t.docs_checklist.length} ready
                        </div>
                        <div className="flex flex-wrap gap-1 mt-1">
                          {t.docs_checklist.slice(0, 3).map((chk, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => toggleChecklistQuick(t, idx)}
                              title={chk.label}
                              className="inline-flex items-center gap-0.5 text-[10px] text-zinc-600 hover:text-[#B3121F] cursor-pointer"
                            >
                              {chk.submitted ? (
                                <CheckSquare className="w-3 h-3 text-green-600" />
                              ) : (
                                <Square className="w-3 h-3 text-zinc-400" />
                              )}
                            </button>
                          ))}
                          {t.attachments.length > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] text-zinc-500 ml-1">
                              <Paperclip className="w-3 h-3" />
                              {t.attachments.length}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="font-semibold text-zinc-900 amount-num">{formatQAR(t.estimated_value)}</div>
                        {t.bid_bond ? (
                          <div className="text-[10.5px] text-zinc-500 amount-num">Bond: {formatQAR(t.bid_bond, false)}</div>
                        ) : null}
                      </td>
                      <td className="py-3 px-3">
                        <StatusIndicator label={t.status} tone={STATUS_TONE[t.status]} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <Button variant="outline" size="xs" onClick={() => openEdit(t)}>
                          Manage
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={activeTender ? `Manage Tender · ${activeTender.tender_no}` : 'Register New Tender'}
        subtitle={activeTender ? `Record ${activeTender.name}` : 'ERPNext Tender tracking record'}
        footer={
          <>
            {activeTender && (
              <Button
                variant="danger"
                className="mr-auto"
                onClick={async () => {
                  await remove(activeTender.name);
                  setDrawerOpen(false);
                  notify(`Deleted tender ${activeTender.tender_no}`, 'info');
                }}
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </Button>
            )}
            <Button variant="outline" onClick={() => setDrawerOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" disabled={saving} onClick={handleSave}>
              {saving ? 'Saving…' : 'Save Tender'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={LABEL_CLS}>Tender Number *</label>
              <input
                type="text"
                value={form.tender_no}
                onChange={(e) => setForm({ ...form, tender_no: e.target.value })}
                placeholder="e.g. QE-LT-2026-0510"
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as TenderStatus })}
                className={SELECT_CLS}
              >
                <option value="Open">Open</option>
                <option value="Submitted">Submitted</option>
                <option value="Won">Won</option>
                <option value="Lost">Lost</option>
              </select>
            </div>
          </div>

          <div>
            <label className={LABEL_CLS}>Tender Title *</label>
            <input
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Full tender scope title"
              className={INPUT_CLS}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={LABEL_CLS}>Client / Issuing Authority</label>
              <input
                type="text"
                value={form.customer}
                onChange={(e) => setForm({ ...form, customer: e.target.value })}
                placeholder="e.g. QatarEnergy"
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Portal</label>
              <input
                type="text"
                value={form.portal}
                onChange={(e) => setForm({ ...form, portal: e.target.value })}
                placeholder="QatarEnergy Portal / Monaqasat"
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Division</label>
              <select
                value={form.division}
                onChange={(e) => setForm({ ...form, division: e.target.value as DivisionName })}
                className={SELECT_CLS}
              >
                {DIVISION_NAMES.filter((d) => allowedDivisions.includes(d)).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Submission Due Date</label>
              <input
                type="date"
                value={form.submission_due}
                onChange={(e) => setForm({ ...form, submission_due: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Estimated Value (QAR)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.estimated_value}
                onChange={(e) => setForm({ ...form, estimated_value: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Bid Bond (QAR)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.bid_bond}
                onChange={(e) => setForm({ ...form, bid_bond: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
          </div>

          <div>
            <label className={LABEL_CLS}>Submission Document Checklist</label>
            <div className="border border-[#E4E4E7] rounded-lg divide-y divide-[#E4E4E7]">
              {form.docs_checklist.map((item, idx) => (
                <label
                  key={idx}
                  className="px-3 py-2 flex items-center gap-2.5 text-[12.5px] cursor-pointer hover:bg-zinc-50"
                >
                  <input
                    type="checkbox"
                    checked={item.submitted}
                    onChange={() =>
                      setForm({
                        ...form,
                        docs_checklist: form.docs_checklist.map((c, i) =>
                          i === idx ? { ...c, submitted: !c.submitted } : c
                        ),
                      })
                    }
                    className="accent-[#B3121F] rounded"
                  />
                  <span className={item.submitted ? 'text-zinc-900 font-medium' : 'text-zinc-600'}>
                    {item.label}
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className={LABEL_CLS}>Attachments (BOQ, Technical Proposal, Bid Bond)</label>
            <FileAttachButton
              uploadedBy={activeUser?.full_name || 'Staff'}
              label="Attach document"
              onAttach={(file) => setForm({ ...form, attachments: [...form.attachments, file] })}
            />
            {form.attachments.length > 0 && (
              <ul className="mt-2 space-y-1.5">
                {form.attachments.map((att) => (
                  <li
                    key={att.name}
                    className="text-[12px] bg-zinc-50 border border-[#E4E4E7] rounded-lg px-3 py-1.5 flex items-center justify-between gap-2"
                  >
                    <span className="truncate text-zinc-800">{att.file_name}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] text-zinc-500">{att.size_label}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            attachments: form.attachments.filter((x) => x.name !== att.name),
                          })
                        }
                        className="text-zinc-400 hover:text-[#B3121F] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <label className={LABEL_CLS}>Notes</label>
            <textarea
              rows={3}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
        </div>
      </Drawer>
    </div>
  );
}
