import React, { useMemo, useState } from 'react';
import { Download, FileCode2, FileSpreadsheet, CheckCircle2 } from 'lucide-react';
import { useSession } from '../context/AppSessionContext';
import { dataService, useList } from '../services/dataService';
import { DIVISION_NAMES } from '../types/erpnext';
import {
  downloadCsv,
  exportTallyPrimeCsv,
  exportTallyPrimeXml,
  formatDateTime,
  formatQAR,
} from '../utils/erpHelpers';
import {
  Button,
  Card,
  DivisionText,
  KpiCard,
  PageHeader,
  StatusIndicator,
  SubTabs,
} from '../components/ui/Primitives';

export function ReportsTallyView() {
  const { company, referenceDate, matchesDivision, can, notify } = useSession();

  const { data: quotations } = useList('Quotation', { limit: 400 });
  const { data: salesInvoices } = useList('Sales Invoice', { limit: 400 });
  const { data: purchaseInvoices } = useList('Purchase Invoice', { limit: 400 });
  const { data: payments } = useList('Payment Entry', { limit: 400 });
  const { data: batches } = useList('Tally Export Batch', { orderBy: 'exported_at desc', limit: 100 });
  const { data: categories } = useList('Work Category', { limit: 100 });

  const [tab, setTab] = useState<'tally' | 'divisions' | 'categories'>('tally');
  const [exporting, setExporting] = useState(false);

  const unexported = useMemo(() => {
    const s = salesInvoices.filter(
      (i) => matchesDivision(i.division) && i.docstatus === 1 && !i.tally_exported_batch
    );
    const p = purchaseInvoices.filter(
      (i) => matchesDivision(i.division) && i.docstatus !== 2 && !i.tally_exported_batch
    );
    const r = payments.filter(
      (i) => matchesDivision(i.division) && i.docstatus === 1 && !i.tally_exported_batch
    );
    const total =
      s.reduce((a, i) => a + i.grand_total, 0) +
      p.reduce((a, i) => a + i.grand_total, 0) +
      r.reduce((a, i) => a + i.paid_amount, 0);
    return { s, p, r, count: s.length + p.length + r.length, total };
  }, [salesInvoices, purchaseInvoices, payments, matchesDivision]);

  const handleTallyExport = async (format: 'XML' | 'CSV') => {
    if (!company || unexported.count === 0) {
      notify('No new unexported vouchers in current scope.', 'info');
      return;
    }
    setExporting(true);
    try {
      const fileName =
        format === 'XML'
          ? exportTallyPrimeXml(company, unexported.s, unexported.p, unexported.r)
          : exportTallyPrimeCsv(company, unexported.s, unexported.p, unexported.r);
      await dataService.callMethod('pasco.api.stamp_tally_batch', {
        format,
        file_name: fileName,
        total_value: Math.round(unexported.total * 100) / 100,
        sales_invoices: unexported.s.map((i) => i.name),
        purchase_invoices: unexported.p.map((i) => i.name),
        payments: unexported.r.map((i) => i.name),
      });
      notify(`Exported ${unexported.count} voucher(s) to ${fileName} and stamped batch to prevent duplicates.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Export failed', 'error');
    } finally {
      setExporting(false);
    }
  };

  const divisionSummary = useMemo(
    () =>
      DIVISION_NAMES.filter((d) => matchesDivision(d)).map((div) => {
        const qVal = quotations
          .filter((q) => q.division === div && q.docstatus !== 2)
          .reduce((a, q) => a + q.grand_total, 0);
        const sInvs = salesInvoices.filter((i) => i.division === div && !i.is_return && i.docstatus !== 2);
        const billed = sInvs.reduce((a, i) => a + i.grand_total, 0);
        const collected = sInvs.reduce((a, i) => a + i.paid_amount, 0);
        const due = sInvs.reduce((a, i) => a + i.outstanding_amount, 0);
        const purchases = purchaseInvoices
          .filter((p) => p.division === div && p.docstatus !== 2)
          .reduce((a, p) => a + p.grand_total, 0);
        return { div, qVal, billed, collected, due, purchases };
      }),
    [quotations, salesInvoices, purchaseInvoices, matchesDivision]
  );

  const categorySummary = useMemo(() => {
    const map = new Map<string, { name: string; division: string; quoted: number; invoiced: number; lineCount: number }>();
    categories.forEach((c) => {
      if (matchesDivision(c.division)) {
        map.set(c.category_name, { name: c.category_name, division: c.division, quoted: 0, invoiced: 0, lineCount: 0 });
      }
    });
    quotations
      .filter((q) => matchesDivision(q.division) && q.docstatus !== 2)
      .forEach((q) => {
        q.items.forEach((l) => {
          if (!l.work_category) return;
          const row = map.get(l.work_category) || { name: l.work_category, division: q.division, quoted: 0, invoiced: 0, lineCount: 0 };
          row.quoted += l.amount || l.qty * l.rate;
          row.lineCount += 1;
          map.set(l.work_category, row);
        });
      });
    salesInvoices
      .filter((i) => matchesDivision(i.division) && !i.is_return && i.docstatus !== 2)
      .forEach((i) => {
        i.items.forEach((l) => {
          if (!l.work_category) return;
          const row = map.get(l.work_category) || { name: l.work_category, division: i.division, quoted: 0, invoiced: 0, lineCount: 0 };
          row.invoiced += l.amount || l.qty * l.rate;
          map.set(l.work_category, row);
        });
      });
    return Array.from(map.values()).sort((a, b) => b.quoted + b.invoiced - (a.quoted + a.invoiced));
  }, [categories, quotations, salesInvoices, matchesDivision]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports & TallyPrime Export"
        subtitle="Accounting stays in TallyPrime. Export one-way XML/CSV voucher batches with automatic duplicate stamping."
      />

      <SubTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'tally', label: 'TallyPrime One-Way Export', count: unexported.count },
          { id: 'divisions', label: 'Division Performance', count: divisionSummary.length },
          { id: 'categories', label: 'Sales by Work Category', count: categorySummary.length },
        ]}
      />

      {tab === 'tally' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <KpiCard label="Unexported Sales Invoices" value={unexported.s.length} tone={unexported.s.length > 0 ? 'info' : 'default'} />
            <KpiCard label="Unexported Purchase Inv." value={unexported.p.length} />
            <KpiCard label="Unexported Receipts" value={unexported.r.length} />
            <KpiCard label="Batch Total (QAR)" value={formatQAR(unexported.total, false)} sub="Stamped once exported" />
          </div>

          <Card
            title="Push New Vouchers to TallyPrime"
            subtitle="Only records not previously stamped with a Tally batch ID are included to guarantee zero duplicate entries."
            action={
              can('export_tally') ? (
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={exporting || unexported.count === 0}
                    onClick={() => handleTallyExport('CSV')}
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Export Excel CSV
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={exporting || unexported.count === 0}
                    onClick={() => handleTallyExport('XML')}
                  >
                    <FileCode2 className="w-3.5 h-3.5" />
                    Export TallyPrime XML
                  </Button>
                </div>
              ) : (
                <StatusIndicator label="Accounts Manager role required" tone="neutral" />
              )
            }
          >
            {unexported.count === 0 ? (
              <div className="py-6 text-center text-[13px] text-green-700 flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                All submitted invoices and payment entries are already exported to TallyPrime.
              </div>
            ) : (
              <p className="text-[13px] text-zinc-600">
                Ready to export <strong>{unexported.s.length}</strong> sales invoice(s),{' '}
                <strong>{unexported.p.length}</strong> purchase invoice(s), and{' '}
                <strong>{unexported.r.length}</strong> payment receipt(s) totaling{' '}
                <strong className="amount-num">{formatQAR(unexported.total)}</strong>.
              </p>
            )}
          </Card>

          <Card title="Export Batch History" noPad>
            <table className="w-full text-left border-collapse text-[12.5px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                  <th className="py-2.5 px-4">Batch ID</th>
                  <th className="py-2.5 px-3">Exported At</th>
                  <th className="py-2.5 px-3">By</th>
                  <th className="py-2.5 px-3">Format</th>
                  <th className="py-2.5 px-3">Vouchers (SI / PI / PE)</th>
                  <th className="py-2.5 px-4 text-right">Total Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {batches.map((b) => (
                  <tr key={b.name}>
                    <td className="py-2.5 px-4 font-semibold amount-num">{b.name}</td>
                    <td className="py-2.5 px-3 amount-num text-zinc-600">{formatDateTime(b.exported_at)}</td>
                    <td className="py-2.5 px-3">{b.exported_by}</td>
                    <td className="py-2.5 px-3">{b.format}</td>
                    <td className="py-2.5 px-3 amount-num text-zinc-600">
                      {b.sales_invoice_count} / {b.purchase_invoice_count} / {b.payment_count}
                    </td>
                    <td className="py-2.5 px-4 text-right font-semibold amount-num">{formatQAR(b.total_value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {tab === 'divisions' && (
        <Card
          title="Division Performance Summary"
          action={
            <Button
              variant="outline"
              size="xs"
              onClick={() =>
                downloadCsv(
                  ['Division', 'Quoted QAR', 'Invoiced QAR', 'Collected QAR', 'Receivables QAR', 'Purchases QAR'],
                  divisionSummary.map((d) => [d.div, d.qVal, d.billed, d.collected, d.due, d.purchases]),
                  `PASCO_Division_Summary_${referenceDate}.csv`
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
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                  <th className="py-2.5 px-4">Division</th>
                  <th className="py-2.5 px-3 text-right">Quoted</th>
                  <th className="py-2.5 px-3 text-right">Invoiced</th>
                  <th className="py-2.5 px-3 text-right">Collected</th>
                  <th className="py-2.5 px-3 text-right">Receivables</th>
                  <th className="py-2.5 px-4 text-right">Purchases</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {divisionSummary.map((r) => (
                  <tr key={r.div}>
                    <td className="py-3 px-4"><DivisionText code={r.div} full /></td>
                    <td className="py-3 px-3 text-right amount-num">{formatQAR(r.qVal)}</td>
                    <td className="py-3 px-3 text-right amount-num font-semibold">{formatQAR(r.billed)}</td>
                    <td className="py-3 px-3 text-right amount-num text-green-700">{formatQAR(r.collected)}</td>
                    <td className="py-3 px-3 text-right amount-num text-[#B3121F] font-semibold">{formatQAR(r.due)}</td>
                    <td className="py-3 px-4 text-right amount-num text-zinc-700">{formatQAR(r.purchases)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'categories' && (
        <Card
          title="Quotations & Sales by Work Category"
          subtitle="Construction & Renovations + Facility Management work category breakdown"
          action={
            <Button
              variant="outline"
              size="xs"
              onClick={() =>
                downloadCsv(
                  ['Work Category', 'Division', 'Quoted QAR', 'Invoiced QAR'],
                  categorySummary.map((c) => [c.name, c.division, c.quoted, c.invoiced]),
                  `PASCO_Work_Categories_${referenceDate}.csv`
                )
              }
            >
              <Download className="w-3 h-3" />
              Export CSV
            </Button>
          }
          noPad
        >
          <table className="w-full text-left border-collapse text-[13px]">
            <thead>
              <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                <th className="py-2.5 px-4">Work Category</th>
                <th className="py-2.5 px-3">Division</th>
                <th className="py-2.5 px-3 text-right">Quoted (QAR)</th>
                <th className="py-2.5 px-4 text-right">Invoiced (QAR)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E4E7]">
              {categorySummary.map((c) => (
                <tr key={c.name}>
                  <td className="py-3 px-4 font-semibold text-zinc-900">{c.name}</td>
                  <td className="py-3 px-3"><DivisionText code={c.division} /></td>
                  <td className="py-3 px-3 text-right amount-num">{formatQAR(c.quoted)}</td>
                  <td className="py-3 px-4 text-right amount-num font-bold text-zinc-900">{formatQAR(c.invoiced)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
