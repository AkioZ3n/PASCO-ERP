import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Printer,
  ArrowRight,
  History,
  Upload,
  Trash2,
  Search,
  ShieldAlert,
  Truck,
  Receipt,
  Wallet,
  RotateCcw,
  Download,
  Lock,
} from 'lucide-react';
import { useSession } from '../context/AppSessionContext';
import { dataService, useList, useSave } from '../services/dataService';
import {
  DIVISION_NAME_TO_CODE,
  DIVISION_NAMES,
  type CustomerDoc,
  type DeliveryNoteDoc,
  type DivisionName,
  type ModeOfPayment,
  type QuotationDoc,
  type QuotationItemRow,
  type SalesInvoiceDoc,
  type SalesOrderDoc,
  type UomCode,
} from '../types/erpnext';
import {
  UOM_LABELS,
  addDays,
  daysBetween,
  downloadCsv,
  evaluateCustomerCredit,
  formatDate,
  formatNum,
  formatQAR,
  getFloorPriceForUnit,
  getSellingPriceForUnit,
  parseBoqText,
  sumLineItems,
  type CreditEvaluation,
} from '../utils/erpHelpers';
import {
  Button,
  Card,
  DivisionText,
  Drawer,
  EmptyState,
  INPUT_CLS,
  KpiCard,
  LABEL_CLS,
  Modal,
  PageHeader,
  SELECT_CLS,
  StatusIndicator,
  type StatusTone,
} from '../components/ui/Primitives';

// ─── SHARED CREDIT BLOCK GUARDRAIL MODAL ─────────────────────────────────────

function CreditGuardrailModal({
  open,
  onClose,
  customer,
  evaluation,
  amount,
  canOverride,
  onConfirmOverride,
}: {
  open: boolean;
  onClose: () => void;
  customer: CustomerDoc | null;
  evaluation: CreditEvaluation | null;
  amount: number;
  canOverride: boolean;
  onConfirmOverride: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setReason('');
  }, [open]);

  if (!open || !customer || !evaluation) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Credit Control Block"
      subtitle={`Invoice for ${customer.customer_name} (${formatQAR(amount)})`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {canOverride && (
            <Button
              variant="primary"
              disabled={busy || reason.trim().length < 5}
              onClick={async () => {
                setBusy(true);
                try {
                  await onConfirmOverride(reason.trim());
                  onClose();
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? 'Overriding…' : 'Manager Override & Issue Invoice'}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-lg bg-red-50 border border-red-200 p-3.5 flex items-start gap-2.5 text-red-950">
          <ShieldAlert className="w-5 h-5 text-[#B3121F] shrink-0 mt-0.5" />
          <div className="text-[12.5px]">
            <div className="font-bold">Automatic credit sale block triggered</div>
            <ul className="list-disc pl-4 mt-1.5 space-y-1">
              {evaluation.reasons.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-[12px] bg-zinc-50 border border-[#E4E4E7] rounded-lg p-3">
          <div>
            <span className="text-zinc-500">Current Outstanding:</span>
            <div className="font-bold amount-num text-zinc-900">{formatQAR(evaluation.currentOutstanding)}</div>
          </div>
          <div>
            <span className="text-zinc-500">Approved Credit Limit:</span>
            <div className="font-bold amount-num text-zinc-900">{formatQAR(evaluation.creditLimit)}</div>
          </div>
          <div>
            <span className="text-zinc-500">Projected Balance:</span>
            <div className="font-bold amount-num text-[#B3121F]">{formatQAR(evaluation.projectedOutstanding)}</div>
          </div>
          <div>
            <span className="text-zinc-500">Oldest Unpaid Invoice:</span>
            <div className="font-bold amount-num text-zinc-900">
              {evaluation.oldestUnpaidDays}d (limit {customer.credit_days}d)
            </div>
          </div>
        </div>

        {canOverride ? (
          <div>
            <label className={LABEL_CLS}>Manager Override Reason (Recorded in Audit Log) *</label>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Verified cheque received today; awaiting bank clearance."
              className={INPUT_CLS}
            />
          </div>
        ) : (
          <div className="rounded-lg bg-zinc-100 border border-zinc-200 px-3 py-2 text-[12px] text-zinc-700 flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-zinc-500" />
            Only Managing Director or Accounts Manager can override a credit block.
          </div>
        )}
      </div>
    </Modal>
  );
}

// ─── 1. QUOTATIONS PAGE (SEPARATE PAGE) ──────────────────────────────────────

const QUOTE_TONE: Record<QuotationDoc['status'], StatusTone> = {
  Draft: 'neutral',
  Open: 'info',
  Replied: 'warning',
  Ordered: 'success',
  Lost: 'neutral',
  Cancelled: 'danger',
};

export function QuotationsPage({ triggerNewSignal = 0 }: { triggerNewSignal?: number }) {
  const {
    activeUser,
    company,
    referenceDate,
    matchesDivision,
    allowedDivisions,
    selectedDivisionName,
    can,
    openPrint,
    setActiveSection,
    notify,
  } = useSession();

  const { data: quotations } = useList('Quotation', { orderBy: 'transaction_date desc', limit: 300 });
  const { data: customers } = useList('Customer', { orderBy: 'customer_name asc', limit: 300 });
  const { data: items } = useList('Item', { orderBy: 'item_name asc', limit: 400 });
  const { data: categories } = useList('Work Category', { limit: 100 });
  const { insert, update, saving } = useSave('Quotation');

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | QuotationDoc['status']>('ALL');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<QuotationDoc | null>(null);
  const [revHistoryDoc, setRevHistoryDoc] = useState<QuotationDoc | null>(null);
  const [boqOpen, setBoqOpen] = useState(false);
  const [boqText, setBoqText] = useState('');
  const [revNote, setRevNote] = useState('');
  const [convertDoc, setConvertDoc] = useState<QuotationDoc | null>(null);
  const [convertPoNo, setConvertPoNo] = useState('');
  const [convertDelDate, setConvertDelDate] = useState(addDays(referenceDate, 14));
  const [busyConvert, setBusyConvert] = useState(false);

  const blankLine = (): QuotationItemRow => ({
    name: `qi-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    item_code: '',
    item_name: '',
    description: '',
    qty: 1,
    uom: 'ls',
    rate: 0,
    amount: 0,
  });

  const [form, setForm] = useState({
    party_name: '',
    division: (selectedDivisionName || allowedDivisions[0] || 'Construction & Renovations') as DivisionName,
    transaction_date: referenceDate,
    valid_till: addDays(referenceDate, 30),
    payment_terms: 'Net 30 Days',
    terms: '',
    discount_amount: 0,
    status: 'Draft' as QuotationDoc['status'],
    project_ref: '',
    attention_name: '',
    attention_position: '',
    attention_mobile: '',
    contact_mobile: '',
    contact_email: '',
    address_display: '',
    demand_number: '',
    equipment_name: '',
    engine_model: '',
    signatory_name: 'Hashir Cheriya',
    signatory_designation: 'Operation Manager',
    group_by_category: true,
    print_lang: 'en' as 'en' | 'bilingual',
    items: [blankLine()],
  });

  const openBlank = () => {
    const div = (selectedDivisionName || allowedDivisions[0] || 'Construction & Renovations') as DivisionName;
    const code = DIVISION_NAME_TO_CODE[div];
    const meta = company?.divisions[code];
    const cust = customers[0];
    setEditing(null);
    setRevNote('');
    setForm({
      party_name: cust?.name || '',
      division: div,
      transaction_date: referenceDate,
      valid_till: addDays(referenceDate, meta?.default_validity_days || 30),
      payment_terms: meta?.default_payment_terms || 'Net 30 Days',
      terms: meta?.default_terms || '',
      discount_amount: 0,
      status: 'Open',
      project_ref: '',
      attention_name: cust?.contact_person || '',
      attention_position: 'Procurement',
      attention_mobile: cust?.mobile_no || '',
      contact_mobile: cust?.mobile_no || '',
      contact_email: cust?.email_id || '',
      address_display: cust?.address_display || '',
      demand_number: '',
      equipment_name: '',
      engine_model: '',
      signatory_name: 'Hashir Cheriya',
      signatory_designation: 'Operation Manager',
      group_by_category: code === 'CON' || code === 'FM',
      print_lang: cust?.default_print_lang || 'en',
      items: [blankLine()],
    });
    setDrawerOpen(true);
  };

  useEffect(() => {
    if (triggerNewSignal > 0) openBlank();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [triggerNewSignal]);

  const openEdit = (q: QuotationDoc) => {
    setEditing(q);
    setRevNote('');
    setForm({
      party_name: q.party_name,
      division: q.division,
      transaction_date: q.transaction_date,
      valid_till: q.valid_till,
      payment_terms: q.payment_terms,
      terms: q.terms,
      discount_amount: q.discount_amount || 0,
      status: q.status,
      project_ref: q.project_ref || '',
      attention_name: q.attention_name || '',
      attention_position: q.attention_position || '',
      attention_mobile: q.attention_mobile || '',
      contact_mobile: q.contact_mobile || '',
      contact_email: q.contact_email || '',
      address_display: q.address_display || '',
      demand_number: q.demand_number || '',
      equipment_name: q.equipment_name || '',
      engine_model: q.engine_model || '',
      signatory_name: q.signatory_name || 'Hashir Cheriya',
      signatory_designation: q.signatory_designation || 'Operation Manager',
      group_by_category: q.group_by_category,
      print_lang: q.print_lang,
      items: q.items.map((l) => ({ ...l })),
    });
    setDrawerOpen(true);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return quotations.filter((doc) => {
      if (!matchesDivision(doc.division)) return false;
      if (statusFilter !== 'ALL' && doc.status !== statusFilter) return false;
      if (!q) return true;
      return (
        doc.name.toLowerCase().includes(q) ||
        doc.customer_name.toLowerCase().includes(q) ||
        (doc.project_ref || '').toLowerCase().includes(q) ||
        (doc.demand_number || '').toLowerCase().includes(q)
      );
    });
  }, [quotations, matchesDivision, statusFilter, query]);

  const divisionCategories = useMemo(
    () => categories.filter((c) => c.enabled && c.division === form.division),
    [categories, form.division]
  );

  const previewSubtotal = sumLineItems(form.items);
  const previewGrand = Math.max(0, previewSubtotal - (Number(form.discount_amount) || 0));

  const floorViolation = useMemo(() => {
    if (form.division !== 'Trading' || can('override_floor_price')) return null;
    for (const l of form.items) {
      const catItem = items.find((i) => i.item_code === l.item_code);
      if (catItem && catItem.min_selling_rate > 0) {
        const floor = getFloorPriceForUnit(catItem, l.uom);
        if (l.rate < floor) {
          return `${l.item_name} rate (${formatQAR(l.rate)}) is below minimum floor price ${formatQAR(floor)} per ${UOM_LABELS[l.uom]?.label}.`;
        }
      }
    }
    return null;
  }, [form.division, form.items, items, can]);

  const handleSave = async (createRevision = false) => {
    const cust = customers.find((c) => c.name === form.party_name);
    if (!cust) {
      notify('Select a customer.', 'error');
      return;
    }
    if (form.items.length === 0 || form.items.every((l) => !l.item_name.trim())) {
      notify('Add at least one quotation line item.', 'error');
      return;
    }
    if (floorViolation) {
      notify(floorViolation, 'error');
      return;
    }

    const cleanItems = form.items
      .filter((l) => l.item_name.trim())
      .map((l) => ({
        ...l,
        qty: Number(l.qty) || 0,
        rate: Number(l.rate) || 0,
        amount: Math.round((Number(l.qty) || 0) * (Number(l.rate) || 0) * 100) / 100,
      }));

    if (editing) {
      const nextRevs = [...(editing.revisions || [])];
      let nextRevNo = editing.revision_no;
      if (createRevision) {
        nextRevs.push({
          revision_no: editing.revision_no,
          revised_on: referenceDate,
          revised_by: activeUser?.full_name || 'Staff',
          note: revNote.trim() || 'Updated scope / commercial pricing',
          grand_total: editing.grand_total,
          items: editing.items,
        });
        nextRevNo = editing.revision_no + 1;
      }
      await update(editing.name, {
        quotation_to: 'Customer',
        party_name: cust.name,
        customer_name: cust.customer_name,
        division: form.division,
        transaction_date: form.transaction_date,
        valid_till: form.valid_till,
        payment_terms: form.payment_terms,
        terms: form.terms,
        discount_amount: Number(form.discount_amount) || 0,
        status: form.status,
        project_ref: form.project_ref || undefined,
        attention_name: form.attention_name,
        attention_position: form.attention_position,
        attention_mobile: form.attention_mobile,
        contact_mobile: form.contact_mobile,
        contact_email: form.contact_email,
        address_display: form.address_display,
        demand_number: form.demand_number || undefined,
        equipment_name: form.equipment_name || undefined,
        engine_model: form.engine_model || undefined,
        signatory_name: form.signatory_name,
        signatory_designation: form.signatory_designation,
        group_by_category: form.group_by_category,
        print_lang: form.print_lang,
        items: cleanItems,
        revision_no: nextRevNo,
        revisions: nextRevs,
      });
      notify(
        createRevision ? `Saved ${editing.name} as Rev ${nextRevNo}.` : `Updated ${editing.name}.`,
        'success'
      );
    } else {
      const created = await insert({
        docstatus: form.status === 'Draft' ? 0 : 1,
        quotation_to: 'Customer',
        party_name: cust.name,
        customer_name: cust.customer_name,
        division: form.division,
        transaction_date: form.transaction_date,
        valid_till: form.valid_till,
        payment_terms: form.payment_terms,
        terms: form.terms,
        discount_amount: Number(form.discount_amount) || 0,
        status: form.status,
        project_ref: form.project_ref || undefined,
        attention_name: form.attention_name,
        attention_position: form.attention_position,
        attention_mobile: form.attention_mobile,
        contact_mobile: form.contact_mobile,
        contact_email: form.contact_email,
        address_display: form.address_display,
        demand_number: form.demand_number || undefined,
        equipment_name: form.equipment_name || undefined,
        engine_model: form.engine_model || undefined,
        signatory_name: form.signatory_name,
        signatory_designation: form.signatory_designation,
        group_by_category: form.group_by_category,
        print_lang: form.print_lang,
        sales_person: activeUser?.name || 'aman@pascoholding.com',
        revision_no: 0,
        revisions: [],
        items: cleanItems,
      });
      notify(`Created Quotation ${created.name}.`, 'success');
    }
    setDrawerOpen(false);
  };

  const handleConvertToSo = async () => {
    if (!convertDoc) return;
    setBusyConvert(true);
    try {
      const so = await dataService.callMethod<SalesOrderDoc>(
        'erpnext.selling.doctype.quotation.quotation.make_sales_order',
        {
          source_name: convertDoc.name,
          po_no: convertPoNo.trim() || undefined,
          delivery_date: convertDelDate,
        }
      );
      notify(`Created Sales Order ${so.name} from ${convertDoc.name}.`, 'success');
      setConvertDoc(null);
      setActiveSection('sales_orders');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Conversion failed', 'error');
    } finally {
      setBusyConvert(false);
    }
  };

  const exportCsv = () => {
    downloadCsv(
      ['Quotation No', 'Rev', 'Date', 'Valid Till', 'Customer', 'Division', 'Subject', 'Grand Total QAR', 'Status'],
      filtered.map((q) => [
        q.name,
        `Rev ${q.revision_no}`,
        q.transaction_date,
        q.valid_till,
        q.customer_name,
        q.division,
        q.project_ref || '',
        q.grand_total,
        q.status,
      ]),
      `PASCO_Quotations_${referenceDate}.csv`
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Quotations"
        subtitle="Division-numbered commercial proposals & BOQs with revision history and 1-click conversion to Sales Order."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={exportCsv}>
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </Button>
            <Button variant="primary" size="sm" onClick={openBlank}>
              <Plus className="w-3.5 h-3.5" />
              New Quotation
            </Button>
          </>
        }
      />

      <Card
        title="Quotation List"
        action={
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search number, client, demand…"
                className="pl-8 pr-3 py-1.5 text-[12px] rounded-lg border border-[#E4E4E7] bg-white w-56 focus:border-[#B3121F] outline-none"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="text-[12px] rounded-lg border border-[#E4E4E7] bg-white px-2.5 py-1.5 focus:border-[#B3121F] outline-none"
            >
              <option value="ALL">All statuses</option>
              <option value="Draft">Draft</option>
              <option value="Open">Open</option>
              <option value="Replied">Replied</option>
              <option value="Ordered">Ordered</option>
              <option value="Lost">Lost</option>
            </select>
          </div>
        }
        noPad
      >
        {filtered.length === 0 ? (
          <EmptyState
            title="No quotations found"
            description="Create a new quotation or adjust the top division switcher."
            action={
              <Button variant="primary" size="sm" onClick={openBlank}>
                <Plus className="w-3.5 h-3.5" />
                New Quotation
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  <th className="py-2.5 px-4">Quotation No.</th>
                  <th className="py-2.5 px-3">Customer / Subject</th>
                  <th className="py-2.5 px-3">Division</th>
                  <th className="py-2.5 px-3">Date / Valid Till</th>
                  <th className="py-2.5 px-3 text-right">Grand Total</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {filtered.map((q) => (
                  <tr key={q.name} className="hover:bg-zinc-50/70">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-semibold text-zinc-900 amount-num">{q.name}</div>
                      <div className="text-[11px] text-zinc-500">
                        Rev {q.revision_no} · {q.items.length} line{q.items.length === 1 ? '' : 's'}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-zinc-900">{q.customer_name}</div>
                      <div className="text-[11.5px] text-zinc-500 truncate max-w-xs">
                        {q.project_ref || q.demand_number || q.attention_name}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <DivisionText code={q.division} />
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-[12px]">
                      <div className="text-zinc-800 amount-num">{formatDate(q.transaction_date)}</div>
                      <div className="text-zinc-500 amount-num">Until {formatDate(q.valid_till)}</div>
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-zinc-900 amount-num whitespace-nowrap">
                      {formatQAR(q.grand_total)}
                    </td>
                    <td className="py-3 px-3">
                      <StatusIndicator label={q.status} tone={QUOTE_TONE[q.status]} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                      {q.revisions.length > 0 && (
                        <Button variant="ghost" size="xs" onClick={() => setRevHistoryDoc(q)} title="Revision History">
                          <History className="w-3.5 h-3.5" />
                        </Button>
                      )}
                      <Button variant="outline" size="xs" onClick={() => openPrint({ type: 'quotation', name: q.name })}>
                        <Printer className="w-3 h-3" />
                        Print
                      </Button>
                      <Button variant="outline" size="xs" onClick={() => openEdit(q)}>
                        Edit
                      </Button>
                      {q.status !== 'Ordered' && q.status !== 'Cancelled' && (
                        <Button
                          variant="primary"
                          size="xs"
                          onClick={() => {
                            setConvertDoc(q);
                            setConvertPoNo('');
                            setConvertDelDate(addDays(referenceDate, 14));
                          }}
                        >
                          Make SO
                          <ArrowRight className="w-3 h-3" />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Quotation Builder Drawer */}
      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        width="max-w-4xl"
        title={editing ? `Edit Quotation · ${editing.name} (Rev ${editing.revision_no})` : 'New Quotation'}
        subtitle="Totals, number series, and amount in words are finalized automatically."
        footer={
          <>
            <Button variant="outline" onClick={() => setDrawerOpen(false)}>Cancel</Button>
            {editing && (
              <Button variant="secondary" disabled={saving} onClick={() => handleSave(true)}>
                Save as Rev {editing.revision_no + 1}
              </Button>
            )}
            <Button variant="primary" disabled={saving} onClick={() => handleSave(false)}>
              {saving ? 'Saving…' : editing ? 'Save Changes' : 'Create Quotation'}
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          {floorViolation && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-[12px] text-[#B3121F] font-medium">
              {floorViolation}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={LABEL_CLS}>Customer *</label>
              <select
                value={form.party_name}
                onChange={(e) => {
                  const c = customers.find((x) => x.name === e.target.value);
                  setForm({
                    ...form,
                    party_name: e.target.value,
                    attention_name: c?.contact_person || form.attention_name,
                    attention_mobile: c?.mobile_no || form.attention_mobile,
                    contact_mobile: c?.mobile_no || form.contact_mobile,
                    contact_email: c?.email_id || form.contact_email,
                    address_display: c?.address_display || form.address_display,
                    print_lang: c?.default_print_lang || form.print_lang,
                  });
                }}
                className={SELECT_CLS}
              >
                {customers.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.customer_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Division *</label>
              <select
                value={form.division}
                onChange={(e) => {
                  const div = e.target.value as DivisionName;
                  const code = DIVISION_NAME_TO_CODE[div];
                  const meta = company?.divisions[code];
                  setForm({
                    ...form,
                    division: div,
                    payment_terms: meta?.default_payment_terms || form.payment_terms,
                    terms: meta?.default_terms || form.terms,
                    group_by_category: code === 'CON' || code === 'FM',
                  });
                }}
                className={SELECT_CLS}
              >
                {DIVISION_NAMES.filter((d) => allowedDivisions.includes(d)).map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as QuotationDoc['status'] })}
                className={SELECT_CLS}
              >
                <option value="Draft">Draft</option>
                <option value="Open">Open</option>
                <option value="Replied">Replied</option>
                <option value="Lost">Lost</option>
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Quotation Date</label>
              <input type="date" value={form.transaction_date} onChange={(e) => setForm({ ...form, transaction_date: e.target.value })} className={INPUT_CLS} />
            </div>
            <div>
              <label className={LABEL_CLS}>Valid Till</label>
              <input type="date" value={form.valid_till} onChange={(e) => setForm({ ...form, valid_till: e.target.value })} className={INPUT_CLS} />
            </div>
            <div>
              <label className={LABEL_CLS}>Payment Terms</label>
              <input type="text" value={form.payment_terms} onChange={(e) => setForm({ ...form, payment_terms: e.target.value })} className={INPUT_CLS} />
            </div>
          </div>

          {/* Custom Letterhead Attention & Equipment Fields */}
          <div className="border border-[#E4E4E7] rounded-xl p-3.5 bg-zinc-50/60 space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-600">
              Customer Attention &amp; Reference Details (Printed on Letterhead)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={LABEL_CLS}>Project / Subject Ref</label>
                <input type="text" value={form.project_ref} onChange={(e) => setForm({ ...form, project_ref: e.target.value })} placeholder="Scope heading" className={INPUT_CLS} />
              </div>
              <div>
                <label className={LABEL_CLS}>Attention Name</label>
                <input type="text" value={form.attention_name} onChange={(e) => setForm({ ...form, attention_name: e.target.value })} className={INPUT_CLS} />
              </div>
              <div>
                <label className={LABEL_CLS}>Position</label>
                <input type="text" value={form.attention_position} onChange={(e) => setForm({ ...form, attention_position: e.target.value })} className={INPUT_CLS} />
              </div>
              <div>
                <label className={LABEL_CLS}>Attention Mobile</label>
                <input type="text" value={form.attention_mobile} onChange={(e) => setForm({ ...form, attention_mobile: e.target.value })} className={INPUT_CLS} />
              </div>
              <div>
                <label className={LABEL_CLS}>Demand Number</label>
                <input type="text" value={form.demand_number} onChange={(e) => setForm({ ...form, demand_number: e.target.value })} placeholder="e.g. DM-2026-412" className={INPUT_CLS} />
              </div>
              <div>
                <label className={LABEL_CLS}>Equipment / Engine Model</label>
                <div className="flex gap-1.5">
                  <input type="text" value={form.equipment_name} onChange={(e) => setForm({ ...form, equipment_name: e.target.value })} placeholder="Equipment" className={INPUT_CLS} />
                  <input type="text" value={form.engine_model} onChange={(e) => setForm({ ...form, engine_model: e.target.value })} placeholder="Model" className={INPUT_CLS} />
                </div>
              </div>
            </div>
          </div>

          {/* Line Items */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h4 className="text-[12px] font-bold uppercase tracking-wider text-zinc-700">
                Line Items / BOQ
              </h4>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="xs" onClick={() => setBoqOpen(true)}>
                  <Upload className="w-3 h-3" />
                  Import Excel / CSV Paste
                </Button>
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => setForm({ ...form, items: [...form.items, blankLine()] })}
                >
                  <Plus className="w-3 h-3" />
                  Add Line
                </Button>
              </div>
            </div>

            <div className="space-y-2.5">
              {form.items.map((line, idx) => (
                <div key={line.name} className="border border-[#E4E4E7] rounded-xl p-3 bg-white space-y-2">
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <div className="col-span-12 sm:col-span-4">
                      <select
                        value={line.item_code}
                        onChange={(e) => {
                          const picked = items.find((i) => i.item_code === e.target.value);
                          const next = [...form.items];
                          if (picked) {
                            const rate = getSellingPriceForUnit(picked, picked.stock_uom);
                            next[idx] = {
                              ...next[idx],
                              item_code: picked.item_code,
                              item_name: picked.item_name,
                              description: picked.description,
                              uom: picked.stock_uom,
                              rate,
                              amount: Math.round(next[idx].qty * rate * 100) / 100,
                            };
                          } else {
                            next[idx] = { ...next[idx], item_code: '' };
                          }
                          setForm({ ...form, items: next });
                        }}
                        className="w-full text-[12px] border border-[#E4E4E7] rounded-md px-2 py-1.5 bg-zinc-50"
                      >
                        <option value="">Custom free-text line…</option>
                        {items.map((i) => (
                          <option key={i.item_code} value={i.item_code}>
                            {i.item_code} — {i.item_name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-12 sm:col-span-4">
                      <input
                        type="text"
                        value={line.item_name}
                        onChange={(e) => {
                          const next = [...form.items];
                          next[idx] = { ...next[idx], item_name: e.target.value };
                          setForm({ ...form, items: next });
                        }}
                        placeholder="Item / Scope title *"
                        className="w-full text-[12.5px] font-medium border border-[#E4E4E7] rounded-md px-2.5 py-1.5"
                      />
                    </div>
                    <div className="col-span-10 sm:col-span-3">
                      {divisionCategories.length > 0 ? (
                        <select
                          value={line.work_category || ''}
                          onChange={(e) => {
                            const next = [...form.items];
                            next[idx] = { ...next[idx], work_category: e.target.value || undefined };
                            setForm({ ...form, items: next });
                          }}
                          className="w-full text-[12px] border border-[#E4E4E7] rounded-md px-2 py-1.5"
                        >
                          <option value="">Work category…</option>
                          {divisionCategories.map((c) => (
                            <option key={c.name} value={c.category_name}>{c.category_name}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={line.part_number || ''}
                          onChange={(e) => {
                            const next = [...form.items];
                            next[idx] = { ...next[idx], part_number: e.target.value || undefined };
                            setForm({ ...form, items: next });
                          }}
                          placeholder="Part number (optional)"
                          className="w-full text-[12px] border border-[#E4E4E7] rounded-md px-2 py-1.5"
                        />
                      )}
                    </div>
                    <div className="col-span-2 sm:col-span-1 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setForm({ ...form, items: form.items.filter((_, i) => i !== idx) })
                        }
                        className="p-1.5 text-zinc-400 hover:text-[#B3121F] cursor-pointer"
                        aria-label="Remove line"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-12 gap-2 items-start">
                    <div className="col-span-12 sm:col-span-6">
                      <textarea
                        rows={2}
                        value={line.description}
                        onChange={(e) => {
                          const next = [...form.items];
                          next[idx] = { ...next[idx], description: e.target.value };
                          setForm({ ...form, items: next });
                        }}
                        placeholder="Detailed multi-line description…"
                        className="w-full text-[12px] border border-[#E4E4E7] rounded-md px-2.5 py-1.5"
                      />
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <label className="text-[10px] text-zinc-500">Qty</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={line.qty}
                        onChange={(e) => {
                          const qty = Number(e.target.value) || 0;
                          const next = [...form.items];
                          next[idx] = { ...next[idx], qty, amount: Math.round(qty * next[idx].rate * 100) / 100 };
                          setForm({ ...form, items: next });
                        }}
                        className="w-full text-[12px] border border-[#E4E4E7] rounded-md px-2 py-1.5 amount-num"
                      />
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <label className="text-[10px] text-zinc-500">UOM</label>
                      <select
                        value={line.uom}
                        onChange={(e) => {
                          const uom = e.target.value as UomCode;
                          const picked = items.find((i) => i.item_code === line.item_code);
                          const next = [...form.items];
                          const rate = picked ? getSellingPriceForUnit(picked, uom) : next[idx].rate;
                          next[idx] = { ...next[idx], uom, rate, amount: Math.round(next[idx].qty * rate * 100) / 100 };
                          setForm({ ...form, items: next });
                        }}
                        className="w-full text-[12px] border border-[#E4E4E7] rounded-md px-2 py-1.5"
                      >
                        {(Object.keys(UOM_LABELS) as UomCode[]).map((u) => (
                          <option key={u} value={u}>{UOM_LABELS[u].label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <label className="text-[10px] text-zinc-500">Rate (QAR)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={line.rate}
                        onChange={(e) => {
                          const rate = Number(e.target.value) || 0;
                          const next = [...form.items];
                          next[idx] = { ...next[idx], rate, amount: Math.round(next[idx].qty * rate * 100) / 100 };
                          setForm({ ...form, items: next });
                        }}
                        className="w-full text-[12px] border border-[#E4E4E7] rounded-md px-2 py-1.5 amount-num text-right"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
            <div className="space-y-3">
              <div>
                <label className={LABEL_CLS}>Terms &amp; Conditions</label>
                <textarea
                  rows={3}
                  value={form.terms}
                  onChange={(e) => setForm({ ...form, terms: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={LABEL_CLS}>Signatory Name</label>
                  <input type="text" value={form.signatory_name} onChange={(e) => setForm({ ...form, signatory_name: e.target.value })} className={INPUT_CLS} />
                </div>
                <div>
                  <label className={LABEL_CLS}>Designation</label>
                  <input type="text" value={form.signatory_designation} onChange={(e) => setForm({ ...form, signatory_designation: e.target.value })} className={INPUT_CLS} />
                </div>
              </div>
              <div className="flex items-center gap-4 text-[12px]">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={form.group_by_category} onChange={(e) => setForm({ ...form, group_by_category: e.target.checked })} className="accent-[#B3121F]" />
                  Group by work category on print
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={form.print_lang === 'bilingual'} onChange={(e) => setForm({ ...form, print_lang: e.target.checked ? 'bilingual' : 'en' })} className="accent-[#B3121F]" />
                  Bilingual EN/AR
                </label>
              </div>
              {editing && (
                <div>
                  <label className={LABEL_CLS}>Revision Note (if saving new revision)</label>
                  <input type="text" value={revNote} onChange={(e) => setRevNote(e.target.value)} placeholder="e.g. Revised AC tonnage per consultant comment" className={INPUT_CLS} />
                </div>
              )}
            </div>

            <div className="border border-[#E4E4E7] rounded-xl p-4 bg-zinc-50 space-y-2 text-[13px]">
              <div className="flex justify-between">
                <span className="text-zinc-600">Estimated Subtotal</span>
                <span className="font-semibold amount-num">{formatQAR(previewSubtotal)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-600">Discount (QAR)</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.discount_amount}
                  onChange={(e) => setForm({ ...form, discount_amount: Number(e.target.value) || 0 })}
                  className="w-32 text-right border border-[#E4E4E7] rounded-md px-2 py-1 bg-white amount-num"
                />
              </div>
              <div className="border-t border-zinc-300 pt-2 flex justify-between text-[15px] font-bold text-[#B3121F]">
                <span>Estimated Grand Total</span>
                <span className="amount-num">{formatQAR(previewGrand)}</span>
              </div>
            </div>
          </div>
        </div>
      </Drawer>

      {/* BOQ Paste Modal */}
      <Modal
        open={boqOpen}
        onClose={() => setBoqOpen(false)}
        title="Import BOQ Lines from Excel / CSV"
        subtitle="Columns: Section, Category, Title, Description, Qty, UOM, Rate, PartNo (tab or comma separated)"
        footer={
          <>
            <Button variant="outline" onClick={() => setBoqOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                const parsed = parseBoqText(boqText, categories);
                if (parsed.length === 0) {
                  notify('No valid rows detected. Include at least 4 comma/tab columns.', 'error');
                  return;
                }
                setForm({ ...form, items: [...form.items.filter((x) => x.item_name.trim()), ...parsed] });
                setBoqText('');
                setBoqOpen(false);
                notify(`Imported ${parsed.length} BOQ line(s).`, 'success');
              }}
            >
              Append Lines
            </Button>
          </>
        }
      >
        <textarea
          rows={7}
          value={boqText}
          onChange={(e) => setBoqText(e.target.value)}
          placeholder={`A, Civil, Gypsum Partition Wall, 12.5mm double board insulated, 85, m2, 165\nB, Electrical, LED Panel Light 60x60, Supply & install Philips 40W, 32, pcs, 210`}
          className={INPUT_CLS}
        />
      </Modal>

      {/* Convert to Sales Order Modal */}
      <Modal
        open={Boolean(convertDoc)}
        onClose={() => setConvertDoc(null)}
        title={`Convert ${convertDoc?.name || ''} → Sales Order`}
        subtitle="Calls erpnext.selling.doctype.quotation.quotation.make_sales_order"
        footer={
          <>
            <Button variant="outline" onClick={() => setConvertDoc(null)}>Cancel</Button>
            <Button variant="primary" disabled={busyConvert} onClick={handleConvertToSo}>
              {busyConvert ? 'Creating…' : 'Create Sales Order'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className={LABEL_CLS}>Customer PO Number (optional)</label>
            <input type="text" value={convertPoNo} onChange={(e) => setConvertPoNo(e.target.value)} placeholder="e.g. PO-2026-9941" className={INPUT_CLS} />
          </div>
          <div>
            <label className={LABEL_CLS}>Expected Delivery / Completion Date</label>
            <input type="date" value={convertDelDate} onChange={(e) => setConvertDelDate(e.target.value)} className={INPUT_CLS} />
          </div>
        </div>
      </Modal>

      {/* Revision History Modal */}
      <Modal
        open={Boolean(revHistoryDoc)}
        onClose={() => setRevHistoryDoc(null)}
        title={`Revision History · ${revHistoryDoc?.name || ''}`}
      >
        {revHistoryDoc && (
          <div className="space-y-2.5 text-[12.5px]">
            <div className="border border-red-200 bg-red-50 rounded-lg p-3 flex justify-between">
              <div>
                <div className="font-bold text-[#B3121F]">Current — Rev {revHistoryDoc.revision_no}</div>
                <div className="text-zinc-600">{revHistoryDoc.items.length} line items</div>
              </div>
              <div className="font-bold amount-num">{formatQAR(revHistoryDoc.grand_total)}</div>
            </div>
            {[...revHistoryDoc.revisions].reverse().map((r) => (
              <div key={r.revision_no} className="border border-[#E4E4E7] rounded-lg p-3 flex justify-between">
                <div>
                  <div className="font-semibold text-zinc-900">Rev {r.revision_no} · {formatDate(r.revised_on)}</div>
                  <div className="text-zinc-600 text-[12px]">{r.note}</div>
                  <div className="text-zinc-400 text-[11px]">By {r.revised_by}</div>
                </div>
                <div className="font-semibold amount-num text-zinc-700">{formatQAR(r.grand_total)}</div>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}

// ─── 2. SALES ORDERS PAGE (SEPARATE PAGE) ────────────────────────────────────

const SO_TONE: Record<SalesOrderDoc['status'], StatusTone> = {
  Draft: 'neutral',
  'To Deliver and Bill': 'info',
  'To Bill': 'warning',
  'To Deliver': 'info',
  Completed: 'success',
  Cancelled: 'danger',
};

export function SalesOrdersPage() {
  const { referenceDate, matchesDivision, can, openPrint, setActiveSection, notify } = useSession();
  const { data: salesOrders } = useList('Sales Order', { orderBy: 'transaction_date desc', limit: 300 });
  const { data: warehouses } = useList('Warehouse', { limit: 50 });
  const { data: customers } = useList('Customer', { limit: 300 });
  const { data: allInvoices } = useList('Sales Invoice', { limit: 400 });

  const [query, setQuery] = useState('');
  const [dnModalSo, setDnModalSo] = useState<SalesOrderDoc | null>(null);
  const [dnWarehouse, setDnWarehouse] = useState('Main Store - Umm Salal');
  const [dnReceiver, setDnReceiver] = useState('');
  const [dnQtys, setDnQtys] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);

  const [guardState, setGuardState] = useState<{
    so: SalesOrderDoc;
    customer: CustomerDoc;
    evaluation: CreditEvaluation;
  } | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return salesOrders.filter((s) => {
      if (!matchesDivision(s.division)) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.customer_name.toLowerCase().includes(q) ||
        (s.po_no || '').toLowerCase().includes(q)
      );
    });
  }, [salesOrders, matchesDivision, query]);

  const openDnModal = (so: SalesOrderDoc) => {
    const initial: Record<string, number> = {};
    so.items.forEach((l) => {
      initial[l.name] = Math.max(0, l.qty - (l.delivered_qty || 0));
    });
    setDnQtys(initial);
    setDnWarehouse(warehouses[0]?.name || 'Main Store - Umm Salal');
    setDnReceiver('');
    setDnModalSo(so);
  };

  const handleCreateDn = async () => {
    if (!dnModalSo) return;
    setBusy(true);
    try {
      const dn = await dataService.callMethod<DeliveryNoteDoc>(
        'erpnext.selling.doctype.sales_order.sales_order.make_delivery_note',
        {
          source_name: dnModalSo.name,
          set_warehouse: dnWarehouse,
          receiver_name: dnReceiver.trim(),
          qtys: dnQtys,
        }
      );
      notify(`Created Delivery Note ${dn.name} and deducted stock.`, 'success');
      setDnModalSo(null);
      setActiveSection('delivery_notes');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create Delivery Note', 'error');
    } finally {
      setBusy(false);
    }
  };

  const tryCreateInvoice = async (so: SalesOrderDoc) => {
    const cust = customers.find((c) => c.name === so.customer);
    if (cust && cust.customer_group === 'Credit Customers') {
      const ev = evaluateCustomerCredit(cust, allInvoices, so.grand_total, referenceDate);
      if (ev.blocked) {
        setGuardState({ so, customer: cust, evaluation: ev });
        return;
      }
    }
    const inv = await dataService.callMethod<SalesInvoiceDoc>(
      'erpnext.selling.doctype.sales_order.sales_order.make_sales_invoice',
      { source_name: so.name }
    );
    notify(`Issued Sales Invoice ${inv.name}.`, 'success');
    setActiveSection('invoices');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Sales Orders"
        subtitle="Confirmed customer orders with live delivery & billing progress percentages."
        actions={
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search SO, PO, customer…"
              className="pl-8 pr-3 py-1.5 text-[12.5px] rounded-lg border border-[#E4E4E7] bg-white w-56 focus:border-[#B3121F] outline-none"
            />
          </div>
        }
      />

      <Card title="Sales Orders Register" noPad>
        {filtered.length === 0 ? (
          <EmptyState
            title="No sales orders found"
            description="Convert an open quotation to create a Sales Order without retyping."
            action={
              <Button variant="primary" size="sm" onClick={() => setActiveSection('quotations')}>
                Go to Quotations
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  <th className="py-2.5 px-4">Order No.</th>
                  <th className="py-2.5 px-3">Customer / PO</th>
                  <th className="py-2.5 px-3">Division</th>
                  <th className="py-2.5 px-3">Delivery Progress</th>
                  <th className="py-2.5 px-3">Billed</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {filtered.map((so) => (
                  <tr key={so.name} className="hover:bg-zinc-50/70">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-semibold text-zinc-900 amount-num">{so.name}</div>
                      <div className="text-[11px] text-zinc-500 amount-num">{formatDate(so.transaction_date)}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-zinc-900">{so.customer_name}</div>
                      <div className="text-[11px] text-zinc-500 amount-num">
                        {so.po_no ? `PO: ${so.po_no}` : so.quotation_ref || '—'}
                      </div>
                    </td>
                    <td className="py-3 px-3"><DivisionText code={so.division} /></td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2">
                        <div className="w-16 h-1.5 bg-zinc-200 rounded-full overflow-hidden">
                          <div className="h-full bg-[#B3121F]" style={{ width: `${so.per_delivered}%` }} />
                        </div>
                        <span className="text-[11px] text-zinc-600 amount-num">{so.per_delivered}%</span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-[12px] text-zinc-700 amount-num">{so.per_billed}%</td>
                    <td className="py-3 px-3 text-right font-bold amount-num whitespace-nowrap">
                      {formatQAR(so.grand_total)}
                    </td>
                    <td className="py-3 px-3">
                      <StatusIndicator label={so.status} tone={SO_TONE[so.status]} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                      <Button variant="outline" size="xs" onClick={() => openPrint({ type: 'sales_order', name: so.name })}>
                        <Printer className="w-3 h-3" />
                      </Button>
                      {so.per_delivered < 100 && so.status !== 'Cancelled' && (
                        <Button variant="secondary" size="xs" onClick={() => openDnModal(so)}>
                          <Truck className="w-3 h-3" />
                          Deliver
                        </Button>
                      )}
                      {so.per_billed < 100 && so.status !== 'Cancelled' && (
                        <Button variant="primary" size="xs" onClick={() => tryCreateInvoice(so)}>
                          <Receipt className="w-3 h-3" />
                          Invoice
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Partial Delivery Note Modal */}
      <Modal
        open={Boolean(dnModalSo)}
        onClose={() => setDnModalSo(null)}
        title={`Create Delivery Note · ${dnModalSo?.name || ''}`}
        subtitle="Supports partial deliveries. Calls make_delivery_note."
        maxWidth="max-w-xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setDnModalSo(null)}>Cancel</Button>
            <Button variant="primary" disabled={busy} onClick={handleCreateDn}>
              {busy ? 'Issuing…' : 'Issue Delivery Note'}
            </Button>
          </>
        }
      >
        {dnModalSo && (
          <div className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Dispatch Warehouse</label>
                <select value={dnWarehouse} onChange={(e) => setDnWarehouse(e.target.value)} className={SELECT_CLS}>
                  {warehouses.map((w) => (
                    <option key={w.name} value={w.name}>{w.warehouse_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Receiver Name</label>
                <input type="text" value={dnReceiver} onChange={(e) => setDnReceiver(e.target.value)} placeholder="Site engineer / storekeeper" className={INPUT_CLS} />
              </div>
            </div>
            <div className="border border-[#E4E4E7] rounded-lg divide-y divide-[#E4E4E7]">
              {dnModalSo.items.map((l) => {
                const rem = Math.max(0, l.qty - (l.delivered_qty || 0));
                return (
                  <div key={l.name} className="p-2.5 flex items-center justify-between gap-3 text-[12.5px]">
                    <div className="min-w-0">
                      <div className="font-semibold text-zinc-900 truncate">{l.item_name}</div>
                      <div className="text-[11px] text-zinc-500 amount-num">
                        Ordered: {l.qty} · Delivered: {l.delivered_qty || 0} · Remaining: {rem} {UOM_LABELS[l.uom]?.label}
                      </div>
                    </div>
                    <input
                      type="number"
                      min="0"
                      max={rem}
                      step="0.01"
                      value={dnQtys[l.name] ?? 0}
                      onChange={(e) => setDnQtys({ ...dnQtys, [l.name]: Number(e.target.value) || 0 })}
                      className="w-24 text-right border border-[#E4E4E7] rounded-md px-2 py-1 amount-num"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Modal>

      <CreditGuardrailModal
        open={Boolean(guardState)}
        onClose={() => setGuardState(null)}
        customer={guardState?.customer || null}
        evaluation={guardState?.evaluation || null}
        amount={guardState?.so.grand_total || 0}
        canOverride={can('override_credit')}
        onConfirmOverride={async (reason) => {
          if (!guardState) return;
          const inv = await dataService.callMethod<SalesInvoiceDoc>(
            'erpnext.selling.doctype.sales_order.sales_order.make_sales_invoice',
            { source_name: guardState.so.name, credit_override_reason: reason }
          );
          notify(`Invoice ${inv.name} issued with recorded manager override.`, 'warning');
          setActiveSection('invoices');
        }}
      />
    </div>
  );
}

// ─── 3. DELIVERY NOTES PAGE (SEPARATE PAGE) ──────────────────────────────────

export function DeliveryNotesPage() {
  const { referenceDate, matchesDivision, can, openPrint, setActiveSection, notify } = useSession();
  const { data: deliveryNotes } = useList('Delivery Note', { orderBy: 'posting_date desc', limit: 300 });
  const { data: customers } = useList('Customer', { limit: 300 });
  const { data: allInvoices } = useList('Sales Invoice', { limit: 400 });

  const [selectedDns, setSelectedDns] = useState<string[]>([]);
  const [guardState, setGuardState] = useState<{
    dnNames: string[];
    customer: CustomerDoc;
    evaluation: CreditEvaluation;
    total: number;
  } | null>(null);

  const filtered = useMemo(
    () => deliveryNotes.filter((d) => matchesDivision(d.division)),
    [deliveryNotes, matchesDivision]
  );

  const toggleSelect = (dn: DeliveryNoteDoc) => {
    if (selectedDns.includes(dn.name)) {
      setSelectedDns(selectedDns.filter((x) => x !== dn.name));
      return;
    }
    if (selectedDns.length > 0) {
      const first = deliveryNotes.find((d) => d.name === selectedDns[0]);
      if (first && first.customer !== dn.customer) {
        notify('Select Delivery Notes for the same customer to combine into one invoice.', 'warning');
        return;
      }
    }
    setSelectedDns([...selectedDns, dn.name]);
  };

  const billSelected = async () => {
    if (selectedDns.length === 0) return;
    const docs = deliveryNotes.filter((d) => selectedDns.includes(d.name));
    const total = docs.reduce((a, d) => a + d.grand_total, 0);
    const cust = customers.find((c) => c.name === docs[0].customer);
    if (cust && cust.customer_group === 'Credit Customers') {
      const ev = evaluateCustomerCredit(cust, allInvoices, total, referenceDate);
      if (ev.blocked) {
        setGuardState({ dnNames: selectedDns, customer: cust, evaluation: ev, total });
        return;
      }
    }
    const inv = await dataService.callMethod<SalesInvoiceDoc>(
      'erpnext.selling.doctype.sales_order.sales_order.make_sales_invoice',
      { delivery_notes: selectedDns }
    );
    setSelectedDns([]);
    notify(`Combined ${docs.length} Delivery Note(s) into Invoice ${inv.name}.`, 'success');
    setActiveSection('invoices');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Delivery Notes"
        subtitle="Select one or multiple To Bill delivery notes for the same customer to issue a single combined invoice."
        actions={
          selectedDns.length > 0 ? (
            <Button variant="primary" size="sm" onClick={billSelected}>
              <Receipt className="w-3.5 h-3.5" />
              Invoice Selected ({selectedDns.length})
            </Button>
          ) : undefined
        }
      />

      <Card title="Delivery Notes Register" noPad>
        {filtered.length === 0 ? (
          <EmptyState title="No delivery notes found" description="Issue a delivery note from any active Sales Order." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  <th className="py-2.5 px-4 w-10"></th>
                  <th className="py-2.5 px-3">Delivery Note</th>
                  <th className="py-2.5 px-3">Customer / Receiver</th>
                  <th className="py-2.5 px-3">Division</th>
                  <th className="py-2.5 px-3">Warehouse</th>
                  <th className="py-2.5 px-3 text-right">Value</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {filtered.map((dn) => (
                  <tr key={dn.name} className="hover:bg-zinc-50/70">
                    <td className="py-3 px-4">
                      {dn.status === 'To Bill' && (
                        <input
                          type="checkbox"
                          checked={selectedDns.includes(dn.name)}
                          onChange={() => toggleSelect(dn)}
                          className="accent-[#B3121F] cursor-pointer"
                        />
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="font-semibold text-zinc-900 amount-num">{dn.name}</div>
                      <div className="text-[11px] text-zinc-500 amount-num">{formatDate(dn.posting_date)}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-zinc-900">{dn.customer_name}</div>
                      <div className="text-[11px] text-zinc-500">Receiver: {dn.receiver_name || '—'}</div>
                    </td>
                    <td className="py-3 px-3"><DivisionText code={dn.division} /></td>
                    <td className="py-3 px-3 text-[12px] text-zinc-600">{dn.set_warehouse}</td>
                    <td className="py-3 px-3 text-right font-semibold amount-num">{formatQAR(dn.grand_total)}</td>
                    <td className="py-3 px-3">
                      <StatusIndicator
                        label={dn.status}
                        tone={dn.status === 'Completed' ? 'success' : dn.status === 'To Bill' ? 'warning' : 'neutral'}
                      />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Button variant="outline" size="xs" onClick={() => openPrint({ type: 'delivery_note', name: dn.name })}>
                        <Printer className="w-3 h-3" />
                        Print DN
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <CreditGuardrailModal
        open={Boolean(guardState)}
        onClose={() => setGuardState(null)}
        customer={guardState?.customer || null}
        evaluation={guardState?.evaluation || null}
        amount={guardState?.total || 0}
        canOverride={can('override_credit')}
        onConfirmOverride={async (reason) => {
          if (!guardState) return;
          const inv = await dataService.callMethod<SalesInvoiceDoc>(
            'erpnext.selling.doctype.sales_order.sales_order.make_sales_invoice',
            { delivery_notes: guardState.dnNames, credit_override_reason: reason }
          );
          setSelectedDns([]);
          notify(`Invoice ${inv.name} issued with manager override.`, 'warning');
          setActiveSection('invoices');
        }}
      />
    </div>
  );
}

// ─── 4. INVOICES & PAYMENTS PAGE (SEPARATE PAGE) ─────────────────────────────

const INV_TONE: Record<SalesInvoiceDoc['status'], StatusTone> = {
  Draft: 'neutral',
  Unpaid: 'info',
  'Partly Paid': 'warning',
  Paid: 'success',
  Overdue: 'danger',
  Return: 'neutral',
  Cancelled: 'danger',
};

export function InvoicesPaymentsPage() {
  const { referenceDate, matchesDivision, can, openPrint, notify } = useSession();
  const { data: invoices } = useList('Sales Invoice', { orderBy: 'posting_date desc', limit: 400 });
  const { data: payments } = useList('Payment Entry', { orderBy: 'posting_date desc', limit: 400 });
  const invSave = useSave('Sales Invoice');
  const paySave = useSave('Payment Entry');

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'OVERDUE' | 'PAID' | 'RETURN'>('ALL');
  const [payInv, setPayInv] = useState<SalesInvoiceDoc | null>(null);
  const [payAmt, setPayAmt] = useState('');
  const [payMode, setPayMode] = useState<ModeOfPayment>('Bank Transfer');
  const [payRef, setPayRef] = useState('');
  const [payDate, setPayDate] = useState(referenceDate);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return invoices.filter((i) => {
      if (!matchesDivision(i.division)) return false;
      const isOverdue = !i.is_return && i.outstanding_amount > 0.01 && daysBetween(i.due_date, referenceDate) > 0;
      if (statusFilter === 'OPEN' && (i.is_return || i.outstanding_amount <= 0.01)) return false;
      if (statusFilter === 'OVERDUE' && !isOverdue) return false;
      if (statusFilter === 'PAID' && i.status !== 'Paid') return false;
      if (statusFilter === 'RETURN' && !i.is_return) return false;
      if (!q) return true;
      return (
        i.name.toLowerCase().includes(q) ||
        i.customer_name.toLowerCase().includes(q) ||
        i.invoice_subject.toLowerCase().includes(q)
      );
    });
  }, [invoices, matchesDivision, statusFilter, query, referenceDate]);

  const scopedPayments = useMemo(
    () => payments.filter((p) => matchesDivision(p.division)).slice(0, 10),
    [payments, matchesDivision]
  );

  const kpis = useMemo(() => {
    const scoped = invoices.filter((i) => matchesDivision(i.division) && !i.is_return && i.docstatus !== 2);
    const totalBilled = scoped.reduce((a, i) => a + i.grand_total, 0);
    const totalPaid = scoped.reduce((a, i) => a + i.paid_amount, 0);
    const totalDue = scoped.reduce((a, i) => a + i.outstanding_amount, 0);
    const overdue = scoped
      .filter((i) => i.outstanding_amount > 0.01 && daysBetween(i.due_date, referenceDate) > 0)
      .reduce((a, i) => a + i.outstanding_amount, 0);
    return { totalBilled, totalPaid, totalDue, overdue };
  }, [invoices, matchesDivision, referenceDate]);

  const handlePostPayment = async () => {
    if (!payInv) return;
    const amt = Math.min(Number(payAmt) || 0, payInv.outstanding_amount);
    if (amt <= 0) {
      notify('Enter a valid amount.', 'error');
      return;
    }
    await paySave.insert({
      docstatus: 1,
      payment_type: 'Receive',
      party_type: 'Customer',
      party: payInv.customer,
      party_name: payInv.customer_name,
      posting_date: payDate,
      paid_amount: amt,
      mode_of_payment: payMode,
      reference_no: payRef.trim() || `REC-${Date.now().toString().slice(-4)}`,
      division: payInv.division,
      references: [{ reference_doctype: 'Sales Invoice', reference_name: payInv.name, allocated_amount: amt }],
    });
    setPayInv(null);
    notify(`Recorded ${formatQAR(amt)} against ${payInv.name}.`, 'success');
  };

  const issueCreditNote = async (inv: SalesInvoiceDoc) => {
    const cn = await invSave.insert({
      docstatus: 1,
      customer: inv.customer,
      customer_name: inv.customer_name,
      customer_group: inv.customer_group,
      posting_date: referenceDate,
      due_date: referenceDate,
      division: inv.division,
      items: inv.items.map((l) => ({ ...l })),
      is_return: true,
      return_against: inv.name,
      invoice_subject: `Credit Note against ${inv.name}`,
      delivery_notes: [],
      payment_terms: inv.payment_terms,
      sales_person: inv.sales_person,
      group_by_category: inv.group_by_category,
      print_lang: inv.print_lang,
    });
    notify(`Created Credit Note ${cn.name}.`, 'info');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Invoices & Payments"
        subtitle="Cash invoices issue receipts immediately; credit invoices enforce Qatar 4-doc KYC and limit checks. Optional QR code is available in Print Studio (off by default)."
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard label="Total billed (QAR)" value={formatQAR(kpis.totalBilled, false)} />
        <KpiCard label="Collected (QAR)" value={formatQAR(kpis.totalPaid, false)} tone="success" />
        <KpiCard label="Receivables due (QAR)" value={formatQAR(kpis.totalDue, false)} />
        <KpiCard label="Overdue balance (QAR)" value={formatQAR(kpis.overdue, false)} tone={kpis.overdue > 0 ? 'urgent' : 'default'} />
      </div>

      <Card
        title="Sales Invoices & Credit Notes"
        action={
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search invoice, client…"
                className="pl-8 pr-3 py-1.5 text-[12px] rounded-lg border border-[#E4E4E7] bg-white w-52 focus:border-[#B3121F] outline-none"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="text-[12px] rounded-lg border border-[#E4E4E7] bg-white px-2.5 py-1.5 focus:border-[#B3121F] outline-none"
            >
              <option value="ALL">All</option>
              <option value="OPEN">Open / Unpaid</option>
              <option value="OVERDUE">Overdue</option>
              <option value="PAID">Paid</option>
              <option value="RETURN">Credit Notes</option>
            </select>
          </div>
        }
        noPad
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead>
              <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                <th className="py-2.5 px-4">Invoice No.</th>
                <th className="py-2.5 px-3">Customer / Subject</th>
                <th className="py-2.5 px-3">Division</th>
                <th className="py-2.5 px-3">Date / Due</th>
                <th className="py-2.5 px-3 text-right">Total</th>
                <th className="py-2.5 px-3 text-right">Outstanding</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E4E7]">
              {filtered.map((inv) => {
                const overdueDays =
                  !inv.is_return && inv.outstanding_amount > 0.01
                    ? daysBetween(inv.due_date, referenceDate)
                    : 0;
                return (
                  <tr key={inv.name} className="hover:bg-zinc-50/70">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-semibold text-zinc-900 amount-num">{inv.name}</div>
                      <div className="text-[11px] text-zinc-500">
                        {inv.is_return ? 'Credit Note' : inv.customer_group === 'Cash Customers' ? 'Cash' : 'Credit'}
                        {inv.tally_exported_batch ? ` · Tally ${inv.tally_exported_batch}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-zinc-900">{inv.customer_name}</div>
                      <div className="text-[11.5px] text-zinc-500 truncate max-w-xs">{inv.invoice_subject}</div>
                    </td>
                    <td className="py-3 px-3"><DivisionText code={inv.division} /></td>
                    <td className="py-3 px-3 whitespace-nowrap text-[12px]">
                      <div className="amount-num">{formatDate(inv.posting_date)}</div>
                      <div className={`amount-num ${overdueDays > 0 ? 'text-[#B3121F] font-semibold' : 'text-zinc-500'}`}>
                        {overdueDays > 0 ? `${overdueDays}d overdue` : `Due ${formatDate(inv.due_date)}`}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-semibold amount-num whitespace-nowrap">
                      {inv.is_return ? `- ${formatQAR(inv.grand_total)}` : formatQAR(inv.grand_total)}
                    </td>
                    <td className="py-3 px-3 text-right font-bold amount-num whitespace-nowrap text-zinc-900">
                      {inv.outstanding_amount > 0.01 ? formatQAR(inv.outstanding_amount) : '—'}
                    </td>
                    <td className="py-3 px-3">
                      <StatusIndicator label={overdueDays > 0 ? 'Overdue' : inv.status} tone={overdueDays > 0 ? 'danger' : INV_TONE[inv.status]} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() =>
                          openPrint({
                            type: inv.is_return
                              ? 'credit_note'
                              : inv.receipt_no
                                ? 'cash_receipt'
                                : 'sales_invoice',
                            name: inv.name,
                          })
                        }
                      >
                        <Printer className="w-3 h-3" />
                        {inv.receipt_no ? 'Receipt' : 'Print'}
                      </Button>
                      {!inv.is_return && inv.outstanding_amount > 0.01 && can('record_payment') && (
                        <Button
                          variant="primary"
                          size="xs"
                          onClick={() => {
                            setPayInv(inv);
                            setPayAmt(String(inv.outstanding_amount));
                            setPayRef('');
                            setPayDate(referenceDate);
                          }}
                        >
                          <Wallet className="w-3 h-3" />
                          Pay
                        </Button>
                      )}
                      {!inv.is_return && inv.docstatus === 1 && (
                        <Button variant="ghost" size="xs" title="Issue Credit Note" onClick={() => issueCreditNote(inv)}>
                          <RotateCcw className="w-3 h-3" />
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Recent Payment Entries" subtitle="Manual receipts logged against invoices" noPad>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[12.5px]">
            <thead>
              <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                <th className="py-2 px-4">Entry</th>
                <th className="py-2 px-3">Date</th>
                <th className="py-2 px-3">Customer</th>
                <th className="py-2 px-3">Invoice</th>
                <th className="py-2 px-3">Method / Ref</th>
                <th className="py-2 px-4 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E4E7]">
              {scopedPayments.map((p) => (
                <tr key={p.name}>
                  <td className="py-2.5 px-4 font-semibold amount-num">{p.name}</td>
                  <td className="py-2.5 px-3 amount-num text-zinc-600">{formatDate(p.posting_date)}</td>
                  <td className="py-2.5 px-3">{p.party_name}</td>
                  <td className="py-2.5 px-3 amount-num text-zinc-600">{p.references.map((r) => r.reference_name).join(', ')}</td>
                  <td className="py-2.5 px-3 text-zinc-600">{p.mode_of_payment} · <span className="amount-num">{p.reference_no}</span></td>
                  <td className="py-2.5 px-4 text-right font-bold text-green-700 amount-num">{formatQAR(p.paid_amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Payment Entry Modal */}
      <Modal
        open={Boolean(payInv)}
        onClose={() => setPayInv(null)}
        title={`Record Payment · ${payInv?.name || ''}`}
        subtitle={payInv ? `${payInv.customer_name} · Balance due ${formatQAR(payInv.outstanding_amount)}` : ''}
        footer={
          <>
            <Button variant="outline" onClick={() => setPayInv(null)}>Cancel</Button>
            <Button variant="primary" disabled={paySave.saving} onClick={handlePostPayment}>
              {paySave.saving ? 'Posting…' : 'Record Payment'}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={LABEL_CLS}>Amount (QAR)</label>
            <input type="number" step="0.01" min="0.01" value={payAmt} onChange={(e) => setPayAmt(e.target.value)} className={INPUT_CLS} />
          </div>
          <div>
            <label className={LABEL_CLS}>Date</label>
            <input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} className={INPUT_CLS} />
          </div>
          <div>
            <label className={LABEL_CLS}>Mode of Payment</label>
            <select value={payMode} onChange={(e) => setPayMode(e.target.value as ModeOfPayment)} className={SELECT_CLS}>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Cheque">Cheque</option>
              <option value="Cash">Cash</option>
              <option value="Card">Card</option>
            </select>
          </div>
          <div>
            <label className={LABEL_CLS}>Reference No.</label>
            <input type="text" value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="Cheque / Transfer ref" className={INPUT_CLS} />
          </div>
        </div>
      </Modal>
    </div>
  );
}
