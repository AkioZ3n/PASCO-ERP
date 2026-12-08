import React, { useMemo, useState } from 'react';
import {
  Printer,
  Plus,
  CheckCircle2,
  Receipt,
  Check,
  ShieldCheck,
  Package,
  Ship,
} from 'lucide-react';
import { useSession } from '../context/AppSessionContext';
import { useList, useSave } from '../services/dataService';
import type {
  MaintenanceContractDoc,
  PrintJobCardDoc,
  ProjectDoc,
  SerialNoDoc,
} from '../types/erpnext';
import {
  UOM_LABELS,
  addDays,
  addMonths,
  calculateShipmentLandedCost,
  computeSalespersonCommission,
  formatDate,
  formatNum,
  formatQAR,
} from '../utils/erpHelpers';
import {
  Button,
  Card,
  FileAttachButton,
  INPUT_CLS,
  KpiCard,
  LABEL_CLS,
  Modal,
  PageHeader,
  SELECT_CLS,
  StatusIndicator,
} from '../components/ui/Primitives';

// ─── 1. CONSTRUCTION PROJECTS & BOQ ──────────────────────────────────────────

export function ConstructionProjectsPage() {
  const { referenceDate, activeUser, notify } = useSession();
  const { data: projects } = useList('Project', { limit: 100 });
  const projSave = useSave('Project');
  const invSave = useSave('Sales Invoice');

  const [ipcProj, setIpcProj] = useState<ProjectDoc | null>(null);
  const [ipcPct, setIpcPct] = useState('20');
  const [ipcDesc, setIpcDesc] = useState('');

  const [voProj, setVoProj] = useState<ProjectDoc | null>(null);
  const [voTitle, setVoTitle] = useState('');
  const [voAmt, setVoAmt] = useState('');

  const totals = useMemo(() => {
    const val = projects.reduce((a, p) => a + p.contract_value, 0);
    const budget = projects.reduce((a, p) => a + p.budget_materials + p.budget_labour + p.budget_subcontractor, 0);
    const actual = projects.reduce((a, p) => a + p.actual_materials + p.actual_labour + p.actual_subcontractor, 0);
    const retHeld = projects.reduce(
      (a, p) => a + p.progress_billings.filter((b) => !b.retention_released).reduce((x, b) => x + b.retention_held, 0),
      0
    );
    return { val, budget, actual, retHeld };
  }, [projects]);

  const handleCreateIpc = async () => {
    if (!ipcProj) return;
    const pct = Math.max(1, Math.min(100, Number(ipcPct) || 0));
    const gross = Math.round(ipcProj.contract_value * (pct / 100) * 100) / 100;
    const ret = Math.round(gross * (ipcProj.retention_pct / 100) * 100) / 100;
    const net = Math.round((gross - ret) * 100) / 100;
    const certNo = `IPC-${String(ipcProj.progress_billings.length + 1).padStart(2, '0')}`;

    const inv = await invSave.insert({
      docstatus: 1,
      customer: ipcProj.customer,
      customer_name: ipcProj.customer_name,
      customer_group: 'Credit Customers',
      posting_date: referenceDate,
      due_date: addDays(referenceDate, 30),
      division: 'Construction & Renovations',
      retention_pct: ipcProj.retention_pct,
      is_return: false,
      invoice_subject: `${ipcProj.project_name} — ${certNo} (${pct}%)`,
      project_ref_no: ipcProj.name,
      delivery_notes: [],
      payment_terms: 'Net 30 Days',
      sales_person: activeUser?.name || 'aman@pascoholding.com',
      group_by_category: false,
      print_lang: 'en',
      items: [
        {
          name: `sii-${Date.now()}`,
          item_code: certNo,
          item_name: ipcDesc.trim() || `Interim Progress Certificate ${certNo} (${pct}%)`,
          description: `Against contract ${ipcProj.name} (${formatQAR(ipcProj.contract_value)})`,
          qty: 1,
          uom: 'ls',
          rate: gross,
          amount: gross,
        },
      ],
    });

    await projSave.update(ipcProj.name, {
      progress_billings: [
        ...ipcProj.progress_billings,
        {
          name: `pb-${Date.now()}`,
          cert_no: certNo,
          posting_date: referenceDate,
          description: ipcDesc.trim() || `${pct}% measured progress`,
          pct_claimed: pct,
          gross_amount: gross,
          retention_held: ret,
          net_billed: net,
          sales_invoice: inv.name,
          retention_released: false,
        },
      ],
    });
    setIpcProj(null);
    notify(`Issued ${certNo} and Sales Invoice ${inv.name}.`, 'success');
  };

  const releaseRetention = async (proj: ProjectDoc, pbName: string) => {
    const next = proj.progress_billings.map((b) =>
      b.name === pbName ? { ...b, retention_released: true } : b
    );
    await projSave.update(proj.name, { progress_billings: next });
    notify('Retention marked released.', 'success');
  };

  const handleAddVo = async () => {
    if (!voProj || !voTitle.trim()) return;
    const amt = Number(voAmt) || 0;
    const nextVos = [
      ...voProj.variations,
      {
        name: `vo-${Date.now()}`,
        vo_no: `VO-${String(voProj.variations.length + 1).padStart(2, '0')}`,
        title: voTitle.trim(),
        amount: amt,
        status: 'Approved' as const,
      },
    ];
    await projSave.update(voProj.name, {
      variations: nextVos,
      contract_value: voProj.contract_value + amt,
    });
    setVoProj(null);
    notify('Variation Order added and contract value updated.', 'success');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Construction Projects & BOQ"
        subtitle="Budget vs actual cost tracking (materials, labour, subcontractors), IPC progress billing, retention, and variation orders."
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard label="Contract value (QAR)" value={formatQAR(totals.val, false)} sub={`${projects.length} active project(s)`} />
        <KpiCard label="Total budget (QAR)" value={formatQAR(totals.budget, false)} />
        <KpiCard label="Actual cost to date (QAR)" value={formatQAR(totals.actual, false)} />
        <KpiCard label="Retention held (QAR)" value={formatQAR(totals.retHeld, false)} tone="warning" />
      </div>

      <div className="space-y-5">
        {projects.map((p) => {
          const bars = [
            { label: 'Materials', budget: p.budget_materials, actual: p.actual_materials },
            { label: 'Labour', budget: p.budget_labour, actual: p.actual_labour },
            { label: 'Subcontractors', budget: p.budget_subcontractor, actual: p.actual_subcontractor },
          ];
          return (
            <Card
              key={p.name}
              title={`${p.project_name} (${p.name})`}
              subtitle={`${p.customer_name} · Contract ${formatQAR(p.contract_value)} · Retention ${p.retention_pct}% · ${formatDate(p.expected_start_date)} → ${formatDate(p.expected_end_date)}`}
              action={
                <div className="flex items-center gap-2">
                  <StatusIndicator label={p.status} tone={p.status === 'Completed' ? 'success' : 'info'} />
                  <Button variant="outline" size="xs" onClick={() => { setVoProj(p); setVoTitle(''); setVoAmt(''); }}>
                    <Plus className="w-3 h-3" />
                    Variation Order
                  </Button>
                  <Button variant="primary" size="xs" onClick={() => { setIpcProj(p); setIpcPct('20'); setIpcDesc(''); }}>
                    <Receipt className="w-3 h-3" />
                    Bill IPC %
                  </Button>
                </div>
              }
            >
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="space-y-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Budget vs Actual Cost</div>
                  {bars.map((b) => {
                    const pct = b.budget > 0 ? Math.min(100, Math.round((b.actual / b.budget) * 100)) : 0;
                    const over = b.actual > b.budget;
                    return (
                      <div key={b.label} className="space-y-1">
                        <div className="flex justify-between text-[12px]">
                          <span className="font-medium text-zinc-800">{b.label}</span>
                          <span className="amount-num text-zinc-600">
                            <strong className={over ? 'text-[#B3121F]' : 'text-zinc-900'}>{formatQAR(b.actual, false)}</strong> / {formatQAR(b.budget, false)} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 bg-zinc-100 rounded-full overflow-hidden">
                          <div className={`h-full rounded-full ${over ? 'bg-[#B3121F]' : 'bg-zinc-800'}`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                  {p.variations.length > 0 && (
                    <div className="pt-2 border-t border-[#E4E4E7]">
                      <div className="text-[11px] font-bold uppercase text-zinc-500 mb-1.5">Variation Orders</div>
                      <div className="space-y-1 text-[12px]">
                        {p.variations.map((v) => (
                          <div key={v.name} className="flex justify-between">
                            <span><strong>{v.vo_no}</strong> · {v.title}</span>
                            <span className="amount-num font-semibold">{formatQAR(v.amount)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 mb-2">Progress Billings (IPC)</div>
                  <div className="border border-[#E4E4E7] rounded-lg divide-y divide-[#E4E4E7] text-[12px]">
                    {p.progress_billings.map((b) => (
                      <div key={b.name} className="p-2.5 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-zinc-900">
                            {b.cert_no} ({b.pct_claimed}%) · <span className="amount-num text-zinc-500">{b.sales_invoice || 'Draft'}</span>
                          </div>
                          <div className="text-[11px] text-zinc-500">{b.description}</div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-bold amount-num">{formatQAR(b.net_billed)}</div>
                          {b.retention_held > 0 && (
                            b.retention_released ? (
                              <span className="text-[10px] text-green-700 font-semibold">Retention released</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => releaseRetention(p, b.name)}
                                className="text-[10px] text-[#B3121F] underline cursor-pointer"
                              >
                                Release ret. ({formatQAR(b.retention_held, false)})
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <Modal
        open={Boolean(ipcProj)}
        onClose={() => setIpcProj(null)}
        title={`Interim Progress Billing — ${ipcProj?.project_name || ''}`}
        footer={
          <>
            <Button variant="outline" onClick={() => setIpcProj(null)}>Cancel</Button>
            <Button variant="primary" onClick={handleCreateIpc}>Issue IPC Invoice</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className={LABEL_CLS}>Progress Claimed (%)</label>
            <input type="number" min="1" max="100" value={ipcPct} onChange={(e) => setIpcPct(e.target.value)} className={INPUT_CLS} />
          </div>
          <div>
            <label className={LABEL_CLS}>Work Certificate Description</label>
            <input type="text" value={ipcDesc} onChange={(e) => setIpcDesc(e.target.value)} placeholder="e.g. MEP first-fix & gypsum boarding" className={INPUT_CLS} />
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(voProj)}
        onClose={() => setVoProj(null)}
        title={`Add Variation Order — ${voProj?.project_name || ''}`}
        footer={
          <>
            <Button variant="outline" onClick={() => setVoProj(null)}>Cancel</Button>
            <Button variant="primary" onClick={handleAddVo}>Add VO</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className={LABEL_CLS}>Variation Title</label>
            <input type="text" value={voTitle} onChange={(e) => setVoTitle(e.target.value)} placeholder="e.g. Additional pantry plumbing points" className={INPUT_CLS} />
          </div>
          <div>
            <label className={LABEL_CLS}>Approved Amount (QAR)</label>
            <input type="number" step="0.01" value={voAmt} onChange={(e) => setVoAmt(e.target.value)} className={INPUT_CLS} />
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ─── 2. FM CONTRACTS & JOB TICKETS ───────────────────────────────────────────

export function FmContractsTicketsPage() {
  const { referenceDate, activeUser, openPrint, notify } = useSession();
  const { data: contracts } = useList('Maintenance Contract', { limit: 100 });
  const { data: tickets } = useList('Maintenance Visit', { orderBy: 'opening_date desc', limit: 200 });
  const { data: categories } = useList('Work Category', { limit: 100 });

  const contractSave = useSave('Maintenance Contract');
  const ticketSave = useSave('Maintenance Visit');
  const invSave = useSave('Sales Invoice');

  const [newTktOpen, setNewTktOpen] = useState(false);
  const [tktForm, setTktForm] = useState({
    contract: '',
    site: '',
    work_category: 'AC maintenance',
    priority: 'Normal' as 'Emergency' | 'High' | 'Normal',
    complaint: '',
    technician: 'Suresh Kumar',
  });

  const fmCats = categories.filter((c) => c.division === 'Facility Management' && c.enabled);

  const generateRecurringInvoice = async (c: MaintenanceContractDoc) => {
    const inv = await invSave.insert({
      docstatus: 1,
      customer: c.customer,
      customer_name: c.customer_name,
      customer_group: 'Credit Customers',
      posting_date: referenceDate,
      due_date: addDays(referenceDate, 30),
      division: 'Facility Management',
      is_return: false,
      invoice_subject: `${c.period_type} Maintenance Fee — ${c.name}`,
      project_ref_no: c.name,
      delivery_notes: [],
      payment_terms: 'Net 30 Days',
      sales_person: activeUser?.name || 'aman@pascoholding.com',
      group_by_category: false,
      print_lang: 'en',
      items: [
        {
          name: `sii-${Date.now()}`,
          item_code: 'SVC-FM',
          item_name: `${c.period_type} AMC — ${c.sites.join(', ')}`,
          description: c.scope,
          qty: 1,
          uom: 'ls',
          rate: c.billing_amount,
          amount: c.billing_amount,
          work_category: 'Civil maintenance',
        },
      ],
    });
    const months = c.period_type === 'Quarterly' ? 3 : c.period_type === 'Yearly' ? 12 : 1;
    await contractSave.update(c.name, {
      next_billing_date: addMonths(c.next_billing_date, months),
      invoices_generated: [...c.invoices_generated, inv.name],
    });
    notify(`Generated recurring FM Invoice ${inv.name}.`, 'success');
  };

  const handleCreateTicket = async () => {
    const c = contracts.find((x) => x.name === tktForm.contract) || contracts[0];
    if (!c || !tktForm.complaint.trim()) {
      notify('Select a contract and describe the complaint.', 'error');
      return;
    }
    const created = await ticketSave.insert({
      docstatus: 0,
      maintenance_contract: c.name,
      customer: c.customer,
      customer_name: c.customer_name,
      division: 'Facility Management',
      site: tktForm.site.trim() || c.sites[0] || 'Main Site',
      work_category: tktForm.work_category,
      priority: tktForm.priority,
      opening_date: referenceDate,
      complaint: tktForm.complaint.trim(),
      technician: tktForm.technician.trim() || 'Assigned Tech',
      materials_used: [],
      status: 'Open',
      print_lang: 'en',
    });
    setNewTktOpen(false);
    notify(`Opened FM Job Ticket ${created.name}.`, 'success');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="FM Contracts & Job Tickets"
        subtitle="Custom-period maintenance contracts with recurring invoice generation and printable work orders."
        actions={
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setTktForm({ ...tktForm, contract: contracts[0]?.name || '', site: contracts[0]?.sites[0] || '', complaint: '' });
              setNewTktOpen(true);
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            New Job Ticket
          </Button>
        }
      />

      <Card title="Maintenance Contracts" noPad>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead>
              <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                <th className="py-2.5 px-4">Contract</th>
                <th className="py-2.5 px-3">Customer &amp; Sites</th>
                <th className="py-2.5 px-3">Period</th>
                <th className="py-2.5 px-3">Next Billing</th>
                <th className="py-2.5 px-3 text-right">Fee (QAR)</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E4E7]">
              {contracts.map((c) => (
                <tr key={c.name}>
                  <td className="py-3 px-4 font-semibold amount-num">{c.name}</td>
                  <td className="py-3 px-3">
                    <div className="font-medium text-zinc-900">{c.customer_name}</div>
                    <div className="text-[11px] text-zinc-500">{c.sites.join(' · ')}</div>
                  </td>
                  <td className="py-3 px-3 text-[12px]">
                    <div>{c.period_type}</div>
                    <div className="text-zinc-500 amount-num">{formatDate(c.start_date)} → {formatDate(c.end_date)}</div>
                  </td>
                  <td className="py-3 px-3 amount-num text-zinc-800">{formatDate(c.next_billing_date)}</td>
                  <td className="py-3 px-3 text-right font-bold amount-num">{formatQAR(c.billing_amount)}</td>
                  <td className="py-3 px-3">
                    <StatusIndicator label={c.status} tone={c.status === 'Active' ? 'success' : c.status === 'Expiring' ? 'warning' : 'danger'} />
                  </td>
                  <td className="py-3 px-4 text-right">
                    <Button variant="primary" size="xs" onClick={() => generateRecurringInvoice(c)}>
                      <Receipt className="w-3 h-3" />
                      Bill Now
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Job Tickets / Work Orders" noPad>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead>
              <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                <th className="py-2.5 px-4">Ticket</th>
                <th className="py-2.5 px-3">Customer / Site</th>
                <th className="py-2.5 px-3">Category &amp; Issue</th>
                <th className="py-2.5 px-3">Technician</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E4E7]">
              {tickets.map((t) => (
                <tr key={t.name}>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="font-semibold amount-num">{t.name}</div>
                    <div className="text-[11px] text-zinc-500">{t.priority}</div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-medium">{t.customer_name}</div>
                    <div className="text-[11px] text-zinc-500">{t.site}</div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="text-[11px] font-semibold text-[#B3121F]">{t.work_category}</div>
                    <div className="text-[12px] text-zinc-700 max-w-xs">{t.complaint}</div>
                  </td>
                  <td className="py-3 px-3 text-zinc-700">{t.technician}</td>
                  <td className="py-3 px-3">
                    <StatusIndicator label={t.status} tone={t.status === 'Completed' ? 'success' : t.status === 'In Progress' ? 'info' : 'warning'} />
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                    <Button variant="outline" size="xs" onClick={() => openPrint({ type: 'fm_ticket', name: t.name })}>
                      <Printer className="w-3 h-3" />
                      Work Order
                    </Button>
                    {t.status !== 'Completed' && (
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={async () => {
                          await ticketSave.update(t.name, { status: 'Completed', completion_date: referenceDate, sign_off_name: 'Site Supervisor' });
                          notify(`Completed ticket ${t.name}.`, 'success');
                        }}
                      >
                        <Check className="w-3 h-3" />
                        Complete
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal
        open={newTktOpen}
        onClose={() => setNewTktOpen(false)}
        title="New FM Job Ticket"
        footer={
          <>
            <Button variant="outline" onClick={() => setNewTktOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleCreateTicket}>Open Ticket</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className={LABEL_CLS}>Contract</label>
            <select value={tktForm.contract} onChange={(e) => setTktForm({ ...tktForm, contract: e.target.value })} className={SELECT_CLS}>
              {contracts.map((c) => <option key={c.name} value={c.name}>{c.name} — {c.customer_name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={LABEL_CLS}>Work Category</label>
              <select value={tktForm.work_category} onChange={(e) => setTktForm({ ...tktForm, work_category: e.target.value })} className={SELECT_CLS}>
                {fmCats.map((c) => <option key={c.name} value={c.category_name}>{c.category_name}</option>)}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Priority</label>
              <select value={tktForm.priority} onChange={(e) => setTktForm({ ...tktForm, priority: e.target.value as typeof tktForm.priority })} className={SELECT_CLS}>
                <option value="Normal">Normal</option>
                <option value="High">High</option>
                <option value="Emergency">Emergency</option>
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Site / Building</label>
              <input type="text" value={tktForm.site} onChange={(e) => setTktForm({ ...tktForm, site: e.target.value })} className={INPUT_CLS} />
            </div>
            <div>
              <label className={LABEL_CLS}>Assigned Technician</label>
              <input type="text" value={tktForm.technician} onChange={(e) => setTktForm({ ...tktForm, technician: e.target.value })} className={INPUT_CLS} />
            </div>
          </div>
          <div>
            <label className={LABEL_CLS}>Reported Complaint *</label>
            <textarea rows={2} value={tktForm.complaint} onChange={(e) => setTktForm({ ...tktForm, complaint: e.target.value })} className={INPUT_CLS} />
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ─── 3. PRINT JOB CARDS (ADVERTISING, BRANDING & PRINTING) ───────────────────

export function PrintJobCardsPage() {
  const { activeUser, referenceDate, openPrint, notify } = useSession();
  const { data: jobs } = useList('Print Job Card', { orderBy: 'due_date asc', limit: 200 });
  const jobSave = useSave('Print Job Card');

  const advanceStatus = async (job: PrintJobCardDoc, status: PrintJobCardDoc['status']) => {
    await jobSave.update(job.name, { status });
    notify(`Updated ${job.name} → ${status}.`, 'success');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Print Job Cards"
        subtitle="Specifications, customer artwork approval attachments, material issues, and job costing."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {jobs.map((job) => {
          const matCost = job.materials_used.reduce((a, m) => a + m.amount, 0);
          const totalCost = matCost + job.labour_cost + job.outsourced_cost;
          return (
            <Card
              key={job.name}
              title={`${job.name} — ${job.title}`}
              subtitle={`${job.customer_name} · Due ${formatDate(job.due_date)} · SO ${job.sales_order || '—'}`}
              action={
                <Button variant="outline" size="xs" onClick={() => openPrint({ type: 'print_job', name: job.name })}>
                  <Printer className="w-3 h-3" />
                  Print Card
                </Button>
              }
            >
              <div className="space-y-3 text-[12.5px]">
                <div className="grid grid-cols-3 gap-2 bg-zinc-50 border border-[#E4E4E7] rounded-lg p-2.5 text-[11.5px]">
                  <div><span className="text-zinc-500 block">Size</span><strong>{job.size}</strong></div>
                  <div><span className="text-zinc-500 block">Material</span><strong>{job.material}</strong></div>
                  <div><span className="text-zinc-500 block">Quantity</span><strong className="amount-num">{job.quantity}</strong></div>
                </div>
                <p className="text-zinc-600 text-[12px]">{job.specifications}</p>

                <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-[#E4E4E7]">
                  <div>
                    <span className="text-[11px] font-semibold text-zinc-500 uppercase block">Artwork Approval</span>
                    <StatusIndicator
                      label={job.artwork_status}
                      tone={job.artwork_status === 'Approved' ? 'success' : job.artwork_status === 'Pending' ? 'warning' : 'danger'}
                    />
                  </div>
                  <FileAttachButton
                    compact
                    label="Attach approved artwork"
                    file={job.artwork_file}
                    uploadedBy={activeUser?.full_name || 'Staff'}
                    onAttach={async (file) => {
                      await jobSave.update(job.name, {
                        artwork_file: file,
                        artwork_status: 'Approved',
                        artwork_approved_by: activeUser?.full_name,
                        artwork_approved_on: referenceDate,
                        status: job.status === 'Awaiting Artwork' ? 'In Production' : job.status,
                      });
                      notify(`Artwork approved for ${job.name}. Moved to production.`, 'success');
                    }}
                  />
                </div>

                <div className="grid grid-cols-4 gap-2 text-[11.5px] bg-zinc-50 rounded-lg p-2.5 border border-[#E4E4E7]">
                  <div><span className="text-zinc-500 block">Materials</span><span className="amount-num font-semibold">{formatQAR(matCost, false)}</span></div>
                  <div><span className="text-zinc-500 block">Labour</span><span className="amount-num font-semibold">{formatQAR(job.labour_cost, false)}</span></div>
                  <div><span className="text-zinc-500 block">Outsourced</span><span className="amount-num font-semibold">{formatQAR(job.outsourced_cost, false)}</span></div>
                  <div><span className="text-zinc-500 block">Total Cost</span><span className="amount-num font-bold text-[#B3121F]">{formatQAR(totalCost, false)}</span></div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <StatusIndicator
                    label={job.status}
                    tone={job.status === 'Delivered' ? 'success' : job.status === 'Ready' ? 'info' : 'warning'}
                  />
                  <div className="flex gap-1.5">
                    {job.status === 'In Production' && (
                      <Button variant="primary" size="xs" onClick={() => advanceStatus(job, 'Ready')}>Mark Ready</Button>
                    )}
                    {job.status === 'Ready' && (
                      <Button variant="success" size="xs" onClick={() => advanceStatus(job, 'Delivered')}>Mark Delivered</Button>
                    )}
                  </div>
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

// ─── 4. POWER SOLUTIONS SERIALS & WARRANTY ───────────────────────────────────

export function PowerSolutionsPage() {
  const { referenceDate, notify } = useSession();
  const { data: serials } = useList('Serial No', { limit: 200 });
  const { data: installs } = useList('Power Installation', { limit: 100 });
  const snSave = useSave('Serial No');
  const instSave = useSave('Power Installation');

  const [claimSn, setClaimSn] = useState<SerialNoDoc | null>(null);
  const [claimIssue, setClaimIssue] = useState('');

  const addClaim = async () => {
    if (!claimSn || !claimIssue.trim()) return;
    await snSave.update(claimSn.name, {
      status: 'Under Warranty',
      warranty_claims: [
        ...claimSn.warranty_claims,
        {
          name: `wc-${Date.now()}`,
          claim_date: referenceDate,
          issue: claimIssue.trim(),
          status: 'Open',
        },
      ],
    });
    setClaimSn(null);
    setClaimIssue('');
    notify(`Logged warranty claim against ${claimSn.serial_no}.`, 'warning');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Power Solutions Serials & Warranty"
        subtitle="BESS unit serial tracking from receipt to sale, warranty start/end dates, service claims, and commissioning sign-off."
      />

      <Card title="BESS Serial Numbers & Warranty Register" noPad>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead>
              <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                <th className="py-2.5 px-4">Serial No.</th>
                <th className="py-2.5 px-3">Unit Model</th>
                <th className="py-2.5 px-3">Customer / Site</th>
                <th className="py-2.5 px-3">Warranty Window</th>
                <th className="py-2.5 px-3">Claims</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E4E7]">
              {serials.map((s) => (
                <tr key={s.name}>
                  <td className="py-3 px-4 font-bold amount-num text-zinc-900">{s.serial_no}</td>
                  <td className="py-3 px-3">{s.item_name}</td>
                  <td className="py-3 px-3 text-[12px]">
                    <div className="font-medium">{s.customer_name || s.warehouse}</div>
                    {s.installation_site && <div className="text-zinc-500">{s.installation_site}</div>}
                  </td>
                  <td className="py-3 px-3 text-[12px] amount-num text-zinc-600">
                    {s.warranty_start_date ? `${formatDate(s.warranty_start_date)} → ${formatDate(s.warranty_expiry_date)}` : `${s.warranty_months} mo (on delivery)`}
                  </td>
                  <td className="py-3 px-3 text-[12px] amount-num">{s.warranty_claims.length}</td>
                  <td className="py-3 px-3">
                    <StatusIndicator
                      label={s.status}
                      tone={s.status === 'Installed' ? 'success' : s.status === 'Under Warranty' ? 'warning' : 'info'}
                    />
                  </td>
                  <td className="py-3 px-4 text-right">
                    <Button variant="outline" size="xs" onClick={() => { setClaimSn(s); setClaimIssue(''); }}>
                      <ShieldCheck className="w-3 h-3" />
                      Log Claim
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {installs.map((ins) => {
          const doneCount = ins.checklist.filter((c) => c.done).length;
          return (
            <Card
              key={ins.name}
              title={`Installation ${ins.name} — ${ins.serial_no}`}
              subtitle={`${ins.customer_name} · ${ins.site} · Tech: ${ins.technician}`}
              action={<StatusIndicator label={ins.status} tone={ins.status === 'Commissioned' ? 'success' : 'info'} />}
            >
              <div className="space-y-2 text-[12.5px]">
                {ins.checklist.map((item, idx) => (
                  <label key={idx} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={item.done}
                      onChange={async () => {
                        const next = ins.checklist.map((c, i) => (i === idx ? { ...c, done: !c.done } : c));
                        const allDone = next.every((c) => c.done);
                        await instSave.update(ins.name, {
                          checklist: next,
                          status: allDone ? 'Commissioned' : 'In Progress',
                          commissioned_date: allDone ? referenceDate : undefined,
                        });
                      }}
                      className="accent-[#B3121F]"
                    />
                    <span className={item.done ? 'text-zinc-900 font-medium' : 'text-zinc-600'}>{item.label}</span>
                  </label>
                ))}
                <div className="pt-2 border-t border-[#E4E4E7] flex items-center justify-between text-[11.5px] text-zinc-500">
                  <span className="amount-num">{doneCount}/{ins.checklist.length} commissioning checks complete</span>
                  {ins.sign_off_name && (
                    <span className="inline-flex items-center gap-1 text-green-700 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Signed by {ins.sign_off_name}
                    </span>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <Modal
        open={Boolean(claimSn)}
        onClose={() => setClaimSn(null)}
        title={`Log Warranty Claim · ${claimSn?.serial_no || ''}`}
        footer={
          <>
            <Button variant="outline" onClick={() => setClaimSn(null)}>Cancel</Button>
            <Button variant="primary" onClick={addClaim}>Submit Claim</Button>
          </>
        }
      >
        <div>
          <label className={LABEL_CLS}>Reported Fault / Service Issue *</label>
          <textarea rows={3} value={claimIssue} onChange={(e) => setClaimIssue(e.target.value)} className={INPUT_CLS} />
        </div>
      </Modal>
    </div>
  );
}

// ─── 5. TRADING SHIPMENTS & LANDED COST ──────────────────────────────────────

export function TradingShipmentsPage() {
  const { notify } = useSession();
  const { data: shipments } = useList('Landed Cost Shipment', { limit: 100 });
  const { data: employees } = useList('Employee', { limit: 100 });
  const { data: invoices } = useList('Sales Invoice', { limit: 300 });
  const shpSave = useSave('Landed Cost Shipment');

  const commissions = useMemo(
    () =>
      employees
        .filter((e) => (e.commission_rate_pct || 0) > 0)
        .map((e) => ({
          employee: e,
          ...computeSalespersonCommission(e, invoices),
        })),
    [employees, invoices]
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Trading Shipments & Landed Cost"
        subtitle="INR & USD import shipments with freight, customs, clearing & handling spread per kg plus expected profit and salesperson commission."
      />

      <div className="space-y-4">
        {shipments.map((shp) => {
          const calc = calculateShipmentLandedCost(shp);
          return (
            <Card
              key={shp.name}
              title={`${shp.name} — ${shp.supplier_name} (${shp.origin_country})`}
              subtitle={`LPO ${shp.purchase_order} · Currency ${shp.currency} (@ ${shp.conversion_rate} QAR) · ETA ${formatDate(shp.eta)}`}
              action={
                <div className="flex items-center gap-2">
                  <StatusIndicator
                    label={shp.status}
                    tone={shp.status === 'Landed' ? 'success' : shp.status === 'Clearing' ? 'warning' : 'info'}
                  />
                  {shp.status !== 'Landed' && (
                    <Button
                      variant="primary"
                      size="xs"
                      onClick={async () => {
                        await shpSave.update(shp.name, { status: 'Landed' });
                        notify(`Shipment ${shp.name} marked Landed.`, 'success');
                      }}
                    >
                      <Ship className="w-3 h-3" />
                      Mark Landed
                    </Button>
                  )}
                </div>
              }
              noPad
            >
              <div className="p-4 grid grid-cols-2 sm:grid-cols-5 gap-3 bg-zinc-50 border-b border-[#E4E4E7] text-[12px]">
                <div><span className="text-zinc-500 block">FOB (QAR)</span><strong className="amount-num">{formatQAR(calc.totalFobQar)}</strong></div>
                <div><span className="text-zinc-500 block">Freight + Customs</span><strong className="amount-num">{formatQAR(shp.freight_qar + shp.customs_qar)}</strong></div>
                <div><span className="text-zinc-500 block">Clearing + Handling</span><strong className="amount-num">{formatQAR(shp.clearing_qar + shp.handling_qar)}</strong></div>
                <div><span className="text-zinc-500 block">Total Landed</span><strong className="amount-num">{formatQAR(calc.totalLanded)}</strong></div>
                <div><span className="text-zinc-500 block">Expected Profit</span><strong className="amount-num text-green-700">{formatQAR(calc.totalProfit)}</strong></div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[12.5px]">
                  <thead>
                    <tr className="border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                      <th className="py-2 px-4">Item</th>
                      <th className="py-2 px-3 text-right">Weight (kg)</th>
                      <th className="py-2 px-3 text-right">FOB ({shp.currency})</th>
                      <th className="py-2 px-3 text-right">Landed / kg (QAR)</th>
                      <th className="py-2 px-3 text-right">Selling / kg</th>
                      <th className="py-2 px-4 text-right">Est. Profit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E4E7]">
                    {calc.lines.map((l) => (
                      <tr key={l.item_code}>
                        <td className="py-2.5 px-4 font-medium">{l.item_name}</td>
                        <td className="py-2.5 px-3 text-right amount-num">{formatNum(l.weight_kg)} kg</td>
                        <td className="py-2.5 px-3 text-right amount-num">{formatNum(l.fob_foreign, 2)}</td>
                        <td className="py-2.5 px-3 text-right amount-num font-bold text-[#B3121F]">{formatQAR(l.landedPerKg)}</td>
                        <td className="py-2.5 px-3 text-right amount-num">{formatQAR(l.expected_selling_per_kg)}</td>
                        <td className="py-2.5 px-4 text-right amount-num font-semibold text-green-700">{formatQAR(l.expectedProfit)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          );
        })}
      </div>

      <Card title="Trading Salesperson Commissions" subtitle="Auto-carried into monthly Payroll Entry slips" noPad>
        <table className="w-full text-left border-collapse text-[13px]">
          <thead>
            <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
              <th className="py-2.5 px-4">Salesperson</th>
              <th className="py-2.5 px-3 text-right">Rate (%)</th>
              <th className="py-2.5 px-3 text-right">Trading Invoiced Sales</th>
              <th className="py-2.5 px-4 text-right">Commission Payable (QAR)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E4E7]">
            {commissions.map((c) => (
              <tr key={c.employee.name}>
                <td className="py-3 px-4 font-semibold text-zinc-900">{c.employee.employee_name}</td>
                <td className="py-3 px-3 text-right amount-num">{c.employee.commission_rate_pct}%</td>
                <td className="py-3 px-3 text-right amount-num">{formatQAR(c.salesTotal)}</td>
                <td className="py-3 px-4 text-right font-bold text-green-700 amount-num">{formatQAR(c.commissionQAR)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
