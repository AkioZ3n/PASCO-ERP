import React, { useMemo, useState } from 'react';
import { Plus, Check, X, Paperclip, Wallet } from 'lucide-react';
import { useSession } from '../context/AppSessionContext';
import { useList, useSave } from '../services/dataService';
import {
  DIVISION_NAMES,
  type DivisionName,
  type ExpenseClaimDoc,
  type FileAttachment,
} from '../types/erpnext';
import { formatDate, formatQAR } from '../utils/erpHelpers';
import {
  Button,
  Card,
  DivisionText,
  FileAttachButton,
  INPUT_CLS,
  KpiCard,
  LABEL_CLS,
  Modal,
  PageHeader,
  SELECT_CLS,
  StatusIndicator,
  SubTabs,
} from '../components/ui/Primitives';

export function ExpensesView() {
  const {
    activeUser,
    referenceDate,
    matchesDivision,
    allowedDivisions,
    selectedDivisionName,
    can,
    notify,
  } = useSession();

  const { data: claims } = useList('Expense Claim', { orderBy: 'posting_date desc', limit: 300 });
  const { data: pettyCash } = useList('Petty Cash Entry', { orderBy: 'posting_date desc', limit: 300 });
  const { data: employees } = useList('Employee', { limit: 100 });

  const claimSave = useSave('Expense Claim');
  const pcSave = useSave('Petty Cash Entry');

  const [tab, setTab] = useState<'claims' | 'petty'>('claims');
  const [newClaimOpen, setNewClaimOpen] = useState(false);
  const [newPcOpen, setNewPcOpen] = useState(false);

  const [form, setForm] = useState({
    employee: '',
    division: (selectedDivisionName || allowedDivisions[0] || 'Construction & Renovations') as DivisionName,
    project: '',
    expense_type: 'Site Purchase' as ExpenseClaimDoc['expense_type'],
    description: '',
    total_claimed_amount: '',
    receipt_file: undefined as FileAttachment | undefined,
  });

  const [pcForm, setPcForm] = useState({
    custodian: 'Mohammed Fabeer',
    entry_type: 'Disbursement' as 'Opening' | 'Top-up' | 'Disbursement',
    division: (selectedDivisionName || allowedDivisions[0] || 'Facility Management') as DivisionName,
    description: '',
    amount: '',
    reference_no: '',
  });

  const filteredClaims = useMemo(
    () => claims.filter((c) => matchesDivision(c.division)),
    [claims, matchesDivision]
  );

  const filteredPc = useMemo(
    () => pettyCash.filter((p) => matchesDivision(p.division)),
    [pettyCash, matchesDivision]
  );

  const custodianBalances = useMemo(() => {
    const map = new Map<string, number>();
    pettyCash.forEach((p) => {
      const curr = map.get(p.custodian) || 0;
      const delta = p.entry_type === 'Disbursement' ? -p.amount : p.amount;
      map.set(p.custodian, curr + delta);
    });
    return Array.from(map.entries());
  }, [pettyCash]);

  const pendingVal = filteredClaims
    .filter((c) => c.status === 'Pending')
    .reduce((a, c) => a + c.total_claimed_amount, 0);
  const approvedVal = filteredClaims
    .filter((c) => c.status === 'Approved')
    .reduce((a, c) => a + c.total_claimed_amount, 0);
  const paidVal = filteredClaims
    .filter((c) => c.status === 'Paid')
    .reduce((a, c) => a + c.total_claimed_amount, 0);

  const handleCreateClaim = async () => {
    if (!form.description.trim() || !(Number(form.total_claimed_amount) > 0)) {
      notify('Enter description and a positive amount.', 'error');
      return;
    }
    const emp = employees.find((e) => e.name === form.employee) || employees[0];
    await claimSave.insert({
      docstatus: 0,
      employee: emp?.name || 'EMP-001',
      employee_name: emp?.employee_name || activeUser?.full_name || 'Staff',
      division: form.division,
      project: form.project.trim() || 'General',
      posting_date: referenceDate,
      expense_type: form.expense_type,
      description: form.description.trim(),
      total_claimed_amount: Number(form.total_claimed_amount),
      receipt_file: form.receipt_file,
      status: 'Pending',
    });
    setNewClaimOpen(false);
    notify('Submitted expense claim for manager approval.', 'success');
  };

  const handleCreatePc = async () => {
    if (!pcForm.description.trim() || !(Number(pcForm.amount) > 0)) {
      notify('Enter description and amount.', 'error');
      return;
    }
    await pcSave.insert({
      docstatus: 1,
      custodian: pcForm.custodian,
      posting_date: referenceDate,
      entry_type: pcForm.entry_type,
      division: pcForm.division,
      description: pcForm.description.trim(),
      amount: Number(pcForm.amount),
      reference_no: pcForm.reference_no.trim() || `PC-${Date.now().toString().slice(-4)}`,
    });
    setNewPcOpen(false);
    notify('Logged petty cash entry.', 'success');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Expenses & Petty Cash"
        subtitle="Staff expense claims with receipt photos, manager approval workflow, and custodian petty cash books."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setNewPcOpen(true)}>
              <Plus className="w-3.5 h-3.5" />
              Petty Cash Entry
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setForm({
                  employee: employees[0]?.name || '',
                  division: (selectedDivisionName || allowedDivisions[0] || 'Construction & Renovations') as DivisionName,
                  project: '',
                  expense_type: 'Site Purchase',
                  description: '',
                  total_claimed_amount: '',
                  receipt_file: undefined,
                });
                setNewClaimOpen(true);
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              New Expense Claim
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard label="Pending approval (QAR)" value={formatQAR(pendingVal, false)} tone={pendingVal > 0 ? 'urgent' : 'default'} />
        <KpiCard label="Approved to pay (QAR)" value={formatQAR(approvedVal, false)} tone="warning" />
        <KpiCard label="Reimbursed (QAR)" value={formatQAR(paidVal, false)} tone="success" />
        <KpiCard
          label="Petty cash on hand (QAR)"
          value={formatQAR(custodianBalances.reduce((a, [, v]) => a + v, 0), false)}
          sub={`${custodianBalances.length} custodian book(s)`}
        />
      </div>

      <SubTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'claims', label: 'Staff Expense Claims', count: filteredClaims.length },
          { id: 'petty', label: 'Petty Cash Books', count: filteredPc.length },
        ]}
      />

      {tab === 'claims' && (
        <Card title="Expense Claims" noPad>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                  <th className="py-2.5 px-4">Claim</th>
                  <th className="py-2.5 px-3">Staff / Date</th>
                  <th className="py-2.5 px-3">Division / Project</th>
                  <th className="py-2.5 px-3">Category &amp; Description</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {filteredClaims.map((c) => (
                  <tr key={c.name}>
                    <td className="py-3 px-4 font-semibold amount-num">{c.name}</td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-zinc-900">{c.employee_name}</div>
                      <div className="text-[11px] text-zinc-500 amount-num">{formatDate(c.posting_date)}</div>
                    </td>
                    <td className="py-3 px-3">
                      <DivisionText code={c.division} />
                      <div className="text-[11px] text-zinc-500 mt-0.5">{c.project}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="text-[12px] font-medium text-zinc-800">{c.expense_type} — {c.description}</div>
                      {c.receipt_file && (
                        <span className="inline-flex items-center gap-1 text-[10.5px] text-green-700 mt-0.5">
                          <Paperclip className="w-3 h-3" /> {c.receipt_file.file_name}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-bold amount-num">{formatQAR(c.total_claimed_amount)}</td>
                    <td className="py-3 px-3">
                      <StatusIndicator
                        label={c.status}
                        tone={c.status === 'Paid' ? 'success' : c.status === 'Approved' ? 'info' : c.status === 'Pending' ? 'warning' : 'danger'}
                      />
                    </td>
                    <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                      {c.status === 'Pending' && can('approve_expense') && (
                        <>
                          <Button
                            variant="primary"
                            size="xs"
                            onClick={async () => {
                              await claimSave.update(c.name, { status: 'Approved', docstatus: 1, approved_by: activeUser?.full_name, approved_on: referenceDate });
                              notify(`Approved ${c.name}.`, 'success');
                            }}
                          >
                            <Check className="w-3 h-3" />
                            Approve
                          </Button>
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={async () => {
                              await claimSave.update(c.name, { status: 'Rejected' });
                              notify(`Rejected ${c.name}.`, 'warning');
                            }}
                          >
                            <X className="w-3 h-3" />
                          </Button>
                        </>
                      )}
                      {c.status === 'Approved' && can('record_payment') && (
                        <Button
                          variant="success"
                          size="xs"
                          onClick={async () => {
                            await claimSave.update(c.name, { status: 'Paid' });
                            notify(`Marked ${c.name} paid.`, 'success');
                          }}
                        >
                          <Wallet className="w-3 h-3" />
                          Pay
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'petty' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {custodianBalances.map(([name, bal]) => (
              <KpiCard key={name} label={`Custodian · ${name}`} value={formatQAR(bal)} tone={bal < 500 ? 'warning' : 'default'} />
            ))}
          </div>
          <Card title="Petty Cash Register" noPad>
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-3">Custodian</th>
                  <th className="py-2.5 px-3">Division</th>
                  <th className="py-2.5 px-3">Description / Ref</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {filteredPc.map((p) => (
                  <tr key={p.name}>
                    <td className="py-2.5 px-4 amount-num text-zinc-600">{formatDate(p.posting_date)}</td>
                    <td className="py-2.5 px-3 font-medium">{p.custodian}</td>
                    <td className="py-2.5 px-3"><DivisionText code={p.division} /></td>
                    <td className="py-2.5 px-3 text-[12px]">{p.description} · <span className="text-zinc-500 amount-num">{p.reference_no}</span></td>
                    <td className="py-2.5 px-3 text-[12px]">{p.entry_type}</td>
                    <td className={`py-2.5 px-4 text-right font-semibold amount-num ${p.entry_type === 'Disbursement' ? 'text-[#B3121F]' : 'text-green-700'}`}>
                      {p.entry_type === 'Disbursement' ? '-' : '+'}{formatQAR(p.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      <Modal
        open={newClaimOpen}
        onClose={() => setNewClaimOpen(false)}
        title="Submit Staff Expense Claim"
        footer={
          <>
            <Button variant="outline" onClick={() => setNewClaimOpen(false)}>Cancel</Button>
            <Button variant="primary" disabled={claimSave.saving} onClick={handleCreateClaim}>Submit Claim</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={LABEL_CLS}>Employee</label>
              <select value={form.employee} onChange={(e) => setForm({ ...form, employee: e.target.value })} className={SELECT_CLS}>
                {employees.map((e) => <option key={e.name} value={e.name}>{e.employee_name}</option>)}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Division</label>
              <select value={form.division} onChange={(e) => setForm({ ...form, division: e.target.value as DivisionName })} className={SELECT_CLS}>
                {DIVISION_NAMES.filter((d) => allowedDivisions.includes(d)).map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Expense Type</label>
              <select value={form.expense_type} onChange={(e) => setForm({ ...form, expense_type: e.target.value as ExpenseClaimDoc['expense_type'] })} className={SELECT_CLS}>
                <option value="Fuel">Fuel</option>
                <option value="Site Purchase">Site Purchase</option>
                <option value="Petty Cash">Petty Cash</option>
                <option value="Travel">Travel</option>
                <option value="Office">Office</option>
                <option value="Outsourced Service">Outsourced Service</option>
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Amount (QAR) *</label>
              <input type="number" step="0.01" value={form.total_claimed_amount} onChange={(e) => setForm({ ...form, total_claimed_amount: e.target.value })} className={INPUT_CLS} />
            </div>
          </div>
          <div>
            <label className={LABEL_CLS}>Project / Job Ref</label>
            <input type="text" value={form.project} onChange={(e) => setForm({ ...form, project: e.target.value })} placeholder="e.g. PRJ-CON-2026-001" className={INPUT_CLS} />
          </div>
          <div>
            <label className={LABEL_CLS}>Description *</label>
            <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={INPUT_CLS} />
          </div>
          <div>
            <label className={LABEL_CLS}>Receipt Photo / PDF</label>
            <FileAttachButton
              file={form.receipt_file}
              uploadedBy={activeUser?.full_name || 'Staff'}
              label="Attach receipt"
              onAttach={(f) => setForm({ ...form, receipt_file: f })}
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={newPcOpen}
        onClose={() => setNewPcOpen(false)}
        title="New Petty Cash Entry"
        footer={
          <>
            <Button variant="outline" onClick={() => setNewPcOpen(false)}>Cancel</Button>
            <Button variant="primary" disabled={pcSave.saving} onClick={handleCreatePc}>Save Entry</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={LABEL_CLS}>Custodian</label>
              <input type="text" value={pcForm.custodian} onChange={(e) => setPcForm({ ...pcForm, custodian: e.target.value })} className={INPUT_CLS} />
            </div>
            <div>
              <label className={LABEL_CLS}>Entry Type</label>
              <select value={pcForm.entry_type} onChange={(e) => setPcForm({ ...pcForm, entry_type: e.target.value as typeof pcForm.entry_type })} className={SELECT_CLS}>
                <option value="Disbursement">Disbursement</option>
                <option value="Top-up">Top-up</option>
                <option value="Opening">Opening</option>
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Division</label>
              <select value={pcForm.division} onChange={(e) => setPcForm({ ...pcForm, division: e.target.value as DivisionName })} className={SELECT_CLS}>
                {DIVISION_NAMES.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Amount (QAR)</label>
              <input type="number" step="0.01" value={pcForm.amount} onChange={(e) => setPcForm({ ...pcForm, amount: e.target.value })} className={INPUT_CLS} />
            </div>
          </div>
          <div>
            <label className={LABEL_CLS}>Description *</label>
            <input type="text" value={pcForm.description} onChange={(e) => setPcForm({ ...pcForm, description: e.target.value })} className={INPUT_CLS} />
          </div>
          <div>
            <label className={LABEL_CLS}>Voucher Reference</label>
            <input type="text" value={pcForm.reference_no} onChange={(e) => setPcForm({ ...pcForm, reference_no: e.target.value })} className={INPUT_CLS} />
          </div>
        </div>
      </Modal>
    </div>
  );
}
