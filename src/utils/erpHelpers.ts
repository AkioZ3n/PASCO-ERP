import type {
  CompanyDoc,
  CustomerDoc,
  EmployeeDoc,
  ItemDoc,
  LandedCostShipmentDoc,
  PaymentEntryDoc,
  PayrollEntryDoc,
  PermissionAction,
  PurchaseInvoiceDoc,
  QuotationItemRow,
  SalesInvoiceDoc,
  SupplierDoc,
  UomCode,
  WorkCategoryDoc,
} from '../types/erpnext';

// ─── UNITS OF MEASURE ────────────────────────────────────────────────────────

export const UOM_LABELS: Record<UomCode, { label: string; ar: string; kgFactor?: number }> = {
  kg: { label: 'kg', ar: 'كجم', kgFactor: 1 },
  bag_8: { label: '8 kg bag', ar: 'كيس ٨ كجم', kgFactor: 8 },
  bag_10: { label: '10 kg bag', ar: 'كيس ١٠ كجم', kgFactor: 10 },
  bag_25: { label: '25 kg bag', ar: 'كيس ٢٥ كجم', kgFactor: 25 },
  pcs: { label: 'pcs', ar: 'قطعة' },
  m: { label: 'm', ar: 'متر' },
  m2: { label: 'm²', ar: 'م٢' },
  ls: { label: 'LS', ar: 'مقطوعية' },
  unit: { label: 'unit', ar: 'وحدة' },
  hr: { label: 'hr', ar: 'ساعة' },
};

export function convertUnitQty(qty: number, from: UomCode, to: UomCode): number | null {
  if (from === to) return qty;
  const f = UOM_LABELS[from]?.kgFactor;
  const t = UOM_LABELS[to]?.kgFactor;
  if (!f || !t) return null;
  return (qty * f) / t;
}

export function getItemTotalStock(item: ItemDoc, excludeTransit = false): number {
  return Object.entries(item.stock_by_warehouse || {}).reduce((acc, [wh, q]) => {
    if (excludeTransit && wh.toLowerCase().includes('transit')) return acc;
    return acc + (Number(q) || 0);
  }, 0);
}

export function getFloorPriceForUnit(item: ItemDoc, uom: UomCode): number {
  const factor = convertUnitQty(1, uom, item.stock_uom);
  if (factor == null) return item.min_selling_rate;
  return Math.round(item.min_selling_rate * factor * 100) / 100;
}

export function getSellingPriceForUnit(item: ItemDoc, uom: UomCode): number {
  const factor = convertUnitQty(1, uom, item.stock_uom);
  if (factor == null) return item.standard_rate;
  return Math.round(item.standard_rate * factor * 100) / 100;
}

// ─── FORMATTERS ──────────────────────────────────────────────────────────────

export function formatQAR(amount: number, showCurrency = true): string {
  const val = Number.isFinite(amount) ? amount : 0;
  const formatted = val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return showCurrency ? `QAR ${formatted}` : formatted;
}

export function formatNum(n: number, decimals = 0): string {
  const val = Number.isFinite(n) ? n : 0;
  return val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatDate(iso?: string): string {
  if (!iso) return '—';
  const clean = iso.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const m = Number(parts[1]) - 1;
  return `${parts[2]} ${months[m] || parts[1]} ${parts[0]}`;
}

export function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${formatDate(iso)} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

export function formatLongDate(iso: string): string {
  const dt = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return iso;
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function daysBetween(startIso: string, endIso: string): number {
  const a = new Date(`${startIso.slice(0, 10)}T00:00:00Z`).getTime();
  const b = new Date(`${endIso.slice(0, 10)}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86400000);
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function addMonths(iso: string, months: number): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

export function getExpiryBand(
  expiryIso: string | undefined,
  refDate: string
): { band: 'none' | 'expired' | '7d' | '15d' | '30d' | 'ok'; daysLeft: number | null } {
  if (!expiryIso) return { band: 'none', daysLeft: null };
  const daysLeft = daysBetween(refDate, expiryIso);
  if (daysLeft < 0) return { band: 'expired', daysLeft };
  if (daysLeft <= 7) return { band: '7d', daysLeft };
  if (daysLeft <= 15) return { band: '15d', daysLeft };
  if (daysLeft <= 30) return { band: '30d', daysLeft };
  return { band: 'ok', daysLeft };
}

// ─── AMOUNT IN WORDS ─────────────────────────────────────────────────────────

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function threeDigitsToWords(n: number): string {
  const parts: string[] = [];
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (h > 0) parts.push(`${ONES[h]} Hundred`);
  if (r >= 20) {
    const t = Math.floor(r / 10);
    const o = r % 10;
    parts.push(o ? `${TENS[t]}-${ONES[o]}` : TENS[t]);
  } else if (r > 0) {
    parts.push(ONES[r]);
  }
  return parts.join(' ');
}

function intToWords(num: number): string {
  if (num === 0) return 'Zero';
  const scales = ['', 'Thousand', 'Million', 'Billion'];
  let n = Math.floor(Math.abs(num));
  const groups: string[] = [];
  let idx = 0;
  while (n > 0 && idx < scales.length) {
    const chunk = n % 1000;
    if (chunk > 0) {
      const w = threeDigitsToWords(chunk);
      groups.unshift(scales[idx] ? `${w} ${scales[idx]}` : w);
    }
    n = Math.floor(n / 1000);
    idx += 1;
  }
  return groups.join(' ');
}

export function amountToWords(amount: number, currency = 'QAR'): string {
  const safe = Number.isFinite(amount) ? Math.abs(amount) : 0;
  const whole = Math.floor(safe);
  const fraction = Math.round((safe - whole) * 100);
  const units: Record<string, { major: string; minor: string }> = {
    QAR: { major: 'Qatari Riyals', minor: 'Dirhams' },
    USD: { major: 'US Dollars', minor: 'Cents' },
    INR: { major: 'Indian Rupees', minor: 'Paise' },
    EUR: { major: 'Euros', minor: 'Cents' },
    AED: { major: 'UAE Dirhams', minor: 'Fils' },
  };
  const { major, minor } = units[currency] || { major: currency, minor: 'Subunits' };
  if (fraction > 0) return `${major} ${intToWords(whole)} and ${intToWords(fraction)} ${minor} Only`;
  return `${major} ${intToWords(whole)} Only`;
}

// ─── ERPNEXT ROLE PERMISSION MAPPING ─────────────────────────────────────────

const ROLE_PERMS: Record<string, PermissionAction[]> = {
  'System Manager': [
    'approve_lpo', 'override_credit', 'approve_credit_terms', 'approve_stock_adjustment',
    'approve_expense', 'approve_leave', 'override_floor_price', 'manage_categories',
    'manage_users', 'run_payroll', 'export_tally', 'record_payment', 'manage_backups',
  ],
  'Managing Director': [
    'approve_lpo', 'override_credit', 'approve_credit_terms', 'approve_stock_adjustment',
    'approve_expense', 'approve_leave', 'override_floor_price', 'manage_categories',
    'manage_users', 'run_payroll', 'export_tally', 'record_payment', 'manage_backups',
  ],
  'Accounts Manager': [
    'approve_lpo', 'override_credit', 'approve_credit_terms', 'approve_expense',
    'run_payroll', 'export_tally', 'record_payment',
  ],
  'HR Manager': ['approve_leave', 'run_payroll'],
  'Purchase Manager': ['approve_lpo'],
  'Sales Manager': ['override_floor_price'],
  'Stock Manager': ['approve_stock_adjustment'],
};

export function rolesAllow(roles: string[], action: PermissionAction): boolean {
  return roles.some((r) => ROLE_PERMS[r]?.includes(action));
}

// ─── LINE ITEM CALCULATIONS & CATEGORY GROUPING ──────────────────────────────

export function sumLineItems(items: Array<{ qty: number; rate: number }>): number {
  return Math.round(items.reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.rate) || 0), 0) * 100) / 100;
}

export interface CategoryGroup<T extends QuotationItemRow> {
  categoryKey: string;
  categoryName: string;
  arabicName: string;
  lines: T[];
  subtotal: number;
}

export function groupLinesByCategory<T extends QuotationItemRow>(
  lines: T[],
  categories: WorkCategoryDoc[]
): CategoryGroup<T>[] {
  const map = new Map<string, CategoryGroup<T>>();
  for (const line of lines) {
    const key = line.work_category || '__general__';
    const cat = categories.find((c) => c.category_name === line.work_category || c.name === line.work_category);
    if (!map.has(key)) {
      map.set(key, {
        categoryKey: key,
        categoryName: cat ? cat.category_name : line.work_category || 'General / Uncategorised',
        arabicName: cat ? cat.arabic_name : 'عام / بنود أخرى',
        lines: [],
        subtotal: 0,
      });
    }
    const g = map.get(key)!;
    g.lines.push(line);
    g.subtotal += (Number(line.qty) || 0) * (Number(line.rate) || 0);
  }
  return Array.from(map.values());
}

export function parseBoqText(raw: string, categories: WorkCategoryDoc[]): QuotationItemRow[] {
  const rows = raw
    .split(/\r?\n/)
    .map((r) => r.trim())
    .filter(Boolean);
  const out: QuotationItemRow[] = [];
  rows.forEach((row, idx) => {
    const cols = row.includes('\t') ? row.split('\t') : row.split(',');
    if (cols.length < 4) return;
    const [section, catText, title, description, qtyStr, uomStr, rateStr, partNo] = cols.map((c) => c.trim());
    const qty = Number(qtyStr) || 1;
    const rate = Number(rateStr) || 0;
    const cat = categories.find(
      (c) => c.category_name.toLowerCase() === (catText || '').toLowerCase()
    );
    const validUom = (Object.keys(UOM_LABELS).includes(uomStr) ? uomStr : 'ls') as UomCode;
    out.push({
      name: `boq-${Date.now()}-${idx}`,
      item_code: partNo || `BOQ-${idx + 1}`,
      item_name: title || `BOQ Item ${idx + 1}`,
      description: description || '',
      qty,
      uom: validUom,
      rate,
      amount: Math.round(qty * rate * 100) / 100,
      work_category: cat?.category_name || catText || undefined,
      part_number: partNo || undefined,
      section: section || undefined,
    });
  });
  return out;
}

// ─── CUSTOMER CREDIT GUARDRAIL (4-CHECK HARD RULE) ───────────────────────────

export function getCustomerCreditLimit(c: CustomerDoc): number {
  return c.credit_limits?.[0]?.credit_limit ?? 0;
}

export function getCustomerKycMissing(c: CustomerDoc): string[] {
  const missing: string[] = [];
  if (!c.cr_copy) missing.push('Commercial Registration (CR)');
  if (!c.computer_card) missing.push('Computer Card (Establishment ID)');
  if (!c.signatory_qid) missing.push('Authorised Signatory QID');
  if (!c.credit_application) missing.push('Signed Credit Application');
  return missing;
}

export interface CreditEvaluation {
  blocked: boolean;
  docsMissing: string[];
  termsUnapproved: boolean;
  creditLimit: number;
  currentOutstanding: number;
  projectedOutstanding: number;
  amountExceeded: boolean;
  oldestUnpaidDays: number;
  oldestUnpaidInvoice?: string;
  daysExceeded: boolean;
  reasons: string[];
}

export function evaluateCustomerCredit(
  customer: CustomerDoc,
  invoices: SalesInvoiceDoc[],
  newInvoiceAmount: number,
  refDate: string
): CreditEvaluation {
  const limit = getCustomerCreditLimit(customer);
  if (customer.customer_group === 'Cash Customers') {
    return {
      blocked: false,
      docsMissing: [],
      termsUnapproved: false,
      creditLimit: 0,
      currentOutstanding: 0,
      projectedOutstanding: 0,
      amountExceeded: false,
      oldestUnpaidDays: 0,
      daysExceeded: false,
      reasons: [],
    };
  }

  const docsMissing = getCustomerKycMissing(customer);
  const termsUnapproved = !customer.credit_approved;
  const openInvs = invoices.filter(
    (i) => i.customer === customer.name && !i.is_return && i.docstatus !== 2 && i.outstanding_amount > 0.01
  );
  const currentOutstanding = openInvs.reduce((a, i) => a + i.outstanding_amount, 0);
  const projectedOutstanding = currentOutstanding + newInvoiceAmount;
  const amountExceeded = limit > 0 ? projectedOutstanding > limit : newInvoiceAmount > 0;

  let oldestUnpaidDays = 0;
  let oldestUnpaidInvoice: string | undefined;
  for (const inv of openInvs) {
    const age = daysBetween(inv.posting_date, refDate);
    if (age > oldestUnpaidDays) {
      oldestUnpaidDays = age;
      oldestUnpaidInvoice = inv.name;
    }
  }
  const daysExceeded = customer.credit_days > 0 && oldestUnpaidDays > customer.credit_days;

  const reasons: string[] = [];
  if (docsMissing.length > 0) reasons.push(`Missing mandatory KYC: ${docsMissing.join(', ')}`);
  if (termsUnapproved) reasons.push('Credit limit & payment terms not yet approved by manager');
  if (amountExceeded) reasons.push(`Projected balance ${formatQAR(projectedOutstanding)} exceeds limit ${formatQAR(limit)}`);
  if (daysExceeded) reasons.push(`Oldest unpaid invoice ${oldestUnpaidInvoice} is ${oldestUnpaidDays}d old (limit ${customer.credit_days}d)`);

  return {
    blocked: reasons.length > 0,
    docsMissing,
    termsUnapproved,
    creditLimit: limit,
    currentOutstanding,
    projectedOutstanding,
    amountExceeded,
    oldestUnpaidDays,
    oldestUnpaidInvoice,
    daysExceeded,
    reasons,
  };
}

// ─── AGEING REPORTS ──────────────────────────────────────────────────────────

export interface AgeingRow {
  party: string;
  partyName: string;
  b0_30: number;
  b31_60: number;
  b61_90: number;
  b90_plus: number;
  total: number;
}

export function computeReceivablesAgeing(
  customers: CustomerDoc[],
  invoices: SalesInvoiceDoc[],
  refDate: string
): AgeingRow[] {
  return customers
    .map((c) => {
      const row: AgeingRow = { party: c.name, partyName: c.customer_name, b0_30: 0, b31_60: 0, b61_90: 0, b90_plus: 0, total: 0 };
      for (const i of invoices) {
        if (i.customer !== c.name || i.is_return || i.docstatus === 2 || i.outstanding_amount <= 0.01) continue;
        const age = Math.max(0, daysBetween(i.posting_date, refDate));
        if (age <= 30) row.b0_30 += i.outstanding_amount;
        else if (age <= 60) row.b31_60 += i.outstanding_amount;
        else if (age <= 90) row.b61_90 += i.outstanding_amount;
        else row.b90_plus += i.outstanding_amount;
        row.total += i.outstanding_amount;
      }
      return row;
    })
    .filter((r) => r.total > 0.01)
    .sort((a, b) => b.total - a.total);
}

export function computePayablesAgeing(
  suppliers: SupplierDoc[],
  purchaseInvoices: PurchaseInvoiceDoc[],
  refDate: string
): AgeingRow[] {
  return suppliers
    .map((s) => {
      const row: AgeingRow = { party: s.name, partyName: s.supplier_name, b0_30: 0, b31_60: 0, b61_90: 0, b90_plus: 0, total: 0 };
      for (const i of purchaseInvoices) {
        if (i.supplier !== s.name || i.docstatus === 2 || i.outstanding_amount <= 0.01) continue;
        const age = Math.max(0, daysBetween(i.posting_date, refDate));
        if (age <= 30) row.b0_30 += i.outstanding_amount;
        else if (age <= 60) row.b31_60 += i.outstanding_amount;
        else if (age <= 90) row.b61_90 += i.outstanding_amount;
        else row.b90_plus += i.outstanding_amount;
        row.total += i.outstanding_amount;
      }
      return row;
    })
    .filter((r) => r.total > 0.01)
    .sort((a, b) => b.total - a.total);
}

// ─── QATAR LABOUR LAW ART. 54 END-OF-SERVICE GRATUITY ────────────────────────

export function calculateQatarEOSG(emp: EmployeeDoc, refDate: string) {
  const days = Math.max(0, daysBetween(emp.date_of_joining, refDate));
  const years = days / 365;
  const eligible = days >= 365 && emp.nationality.toLowerCase() !== 'qatari';
  const daysPerYear = 21;
  const accrued = eligible ? Math.round(((emp.basic_salary / 30) * daysPerYear * years) * 100) / 100 : 0;
  const monthlyProvision = Math.round(((emp.basic_salary / 30) * (daysPerYear / 12)) * 100) / 100;
  return { days, years, eligible, daysPerYear, accrued, monthlyProvision };
}

// ─── TRADING IMPORT LANDED COST ──────────────────────────────────────────────

export function calculateShipmentLandedCost(shp: LandedCostShipmentDoc) {
  const totalExtra = shp.freight_qar + shp.customs_qar + shp.clearing_qar + shp.handling_qar;
  const totalFobQar = shp.items.reduce((a, l) => a + l.fob_foreign * shp.conversion_rate, 0);
  const totalKg = shp.items.reduce((a, l) => a + l.weight_kg, 0);
  const lines = shp.items.map((l) => {
    const fobQar = l.fob_foreign * shp.conversion_rate;
    const share = totalFobQar > 0 ? fobQar / totalFobQar : 1 / Math.max(1, shp.items.length);
    const allocatedExtra = totalExtra * share;
    const totalLanded = fobQar + allocatedExtra;
    const landedPerKg = l.weight_kg > 0 ? totalLanded / l.weight_kg : 0;
    const expectedRevenue = l.weight_kg * l.expected_selling_per_kg;
    const expectedProfit = expectedRevenue - totalLanded;
    return { ...l, fobQar, allocatedExtra, totalLanded, landedPerKg, expectedRevenue, expectedProfit };
  });
  const totalLanded = totalFobQar + totalExtra;
  const totalRevenue = lines.reduce((a, l) => a + l.expectedRevenue, 0);
  const totalProfit = totalRevenue - totalLanded;
  return { totalExtra, totalFobQar, totalKg, totalLanded, totalRevenue, totalProfit, lines };
}

export function computeSalespersonCommission(
  emp: EmployeeDoc,
  invoices: SalesInvoiceDoc[]
): { salesTotal: number; commissionQAR: number } {
  if (!emp.commission_rate_pct || !emp.user_id) return { salesTotal: 0, commissionQAR: 0 };
  const salesTotal = invoices
    .filter((i) => !i.is_return && i.docstatus !== 2 && i.division === 'Trading' && i.sales_person === emp.user_id)
    .reduce((a, i) => a + i.grand_total, 0);
  return {
    salesTotal,
    commissionQAR: Math.round(salesTotal * (emp.commission_rate_pct / 100) * 100) / 100,
  };
}

// ─── DOWNLOAD & EXPORT UTILITIES ─────────────────────────────────────────────

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadCsv(headers: string[], rows: Array<Array<string | number | boolean | undefined>>, filename: string) {
  const esc = (v: string | number | boolean | undefined) => {
    const s = String(v ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const body = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
  triggerDownload(new Blob([`\uFEFF${body}`], { type: 'text/csv;charset=utf-8;' }), filename);
}

export function downloadJson(data: unknown, filename: string) {
  triggerDownload(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), filename);
}

export function generateAndDownloadWpsSif(company: CompanyDoc, run: PayrollEntryDoc): string {
  const now = new Date();
  const yyyymmdd = run.posting_date.replace(/-/g, '');
  const hhmm = `${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
  const yyyymm = run.posting_month.replace(/-/g, '');
  const totalNet = run.slips.reduce((a, s) => a + s.net_pay, 0);
  const fileName = `SIF_${company.establishment_id}_${company.payer_bank_short_name}_${yyyymmdd}_${hhmm}.csv`;

  const lines = [
    'Employer EID,File Creation Date,File Creation Time,Payer EID,Payer QID,Payer Bank Short Name,Payer IBAN,Salary Year and Month,Total Salaries,Total Records,SIF Version',
    `${company.establishment_id},${yyyymmdd},${hhmm},${company.establishment_id},,${company.payer_bank_short_name},${company.payer_iban},${yyyymm},${totalNet.toFixed(2)},${run.slips.length},01`,
    'Record Sequence,Employee QID,Employee Visa ID,Employee Name,Employee Bank Short Name,Employee Account,Salary Frequency,Number of Working Days,Net Salary,Basic Salary,Extra Hours,Extra Income,Deductions,Payment Type,Notes / Comments',
    ...run.slips.map((s, idx) => {
      const extraIncome = s.housing_allowance + s.transport_allowance + s.food_allowance + s.overtime_amount + s.commission_amount;
      const totalDed = s.deductions_amount + s.advance_recovery;
      return [
        idx + 1,
        s.qid_number,
        '',
        `"${s.employee_name}"`,
        s.bank_short_name,
        s.iban,
        'M',
        s.working_days,
        s.net_pay.toFixed(2),
        s.basic_salary.toFixed(2),
        s.overtime_hours,
        extraIncome.toFixed(2),
        totalDed.toFixed(2),
        'Normal Payment',
        `"Division: ${s.division}"`,
      ].join(',');
    }),
  ];
  triggerDownload(new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' }), fileName);
  return fileName;
}

function xmlEsc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function exportTallyPrimeXml(
  company: CompanyDoc,
  salesInvoices: SalesInvoiceDoc[],
  purchaseInvoices: PurchaseInvoiceDoc[],
  payments: PaymentEntryDoc[]
): string {
  const vouchers: string[] = [];
  for (const inv of salesInvoices) {
    const dt = inv.posting_date.replace(/-/g, '');
    const vType = inv.is_return ? 'Credit Note' : 'Sales';
    vouchers.push(`    <TALLYMESSAGE xmlns:UDF="TallyUDF">
      <VOUCHER VCHTYPE="${vType}" ACTION="Create">
        <DATE>${dt}</DATE>
        <VOUCHERTYPENAME>${vType}</VOUCHERTYPENAME>
        <VOUCHERNUMBER>${xmlEsc(inv.name)}</VOUCHERNUMBER>
        <PARTYLEDGERNAME>${xmlEsc(inv.customer_name)}</PARTYLEDGERNAME>
        <NARRATION>${xmlEsc(`${inv.division} | ${inv.invoice_subject}`)}</NARRATION>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>${xmlEsc(inv.customer_name)}</LEDGERNAME>
          <ISDEEMEDPOSITIVE>${inv.is_return ? 'No' : 'Yes'}</ISDEEMEDPOSITIVE>
          <AMOUNT>${inv.is_return ? inv.grand_total.toFixed(2) : (-inv.grand_total).toFixed(2)}</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>${xmlEsc(`Sales - ${inv.division}`)}</LEDGERNAME>
          <ISDEEMEDPOSITIVE>${inv.is_return ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
          <AMOUNT>${inv.is_return ? (-inv.grand_total).toFixed(2) : inv.grand_total.toFixed(2)}</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
      </VOUCHER>
    </TALLYMESSAGE>`);
  }
  for (const pi of purchaseInvoices) {
    const dt = pi.posting_date.replace(/-/g, '');
    vouchers.push(`    <TALLYMESSAGE xmlns:UDF="TallyUDF">
      <VOUCHER VCHTYPE="Purchase" ACTION="Create">
        <DATE>${dt}</DATE>
        <VOUCHERTYPENAME>Purchase</VOUCHERTYPENAME>
        <VOUCHERNUMBER>${xmlEsc(pi.name)}</VOUCHERNUMBER>
        <REFERENCE>${xmlEsc(pi.bill_no)}</REFERENCE>
        <PARTYLEDGERNAME>${xmlEsc(pi.supplier_name)}</PARTYLEDGERNAME>
        <NARRATION>${xmlEsc(`LPO ${pi.purchase_order} | ${pi.division}`)}</NARRATION>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>${xmlEsc(pi.supplier_name)}</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>${pi.grand_total.toFixed(2)}</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>${xmlEsc(`Purchases - ${pi.division}`)}</LEDGERNAME>
          <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
          <AMOUNT>${(-pi.grand_total).toFixed(2)}</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
      </VOUCHER>
    </TALLYMESSAGE>`);
  }
  for (const p of payments) {
    const dt = p.posting_date.replace(/-/g, '');
    const invRefs = p.references.map((r) => r.reference_name).join(', ');
    vouchers.push(`    <TALLYMESSAGE xmlns:UDF="TallyUDF">
      <VOUCHER VCHTYPE="Receipt" ACTION="Create">
        <DATE>${dt}</DATE>
        <VOUCHERTYPENAME>Receipt</VOUCHERTYPENAME>
        <VOUCHERNUMBER>${xmlEsc(p.name)}</VOUCHERNUMBER>
        <PARTYLEDGERNAME>${xmlEsc(p.party_name)}</PARTYLEDGERNAME>
        <NARRATION>${xmlEsc(`${p.mode_of_payment} ${p.reference_no} | Against ${invRefs}`)}</NARRATION>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>${p.mode_of_payment === 'Cash' ? 'Cash in Hand' : `Bank - ${company.payer_bank_short_name}`}</LEDGERNAME>
          <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
          <AMOUNT>${(-p.paid_amount).toFixed(2)}</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>${xmlEsc(p.party_name)}</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>${p.paid_amount.toFixed(2)}</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
      </VOUCHER>
    </TALLYMESSAGE>`);
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <TALLYREQUEST>Import Data</TALLYREQUEST>
  </HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC>
        <REPORTNAME>Vouchers</REPORTNAME>
        <STATICVARIABLES>
          <SVCURRENTCOMPANY>${xmlEsc(company.company_name)}</SVCURRENTCOMPANY>
        </STATICVARIABLES>
      </REQUESTDESC>
      <REQUESTDATA>
${vouchers.join('\n')}
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;

  const fileName = `PASCO_TallyPrime_${company.reference_date}.xml`;
  triggerDownload(new Blob([xml], { type: 'application/xml;charset=utf-8;' }), fileName);
  return fileName;
}

export function exportTallyPrimeCsv(
  company: CompanyDoc,
  salesInvoices: SalesInvoiceDoc[],
  purchaseInvoices: PurchaseInvoiceDoc[],
  payments: PaymentEntryDoc[]
): string {
  const rows: Array<Array<string | number>> = [
    ...salesInvoices.map((i) => [
      i.is_return ? 'Credit Note' : 'Sales',
      i.name,
      i.posting_date,
      i.customer_name,
      i.division,
      i.grand_total.toFixed(2),
      i.invoice_subject,
    ]),
    ...purchaseInvoices.map((p) => [
      'Purchase',
      p.name,
      p.posting_date,
      p.supplier_name,
      p.division,
      p.grand_total.toFixed(2),
      `LPO ${p.purchase_order} / Inv ${p.bill_no}`,
    ]),
    ...payments.map((p) => [
      'Receipt',
      p.name,
      p.posting_date,
      p.party_name,
      p.division,
      p.paid_amount.toFixed(2),
      `${p.mode_of_payment} ${p.reference_no}`,
    ]),
  ];
  const fileName = `PASCO_TallyPrime_${company.reference_date}.csv`;
  downloadCsv(['Voucher Type', 'Voucher No', 'Date', 'Party Ledger', 'Division', 'Amount (QAR)', 'Narration'], rows, fileName);
  return fileName;
}

// TLV Base64 encoder for optional Qatar e-invoicing QR code on invoices
export function encodeEInvoiceTlvBase64(data: {
  sellerName: string;
  crOrTaxNo: string;
  timestampIso: string;
  totalQAR: number;
  taxQAR: number;
  docNo: string;
}): string {
  const enc = new TextEncoder();
  const fields: Array<[number, string]> = [
    [1, data.sellerName],
    [2, data.crOrTaxNo],
    [3, data.timestampIso],
    [4, data.totalQAR.toFixed(2)],
    [5, data.taxQAR.toFixed(2)],
    [6, data.docNo],
  ];
  const chunks: number[] = [];
  for (const [tag, val] of fields) {
    const bytes = enc.encode(val);
    chunks.push(tag, bytes.length, ...bytes);
  }
  let binary = '';
  chunks.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary);
}
