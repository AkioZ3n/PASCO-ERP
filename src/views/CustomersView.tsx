import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Printer,
  ShieldCheck,
  ShieldAlert,
  Download,
  CheckCircle2,
  XCircle,
  Wallet,
} from 'lucide-react';
import { useSession } from '../context/AppSessionContext';
import { COMPANY_NAME, useList, useSave } from '../services/dataService';
import type { CustomerDoc, FileAttachment, ModeOfPayment } from '../types/erpnext';
import {
  computeReceivablesAgeing,
  downloadCsv,
  evaluateCustomerCredit,
  formatDate,
  formatQAR,
  getCustomerCreditLimit,
  getExpiryBand,
} from '../utils/erpHelpers';
import {
  Button,
  Card,
  Drawer,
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

export function CustomersView() {
  const { activeUser, referenceDate, matchesDivision, can, openPrint, notify } = useSession();

  const { data: customers } = useList('Customer', { orderBy: 'customer_name asc', limit: 300 });
  const { data: allInvoices } = useList('Sales Invoice', { limit: 400 });
  const { data: allPayments } = useList('Payment Entry', { orderBy: 'posting_date desc', limit: 400 });

  const { insert, update, saving } = useSave('Customer');
  const paySave = useSave('Payment Entry');

  const [tab, setTab] = useState<'directory' | 'ageing' | 'payments'>('directory');
  const [query, setQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState<'ALL' | 'Credit Customers' | 'Cash Customers'>('ALL');
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [payModalCust, setPayModalCust] = useState<CustomerDoc | null>(null);

  const [newForm, setNewForm] = useState({
    customer_name: '',
    arabic_name: '',
    customer_group: 'Credit Customers' as CustomerDoc['customer_group'],
    contact_person: '',
    mobile_no: '+974 ',
    email_id: '',
    address_display: 'Doha, Qatar',
    cr_number: '',
    credit_limit: '100000',
    credit_days: '30',
    payment_terms: 'Net 30 Days',
  });

  const [payForm, setPayForm] = useState({
    invoice_name: '',
    paid_amount: '',
    mode_of_payment: 'Bank Transfer' as ModeOfPayment,
    reference_no: '',
    posting_date: referenceDate,
  });

  const scopedInvoices = useMemo(
    () => allInvoices.filter((i) => matchesDivision(i.division)),
    [allInvoices, matchesDivision]
  );

  const scopedPayments = useMemo(
    () => allPayments.filter((p) => matchesDivision(p.division)),
    [allPayments, matchesDivision]
  );

  const filteredCustomers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return customers.filter((c) => {
      if (groupFilter !== 'ALL' && c.customer_group !== groupFilter) return false;
      if (!q) return true;
      return (
        c.customer_name.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        (c.cr_number || '').toLowerCase().includes(q) ||
        c.contact_person.toLowerCase().includes(q)
      );
    });
  }, [customers, groupFilter, query]);

  const ageingRows = useMemo(
    () => computeReceivablesAgeing(customers, scopedInvoices, referenceDate),
    [customers, scopedInvoices, referenceDate]
  );

  const ageingTotals = useMemo(
    () =>
      ageingRows.reduce(
        (a, r) => ({
          b0_30: a.b0_30 + r.b0_30,
          b31_60: a.b31_60 + r.b31_60,
          b61_90: a.b61_90 + r.b61_90,
          b90_plus: a.b90_plus + r.b90_plus,
          total: a.total + r.total,
        }),
        { b0_30: 0, b31_60: 0, b61_90: 0, b90_plus: 0, total: 0 }
      ),
    [ageingRows]
  );

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.name === selectedName) || null,
    [customers, selectedName]
  );

  const selectedEval = useMemo(
    () => (selectedCustomer ? evaluateCustomerCredit(selectedCustomer, allInvoices, 0, referenceDate) : null),
    [selectedCustomer, allInvoices, referenceDate]
  );

  const blockedCount = useMemo(
    () =>
      customers.filter(
        (c) =>
          c.customer_group === 'Credit Customers' &&
          evaluateCustomerCredit(c, allInvoices, 0, referenceDate).blocked
      ).length,
    [customers, allInvoices, referenceDate]
  );

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newForm.customer_name.trim()) return;
    const isCash = newForm.customer_group === 'Cash Customers';
    const created = await insert({
      docstatus: 0,
      customer_name: newForm.customer_name.trim(),
      arabic_name: newForm.arabic_name.trim() || undefined,
      customer_type: 'Company',
      customer_group: newForm.customer_group,
      territory: 'Doha, Qatar',
      contact_person: newForm.contact_person.trim() || 'Accounts',
      mobile_no: newForm.mobile_no.trim(),
      email_id: newForm.email_id.trim(),
      address_display: newForm.address_display.trim() || 'Doha, Qatar',
      cr_number: newForm.cr_number.trim() || undefined,
      credit_days: isCash ? 0 : Number(newForm.credit_days) || 30,
      payment_terms: isCash ? 'Cash on Delivery' : newForm.payment_terms.trim() || 'Net 30 Days',
      credit_limits: isCash ? [] : [{ company: COMPANY_NAME, credit_limit: Number(newForm.credit_limit) || 0 }],
      default_print_lang: 'bilingual',
      credit_approved: false,
    });
    setNewOpen(false);
    setSelectedName(created.name);
    notify(`Customer ${created.customer_name} created.`, 'success');
  };

  const attachKyc = async (
    cust: CustomerDoc,
    field: 'cr_copy' | 'computer_card' | 'signatory_qid' | 'credit_application',
    file: FileAttachment
  ) => {
    await update(cust.name, { [field]: file } as Partial<CustomerDoc>);
    notify(`Uploaded ${file.file_name} for ${cust.customer_name}.`, 'success');
  };

  const openPaymentModal = (cust: CustomerDoc) => {
    const openInv = allInvoices.find(
      (i) => i.customer === cust.name && !i.is_return && i.docstatus !== 2 && i.outstanding_amount > 0.01
    );
    setPayModalCust(cust);
    setPayForm({
      invoice_name: openInv?.name || '',
      paid_amount: openInv ? String(openInv.outstanding_amount) : '',
      mode_of_payment: 'Bank Transfer',
      reference_no: '',
      posting_date: referenceDate,
    });
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalCust || !payForm.invoice_name) {
      notify('Select an unpaid invoice.', 'error');
      return;
    }
    const inv = allInvoices.find((i) => i.name === payForm.invoice_name);
    const amt = Number(payForm.paid_amount) || 0;
    if (!inv || amt <= 0) {
      notify('Enter a valid payment amount.', 'error');
      return;
    }
    const alloc = Math.min(amt, inv.outstanding_amount);
    await paySave.insert({
      docstatus: 1,
      payment_type: 'Receive',
      party_type: 'Customer',
      party: payModalCust.name,
      party_name: payModalCust.customer_name,
      posting_date: payForm.posting_date || referenceDate,
      paid_amount: alloc,
      mode_of_payment: payForm.mode_of_payment,
      reference_no: payForm.reference_no.trim() || `REF-${Date.now().toString().slice(-4)}`,
      division: inv.division,
      references: [{ reference_doctype: 'Sales Invoice', reference_name: inv.name, allocated_amount: alloc }],
    });
    setPayModalCust(null);
    notify(`Recorded ${formatQAR(alloc)} payment against ${inv.name}. Credit checks recalculated.`, 'success');
  };

  const exportAgeingCsv = () => {
    downloadCsv(
      ['Customer ID', 'Customer Name', '0-30 Days', '31-60 Days', '61-90 Days', '90+ Days', 'Total QAR'],
      ageingRows.map((r) => [r.party, r.partyName, r.b0_30, r.b31_60, r.b61_90, r.b90_plus, r.total]),
      `PASCO_Receivables_Ageing_${referenceDate}.csv`
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Customers & Credit Control"
        subtitle="Shared master directory across all five divisions with Qatar 4-document KYC and automatic credit blocking."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={exportAgeingCsv}>
              <Download className="w-3.5 h-3.5" />
              Export Ageing
            </Button>
            <Button variant="primary" size="sm" onClick={() => setNewOpen(true)}>
              <Plus className="w-3.5 h-3.5" />
              New Customer
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard label="Total customers" value={customers.length} sub={`${customers.filter((c) => c.customer_group === 'Credit Customers').length} credit accounts`} />
        <KpiCard label="Credit blocked" value={blockedCount} sub="Missing KYC, limit or overdue" tone={blockedCount > 0 ? 'urgent' : 'success'} />
        <KpiCard label="Total receivables (QAR)" value={formatQAR(ageingTotals.total, false)} sub="Filtered by global division" />
        <KpiCard label="90+ days overdue (QAR)" value={formatQAR(ageingTotals.b90_plus, false)} tone={ageingTotals.b90_plus > 0 ? 'urgent' : 'default'} sub="Immediate collection priority" />
      </div>

      <SubTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'directory', label: 'Customer Directory', count: filteredCustomers.length },
          { id: 'ageing', label: 'Receivables Ageing', count: ageingRows.length },
          { id: 'payments', label: 'Payment Entries', count: scopedPayments.length },
        ]}
      />

      {tab === 'directory' && (
        <Card
          title="Master Customer List"
          action={
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search customer, CR…"
                  className="pl-8 pr-3 py-1.5 text-[12px] rounded-lg border border-[#E4E4E7] bg-white w-52 focus:border-[#B3121F] outline-none"
                />
              </div>
              <select
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value as typeof groupFilter)}
                className="text-[12px] rounded-lg border border-[#E4E4E7] bg-white px-2.5 py-1.5 focus:border-[#B3121F] outline-none"
              >
                <option value="ALL">All groups</option>
                <option value="Credit Customers">Credit Customers</option>
                <option value="Cash Customers">Cash Customers</option>
              </select>
            </div>
          }
          noPad
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-3">Group / Terms</th>
                  <th className="py-2.5 px-3">KYC Docs</th>
                  <th className="py-2.5 px-3 text-right">Credit Limit</th>
                  <th className="py-2.5 px-3 text-right">Outstanding</th>
                  <th className="py-2.5 px-3">Credit Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {filteredCustomers.map((c) => {
                  const ev = evaluateCustomerCredit(c, allInvoices, 0, referenceDate);
                  const limit = getCustomerCreditLimit(c);
                  const isCash = c.customer_group === 'Cash Customers';
                  const docsDone = 4 - ev.docsMissing.length;
                  return (
                    <tr key={c.name} className="hover:bg-zinc-50/70">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-zinc-900">{c.customer_name}</div>
                        <div className="text-[11px] text-zinc-500 amount-num">
                          {c.name} · {c.contact_person} · {c.mobile_no}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="text-zinc-800">{isCash ? 'Cash' : 'Credit'}</div>
                        <div className="text-[11px] text-zinc-500">{c.payment_terms}</div>
                      </td>
                      <td className="py-3 px-3">
                        {isCash ? (
                          <span className="text-[12px] text-zinc-400">N/A</span>
                        ) : (
                          <StatusIndicator
                            label={`${docsDone}/4 attached`}
                            tone={docsDone === 4 ? 'success' : 'danger'}
                          />
                        )}
                      </td>
                      <td className="py-3 px-3 text-right amount-num text-zinc-700">
                        {isCash ? '—' : formatQAR(limit)}
                      </td>
                      <td className="py-3 px-3 text-right amount-num font-semibold text-zinc-900">
                        {formatQAR(ev.currentOutstanding)}
                      </td>
                      <td className="py-3 px-3">
                        {isCash ? (
                          <StatusIndicator label="Pay on delivery" tone="info" />
                        ) : ev.blocked ? (
                          <StatusIndicator label="Blocked" tone="danger" />
                        ) : (
                          <StatusIndicator label="Clear" tone="success" />
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        {ev.currentOutstanding > 0.01 && can('record_payment') && (
                          <Button variant="outline" size="xs" onClick={() => openPaymentModal(c)}>
                            <Wallet className="w-3 h-3" />
                            Pay
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => openPrint({ type: 'statement_of_account', customer: c.name })}
                        >
                          <Printer className="w-3 h-3" />
                          SOA
                        </Button>
                        <Button variant="secondary" size="xs" onClick={() => setSelectedName(c.name)}>
                          KYC &amp; Credit
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'ageing' && (
        <Card title="Receivables Ageing (0–30 / 31–60 / 61–90 / 90+ Days)" noPad>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-3 text-right">0–30 Days</th>
                  <th className="py-2.5 px-3 text-right">31–60 Days</th>
                  <th className="py-2.5 px-3 text-right">61–90 Days</th>
                  <th className="py-2.5 px-3 text-right">90+ Days</th>
                  <th className="py-2.5 px-4 text-right">Total Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {ageingRows.map((r) => (
                  <tr key={r.party} className="hover:bg-zinc-50/70">
                    <td className="py-3 px-4 font-semibold text-zinc-900">{r.partyName}</td>
                    <td className="py-3 px-3 text-right amount-num">{r.b0_30 ? formatQAR(r.b0_30, false) : '—'}</td>
                    <td className="py-3 px-3 text-right amount-num">{r.b31_60 ? formatQAR(r.b31_60, false) : '—'}</td>
                    <td className="py-3 px-3 text-right amount-num text-amber-700">{r.b61_90 ? formatQAR(r.b61_90, false) : '—'}</td>
                    <td className="py-3 px-3 text-right amount-num font-semibold text-[#B3121F]">
                      {r.b90_plus ? formatQAR(r.b90_plus, false) : '—'}
                    </td>
                    <td className="py-3 px-4 text-right amount-num font-bold text-zinc-900">{formatQAR(r.total)}</td>
                  </tr>
                ))}
                <tr className="bg-zinc-100 font-bold">
                  <td className="py-3 px-4">Total</td>
                  <td className="py-3 px-3 text-right amount-num">{formatQAR(ageingTotals.b0_30, false)}</td>
                  <td className="py-3 px-3 text-right amount-num">{formatQAR(ageingTotals.b31_60, false)}</td>
                  <td className="py-3 px-3 text-right amount-num">{formatQAR(ageingTotals.b61_90, false)}</td>
                  <td className="py-3 px-3 text-right amount-num text-[#B3121F]">{formatQAR(ageingTotals.b90_plus, false)}</td>
                  <td className="py-3 px-4 text-right amount-num">{formatQAR(ageingTotals.total)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'payments' && (
        <Card title="Manual Payment Entries (Releases Credit Blocks Automatically)" noPad>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  <th className="py-2.5 px-4">Entry No.</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Customer</th>
                  <th className="py-2.5 px-3">Allocated Invoices</th>
                  <th className="py-2.5 px-3">Method &amp; Ref</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {scopedPayments.map((p) => (
                  <tr key={p.name} className="hover:bg-zinc-50/70">
                    <td className="py-3 px-4 font-semibold amount-num">{p.name}</td>
                    <td className="py-3 px-3 amount-num text-zinc-600">{formatDate(p.posting_date)}</td>
                    <td className="py-3 px-3 font-medium text-zinc-900">{p.party_name}</td>
                    <td className="py-3 px-3 text-[12px] text-zinc-600 amount-num">
                      {p.references.map((r) => r.reference_name).join(', ')}
                    </td>
                    <td className="py-3 px-3 text-[12px] text-zinc-600">
                      {p.mode_of_payment} · <span className="amount-num">{p.reference_no}</span>
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-green-700 amount-num">
                      {formatQAR(p.paid_amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* KYC & Credit Drawer */}
      <Drawer
        open={Boolean(selectedCustomer)}
        onClose={() => setSelectedName(null)}
        title={selectedCustomer?.customer_name || ''}
        subtitle={selectedCustomer ? `${selectedCustomer.name} · ${selectedCustomer.customer_group}` : ''}
        footer={
          selectedCustomer && (
            <>
              <Button
                variant="outline"
                onClick={() => openPrint({ type: 'statement_of_account', customer: selectedCustomer.name })}
              >
                <Printer className="w-3.5 h-3.5" />
                Print SOA
              </Button>
              <Button variant="primary" onClick={() => setSelectedName(null)}>
                Done
              </Button>
            </>
          )
        }
      >
        {selectedCustomer && selectedEval && (
          <div className="space-y-5">
            {/* Live 4-check status banner */}
            {selectedCustomer.customer_group === 'Credit Customers' && (
              <div
                className={`rounded-xl border p-4 ${
                  selectedEval.blocked
                    ? 'bg-red-50 border-red-200 text-red-950'
                    : 'bg-green-50 border-green-200 text-green-950'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-[13.5px]">
                  {selectedEval.blocked ? (
                    <ShieldAlert className="w-4 h-4 text-[#B3121F]" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 text-green-700" />
                  )}
                  <span>
                    {selectedEval.blocked
                      ? 'Credit Blocked — Cannot issue credit invoices without resolving or manager override'
                      : 'All 4 Credit Checks Passed — Account Clear'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3 text-[12px]">
                  {[
                    { label: '4 Mandatory KYC Documents', ok: selectedEval.docsMissing.length === 0 },
                    { label: 'Manager-Approved Terms', ok: !selectedEval.termsUnapproved },
                    {
                      label: `Within Limit (${formatQAR(selectedEval.currentOutstanding, false)} / ${formatQAR(selectedEval.creditLimit, false)})`,
                      ok: !selectedEval.amountExceeded,
                    },
                    {
                      label: `Within ${selectedCustomer.credit_days}d Time Limit (oldest ${selectedEval.oldestUnpaidDays}d)`,
                      ok: !selectedEval.daysExceeded,
                    },
                  ].map((chk) => (
                    <div key={chk.label} className="flex items-center gap-1.5">
                      {chk.ok ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-green-700 shrink-0" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-[#B3121F] shrink-0" />
                      )}
                      <span>{chk.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 4 Mandatory KYC Upload Slots */}
            {selectedCustomer.customer_group === 'Credit Customers' && (
              <div>
                <h4 className="text-[12px] font-bold uppercase tracking-wider text-zinc-700 mb-2.5">
                  Mandatory Qatar Company KYC Documents
                </h4>
                <div className="space-y-2.5">
                  {(
                    [
                      { key: 'cr_copy', label: '1. Commercial Registration (CR)', expKey: 'cr_expiry' },
                      { key: 'computer_card', label: '2. Computer Card (Establishment ID)', expKey: 'computer_card_expiry' },
                      { key: 'signatory_qid', label: '3. Authorised Signatory QID', expKey: 'signatory_qid_expiry' },
                      { key: 'credit_application', label: '4. Signed Credit Application', expKey: null },
                    ] as const
                  ).map((slot) => {
                    const file = selectedCustomer[slot.key];
                    const expVal = slot.expKey ? selectedCustomer[slot.expKey] || '' : '';
                    const expBand = slot.expKey ? getExpiryBand(expVal, referenceDate) : null;
                    return (
                      <div
                        key={slot.key}
                        className="border border-[#E4E4E7] rounded-lg p-3 flex flex-col gap-2 bg-zinc-50/50"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-[12.5px] font-semibold text-zinc-900">{slot.label}</span>
                          <FileAttachButton
                            compact
                            file={file}
                            uploadedBy={activeUser?.full_name || 'Staff'}
                            onAttach={(f) => attachKyc(selectedCustomer, slot.key, f)}
                          />
                        </div>
                        {slot.expKey && (
                          <div className="flex items-center gap-2 text-[11.5px]">
                            <span className="text-zinc-500">Expiry date:</span>
                            <input
                              type="date"
                              value={expVal}
                              onChange={(e) =>
                                update(selectedCustomer.name, { [slot.expKey]: e.target.value } as Partial<CustomerDoc>)
                              }
                              className="border border-[#E4E4E7] rounded px-2 py-0.5 bg-white text-[11.5px]"
                            />
                            {expBand && expBand.band !== 'none' && expBand.band !== 'ok' && (
                              <span className="text-[#B3121F] font-semibold">
                                {expBand.band === 'expired' ? 'Expired' : `${expBand.daysLeft}d left`}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Credit Limit & Manager Approval */}
            {selectedCustomer.customer_group === 'Credit Customers' && (
              <div className="border border-[#E4E4E7] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-[12px] font-bold uppercase tracking-wider text-zinc-700">
                    Credit Limit &amp; Manager Approval
                  </h4>
                  <StatusIndicator
                    label={selectedCustomer.credit_approved ? 'Approved' : 'Pending approval'}
                    tone={selectedCustomer.credit_approved ? 'success' : 'warning'}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={LABEL_CLS}>Credit Limit (QAR)</label>
                    <input
                      type="number"
                      min="0"
                      disabled={!can('approve_credit_terms')}
                      defaultValue={getCustomerCreditLimit(selectedCustomer)}
                      key={`lim-${selectedCustomer.name}-${getCustomerCreditLimit(selectedCustomer)}`}
                      onBlur={(e) =>
                        update(selectedCustomer.name, {
                          credit_limits: [{ company: COMPANY_NAME, credit_limit: Number(e.target.value) || 0 }],
                        })
                      }
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Credit Days</label>
                    <input
                      type="number"
                      min="0"
                      disabled={!can('approve_credit_terms')}
                      defaultValue={selectedCustomer.credit_days}
                      key={`days-${selectedCustomer.name}-${selectedCustomer.credit_days}`}
                      onBlur={(e) => {
                        const d = Number(e.target.value) || 30;
                        update(selectedCustomer.name, { credit_days: d, payment_terms: `Net ${d} Days` });
                      }}
                      className={INPUT_CLS}
                    />
                  </div>
                </div>
                {can('approve_credit_terms') && (
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-zinc-500">
                      {selectedCustomer.credit_approved_by
                        ? `Approved by ${selectedCustomer.credit_approved_by} on ${formatDate(selectedCustomer.credit_approved_on)}`
                        : 'Requires Managing Director or Accounts Manager sign-off'}
                    </span>
                    <Button
                      variant={selectedCustomer.credit_approved ? 'outline' : 'primary'}
                      size="sm"
                      disabled={saving}
                      onClick={async () => {
                        const next = !selectedCustomer.credit_approved;
                        await update(selectedCustomer.name, {
                          credit_approved: next,
                          credit_approved_by: next ? activeUser?.full_name : undefined,
                          credit_approved_on: next ? referenceDate : undefined,
                        });
                        notify(
                          next ? `Credit terms approved for ${selectedCustomer.customer_name}.` : 'Credit approval revoked.',
                          next ? 'success' : 'warning'
                        );
                      }}
                    >
                      {selectedCustomer.credit_approved ? 'Revoke Approval' : 'Approve Credit Terms'}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* New Customer Modal */}
      <Modal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="New Customer"
        subtitle="Shared across all five PASCO divisions."
        footer={
          <>
            <Button variant="outline" onClick={() => setNewOpen(false)}>Cancel</Button>
            <Button variant="primary" disabled={saving} onClick={handleCreateCustomer}>
              {saving ? 'Creating…' : 'Create Customer'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleCreateCustomer} className="space-y-3">
          <div>
            <label className={LABEL_CLS}>Customer Name (English) *</label>
            <input type="text" required value={newForm.customer_name} onChange={(e) => setNewForm({ ...newForm, customer_name: e.target.value })} className={INPUT_CLS} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={LABEL_CLS}>Arabic Name (optional)</label>
              <input type="text" dir="rtl" value={newForm.arabic_name} onChange={(e) => setNewForm({ ...newForm, arabic_name: e.target.value })} className={`${INPUT_CLS} font-arabic`} />
            </div>
            <div>
              <label className={LABEL_CLS}>Customer Group</label>
              <select value={newForm.customer_group} onChange={(e) => setNewForm({ ...newForm, customer_group: e.target.value as CustomerDoc['customer_group'] })} className={SELECT_CLS}>
                <option value="Credit Customers">Credit Customers</option>
                <option value="Cash Customers">Cash Customers</option>
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Contact Person</label>
              <input type="text" value={newForm.contact_person} onChange={(e) => setNewForm({ ...newForm, contact_person: e.target.value })} className={INPUT_CLS} />
            </div>
            <div>
              <label className={LABEL_CLS}>CR Number</label>
              <input type="text" value={newForm.cr_number} onChange={(e) => setNewForm({ ...newForm, cr_number: e.target.value })} className={INPUT_CLS} />
            </div>
            <div>
              <label className={LABEL_CLS}>Mobile No.</label>
              <input type="text" value={newForm.mobile_no} onChange={(e) => setNewForm({ ...newForm, mobile_no: e.target.value })} className={INPUT_CLS} />
            </div>
            <div>
              <label className={LABEL_CLS}>Email</label>
              <input type="email" value={newForm.email_id} onChange={(e) => setNewForm({ ...newForm, email_id: e.target.value })} className={INPUT_CLS} />
            </div>
            {newForm.customer_group === 'Credit Customers' && (
              <>
                <div>
                  <label className={LABEL_CLS}>Requested Credit Limit (QAR)</label>
                  <input type="number" value={newForm.credit_limit} onChange={(e) => setNewForm({ ...newForm, credit_limit: e.target.value })} className={INPUT_CLS} />
                </div>
                <div>
                  <label className={LABEL_CLS}>Credit Days</label>
                  <input type="number" value={newForm.credit_days} onChange={(e) => setNewForm({ ...newForm, credit_days: e.target.value, payment_terms: `Net ${e.target.value} Days` })} className={INPUT_CLS} />
                </div>
              </>
            )}
          </div>
          <div>
            <label className={LABEL_CLS}>Address</label>
            <input type="text" value={newForm.address_display} onChange={(e) => setNewForm({ ...newForm, address_display: e.target.value })} className={INPUT_CLS} />
          </div>
        </form>
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(payModalCust)}
        onClose={() => setPayModalCust(null)}
        title={`Record Payment Entry — ${payModalCust?.customer_name || ''}`}
        subtitle="Manual ERP payment allocation (works without Tally link)."
        footer={
          <>
            <Button variant="outline" onClick={() => setPayModalCust(null)}>Cancel</Button>
            <Button variant="primary" disabled={paySave.saving} onClick={handleRecordPayment}>
              {paySave.saving ? 'Posting…' : 'Post Payment'}
            </Button>
          </>
        }
      >
        {payModalCust && (
          <form onSubmit={handleRecordPayment} className="space-y-3">
            <div>
              <label className={LABEL_CLS}>Against Sales Invoice</label>
              <select
                value={payForm.invoice_name}
                onChange={(e) => {
                  const inv = allInvoices.find((i) => i.name === e.target.value);
                  setPayForm({
                    ...payForm,
                    invoice_name: e.target.value,
                    paid_amount: inv ? String(inv.outstanding_amount) : '',
                  });
                }}
                className={SELECT_CLS}
              >
                {allInvoices
                  .filter((i) => i.customer === payModalCust.name && !i.is_return && i.docstatus !== 2 && i.outstanding_amount > 0.01)
                  .map((i) => (
                    <option key={i.name} value={i.name}>
                      {i.name} — Due {formatQAR(i.outstanding_amount)}
                    </option>
                  ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Amount Received (QAR)</label>
                <input type="number" step="0.01" min="0.01" value={payForm.paid_amount} onChange={(e) => setPayForm({ ...payForm, paid_amount: e.target.value })} className={INPUT_CLS} />
              </div>
              <div>
                <label className={LABEL_CLS}>Payment Date</label>
                <input type="date" value={payForm.posting_date} onChange={(e) => setPayForm({ ...payForm, posting_date: e.target.value })} className={INPUT_CLS} />
              </div>
              <div>
                <label className={LABEL_CLS}>Mode of Payment</label>
                <select value={payForm.mode_of_payment} onChange={(e) => setPayForm({ ...payForm, mode_of_payment: e.target.value as ModeOfPayment })} className={SELECT_CLS}>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cheque">Cheque</option>
                  <option value="Cash">Cash</option>
                  <option value="Card">Card</option>
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Bank / Cheque Reference</label>
                <input type="text" value={payForm.reference_no} onChange={(e) => setPayForm({ ...payForm, reference_no: e.target.value })} placeholder="e.g. QNB-88241" className={INPUT_CLS} />
              </div>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
