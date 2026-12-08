import React, { useMemo, useState } from 'react';
import { Plus, ArrowRight, Calendar, Phone, Search, Download } from 'lucide-react';
import { useSession } from '../context/AppSessionContext';
import { dataService, useList, useSave } from '../services/dataService';
import {
  DIVISION_NAMES,
  type DivisionName,
  type LeadDoc,
  type LeadStatus,
} from '../types/erpnext';
import { addDays, daysBetween, downloadCsv, formatDate, formatQAR } from '../utils/erpHelpers';
import {
  Button,
  DivisionText,
  INPUT_CLS,
  LABEL_CLS,
  Modal,
  PageHeader,
  SELECT_CLS,
  StatusIndicator,
} from '../components/ui/Primitives';

const STAGES: Array<{ id: LeadStatus; label: string; accent: string }> = [
  { id: 'Open', label: 'New / Open', accent: 'border-t-zinc-400' },
  { id: 'Qualified', label: 'Qualified', accent: 'border-t-blue-600' },
  { id: 'Proposal', label: 'Proposal Sent', accent: 'border-t-amber-500' },
  { id: 'Negotiation', label: 'Negotiation', accent: 'border-t-[#B3121F]' },
  { id: 'Converted', label: 'Won / Converted', accent: 'border-t-green-600' },
  { id: 'Do Not Contact', label: 'Lost', accent: 'border-t-zinc-300' },
];

const SOURCES: LeadDoc['source'][] = [
  'Direct Call',
  'QatarEnergy Portal',
  'Referral',
  'Website',
  'Walk-in',
  'LinkedIn',
];

export function CrmView() {
  const {
    activeUser,
    referenceDate,
    matchesDivision,
    allowedDivisions,
    selectedDivisionName,
    setActiveSection,
    notify,
  } = useSession();

  const { data: leads } = useList('Lead', { orderBy: 'modified desc', limit: 300 });
  const { insert, update, saving } = useSave('Lead');

  const [query, setQuery] = useState('');
  const [draggingName, setDraggingName] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [converting, setConverting] = useState<string | null>(null);

  const defaultDiv: DivisionName = selectedDivisionName || allowedDivisions[0] || 'Construction & Renovations';
  const [form, setForm] = useState({
    title: '',
    company_name: '',
    lead_name: '',
    mobile_no: '+974 ',
    email_id: '',
    division: defaultDiv,
    source: 'Direct Call' as LeadDoc['source'],
    expected_value: '',
    next_contact_date: addDays(referenceDate, 3),
    notes: '',
  });

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return leads.filter((l) => {
      if (!matchesDivision(l.division)) return false;
      if (!q) return true;
      return (
        l.title.toLowerCase().includes(q) ||
        l.company_name.toLowerCase().includes(q) ||
        l.lead_name.toLowerCase().includes(q) ||
        l.name.toLowerCase().includes(q)
      );
    });
  }, [leads, matchesDivision, query]);

  const totalPipeline = useMemo(
    () =>
      filtered
        .filter((l) => l.status !== 'Do Not Contact' && l.status !== 'Converted')
        .reduce((a, l) => a + l.expected_value, 0),
    [filtered]
  );

  const openNew = () => {
    setForm({
      title: '',
      company_name: '',
      lead_name: '',
      mobile_no: '+974 ',
      email_id: '',
      division: selectedDivisionName || allowedDivisions[0] || 'Construction & Renovations',
      source: 'Direct Call',
      expected_value: '',
      next_contact_date: addDays(referenceDate, 3),
      notes: '',
    });
    setNewOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.company_name.trim()) {
      notify('Enter both opportunity title and company name.', 'error');
      return;
    }
    await insert({
      docstatus: 0,
      title: form.title.trim(),
      company_name: form.company_name.trim(),
      lead_name: form.lead_name.trim() || 'Procurement',
      mobile_no: form.mobile_no.trim(),
      email_id: form.email_id.trim(),
      division: form.division,
      status: 'Open',
      source: form.source,
      expected_value: Number(form.expected_value) || 0,
      next_contact_date: form.next_contact_date || referenceDate,
      lead_owner: activeUser?.name || 'aman@pascoholding.com',
      notes: form.notes.trim(),
    });
    setNewOpen(false);
    notify('Lead added to pipeline.', 'success');
  };

  const moveStage = async (leadName: string, status: LeadStatus) => {
    await update(leadName, { status });
    notify(`Moved ${leadName} to ${status}`, 'info');
  };

  const convertToQuote = async (lead: LeadDoc) => {
    setConverting(lead.name);
    try {
      const res = await dataService.callMethod<{ quotation: { name: string } }>(
        'pasco.api.convert_lead_to_quotation',
        { lead_name: lead.name }
      );
      notify(`Created draft Quotation ${res.quotation.name} from ${lead.company_name}.`, 'success');
      setActiveSection('quotations');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Conversion failed', 'error');
    } finally {
      setConverting(null);
    }
  };

  const exportCsv = () => {
    downloadCsv(
      ['Lead ID', 'Title', 'Company', 'Contact', 'Mobile', 'Division', 'Stage', 'Source', 'Expected QAR', 'Follow-up'],
      filtered.map((l) => [
        l.name,
        l.title,
        l.company_name,
        l.lead_name,
        l.mobile_no,
        l.division,
        l.status,
        l.source,
        l.expected_value,
        l.next_contact_date,
      ]),
      `PASCO_CRM_Leads_${referenceDate}.csv`
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Leads & CRM"
        subtitle={`${filtered.length} opportunities · Active pipeline ${formatQAR(totalPipeline)} · Drag cards between stages`}
        actions={
          <>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search leads…"
                className="pl-8 pr-3 py-1.5 text-[12.5px] rounded-lg border border-[#E4E4E7] bg-white w-48 focus:border-[#B3121F] outline-none"
              />
            </div>
            <Button variant="outline" size="sm" onClick={exportCsv}>
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </Button>
            <Button variant="primary" size="sm" onClick={openNew}>
              <Plus className="w-3.5 h-3.5" />
              New Lead
            </Button>
          </>
        }
      />

      {/* Horizontal Kanban pipeline */}
      <div className="flex gap-3.5 overflow-x-auto pb-4 -mx-1 px-1">
        {STAGES.map((stage) => {
          const cards = filtered.filter((l) => l.status === stage.id);
          const colVal = cards.reduce((a, c) => a + c.expected_value, 0);
          return (
            <div
              key={stage.id}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (draggingName) {
                  moveStage(draggingName, stage.id);
                  setDraggingName(null);
                }
              }}
              className={`w-[275px] shrink-0 bg-zinc-100/80 rounded-xl border border-[#E4E4E7] border-t-4 ${stage.accent} flex flex-col max-h-[calc(100vh-220px)]`}
            >
              <div className="px-3.5 py-2.5 border-b border-[#E4E4E7] bg-white/80 rounded-t-lg flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[12.5px] font-bold text-zinc-900 truncate">{stage.label}</div>
                  <div className="text-[11px] text-zinc-500 amount-num">{formatQAR(colVal)}</div>
                </div>
                <span className="text-[11px] font-bold bg-zinc-200/80 text-zinc-700 px-2 py-0.5 rounded-md amount-num">
                  {cards.length}
                </span>
              </div>

              <div className="p-2.5 space-y-2.5 overflow-y-auto flex-1">
                {cards.length === 0 && (
                  <div className="text-[11.5px] text-zinc-400 text-center py-8 border border-dashed border-zinc-300 rounded-lg">
                    Drop lead here
                  </div>
                )}
                {cards.map((lead) => {
                  const overdueFollowUp =
                    lead.status !== 'Converted' &&
                    lead.status !== 'Do Not Contact' &&
                    daysBetween(lead.next_contact_date, referenceDate) > 0;

                  return (
                    <div
                      key={lead.name}
                      draggable
                      onDragStart={() => setDraggingName(lead.name)}
                      onDragEnd={() => setDraggingName(null)}
                      className="bg-white rounded-xl border border-[#E4E4E7] p-3 shadow-xs hover:border-zinc-300 cursor-grab active:cursor-grabbing space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <DivisionText code={lead.division} />
                        <span className="text-[10.5px] text-zinc-400 amount-num">{lead.name}</span>
                      </div>
                      <div>
                        <div className="text-[13px] font-semibold text-zinc-900 leading-snug">
                          {lead.title}
                        </div>
                        <div className="text-[11.5px] text-zinc-600 mt-0.5">{lead.company_name}</div>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-zinc-500 pt-0.5">
                        <span className="inline-flex items-center gap-1 truncate">
                          <Phone className="w-3 h-3 shrink-0" />
                          {lead.lead_name}
                        </span>
                        <span className="font-bold text-zinc-900 amount-num">
                          {formatQAR(lead.expected_value, false)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1 text-[10.5px] pt-1 border-t border-zinc-100">
                        <span
                          className={`inline-flex items-center gap-1 amount-num ${
                            overdueFollowUp ? 'text-[#B3121F] font-semibold' : 'text-zinc-500'
                          }`}
                        >
                          <Calendar className="w-3 h-3" />
                          {formatDate(lead.next_contact_date)}
                        </span>
                        <span className="text-zinc-400 truncate">{lead.source}</span>
                      </div>

                      {lead.status !== 'Converted' && lead.status !== 'Do Not Contact' ? (
                        <button
                          type="button"
                          disabled={converting === lead.name}
                          onClick={() => convertToQuote(lead)}
                          className="w-full inline-flex items-center justify-center gap-1 text-[11px] font-semibold text-[#B3121F] bg-red-50 hover:bg-[#B3121F] hover:text-white border border-red-200 rounded-lg py-1.5 transition-colors cursor-pointer"
                        >
                          <span>{converting === lead.name ? 'Converting…' : 'Convert → Quotation'}</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      ) : lead.converted_quotation ? (
                        <div className="pt-0.5">
                          <StatusIndicator label={lead.converted_quotation} tone="success" />
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Create Lead Modal */}
      <Modal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="New Lead / Opportunity"
        subtitle="Creates an ERPNext Lead record in the sales pipeline."
        footer={
          <>
            <Button variant="outline" onClick={() => setNewOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" disabled={saving} onClick={handleCreate}>
              {saving ? 'Saving…' : 'Create Lead'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleCreate} className="space-y-3.5">
          <div>
            <label className={LABEL_CLS}>Opportunity Title *</label>
            <input
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Lusail Office MEP Fit-out"
              className={INPUT_CLS}
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={LABEL_CLS}>Company Name *</label>
              <input
                type="text"
                value={form.company_name}
                onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                placeholder="Customer company"
                className={INPUT_CLS}
                required
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Contact Person</label>
              <input
                type="text"
                value={form.lead_name}
                onChange={(e) => setForm({ ...form, lead_name: e.target.value })}
                placeholder="Name"
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Mobile No.</label>
              <input
                type="text"
                value={form.mobile_no}
                onChange={(e) => setForm({ ...form, mobile_no: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Email</label>
              <input
                type="email"
                value={form.email_id}
                onChange={(e) => setForm({ ...form, email_id: e.target.value })}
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
              <label className={LABEL_CLS}>Source</label>
              <select
                value={form.source}
                onChange={(e) => setForm({ ...form, source: e.target.value as LeadDoc['source'] })}
                className={SELECT_CLS}
              >
                {SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Expected Value (QAR)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.expected_value}
                onChange={(e) => setForm({ ...form, expected_value: e.target.value })}
                placeholder="0.00"
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Next Follow-up Date</label>
              <input
                type="date"
                value={form.next_contact_date}
                onChange={(e) => setForm({ ...form, next_contact_date: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
          </div>
          <div>
            <label className={LABEL_CLS}>Scope / Notes</label>
            <textarea
              rows={3}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Site visit details, requested items, key timeline…"
              className={INPUT_CLS}
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
