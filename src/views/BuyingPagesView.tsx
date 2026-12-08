import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Printer,
  Check,
  X,
  Lock,
  PackageCheck,
  ArrowRight,
  Award,
  Wallet,
} from 'lucide-react';
import { useSession } from '../context/AppSessionContext';
import { dataService, useList, useSave } from '../services/dataService';
import {
  DIVISION_NAMES,
  type CurrencyCode,
  type DivisionName,
  type MaterialRequestDoc,
  type PurchaseOrderDoc,
  type SupplierQuotationDoc,
  type UomCode,
} from '../types/erpnext';
import {
  UOM_LABELS,
  addDays,
  computePayablesAgeing,
  formatDate,
  formatNum,
  formatQAR,
} from '../utils/erpHelpers';
import {
  Button,
  Card,
  DivisionText,
  EmptyState,
  INPUT_CLS,
  KpiCard,
  LABEL_CLS,
  Modal,
  PageHeader,
  SELECT_CLS,
  StatusIndicator,
  SubTabs,
} from '../components/ui/Primitives';

const FX_DEFAULTS: Record<CurrencyCode, number> = {
  QAR: 1,
  USD: 3.64,
  INR: 0.043,
};

// ─── 1. PURCHASE REQUESTS & SUPPLIER QUOTES (WITH COMPARISON SHEET) ──────────

export function PurchaseRequestsQuotesPage({ triggerNewSignal = 0 }: { triggerNewSignal?: number }) {
  const {
    activeUser,
    referenceDate,
    matchesDivision,
    allowedDivisions,
    selectedDivisionName,
    setActiveSection,
    notify,
  } = useSession();

  const { data: requests } = useList('Material Request', { orderBy: 'transaction_date desc', limit: 200 });
  const { data: rfqs } = useList('Supplier Quotation', { orderBy: 'transaction_date desc', limit: 200 });
  const { data: suppliers } = useList('Supplier', { orderBy: 'supplier_name asc', limit: 200 });
  const { data: items } = useList('Item', { orderBy: 'item_name asc', limit: 300 });

  const mrSave = useSave('Material Request');
  const sqSave = useSave('Supplier Quotation');

  const [tab, setTab] = useState<'comparison' | 'requests'>('comparison');
  const [newPrOpen, setNewPrOpen] = useState(false);
  const [offerModalSq, setOfferModalSq] = useState<SupplierQuotationDoc | null>(null);

  const [prForm, setPrForm] = useState({
    division: (selectedDivisionName || allowedDivisions[0] || 'Trading') as DivisionName,
    project: '',
    schedule_date: addDays(referenceDate, 10),
    item_code: '',
    item_name: '',
    qty: '10',
    uom: 'pcs' as UomCode,
    estimated_rate: '100',
  });

  const [offerForm, setOfferForm] = useState({
    supplier: '',
    quote_ref: '',
    currency: 'QAR' as CurrencyCode,
    conversion_rate: '1',
    delivery_days: '7',
    payment_terms: 'Net 30 Days',
    rates: {} as Record<string, string>,
  });

  useEffect(() => {
    if (triggerNewSignal > 0) setNewPrOpen(true);
  }, [triggerNewSignal]);

  const filteredRequests = useMemo(
    () => requests.filter((r) => matchesDivision(r.division)),
    [requests, matchesDivision]
  );

  const filteredRfqs = useMemo(
    () => rfqs.filter((q) => matchesDivision(q.division)),
    [rfqs, matchesDivision]
  );

  const handleCreatePr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prForm.item_name.trim()) {
      notify('Enter an item description.', 'error');
      return;
    }
    const created = await mrSave.insert({
      docstatus: 1,
      division: prForm.division,
      project: prForm.project.trim() || undefined,
      transaction_date: referenceDate,
      schedule_date: prForm.schedule_date,
      requested_by: activeUser?.full_name || 'Staff',
      status: 'Pending',
      items: [
        {
          name: `mri-${Date.now()}`,
          item_code: prForm.item_code || 'CUSTOM',
          item_name: prForm.item_name.trim(),
          qty: Number(prForm.qty) || 1,
          uom: prForm.uom,
          estimated_rate: Number(prForm.estimated_rate) || 0,
        },
      ],
    });
    setNewPrOpen(false);
    setTab('requests');
    notify(`Created Purchase Request ${created.name}.`, 'success');
  };

  const convertPrToRfq = async (mr: MaterialRequestDoc) => {
    const sq = await sqSave.insert({
      docstatus: 0,
      division: mr.division,
      material_request: mr.name,
      project: mr.project,
      transaction_date: referenceDate,
      status: 'Open',
      items: mr.items,
      offers: [],
    });
    await mrSave.update(mr.name, { status: 'RFQ Sent' });
    setTab('comparison');
    notify(`Created Supplier Quotation comparison ${sq.name}.`, 'success');
  };

  const openAddOffer = (sq: SupplierQuotationDoc) => {
    const sup = suppliers[0];
    const rates: Record<string, string> = {};
    sq.items.forEach((l) => {
      rates[l.name] = String(l.estimated_rate || 0);
    });
    const cur = sup?.default_currency || 'QAR';
    setOfferForm({
      supplier: sup?.name || '',
      quote_ref: '',
      currency: cur,
      conversion_rate: String(FX_DEFAULTS[cur]),
      delivery_days: '7',
      payment_terms: sup?.payment_terms || 'Net 30 Days',
      rates,
    });
    setOfferModalSq(sq);
  };

  const handleAddOffer = async () => {
    if (!offerModalSq) return;
    const sup = suppliers.find((s) => s.name === offerForm.supplier);
    if (!sup) return;
    const fx = Number(offerForm.conversion_rate) || 1;
    const unitRates: Record<string, number> = {};
    let totalForeign = 0;
    offerModalSq.items.forEach((l) => {
      const r = Number(offerForm.rates[l.name]) || 0;
      unitRates[l.name] = r;
      totalForeign += r * l.qty;
    });
    const newOffer = {
      supplier: sup.name,
      supplier_name: sup.supplier_name,
      quote_ref: offerForm.quote_ref.trim() || `SQ-${Date.now().toString().slice(-4)}`,
      quote_date: referenceDate,
      currency: offerForm.currency,
      conversion_rate: fx,
      delivery_days: Number(offerForm.delivery_days) || 7,
      payment_terms: offerForm.payment_terms.trim() || 'Net 30 Days',
      unit_rates_foreign: unitRates,
      total_foreign: Math.round(totalForeign * 100) / 100,
      total_qar: Math.round(totalForeign * fx * 100) / 100,
    };
    const nextOffers = [...offerModalSq.offers.filter((o) => o.supplier !== sup.name), newOffer];
    await sqSave.update(offerModalSq.name, {
      offers: nextOffers,
      status: nextOffers.length >= 2 ? 'Compared' : 'Open',
    });
    setOfferModalSq(null);
    notify(`Added quote from ${sup.supplier_name}.`, 'success');
  };

  const awardOffer = async (sq: SupplierQuotationDoc, supplierId: string) => {
    const po = await dataService.callMethod<PurchaseOrderDoc>('pasco.api.award_supplier_quotation', {
      sq_name: sq.name,
      supplier: supplierId,
    });
    notify(`Awarded ${sq.name} → Created LPO ${po.name} (Pending manager approval).`, 'success');
    setActiveSection('lpos');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Purchase Requests & Supplier Quotes"
        subtitle="Compare supplier prices, delivery lead times, and payment terms side-by-side before awarding an LPO."
        actions={
          <Button variant="primary" size="sm" onClick={() => setNewPrOpen(true)}>
            <Plus className="w-3.5 h-3.5" />
            New Purchase Request
          </Button>
        }
      />

      <SubTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'comparison', label: 'Supplier Quote Comparisons', count: filteredRfqs.length },
          { id: 'requests', label: 'Purchase Requests', count: filteredRequests.length },
        ]}
      />

      {tab === 'comparison' && (
        <div className="space-y-5">
          {filteredRfqs.length === 0 ? (
            <Card>
              <EmptyState title="No supplier comparisons" description="Convert a pending Purchase Request to send RFQs and compare offers." />
            </Card>
          ) : (
            filteredRfqs.map((sq) => {
              const lowestQar = sq.offers.length ? Math.min(...sq.offers.map((o) => o.total_qar)) : 0;
              const fastestDays = sq.offers.length ? Math.min(...sq.offers.map((o) => o.delivery_days)) : 0;
              return (
                <Card
                  key={sq.name}
                  title={`${sq.name} — Against ${sq.material_request}`}
                  subtitle={`${sq.project || sq.division} · ${formatDate(sq.transaction_date)}`}
                  action={
                    <div className="flex items-center gap-2">
                      <DivisionText code={sq.division} />
                      <StatusIndicator
                        label={sq.status}
                        tone={sq.status === 'Awarded' ? 'success' : sq.status === 'Compared' ? 'info' : 'warning'}
                      />
                      {sq.status !== 'Awarded' && (
                        <Button variant="outline" size="xs" onClick={() => openAddOffer(sq)}>
                          <Plus className="w-3 h-3" />
                          Add Supplier Offer
                        </Button>
                      )}
                    </div>
                  }
                  noPad
                >
                  {sq.offers.length === 0 ? (
                    <div className="p-6 text-center text-[12.5px] text-zinc-500">
                      No supplier quotes entered yet. Add at least two offers to compare side-by-side.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-[12.5px]">
                        <thead>
                          <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                            <th className="py-2.5 px-4">Item / Criteria</th>
                            <th className="py-2.5 px-3 text-right w-24">Qty</th>
                            {sq.offers.map((o) => {
                              const isLow = o.total_qar === lowestQar;
                              const isFast = o.delivery_days === fastestDays;
                              return (
                                <th key={o.supplier} className={`py-2.5 px-3 min-w-[180px] ${isLow ? 'bg-green-50/70' : ''}`}>
                                  <div className="text-zinc-900 font-bold normal-case text-[12.5px]">
                                    {o.supplier_name}
                                  </div>
                                  <div className="flex items-center gap-1.5 mt-0.5 normal-case">
                                    {isLow && <span className="text-[10px] font-semibold text-green-700">Lowest Price</span>}
                                    {isFast && <span className="text-[10px] font-semibold text-blue-700">Fastest</span>}
                                  </div>
                                </th>
                              );
                            })}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E4E4E7]">
                          {sq.items.map((l) => (
                            <tr key={l.name}>
                              <td className="py-2.5 px-4 font-medium text-zinc-900">{l.item_name}</td>
                              <td className="py-2.5 px-3 text-right amount-num text-zinc-600">
                                {l.qty} {UOM_LABELS[l.uom]?.label}
                              </td>
                              {sq.offers.map((o) => (
                                <td key={o.supplier} className={`py-2.5 px-3 amount-num ${o.total_qar === lowestQar ? 'bg-green-50/40' : ''}`}>
                                  {o.currency} {formatNum(o.unit_rates_foreign[l.name] ?? 0, 2)} / unit
                                </td>
                              ))}
                            </tr>
                          ))}
                          <tr className="bg-zinc-50/70 font-semibold">
                            <td colSpan={2} className="py-2.5 px-4 text-zinc-700">Total (QAR Equivalent)</td>
                            {sq.offers.map((o) => (
                              <td
                                key={o.supplier}
                                className={`py-2.5 px-3 amount-num font-bold ${
                                  o.total_qar === lowestQar ? 'bg-green-50 text-green-800' : 'text-zinc-900'
                                }`}
                              >
                                {formatQAR(o.total_qar)}
                                {o.currency !== 'QAR' && (
                                  <span className="block text-[10.5px] font-normal text-zinc-500">
                                    ({o.currency} {formatNum(o.total_foreign, 2)} @ {o.conversion_rate})
                                  </span>
                                )}
                              </td>
                            ))}
                          </tr>
                          <tr>
                            <td colSpan={2} className="py-2 px-4 text-zinc-600">Delivery Time</td>
                            {sq.offers.map((o) => (
                              <td key={o.supplier} className={`py-2 px-3 amount-num ${o.delivery_days === fastestDays ? 'text-blue-700 font-semibold' : ''}`}>
                                {o.delivery_days} days
                              </td>
                            ))}
                          </tr>
                          <tr>
                            <td colSpan={2} className="py-2 px-4 text-zinc-600">Payment Terms</td>
                            {sq.offers.map((o) => (
                              <td key={o.supplier} className="py-2 px-3 text-zinc-700">{o.payment_terms}</td>
                            ))}
                          </tr>
                          <tr>
                            <td colSpan={2} className="py-2.5 px-4 text-zinc-600">Decision</td>
                            {sq.offers.map((o) => (
                              <td key={o.supplier} className="py-2.5 px-3">
                                {sq.status === 'Awarded' ? (
                                  sq.awarded_supplier === o.supplier ? (
                                    <StatusIndicator label={`Awarded (${sq.purchase_order})`} tone="success" />
                                  ) : (
                                    <span className="text-[11px] text-zinc-400">Not selected</span>
                                  )
                                ) : (
                                  <Button
                                    variant={o.total_qar === lowestQar ? 'primary' : 'outline'}
                                    size="xs"
                                    onClick={() => awardOffer(sq, o.supplier)}
                                  >
                                    <Award className="w-3 h-3" />
                                    Award → LPO
                                  </Button>
                                )}
                              </td>
                            ))}
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              );
            })
          )}
        </div>
      )}

      {tab === 'requests' && (
        <Card title="Material / Purchase Requests" noPad>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                  <th className="py-2.5 px-4">Request No.</th>
                  <th className="py-2.5 px-3">Division / Project</th>
                  <th className="py-2.5 px-3">Requested By</th>
                  <th className="py-2.5 px-3">Items</th>
                  <th className="py-2.5 px-3">Required By</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {filteredRequests.map((mr) => (
                  <tr key={mr.name} className="hover:bg-zinc-50/70">
                    <td className="py-3 px-4 font-semibold amount-num">{mr.name}</td>
                    <td className="py-3 px-3">
                      <DivisionText code={mr.division} />
                      {mr.project && <div className="text-[11px] text-zinc-500 mt-0.5">{mr.project}</div>}
                    </td>
                    <td className="py-3 px-3 text-zinc-700">{mr.requested_by}</td>
                    <td className="py-3 px-3 text-[12px] text-zinc-600">
                      {mr.items.map((i) => `${i.item_name} (${i.qty} ${UOM_LABELS[i.uom]?.label})`).join(', ')}
                    </td>
                    <td className="py-3 px-3 amount-num text-zinc-700">{formatDate(mr.schedule_date)}</td>
                    <td className="py-3 px-3">
                      <StatusIndicator
                        label={mr.status}
                        tone={mr.status === 'Ordered' ? 'success' : mr.status === 'RFQ Sent' ? 'info' : 'warning'}
                      />
                    </td>
                    <td className="py-3 px-4 text-right">
                      {mr.status === 'Pending' && (
                        <Button variant="primary" size="xs" onClick={() => convertPrToRfq(mr)}>
                          Start RFQ
                          <ArrowRight className="w-3 h-3" />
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

      {/* New PR Modal */}
      <Modal
        open={newPrOpen}
        onClose={() => setNewPrOpen(false)}
        title="New Purchase Request"
        footer={
          <>
            <Button variant="outline" onClick={() => setNewPrOpen(false)}>Cancel</Button>
            <Button variant="primary" disabled={mrSave.saving} onClick={handleCreatePr}>
              {mrSave.saving ? 'Submitting…' : 'Submit Request'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleCreatePr} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={LABEL_CLS}>Division</label>
              <select value={prForm.division} onChange={(e) => setPrForm({ ...prForm, division: e.target.value as DivisionName })} className={SELECT_CLS}>
                {DIVISION_NAMES.filter((d) => allowedDivisions.includes(d)).map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Required Date</label>
              <input type="date" value={prForm.schedule_date} onChange={(e) => setPrForm({ ...prForm, schedule_date: e.target.value })} className={INPUT_CLS} />
            </div>
          </div>
          <div>
            <label className={LABEL_CLS}>Project / Reference (optional)</label>
            <input type="text" value={prForm.project} onChange={(e) => setPrForm({ ...prForm, project: e.target.value })} placeholder="e.g. PRJ-CON-2026-001" className={INPUT_CLS} />
          </div>
          <div>
            <label className={LABEL_CLS}>Pick Existing Item (optional)</label>
            <select
              value={prForm.item_code}
              onChange={(e) => {
                const it = items.find((x) => x.item_code === e.target.value);
                if (it) {
                  setPrForm({
                    ...prForm,
                    item_code: it.item_code,
                    item_name: it.item_name,
                    uom: it.stock_uom,
                    estimated_rate: String(it.valuation_rate || it.standard_rate),
                  });
                } else {
                  setPrForm({ ...prForm, item_code: '' });
                }
              }}
              className={SELECT_CLS}
            >
              <option value="">Custom item…</option>
              {items.map((i) => (
                <option key={i.item_code} value={i.item_code}>{i.item_code} — {i.item_name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={LABEL_CLS}>Item Description *</label>
            <input type="text" required value={prForm.item_name} onChange={(e) => setPrForm({ ...prForm, item_name: e.target.value })} className={INPUT_CLS} />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={LABEL_CLS}>Qty</label>
              <input type="number" min="1" value={prForm.qty} onChange={(e) => setPrForm({ ...prForm, qty: e.target.value })} className={INPUT_CLS} />
            </div>
            <div>
              <label className={LABEL_CLS}>UOM</label>
              <select value={prForm.uom} onChange={(e) => setPrForm({ ...prForm, uom: e.target.value as UomCode })} className={SELECT_CLS}>
                {(Object.keys(UOM_LABELS) as UomCode[]).map((u) => (
                  <option key={u} value={u}>{UOM_LABELS[u].label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Est. Rate (QAR)</label>
              <input type="number" step="0.01" value={prForm.estimated_rate} onChange={(e) => setPrForm({ ...prForm, estimated_rate: e.target.value })} className={INPUT_CLS} />
            </div>
          </div>
        </form>
      </Modal>

      {/* Add Supplier Offer Modal */}
      <Modal
        open={Boolean(offerModalSq)}
        onClose={() => setOfferModalSq(null)}
        title={`Add Supplier Offer · ${offerModalSq?.name || ''}`}
        footer={
          <>
            <Button variant="outline" onClick={() => setOfferModalSq(null)}>Cancel</Button>
            <Button variant="primary" disabled={sqSave.saving} onClick={handleAddOffer}>Save Offer</Button>
          </>
        }
      >
        {offerModalSq && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Supplier</label>
                <select
                  value={offerForm.supplier}
                  onChange={(e) => {
                    const s = suppliers.find((x) => x.name === e.target.value);
                    const c = s?.default_currency || 'QAR';
                    setOfferForm({
                      ...offerForm,
                      supplier: e.target.value,
                      currency: c,
                      conversion_rate: String(FX_DEFAULTS[c]),
                      payment_terms: s?.payment_terms || offerForm.payment_terms,
                    });
                  }}
                  className={SELECT_CLS}
                >
                  {suppliers.map((s) => (
                    <option key={s.name} value={s.name}>{s.supplier_name} ({s.default_currency})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Supplier Quote Ref</label>
                <input type="text" value={offerForm.quote_ref} onChange={(e) => setOfferForm({ ...offerForm, quote_ref: e.target.value })} className={INPUT_CLS} />
              </div>
              <div>
                <label className={LABEL_CLS}>Currency &amp; FX to QAR</label>
                <div className="flex gap-1.5">
                  <select
                    value={offerForm.currency}
                    onChange={(e) => {
                      const c = e.target.value as CurrencyCode;
                      setOfferForm({ ...offerForm, currency: c, conversion_rate: String(FX_DEFAULTS[c]) });
                    }}
                    className={SELECT_CLS}
                  >
                    <option value="QAR">QAR</option>
                    <option value="USD">USD</option>
                    <option value="INR">INR</option>
                  </select>
                  <input type="number" step="0.001" value={offerForm.conversion_rate} onChange={(e) => setOfferForm({ ...offerForm, conversion_rate: e.target.value })} className={INPUT_CLS} />
                </div>
              </div>
              <div>
                <label className={LABEL_CLS}>Delivery Lead Time (Days)</label>
                <input type="number" min="1" value={offerForm.delivery_days} onChange={(e) => setOfferForm({ ...offerForm, delivery_days: e.target.value })} className={INPUT_CLS} />
              </div>
            </div>
            <div>
              <label className={LABEL_CLS}>Payment Terms</label>
              <input type="text" value={offerForm.payment_terms} onChange={(e) => setOfferForm({ ...offerForm, payment_terms: e.target.value })} className={INPUT_CLS} />
            </div>
            <div className="border border-[#E4E4E7] rounded-lg divide-y divide-[#E4E4E7]">
              {offerModalSq.items.map((l) => (
                <div key={l.name} className="p-2.5 flex items-center justify-between gap-3 text-[12.5px]">
                  <span>{l.item_name} ({l.qty} {UOM_LABELS[l.uom]?.label})</span>
                  <input
                    type="number"
                    step="0.01"
                    value={offerForm.rates[l.name] ?? ''}
                    onChange={(e) => setOfferForm({ ...offerForm, rates: { ...offerForm.rates, [l.name]: e.target.value } })}
                    placeholder={`Rate (${offerForm.currency})`}
                    className="w-28 text-right border border-[#E4E4E7] rounded-md px-2 py-1 amount-num"
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ─── 2. LPOs (WITH APPROVAL, GRNs, PURCHASE INVOICES & SUPPLIERS) ───────────

export function LposPage() {
  const { referenceDate, matchesDivision, can, openPrint, notify } = useSession();

  const { data: lpos } = useList('Purchase Order', { orderBy: 'transaction_date desc', limit: 300 });
  const { data: grns } = useList('Purchase Receipt', { orderBy: 'posting_date desc', limit: 300 });
  const { data: pinvs } = useList('Purchase Invoice', { orderBy: 'posting_date desc', limit: 300 });
  const { data: suppliers } = useList('Supplier', { orderBy: 'supplier_name asc', limit: 200 });
  const { data: warehouses } = useList('Warehouse', { limit: 50 });

  const pinvSave = useSave('Purchase Invoice');

  const [tab, setTab] = useState<'lpos' | 'grns' | 'pinvs' | 'suppliers'>('lpos');
  const [recvPo, setRecvPo] = useState<PurchaseOrderDoc | null>(null);
  const [recvWh, setRecvWh] = useState('Main Store - Umm Salal');
  const [recvDn, setRecvDn] = useState('');
  const [recvQtys, setRecvQtys] = useState<Record<string, number>>({});
  const [recvSerials, setRecvSerials] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const filteredLpos = useMemo(() => lpos.filter((p) => matchesDivision(p.division)), [lpos, matchesDivision]);
  const filteredGrns = useMemo(() => grns.filter((g) => matchesDivision(g.division)), [grns, matchesDivision]);
  const filteredPinvs = useMemo(() => pinvs.filter((p) => matchesDivision(p.division)), [pinvs, matchesDivision]);
  const payables = useMemo(
    () => computePayablesAgeing(suppliers, filteredPinvs, referenceDate),
    [suppliers, filteredPinvs, referenceDate]
  );

  const pendingCount = filteredLpos.filter((p) => p.workflow_state === 'Pending').length;
  const totalPayable = payables.reduce((a, r) => a + r.total, 0);

  const openReceive = (po: PurchaseOrderDoc) => {
    const q: Record<string, number> = {};
    po.items.forEach((l) => {
      q[l.name] = Math.max(0, l.qty - l.received_qty);
    });
    setRecvQtys(q);
    setRecvSerials({});
    setRecvWh(warehouses[0]?.name || 'Main Store - Umm Salal');
    setRecvDn('');
    setRecvPo(po);
  };

  const handleReceive = async () => {
    if (!recvPo) return;
    setBusy(true);
    try {
      const serialsMap: Record<string, string[]> = {};
      Object.entries(recvSerials).forEach(([k, v]) => {
        const list = v.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);
        if (list.length) serialsMap[k] = list;
      });
      const grn = await dataService.callMethod<{ name: string }>('pasco.api.receive_purchase_order', {
        po_name: recvPo.name,
        set_warehouse: recvWh,
        supplier_delivery_note: recvDn.trim() || `SUP-DN-${Date.now().toString().slice(-4)}`,
        qtys: recvQtys,
        serials: serialsMap,
      });
      setRecvPo(null);
      notify(`Posted Goods Received Note ${grn.name} and updated average-cost stock.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Receive failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="LPOs (Local Purchase Orders)"
        subtitle="Manager approval is required before any LPO can be printed or issued to a supplier."
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard label="Total LPOs" value={filteredLpos.length} sub="Across current scope" />
        <KpiCard label="Pending approval" value={pendingCount} tone={pendingCount > 0 ? 'urgent' : 'success'} sub={pendingCount > 0 ? 'Print locked until approved' : 'All approved'} />
        <KpiCard label="Goods received notes" value={filteredGrns.length} sub="Updated average cost" />
        <KpiCard label="Payables due (QAR)" value={formatQAR(totalPayable, false)} sub={`${payables.length} supplier balance(s)`} />
      </div>

      <SubTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'lpos', label: 'LPOs', count: filteredLpos.length },
          { id: 'grns', label: 'Goods Received Notes', count: filteredGrns.length },
          { id: 'pinvs', label: 'Purchase Invoices', count: filteredPinvs.length },
          { id: 'suppliers', label: 'Suppliers & Ageing', count: suppliers.length },
        ]}
      />

      {tab === 'lpos' && (
        <Card title="LPO Register" noPad>
          {filteredLpos.length === 0 ? (
            <EmptyState title="No LPOs found" description="Award a Supplier Quotation comparison to generate a new LPO." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                    <th className="py-2.5 px-4">LPO No.</th>
                    <th className="py-2.5 px-3">Supplier / Subject</th>
                    <th className="py-2.5 px-3">Division</th>
                    <th className="py-2.5 px-3">Currency / Total</th>
                    <th className="py-2.5 px-3">Approval</th>
                    <th className="py-2.5 px-3">Receipt</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E4E7]">
                  {filteredLpos.map((po) => {
                    const isApproved = po.workflow_state === 'Approved';
                    const isPending = po.workflow_state === 'Pending';
                    const hasRemaining = po.items.some((l) => l.received_qty < l.qty);
                    return (
                      <tr key={po.name} className="hover:bg-zinc-50/70">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-semibold text-zinc-900 amount-num">{po.name}</div>
                          <div className="text-[11px] text-zinc-500 amount-num">{formatDate(po.transaction_date)}</div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-zinc-900">{po.supplier_name}</div>
                          <div className="text-[11.5px] text-zinc-500 truncate max-w-xs">{po.lpo_subject}</div>
                        </td>
                        <td className="py-3 px-3"><DivisionText code={po.division} /></td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="font-bold text-zinc-900 amount-num">{formatQAR(po.grand_total)}</div>
                          {po.currency !== 'QAR' && (
                            <div className="text-[10.5px] text-zinc-500 amount-num">
                              {po.currency} {formatNum(po.total_foreign, 2)}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <StatusIndicator
                            label={po.workflow_state}
                            tone={isApproved ? 'success' : isPending ? 'warning' : 'danger'}
                          />
                        </td>
                        <td className="py-3 px-3 text-[12px] text-zinc-600">{po.status}</td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                          {isPending && can('approve_lpo') && (
                            <>
                              <Button
                                variant="primary"
                                size="xs"
                                onClick={async () => {
                                  await dataService.submitDoc('Purchase Order', po.name);
                                  notify(`Approved LPO ${po.name}. Printing unlocked.`, 'success');
                                }}
                              >
                                <Check className="w-3 h-3" />
                                Approve
                              </Button>
                              <Button
                                variant="outline"
                                size="xs"
                                onClick={async () => {
                                  await dataService.cancelDoc('Purchase Order', po.name);
                                  notify(`Rejected LPO ${po.name}.`, 'warning');
                                }}
                              >
                                <X className="w-3 h-3" />
                              </Button>
                            </>
                          )}
                          {isApproved ? (
                            <>
                              <Button variant="outline" size="xs" onClick={() => openPrint({ type: 'lpo', name: po.name })}>
                                <Printer className="w-3 h-3" />
                                Print LPO
                              </Button>
                              {hasRemaining && (
                                <Button variant="secondary" size="xs" onClick={() => openReceive(po)}>
                                  <PackageCheck className="w-3 h-3" />
                                  Receive
                                </Button>
                              )}
                            </>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400 px-1.5">
                              <Lock className="w-3 h-3" />
                              Print locked
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'grns' && (
        <Card title="Goods Received Notes (Purchase Receipts)" noPad>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                  <th className="py-2.5 px-4">GRN No.</th>
                  <th className="py-2.5 px-3">LPO Ref</th>
                  <th className="py-2.5 px-3">Supplier</th>
                  <th className="py-2.5 px-3">Warehouse</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {filteredGrns.map((g) => (
                  <tr key={g.name}>
                    <td className="py-3 px-4 font-semibold amount-num">{g.name}</td>
                    <td className="py-3 px-3 amount-num text-zinc-600">{g.purchase_order}</td>
                    <td className="py-3 px-3">{g.supplier_name}</td>
                    <td className="py-3 px-3 text-zinc-600">{g.set_warehouse}</td>
                    <td className="py-3 px-3 amount-num text-zinc-600">{formatDate(g.posting_date)}</td>
                    <td className="py-3 px-4 text-right">
                      <Button variant="outline" size="xs" onClick={() => openPrint({ type: 'grn', name: g.name })}>
                        <Printer className="w-3 h-3" />
                        Print
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'pinvs' && (
        <Card title="Purchase Invoices (3-Way Match)" noPad>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                  <th className="py-2.5 px-4">Voucher</th>
                  <th className="py-2.5 px-3">Supplier / Bill No.</th>
                  <th className="py-2.5 px-3">LPO Ref</th>
                  <th className="py-2.5 px-3">Match</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-3 text-right">Outstanding</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {filteredPinvs.map((p) => (
                  <tr key={p.name}>
                    <td className="py-3 px-4 font-semibold amount-num">{p.name}</td>
                    <td className="py-3 px-3">
                      <div className="font-medium">{p.supplier_name}</div>
                      <div className="text-[11px] text-zinc-500 amount-num">Bill: {p.bill_no}</div>
                    </td>
                    <td className="py-3 px-3 amount-num text-zinc-600">{p.purchase_order}</td>
                    <td className="py-3 px-3">
                      <StatusIndicator label={p.match_status} tone={p.match_status === 'Matched' ? 'success' : 'warning'} />
                    </td>
                    <td className="py-3 px-3 text-right amount-num">{formatQAR(p.grand_total)}</td>
                    <td className="py-3 px-3 text-right font-semibold amount-num">{formatQAR(p.outstanding_amount)}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                      <Button variant="outline" size="xs" onClick={() => openPrint({ type: 'purchase_invoice', name: p.name })}>
                        <Printer className="w-3 h-3" />
                      </Button>
                      {p.outstanding_amount > 0.01 && can('record_payment') && (
                        <Button
                          variant="primary"
                          size="xs"
                          onClick={async () => {
                            await pinvSave.update(p.name, { paid_amount: p.grand_total });
                            notify(`Marked ${p.name} as paid.`, 'success');
                          }}
                        >
                          <Wallet className="w-3 h-3" />
                          Mark Paid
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

      {tab === 'suppliers' && (
        <Card title="Supplier Directory & Payables" noPad>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                  <th className="py-2.5 px-4">Supplier</th>
                  <th className="py-2.5 px-3">Country / Currency</th>
                  <th className="py-2.5 px-3">Payment Terms</th>
                  <th className="py-2.5 px-3">Contact</th>
                  <th className="py-2.5 px-4 text-right">Balance Payable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {suppliers.map((s) => {
                  const bal = payables.find((r) => r.party === s.name)?.total || 0;
                  return (
                    <tr key={s.name}>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-zinc-900">{s.supplier_name}</div>
                        <div className="text-[11px] text-zinc-500">{s.supplier_group}</div>
                      </td>
                      <td className="py-3 px-3 text-zinc-700">{s.country} · {s.default_currency}</td>
                      <td className="py-3 px-3 text-zinc-600">{s.payment_terms}</td>
                      <td className="py-3 px-3 text-[12px] text-zinc-600 amount-num">{s.contact_person} · {s.mobile_no}</td>
                      <td className="py-3 px-4 text-right font-semibold amount-num">{bal ? formatQAR(bal) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Receive Goods Modal */}
      <Modal
        open={Boolean(recvPo)}
        onClose={() => setRecvPo(null)}
        title={`Receive Goods · ${recvPo?.name || ''}`}
        subtitle="Partial receipts allowed; Power Solutions units capture serial numbers."
        maxWidth="max-w-xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setRecvPo(null)}>Cancel</Button>
            <Button variant="primary" disabled={busy} onClick={handleReceive}>
              {busy ? 'Posting GRN…' : 'Post GRN & Update Stock'}
            </Button>
          </>
        }
      >
        {recvPo && (
          <div className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Receiving Warehouse</label>
                <select value={recvWh} onChange={(e) => setRecvWh(e.target.value)} className={SELECT_CLS}>
                  {warehouses.map((w) => (
                    <option key={w.name} value={w.name}>{w.warehouse_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Supplier Delivery Note No.</label>
                <input type="text" value={recvDn} onChange={(e) => setRecvDn(e.target.value)} placeholder="e.g. SDN-8841" className={INPUT_CLS} />
              </div>
            </div>
            <div className="border border-[#E4E4E7] rounded-lg divide-y divide-[#E4E4E7]">
              {recvPo.items.map((l) => {
                const rem = Math.max(0, l.qty - l.received_qty);
                return (
                  <div key={l.name} className="p-3 space-y-2 text-[12.5px]">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="font-semibold text-zinc-900">{l.item_name}</div>
                        <div className="text-[11px] text-zinc-500 amount-num">
                          Ordered {l.qty} · Received {l.received_qty} · Pending {rem} {UOM_LABELS[l.uom]?.label}
                        </div>
                      </div>
                      <input
                        type="number"
                        min="0"
                        max={rem}
                        step="0.01"
                        value={recvQtys[l.name] ?? 0}
                        onChange={(e) => setRecvQtys({ ...recvQtys, [l.name]: Number(e.target.value) || 0 })}
                        className="w-24 text-right border border-[#E4E4E7] rounded-md px-2 py-1 amount-num"
                      />
                    </div>
                    {recvPo.division === 'Power Solutions' && (
                      <input
                        type="text"
                        value={recvSerials[l.name] || ''}
                        onChange={(e) => setRecvSerials({ ...recvSerials, [l.name]: e.target.value })}
                        placeholder="Serial numbers (comma separated, e.g. BESS-2026-010, BESS-2026-011)"
                        className="w-full text-[11.5px] border border-[#E4E4E7] rounded-md px-2 py-1"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
