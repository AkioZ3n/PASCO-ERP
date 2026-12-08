import React, { useMemo, useState } from 'react';
import {
  FileText,
  ClipboardCheck,
  Truck,
  AlertTriangle,
  Wallet,
  Package,
  ShieldAlert,
  CalendarClock,
  Check,
  X,
  ArrowUpRight,
} from 'lucide-react';
import { useSession } from '../context/AppSessionContext';
import { dataService, useList } from '../services/dataService';
import {
  daysBetween,
  evaluateCustomerCredit,
  formatDate,
  formatLongDate,
  formatQAR,
  getExpiryBand,
  getItemTotalStock,
} from '../utils/erpHelpers';
import { Button, Card, DivisionText, KpiCard, StatusIndicator } from '../components/ui/Primitives';

interface ApprovalItem {
  id: string;
  kind: 'lpo' | 'stock' | 'expense' | 'leave';
  title: string;
  subtitle: string;
  division: string;
  amountLabel: string;
  canAct: boolean;
  onApprove: () => Promise<void>;
  onReject: () => Promise<void>;
}

interface AlertItem {
  id: string;
  tone: 'danger' | 'warning' | 'info';
  title: string;
  detail: string;
  actionLabel: string;
  onAction: () => void;
}

export function OverviewView() {
  const {
    activeUser,
    referenceDate,
    matchesDivision,
    selectedDivision,
    selectedDivisionName,
    can,
    setActiveSection,
    notify,
  } = useSession();

  const [busyId, setBusyId] = useState<string | null>(null);

  const { data: quotations } = useList('Quotation', { limit: 300 });
  const { data: salesOrders } = useList('Sales Order', { limit: 300 });
  const { data: invoices } = useList('Sales Invoice', { limit: 400 });
  const { data: purchaseOrders } = useList('Purchase Order', { limit: 300 });
  const { data: items } = useList('Item', { limit: 400 });
  const { data: customers } = useList('Customer', { limit: 300 });
  const { data: stockRecons } = useList('Stock Reconciliation', { limit: 100 });
  const { data: expenses } = useList('Expense Claim', { limit: 200 });
  const { data: leaves } = useList('Leave Application', { limit: 200 });
  const { data: employees } = useList('Employee', { limit: 200 });
  const { data: fmContracts } = useList('Maintenance Contract', { limit: 100 });

  const firstName = (activeUser?.full_name || 'Aman').split(' ')[0];

  const kpis = useMemo(() => {
    const fQuotes = quotations.filter(
      (q) => matchesDivision(q.division) && q.docstatus !== 2 && ['Draft', 'Open', 'Replied'].includes(q.status)
    );
    const fPendingLpos = purchaseOrders.filter(
      (p) => matchesDivision(p.division) && p.docstatus !== 2 && p.workflow_state === 'Pending'
    );
    const fOrdersToDeliver = salesOrders.filter(
      (s) =>
        matchesDivision(s.division) &&
        s.docstatus === 1 &&
        (s.status === 'To Deliver and Bill' || s.status === 'To Deliver')
    );
    const fOpenInvs = invoices.filter(
      (i) => matchesDivision(i.division) && !i.is_return && i.docstatus !== 2 && i.outstanding_amount > 0.01
    );
    const fOverdue = fOpenInvs.filter(
      (i) => i.status === 'Overdue' || daysBetween(i.due_date, referenceDate) > 0
    );
    const receivables = fOpenInvs.reduce((a, i) => a + i.outstanding_amount, 0);
    const stockValue = items
      .filter((it) => matchesDivision(it.division) && it.is_stock_item)
      .reduce((a, it) => a + getItemTotalStock(it) * it.valuation_rate, 0);

    return {
      openQuotesCount: fQuotes.length,
      openQuotesVal: fQuotes.reduce((a, q) => a + q.grand_total, 0),
      pendingLposCount: fPendingLpos.length,
      pendingLposVal: fPendingLpos.reduce((a, p) => a + p.grand_total, 0),
      ordersToDeliverCount: fOrdersToDeliver.length,
      ordersToDeliverVal: fOrdersToDeliver.reduce((a, s) => a + s.grand_total, 0),
      overdueCount: fOverdue.length,
      overdueVal: fOverdue.reduce((a, i) => a + i.outstanding_amount, 0),
      receivables,
      openInvsCount: fOpenInvs.length,
      stockValue,
      stockItemCount: items.filter((it) => matchesDivision(it.division) && it.is_stock_item).length,
    };
  }, [quotations, purchaseOrders, salesOrders, invoices, items, matchesDivision, referenceDate]);

  const approvals = useMemo<ApprovalItem[]>(() => {
    const list: ApprovalItem[] = [];

    purchaseOrders
      .filter((p) => matchesDivision(p.division) && p.workflow_state === 'Pending' && p.docstatus !== 2)
      .forEach((po) => {
        list.push({
          id: `lpo-${po.name}`,
          kind: 'lpo',
          title: `LPO ${po.name} — ${po.supplier_name}`,
          subtitle: po.lpo_subject,
          division: po.division,
          amountLabel: formatQAR(po.grand_total),
          canAct: can('approve_lpo'),
          onApprove: async () => {
            await dataService.submitDoc('Purchase Order', po.name);
            notify(`Approved LPO ${po.name}. Ready to print.`, 'success');
          },
          onReject: async () => {
            await dataService.cancelDoc('Purchase Order', po.name);
            notify(`Rejected LPO ${po.name}.`, 'warning');
          },
        });
      });

    stockRecons
      .filter((sr) => sr.workflow_state === 'Pending' && sr.docstatus === 0)
      .forEach((sr) => {
        const varianceVal = sr.items.reduce((a, l) => a + l.variance_qty * l.valuation_rate, 0);
        list.push({
          id: `sr-${sr.name}`,
          kind: 'stock',
          title: `Stock Count ${sr.name} — ${sr.warehouse}`,
          subtitle: `${sr.items.length} item adjustment(s) · ${formatDate(sr.posting_date)}`,
          division: 'All',
          amountLabel: `${varianceVal >= 0 ? '+' : ''}${formatQAR(varianceVal)}`,
          canAct: can('approve_stock_adjustment'),
          onApprove: async () => {
            await dataService.callMethod('pasco.api.approve_stock_reconciliation', { name: sr.name });
            notify(`Stock reconciliation ${sr.name} approved and posted.`, 'success');
          },
          onReject: async () => {
            await dataService.updateDoc('Stock Reconciliation', sr.name, { workflow_state: 'Rejected' });
            notify(`Stock reconciliation ${sr.name} rejected.`, 'warning');
          },
        });
      });

    expenses
      .filter((ex) => matchesDivision(ex.division) && ex.status === 'Pending')
      .forEach((ex) => {
        list.push({
          id: `exp-${ex.name}`,
          kind: 'expense',
          title: `Expense ${ex.name} — ${ex.employee_name}`,
          subtitle: `${ex.expense_type} · ${ex.description}`,
          division: ex.division,
          amountLabel: formatQAR(ex.total_claimed_amount),
          canAct: can('approve_expense'),
          onApprove: async () => {
            await dataService.updateDoc('Expense Claim', ex.name, {
              status: 'Approved',
              docstatus: 1,
              approved_by: activeUser?.full_name,
              approved_on: referenceDate,
            });
            notify(`Approved expense ${ex.name}.`, 'success');
          },
          onReject: async () => {
            await dataService.updateDoc('Expense Claim', ex.name, { status: 'Rejected' });
            notify(`Rejected expense ${ex.name}.`, 'warning');
          },
        });
      });

    leaves
      .filter((lv) => matchesDivision(lv.division) && lv.status === 'Open')
      .forEach((lv) => {
        list.push({
          id: `lv-${lv.name}`,
          kind: 'leave',
          title: `Leave ${lv.name} — ${lv.employee_name}`,
          subtitle: `${lv.leave_type} · ${formatDate(lv.from_date)} to ${formatDate(lv.to_date)}`,
          division: lv.division,
          amountLabel: `${lv.total_leave_days} days`,
          canAct: can('approve_leave'),
          onApprove: async () => {
            await dataService.updateDoc('Leave Application', lv.name, {
              status: 'Approved',
              docstatus: 1,
              approved_by: activeUser?.full_name,
            });
            notify(`Approved leave ${lv.name}.`, 'success');
          },
          onReject: async () => {
            await dataService.updateDoc('Leave Application', lv.name, { status: 'Rejected' });
            notify(`Rejected leave ${lv.name}.`, 'warning');
          },
        });
      });

    return list;
  }, [purchaseOrders, stockRecons, expenses, leaves, matchesDivision, can, activeUser, referenceDate, notify]);

  const alerts = useMemo<AlertItem[]>(() => {
    const out: AlertItem[] = [];

    // 1. Credit blocked customers
    customers
      .filter((c) => c.customer_group === 'Credit Customers')
      .forEach((c) => {
        const evalRes = evaluateCustomerCredit(c, invoices, 0, referenceDate);
        if (evalRes.docsMissing.length > 0 || evalRes.daysExceeded || evalRes.termsUnapproved) {
          out.push({
            id: `cred-${c.name}`,
            tone: 'danger',
            title: `Credit Blocked — ${c.customer_name}`,
            detail: evalRes.reasons[0] || 'Check credit control documents.',
            actionLabel: 'Open customer',
            onAction: () => setActiveSection('customers'),
          });
        }
      });

    // 2. Customer CR / QID expiry within 30 days
    customers.forEach((c) => {
      const cr = getExpiryBand(c.cr_expiry, referenceDate);
      if (cr.band !== 'none' && cr.band !== 'ok') {
        out.push({
          id: `ccr-${c.name}`,
          tone: cr.band === 'expired' || cr.band === '7d' ? 'danger' : 'warning',
          title: `Customer CR ${cr.band === 'expired' ? 'Expired' : `Expiring in ${cr.daysLeft}d`} — ${c.customer_name}`,
          detail: `CR expiry date: ${formatDate(c.cr_expiry)}`,
          actionLabel: 'Update KYC',
          onAction: () => setActiveSection('customers'),
        });
      }
    });

    // 3. Employee QID / Passport / Licence expiry within 30 days
    employees
      .filter((e) => matchesDivision(e.division) && e.status === 'Active')
      .forEach((e) => {
        const checks: Array<{ label: string; date?: string }> = [
          { label: 'QID', date: e.qid_expiry },
          { label: 'Passport', date: e.passport_expiry },
          { label: 'Driving Licence', date: e.licence_expiry },
        ];
        checks.forEach((chk) => {
          const b = getExpiryBand(chk.date, referenceDate);
          if (b.band !== 'none' && b.band !== 'ok') {
            out.push({
              id: `emp-${e.name}-${chk.label}`,
              tone: b.band === 'expired' || b.band === '7d' ? 'danger' : 'warning',
              title: `${chk.label} ${b.band === 'expired' ? 'Expired' : `Due in ${b.daysLeft}d`} — ${e.employee_name}`,
              detail: `${e.division} · Expiry ${formatDate(chk.date)}`,
              actionLabel: 'View HR',
              onAction: () => setActiveSection('hr'),
            });
          }
        });
      });

    // 4. FM recurring invoices due within 10 days or contracts expiring
    fmContracts
      .filter((c) => matchesDivision(c.division) && c.status !== 'Expired')
      .forEach((c) => {
        const dueIn = daysBetween(referenceDate, c.next_billing_date);
        if (dueIn <= 10) {
          out.push({
            id: `fm-${c.name}`,
            tone: 'info',
            title: `FM Billing Due — ${c.customer_name}`,
            detail: `${c.name} (${c.period_type}) · ${formatQAR(c.billing_amount)} due ${formatDate(c.next_billing_date)}`,
            actionLabel: 'Generate invoice',
            onAction: () => setActiveSection('op_fm'),
          });
        }
      });

    // 5. Low stock items
    items
      .filter((it) => matchesDivision(it.division) && it.is_stock_item && it.reorder_level > 0)
      .forEach((it) => {
        const total = getItemTotalStock(it, true);
        if (total <= it.reorder_level) {
          out.push({
            id: `stk-${it.item_code}`,
            tone: 'warning',
            title: `Low Stock — ${it.item_name}`,
            detail: `On hand: ${total} ${it.stock_uom} (reorder at ${it.reorder_level} ${it.stock_uom})`,
            actionLabel: 'View stock',
            onAction: () => setActiveSection('stock'),
          });
        }
      });

    return out.slice(0, 12);
  }, [customers, invoices, employees, fmContracts, items, matchesDivision, referenceDate, setActiveSection]);

  const runAction = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    try {
      await fn();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Action failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Greeting & Date */}
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-[24px] font-bold text-zinc-900 tracking-tight leading-tight">
            Good morning, {firstName}
          </h1>
          <p className="text-[13px] text-zinc-500 mt-0.5">
            {formatLongDate(referenceDate)}
            {selectedDivision !== 'ALL' && selectedDivisionName ? (
              <span className="ml-2 inline-flex items-center gap-1.5">
                · Filtered to <DivisionText code={selectedDivision} full />
              </span>
            ) : (
              <span> · All five divisions</span>
            )}
          </p>
        </div>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <KpiCard
          label="Open quotations"
          value={kpis.openQuotesCount}
          sub={formatQAR(kpis.openQuotesVal)}
          icon={<FileText className="w-4 h-4" />}
          onClick={() => setActiveSection('quotations')}
        />
        <KpiCard
          label="LPOs to approve"
          value={kpis.pendingLposCount}
          sub={kpis.pendingLposCount > 0 ? formatQAR(kpis.pendingLposVal) : 'All clear'}
          tone={kpis.pendingLposCount > 0 ? 'urgent' : 'default'}
          icon={<ClipboardCheck className="w-4 h-4" />}
          onClick={() => setActiveSection('lpos')}
        />
        <KpiCard
          label="Orders to deliver"
          value={kpis.ordersToDeliverCount}
          sub={formatQAR(kpis.ordersToDeliverVal)}
          icon={<Truck className="w-4 h-4" />}
          onClick={() => setActiveSection('sales_orders')}
        />
        <KpiCard
          label="Overdue invoices"
          value={kpis.overdueCount}
          sub={kpis.overdueCount > 0 ? formatQAR(kpis.overdueVal) : 'None overdue'}
          tone={kpis.overdueCount > 0 ? 'urgent' : 'default'}
          icon={<AlertTriangle className="w-4 h-4" />}
          onClick={() => setActiveSection('invoices')}
        />
        <KpiCard
          label="Receivables (QAR)"
          value={formatQAR(kpis.receivables, false)}
          sub={`${kpis.openInvsCount} open invoice${kpis.openInvsCount === 1 ? '' : 's'}`}
          tone={kpis.overdueCount > 0 ? 'urgent' : 'default'}
          icon={<Wallet className="w-4 h-4" />}
          onClick={() => setActiveSection('customers')}
        />
        <KpiCard
          label="Stock value (QAR)"
          value={formatQAR(kpis.stockValue, false)}
          sub={`${kpis.stockItemCount} stocked item${kpis.stockItemCount === 1 ? '' : 's'}`}
          icon={<Package className="w-4 h-4" />}
          onClick={() => setActiveSection('stock')}
        />
      </div>

      {/* Two primary operational queues: My approvals + Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card
          title="My approvals"
          subtitle={`${approvals.length} pending item${approvals.length === 1 ? '' : 's'} waiting for review`}
          noPad
        >
          {approvals.length === 0 ? (
            <div className="py-12 px-5 text-center">
              <StatusIndicator label="Nothing waiting for your approval" tone="success" />
            </div>
          ) : (
            <ul className="divide-y divide-[#E4E4E7]">
              {approvals.map((item) => (
                <li
                  key={item.id}
                  className="px-4 sm:px-5 py-3.5 flex items-start justify-between gap-3 hover:bg-zinc-50/70 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <DivisionText code={item.division} />
                      <span className="text-[13px] font-semibold text-zinc-900 truncate">{item.title}</span>
                    </div>
                    <p className="text-[12px] text-zinc-500 mt-0.5 truncate">{item.subtitle}</p>
                    <div className="text-[12px] font-bold text-zinc-900 amount-num mt-1">{item.amountLabel}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                    {item.canAct ? (
                      <>
                        <Button
                          variant="primary"
                          size="xs"
                          disabled={busyId === item.id}
                          onClick={() => runAction(item.id, item.onApprove)}
                        >
                          <Check className="w-3 h-3" />
                          Approve
                        </Button>
                        <Button
                          variant="outline"
                          size="xs"
                          disabled={busyId === item.id}
                          onClick={() => runAction(item.id, item.onReject)}
                        >
                          <X className="w-3 h-3" />
                          Reject
                        </Button>
                      </>
                    ) : (
                      <StatusIndicator label="Manager role required" tone="neutral" />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card
          title="Alerts"
          subtitle="Credit blocks, CR / QID expiry, FM billing due, and low stock"
        >
          {alerts.length === 0 ? (
            <div className="py-8 text-center">
              <StatusIndicator label="No active alerts for this division" tone="success" />
            </div>
          ) : (
            <div className="space-y-2.5">
              {alerts.map((a) => {
                const bg =
                  a.tone === 'danger'
                    ? 'bg-red-50/80 border-red-200 text-red-950'
                    : a.tone === 'warning'
                      ? 'bg-amber-50/80 border-amber-200 text-amber-950'
                      : 'bg-blue-50/80 border-blue-200 text-blue-950';
                const icon =
                  a.tone === 'danger' ? (
                    <ShieldAlert className="w-4 h-4 text-[#B3121F] shrink-0 mt-0.5" />
                  ) : a.tone === 'warning' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  ) : (
                    <CalendarClock className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                  );
                return (
                  <div
                    key={a.id}
                    className={`rounded-lg border px-3.5 py-2.5 flex items-start justify-between gap-3 ${bg}`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      {icon}
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-semibold leading-snug">{a.title}</div>
                        <div className="text-[11.5px] opacity-80 mt-0.5 leading-snug">{a.detail}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={a.onAction}
                      className="text-[11px] font-semibold whitespace-nowrap inline-flex items-center gap-0.5 underline underline-offset-2 opacity-90 hover:opacity-100 cursor-pointer shrink-0 mt-0.5"
                    >
                      {a.actionLabel}
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
