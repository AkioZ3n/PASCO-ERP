import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { COMPANY_NAME, createErpSeedDatabase, type LocalDatabase } from '../data/erpSeedData';
import {
  DIVISION_NAME_TO_CODE,
  type DeliveryNoteDoc,
  type DivisionName,
  type DocTypeName,
  type DoctypeMap,
  type PaymentEntryDoc,
  type PayrollEntryDoc,
  type PurchaseInvoiceDoc,
  type PurchaseOrderDoc,
  type PurchaseReceiptDoc,
  type QuotationDoc,
  type SalesInvoiceDoc,
  type SalesOrderDoc,
  type SerialNoDoc,
  type SupplierQuotationDoc,
  type UserDoc,
} from '../types/erpnext';
import {
  addDays,
  amountToWords,
  calculateQatarEOSG,
  computeSalespersonCommission,
  convertUnitQty,
  daysBetween,
  sumLineItems,
} from '../utils/erpHelpers';

// ─── UNIFIED FRAPPE / ERPNEXT DATA SERVICE INTERFACE ─────────────────────────

export type FrappeFilterOperator =
  | '='
  | '!='
  | '>'
  | '>='
  | '<'
  | '<='
  | 'like'
  | 'not like'
  | 'in'
  | 'not in'
  | 'is';

/** Standard Frappe JSON array filter tuple: [fieldname, operator, value] */
export type FrappeFilter = [string, FrappeFilterOperator, unknown];

export interface GetListOptions {
  fields?: string[];
  filters?: FrappeFilter[];
  orderBy?: string;
  limit?: number;
  start?: number;
}

export interface LoginResult {
  user: string;
  full_name: string;
  roles: string[];
}

export interface DataService {
  readonly backend: 'local' | 'frappe';
  getList<K extends DocTypeName>(doctype: K, options?: GetListOptions): Promise<DoctypeMap[K][]>;
  getDoc<K extends DocTypeName>(doctype: K, name: string): Promise<DoctypeMap[K]>;
  insertDoc<K extends DocTypeName>(doctype: K, doc: Partial<DoctypeMap[K]>): Promise<DoctypeMap[K]>;
  updateDoc<K extends DocTypeName>(
    doctype: K,
    name: string,
    patch: Partial<DoctypeMap[K]>
  ): Promise<DoctypeMap[K]>;
  submitDoc<K extends DocTypeName>(doctype: K, name: string): Promise<DoctypeMap[K]>;
  cancelDoc<K extends DocTypeName>(doctype: K, name: string): Promise<DoctypeMap[K]>;
  deleteDoc<K extends DocTypeName>(doctype: K, name: string): Promise<void>;
  callMethod<R = unknown>(method: string, args?: Record<string, unknown>): Promise<R>;
  login(usr: string, pwd: string): Promise<LoginResult>;
  logout(): Promise<void>;
  getLoggedUser(): Promise<string | null>;
  getRoles(): Promise<string[]>;
  subscribe(listener: (doctype?: string) => void): () => void;
}

// ─── SHARED FILTER / SORT ENGINE (USED BY LOCALDATASERVICE) ──────────────────

function matchFilter(row: Record<string, unknown>, [field, op, expected]: FrappeFilter): boolean {
  const actual = row[field];
  switch (op) {
    case '=':
      return actual === expected;
    case '!=':
      return actual !== expected;
    case '>':
      return Number(actual) > Number(expected) || String(actual ?? '') > String(expected ?? '');
    case '>=':
      return Number(actual) >= Number(expected) || String(actual ?? '') >= String(expected ?? '');
    case '<':
      return Number(actual) < Number(expected) || String(actual ?? '') < String(expected ?? '');
    case '<=':
      return Number(actual) <= Number(expected) || String(actual ?? '') <= String(expected ?? '');
    case 'like': {
      const pattern = String(expected ?? '').replace(/%/g, '').toLowerCase();
      return String(actual ?? '').toLowerCase().includes(pattern);
    }
    case 'not like': {
      const pattern = String(expected ?? '').replace(/%/g, '').toLowerCase();
      return !String(actual ?? '').toLowerCase().includes(pattern);
    }
    case 'in':
      return Array.isArray(expected) ? expected.includes(actual) : false;
    case 'not in':
      return Array.isArray(expected) ? !expected.includes(actual) : true;
    case 'is':
      return expected === 'set'
        ? actual !== undefined && actual !== null && actual !== ''
        : actual === undefined || actual === null || actual === '';
    default:
      return true;
  }
}

function sortRows<T extends Record<string, unknown>>(rows: T[], orderBy?: string): T[] {
  if (!orderBy) return rows;
  const [rawField, rawDir] = orderBy.trim().split(/\s+/);
  const field = rawField.replace(/`/g, '');
  const desc = (rawDir || 'asc').toLowerCase() === 'desc';
  return [...rows].sort((a, b) => {
    const av = a[field];
    const bv = b[field];
    if (av === bv) return 0;
    if (av == null) return desc ? 1 : -1;
    if (bv == null) return desc ? -1 : 1;
    if (typeof av === 'number' && typeof bv === 'number') return desc ? bv - av : av - bv;
    return desc ? String(bv).localeCompare(String(av)) : String(av).localeCompare(String(bv));
  });
}

function projectFields<T extends Record<string, unknown>>(row: T, fields?: string[]): T {
  if (!fields || fields.length === 0 || fields.includes('*')) return structuredClone(row);
  const out: Record<string, unknown> = { name: row.name };
  for (const f of fields) {
    if (f in row) out[f] = structuredClone(row[f]);
  }
  return out as T;
}

// ─── LOCAL DATA SERVICE (BROWSER STORAGE DEMO + SERVER-LOGIC EMULATION) ──────

const LOCAL_STORAGE_KEY = 'pasco_erpnext_v16_demo_v1';
const LOCAL_SESSION_KEY = 'pasco_erpnext_v16_session';

export class LocalDataService implements DataService {
  readonly backend = 'local' as const;
  private db: LocalDatabase;
  private listeners = new Set<(doctype?: string) => void>();

  constructor() {
    this.db = this.load();
  }

  private load(): LocalDatabase {
    try {
      const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as LocalDatabase;
        if (parsed && parsed.version === 2 && parsed.docs && Array.isArray(parsed.docs.Company)) {
          return parsed;
        }
      }
    } catch {
      // fall through to seed
    }
    const seed = createErpSeedDatabase();
    this.persist(seed);
    return seed;
  }

  private persist(next: LocalDatabase) {
    this.db = next;
    try {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore quota warning for very large attachment
    }
  }

  private emit(doctype?: string) {
    this.listeners.forEach((fn) => fn(doctype));
  }

  subscribe(listener: (doctype?: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private getCompany() {
    return this.db.docs.Company[0];
  }

  private getActiveUser(): UserDoc {
    return (
      this.db.docs.User.find((u) => u.name === this.db.logged_user || u.email === this.db.logged_user) ||
      this.db.docs.User[0]
    );
  }

  private nextCounter(key: string, prefix: string, pad = 3): string {
    const company = this.getCompany();
    const n = company.counters[key] || 1;
    company.counters[key] = n + 1;
    return `${prefix}${String(n).padStart(pad, '0')}`;
  }

  private appendAudit(entry: {
    division?: DivisionName | 'All';
    module: string;
    action: string;
    reference_doctype?: string;
    reference_name: string;
    details: string;
  }) {
    const u = this.getActiveUser();
    const id = this.nextCounter('AUD', 'AUD-');
    this.db.docs['Audit Log'].unshift({
      name: id,
      docstatus: 1,
      timestamp: new Date().toISOString(),
      user: u.name,
      user_name: u.full_name,
      role_title: u.role_title,
      division: entry.division || 'All',
      module: entry.module,
      action: entry.action,
      reference_doctype: entry.reference_doctype,
      reference_name: entry.reference_name,
      details: entry.details,
    });
    this.db.docs['Audit Log'] = this.db.docs['Audit Log'].slice(0, 400);
  }

  /**
   * Local emulation of ERPNext server-side naming, line totals, in_words,
   * outstanding amounts, and stock status. In frappe mode these are owned by the server.
   */
  private applyServerDefaults<K extends DocTypeName>(
    doctype: K,
    doc: Record<string, unknown>,
    isInsert: boolean
  ): DoctypeMap[K] {
    const company = this.getCompany();
    const refDate = company.reference_date;
    const nowIso = new Date().toISOString();
    const user = this.getActiveUser();

    const divCode = (div?: unknown) =>
      DIVISION_NAME_TO_CODE[div as DivisionName] || 'TRD';

    if (isInsert) {
      doc.creation = doc.creation || nowIso;
      doc.owner = doc.owner || user.name;
      if (doc.docstatus === undefined) doc.docstatus = 0;
    }
    doc.modified = nowIso;

    if (doctype === 'Quotation') {
      const code = divCode(doc.division);
      if (isInsert && !doc.name) {
        doc.name = this.nextCounter(`Q_${code}`, `${company.divisions[code].quote_prefix}/`);
      }
      const items = ((doc.items as QuotationDoc['items']) || []).map((l, i) => ({
        ...l,
        name: l.name || `qi-${Date.now()}-${i}`,
        qty: Number(l.qty) || 0,
        rate: Number(l.rate) || 0,
        amount: Math.round((Number(l.qty) || 0) * (Number(l.rate) || 0) * 100) / 100,
      }));
      const total = sumLineItems(items);
      const discount = Number(doc.discount_amount) || 0;
      const grand = Math.max(0, Math.round((total - discount) * 100) / 100);
      doc.items = items;
      doc.total = total;
      doc.discount_amount = discount;
      doc.grand_total = grand;
      doc.in_words = amountToWords(grand, 'QAR');
      doc.signatory_name = doc.signatory_name || 'Hashir Cheriya';
      doc.signatory_designation = doc.signatory_designation || 'Operation Manager';
      if (doc.revision_no === undefined) doc.revision_no = 0;
    } else if (doctype === 'Sales Order') {
      const code = divCode(doc.division);
      if (isInsert && !doc.name) {
        doc.name = this.nextCounter(`SO_${code}`, `${company.divisions[code].so_prefix}/`);
      }
      const items = ((doc.items as SalesOrderDoc['items']) || []).map((l, i) => ({
        ...l,
        name: l.name || `soi-${Date.now()}-${i}`,
        delivered_qty: Number(l.delivered_qty) || 0,
        amount: Math.round((Number(l.qty) || 0) * (Number(l.rate) || 0) * 100) / 100,
      }));
      const total = sumLineItems(items);
      doc.items = items;
      doc.total = total;
      doc.grand_total = total;
      doc.in_words = amountToWords(total, 'QAR');
      const totalQty = items.reduce((a, l) => a + l.qty, 0);
      const delQty = items.reduce((a, l) => a + (l.delivered_qty || 0), 0);
      doc.per_delivered = totalQty > 0 ? Math.min(100, Math.round((delQty / totalQty) * 100)) : 0;
      if (doc.per_billed === undefined) doc.per_billed = 0;
    } else if (doctype === 'Delivery Note') {
      if (isInsert && !doc.name) {
        doc.name = this.nextCounter('DN', 'PIT/DN/2026/');
      }
      const items = ((doc.items as DeliveryNoteDoc['items']) || []).map((l, i) => ({
        ...l,
        name: l.name || `dni-${Date.now()}-${i}`,
        amount: Math.round((Number(l.qty) || 0) * (Number(l.rate) || 0) * 100) / 100,
      }));
      const total = sumLineItems(items);
      doc.items = items;
      doc.total = total;
      doc.grand_total = total;
    } else if (doctype === 'Sales Invoice') {
      const isReturn = Boolean(doc.is_return);
      const code = divCode(doc.division);
      if (isInsert && !doc.name) {
        doc.name = isReturn
          ? this.nextCounter('CN', 'PIT/CN/2026/')
          : this.nextCounter(`INV_${code}`, `${company.divisions[code].inv_prefix}/`);
      }
      const items = ((doc.items as SalesInvoiceDoc['items']) || []).map((l, i) => ({
        ...l,
        name: l.name || `sii-${Date.now()}-${i}`,
        amount: Math.round((Number(l.qty) || 0) * (Number(l.rate) || 0) * 100) / 100,
      }));
      const total = sumLineItems(items);
      const retPct = Number(doc.retention_pct) || 0;
      const retAmt = Math.round(total * (retPct / 100) * 100) / 100;
      const grand = Math.max(0, Math.round((total - retAmt) * 100) / 100);
      const paid = Number(doc.paid_amount) || 0;
      const outstanding = isReturn || doc.docstatus === 2 ? 0 : Math.max(0, Math.round((grand - paid) * 100) / 100);
      doc.items = items;
      doc.total = total;
      doc.retention_pct = retPct || undefined;
      doc.retention_amount = retAmt || undefined;
      doc.grand_total = grand;
      doc.in_words = amountToWords(grand, 'QAR');
      doc.paid_amount = paid;
      doc.outstanding_amount = outstanding;
      if (doc.docstatus === 2) doc.status = 'Cancelled';
      else if (isReturn) doc.status = 'Return';
      else if (doc.docstatus === 0) doc.status = 'Draft';
      else if (outstanding <= 0.01) doc.status = 'Paid';
      else if (paid > 0.01) doc.status = 'Partly Paid';
      else if (doc.due_date && daysBetween(String(doc.due_date), refDate) > 0) doc.status = 'Overdue';
      else doc.status = 'Unpaid';
    } else if (doctype === 'Payment Entry') {
      if (isInsert && !doc.name) doc.name = this.nextCounter('PE', 'PE-2026-');
    } else if (doctype === 'Purchase Order') {
      if (isInsert && !doc.name) doc.name = this.nextCounter('LPO', 'PIT/LPO/2026/');
      const fx = Number(doc.conversion_rate) || 1;
      const items = ((doc.items as PurchaseOrderDoc['items']) || []).map((l, i) => {
        const amt = Math.round((Number(l.qty) || 0) * (Number(l.rate) || 0) * 100) / 100;
        const baseRate = Math.round((Number(l.rate) || 0) * fx * 100) / 100;
        return {
          ...l,
          name: l.name || `poi-${Date.now()}-${i}`,
          received_qty: Number(l.received_qty) || 0,
          amount: amt,
          base_rate: baseRate,
          base_amount: Math.round(amt * fx * 100) / 100,
        };
      });
      const totalForeign = Math.round(items.reduce((a, l) => a + l.amount, 0) * 100) / 100;
      const grandQar = Math.round(totalForeign * fx * 100) / 100;
      doc.items = items;
      doc.total_foreign = totalForeign;
      doc.grand_total = grandQar;
      doc.in_words = amountToWords(totalForeign, String(doc.currency || 'QAR'));
    } else if (doctype === 'Material Request' && isInsert && !doc.name) {
      doc.name = this.nextCounter('MR', 'MR-2026-');
    } else if (doctype === 'Supplier Quotation' && isInsert && !doc.name) {
      doc.name = this.nextCounter('SQ', 'SQ-2026-');
    } else if (doctype === 'Purchase Receipt' && isInsert && !doc.name) {
      doc.name = this.nextCounter('PR', 'GRN-2026-');
    } else if (doctype === 'Purchase Invoice') {
      if (isInsert && !doc.name) doc.name = this.nextCounter('PINV', 'PINV-2026-');
      const sub = Number(doc.subtotal) || 0;
      const extra = Number(doc.landed_cost_amount) || 0;
      const grand = Math.round((sub + extra) * 100) / 100;
      const paid = Number(doc.paid_amount) || 0;
      const outstanding = Math.max(0, Math.round((grand - paid) * 100) / 100);
      doc.grand_total = grand;
      doc.outstanding_amount = outstanding;
      doc.status = outstanding <= 0.01 ? 'Paid' : paid > 0 ? 'Partly Paid' : 'Unpaid';
    } else if (doctype === 'Stock Reconciliation' && isInsert && !doc.name) {
      doc.name = this.nextCounter('SR', 'SR-2026-');
    } else if (doctype === 'Lead' && isInsert && !doc.name) {
      doc.name = this.nextCounter('LEAD', 'LEAD-2026-');
    } else if (doctype === 'Tender' && isInsert && !doc.name) {
      doc.name = this.nextCounter('TND', 'TND-2026-');
    } else if (doctype === 'Customer' && isInsert && !doc.name) {
      doc.name = this.nextCounter('CUST', 'CUST-');
    } else if (doctype === 'Supplier' && isInsert && !doc.name) {
      doc.name = this.nextCounter('SUP', 'SUP-');
    } else if (doctype === 'Item' && isInsert && !doc.name) {
      doc.name = String(doc.item_code || `ITM-${Date.now()}`);
    } else if (doctype === 'Serial No' && isInsert && !doc.name) {
      doc.name = String(doc.serial_no || `SN-${Date.now()}`);
    } else if (doctype === 'Work Category' && isInsert && !doc.name) {
      const pref = doc.division === 'Facility Management' ? 'WC-FM-' : 'WC-CON-';
      doc.name = `${pref}${String(this.db.docs['Work Category'].length + 1).padStart(2, '0')}`;
    } else if (doctype === 'Project' && isInsert && !doc.name) {
      doc.name = this.nextCounter('PROJ', 'PRJ-CON-2026-');
    } else if (doctype === 'Maintenance Contract' && isInsert && !doc.name) {
      doc.name = this.nextCounter('FMC', 'FMC-2026-');
    } else if (doctype === 'Maintenance Visit' && isInsert && !doc.name) {
      doc.name = this.nextCounter('MV', 'TKT-2026-');
    } else if (doctype === 'Print Job Card' && isInsert && !doc.name) {
      doc.name = this.nextCounter('PJC', 'JOB-2026-');
    } else if (doctype === 'Landed Cost Shipment' && isInsert && !doc.name) {
      doc.name = this.nextCounter('SHP', 'SHP-2026-');
    } else if (doctype === 'Power Installation' && isInsert && !doc.name) {
      doc.name = this.nextCounter('INS', 'INS-2026-');
    } else if (doctype === 'Expense Claim' && isInsert && !doc.name) {
      doc.name = this.nextCounter('EXP', 'EXP-2026-');
    } else if (doctype === 'Petty Cash Entry' && isInsert && !doc.name) {
      doc.name = this.nextCounter('PC', 'PC-2026-');
    } else if (doctype === 'Leave Application' && isInsert && !doc.name) {
      doc.name = this.nextCounter('LV', 'LV-2026-');
    } else if (doctype === 'Job Applicant' && isInsert && !doc.name) {
      doc.name = this.nextCounter('JA', 'JA-2026-');
    } else if (doctype === 'Employee' && isInsert && !doc.name) {
      doc.name = `EMP-${String(this.db.docs.Employee.length + 1).padStart(3, '0')}`;
    } else if (doctype === 'Tally Export Batch' && isInsert && !doc.name) {
      doc.name = this.nextCounter('TB', 'TB-2026-');
    } else if (isInsert && !doc.name) {
      doc.name = `${doctype.toUpperCase().replace(/\s+/g, '-')}-${Date.now()}`;
    }

    return doc as unknown as DoctypeMap[K];
  }

  async getList<K extends DocTypeName>(doctype: K, options?: GetListOptions): Promise<DoctypeMap[K][]> {
    const table = (this.db.docs[doctype] || []) as unknown as Record<string, unknown>[];
    let rows = table;
    if (options?.filters && options.filters.length > 0) {
      rows = rows.filter((r) => options.filters!.every((f) => matchFilter(r, f)));
    }
    if (options?.orderBy) {
      rows = sortRows(rows, options.orderBy);
    }
    const start = options?.start ?? 0;
    const limit = options?.limit ?? rows.length;
    return rows.slice(start, start + limit).map((r) => projectFields(r, options?.fields)) as unknown as DoctypeMap[K][];
  }

  async getDoc<K extends DocTypeName>(doctype: K, name: string): Promise<DoctypeMap[K]> {
    const table = this.db.docs[doctype] || [];
    const found = table.find((d) => d.name === name);
    if (!found) throw new Error(`${doctype} "${name}" not found`);
    return structuredClone(found);
  }

  async insertDoc<K extends DocTypeName>(doctype: K, doc: Partial<DoctypeMap[K]>): Promise<DoctypeMap[K]> {
    const copy = structuredClone(doc) as Record<string, unknown>;
    const prepared = this.applyServerDefaults(doctype, copy, true);
    const table = this.db.docs[doctype] as unknown as DoctypeMap[K][];
    table.unshift(prepared);

    // Side-effects for Payment Entry inserted as submitted (docstatus=1)
    if (doctype === 'Payment Entry' && (prepared as PaymentEntryDoc).docstatus === 1) {
      this.allocatePaymentEntry(prepared as PaymentEntryDoc);
    }

    if (doctype !== 'Audit Log') {
      const div = (prepared as unknown as { division?: DivisionName }).division || 'All';
      this.appendAudit({
        division: div,
        module: doctype,
        action: `Created ${doctype}`,
        reference_doctype: doctype,
        reference_name: prepared.name,
        details: `Created new ${doctype} record (${prepared.name}).`,
      });
    }

    this.persist(this.db);
    this.emit(doctype);
    return structuredClone(prepared);
  }

  async updateDoc<K extends DocTypeName>(
    doctype: K,
    name: string,
    patch: Partial<DoctypeMap[K]>
  ): Promise<DoctypeMap[K]> {
    const table = this.db.docs[doctype] as unknown as DoctypeMap[K][];
    const idx = table.findIndex((d) => d.name === name);
    if (idx === -1) throw new Error(`${doctype} "${name}" not found`);
    const merged = { ...structuredClone(table[idx]), ...structuredClone(patch), name } as Record<string, unknown>;
    const updated = this.applyServerDefaults(doctype, merged, false);
    table[idx] = updated;

    if (doctype !== 'Audit Log') {
      const div = (updated as unknown as { division?: DivisionName }).division || 'All';
      this.appendAudit({
        division: div,
        module: doctype,
        action: `Updated ${doctype}`,
        reference_doctype: doctype,
        reference_name: name,
        details: `Updated ${Object.keys(patch).slice(0, 4).join(', ')} on ${name}.`,
      });
    }

    this.persist(this.db);
    this.emit(doctype);
    return structuredClone(updated);
  }

  async submitDoc<K extends DocTypeName>(doctype: K, name: string): Promise<DoctypeMap[K]> {
    const doc = await this.getDoc(doctype, name);
    const patch: Record<string, unknown> = { docstatus: 1 };

    if (doctype === 'Quotation') {
      patch.status = 'Open';
    } else if (doctype === 'Sales Order') {
      patch.status = 'To Deliver and Bill';
    } else if (doctype === 'Delivery Note') {
      patch.status = 'To Bill';
      this.applyDeliveryNoteStock(doc as DeliveryNoteDoc, -1);
    } else if (doctype === 'Purchase Order') {
      const u = this.getActiveUser();
      patch.workflow_state = 'Approved';
      patch.status = 'To Receive and Bill';
      patch.approved_by = u.full_name;
      patch.approved_on = this.getCompany().reference_date;
    } else if (doctype === 'Payment Entry') {
      this.allocatePaymentEntry(doc as PaymentEntryDoc);
    } else if (doctype === 'Payroll Entry') {
      patch.status = 'Submitted';
    } else if (doctype === 'Sales Invoice') {
      const inv = doc as SalesInvoiceDoc;
      if (inv.customer_group === 'Cash Customers' && !inv.is_return && inv.paid_amount === 0) {
        const peNo = this.nextCounter('PE', 'PE-2026-');
        patch.paid_amount = inv.grand_total;
        patch.outstanding_amount = 0;
        patch.status = 'Paid';
        patch.receipt_no = peNo;
        this.db.docs['Payment Entry'].unshift({
          name: peNo,
          docstatus: 1,
          payment_type: 'Receive',
          party_type: 'Customer',
          party: inv.customer,
          party_name: inv.customer_name,
          posting_date: inv.posting_date,
          paid_amount: inv.grand_total,
          mode_of_payment: 'Cash',
          reference_no: peNo,
          division: inv.division,
          references: [{ reference_doctype: 'Sales Invoice', reference_name: inv.name, allocated_amount: inv.grand_total }],
        });
      }
      // Mark linked delivery notes Completed
      if (inv.delivery_notes?.length) {
        for (const dnName of inv.delivery_notes) {
          const dn = this.db.docs['Delivery Note'].find((d) => d.name === dnName);
          if (dn) dn.status = 'Completed';
        }
      }
      if (inv.against_sales_order) {
        this.recalcSalesOrderBilling(inv.against_sales_order);
      }
    }

    const updated = await this.updateDoc(doctype, name, patch as Partial<DoctypeMap[K]>);
    this.emit();
    return updated;
  }

  async cancelDoc<K extends DocTypeName>(doctype: K, name: string): Promise<DoctypeMap[K]> {
    const patch: Record<string, unknown> = { docstatus: 2, status: 'Cancelled' };
    if (doctype === 'Purchase Order') {
      patch.workflow_state = 'Rejected';
    }
    const updated = await this.updateDoc(doctype, name, patch as Partial<DoctypeMap[K]>);
    this.emit();
    return updated;
  }

  async deleteDoc<K extends DocTypeName>(doctype: K, name: string): Promise<void> {
    const table = this.db.docs[doctype] as unknown as DoctypeMap[K][];
    const idx = table.findIndex((d) => d.name === name);
    if (idx !== -1) {
      table.splice(idx, 1);
      this.appendAudit({
        module: doctype,
        action: `Deleted ${doctype}`,
        reference_doctype: doctype,
        reference_name: name,
        details: `Deleted ${doctype} ${name}.`,
      });
      this.persist(this.db);
      this.emit(doctype);
    }
  }

  private allocatePaymentEntry(pe: PaymentEntryDoc) {
    for (const ref of pe.references || []) {
      if (ref.reference_doctype !== 'Sales Invoice') continue;
      const inv = this.db.docs['Sales Invoice'].find((i) => i.name === ref.reference_name);
      if (!inv) continue;
      inv.paid_amount = Math.round((inv.paid_amount + ref.allocated_amount) * 100) / 100;
      inv.outstanding_amount = Math.max(0, Math.round((inv.grand_total - inv.paid_amount) * 100) / 100);
      inv.status = inv.outstanding_amount <= 0.01 ? 'Paid' : 'Partly Paid';
    }
  }

  private applyDeliveryNoteStock(dn: DeliveryNoteDoc, sign: -1 | 1) {
    for (const line of dn.items) {
      const itm = this.db.docs.Item.find((i) => i.item_code === line.item_code);
      if (itm && itm.is_stock_item) {
        const factor = convertUnitQty(line.qty, line.uom, itm.stock_uom);
        const delta = (factor ?? line.qty) * sign;
        const curr = itm.stock_by_warehouse[dn.set_warehouse] || 0;
        itm.stock_by_warehouse[dn.set_warehouse] = Math.max(0, Math.round((curr + delta) * 100) / 100);
      }
      if (line.against_sales_order) {
        const so = this.db.docs['Sales Order'].find((s) => s.name === line.against_sales_order);
        if (so) {
          const soi = so.items.find((x) => x.item_code === line.item_code || x.name === line.so_detail);
          if (soi) {
            soi.delivered_qty = Math.max(0, (soi.delivered_qty || 0) - line.qty * sign);
          }
          const tq = so.items.reduce((a, x) => a + x.qty, 0);
          const dq = so.items.reduce((a, x) => a + (x.delivered_qty || 0), 0);
          so.per_delivered = tq > 0 ? Math.min(100, Math.round((dq / tq) * 100)) : 0;
          if (so.per_delivered >= 100 && so.per_billed >= 100) so.status = 'Completed';
          else if (so.per_delivered >= 100) so.status = 'To Bill';
        }
      }
    }
  }

  private recalcSalesOrderBilling(soName: string) {
    const so = this.db.docs['Sales Order'].find((s) => s.name === soName);
    if (!so) return;
    const billed = this.db.docs['Sales Invoice']
      .filter((i) => i.against_sales_order === soName && !i.is_return && i.docstatus !== 2)
      .reduce((a, i) => a + i.total, 0);
    so.per_billed = so.total > 0 ? Math.min(100, Math.round((billed / so.total) * 100)) : 0;
    if (so.per_delivered >= 100 && so.per_billed >= 100) so.status = 'Completed';
    else if (so.per_billed >= 100) so.status = 'To Deliver';
  }

  // ─── WHITELISTED SERVER METHOD EMULATION ───────────────────────────────────

  async callMethod<R = unknown>(method: string, args: Record<string, unknown> = {}): Promise<R> {
    const company = this.getCompany();
    const refDate = company.reference_date;
    const user = this.getActiveUser();

    switch (method) {
      // Standard ERPNext v16 selling conversion methods
      case 'erpnext.selling.doctype.quotation.quotation.make_sales_order': {
        const sourceName = String(args.source_name || '');
        const poNo = args.po_no ? String(args.po_no) : undefined;
        const deliveryDate = args.delivery_date ? String(args.delivery_date) : addDays(refDate, 14);
        const q = await this.getDoc('Quotation', sourceName);
        const so = await this.insertDoc('Sales Order', {
          docstatus: 1,
          customer: q.party_name,
          customer_name: q.customer_name,
          transaction_date: refDate,
          delivery_date: deliveryDate,
          po_no: poNo,
          division: q.division,
          items: q.items.map((l) => ({ ...l, delivered_qty: 0, billed_qty: 0 })),
          status: 'To Deliver and Bill',
          quotation_ref: q.name,
          project_ref: q.project_ref,
          sales_person: q.sales_person,
          payment_terms: q.payment_terms,
          group_by_category: q.group_by_category,
          print_lang: q.print_lang,
        });
        await this.updateDoc('Quotation', q.name, { status: 'Ordered', docstatus: 1 });
        this.emit();
        return so as R;
      }

      case 'erpnext.selling.doctype.sales_order.sales_order.make_delivery_note': {
        const sourceName = String(args.source_name || '');
        const so = await this.getDoc('Sales Order', sourceName);
        const qtys = (args.qtys || {}) as Record<string, number>;
        const warehouse = String(args.set_warehouse || 'Main Store - Umm Salal');
        const receiverName = String(args.receiver_name || '');
        const receiverContact = String(args.receiver_contact || '');
        const lines = so.items
          .map((l) => {
            const rem = Math.max(0, l.qty - (l.delivered_qty || 0));
            const qty = qtys[l.name] !== undefined ? Math.min(rem, Number(qtys[l.name]) || 0) : rem;
            if (qty <= 0) return null;
            return {
              ...l,
              qty,
              amount: Math.round(qty * l.rate * 100) / 100,
              against_sales_order: so.name,
              so_detail: l.name,
            };
          })
          .filter(Boolean) as DeliveryNoteDoc['items'];

        if (lines.length === 0) throw new Error('No remaining quantity to deliver.');

        const dn = await this.insertDoc('Delivery Note', {
          docstatus: 1,
          customer: so.customer,
          customer_name: so.customer_name,
          posting_date: refDate,
          division: so.division,
          set_warehouse: warehouse,
          items: lines,
          receiver_name: receiverName,
          receiver_contact: receiverContact,
          status: 'To Bill',
          print_lang: so.print_lang,
        });
        this.applyDeliveryNoteStock(dn, -1);
        this.persist(this.db);
        this.emit();
        return dn as R;
      }

      case 'erpnext.selling.doctype.sales_order.sales_order.make_sales_invoice': {
        const sourceName = args.source_name ? String(args.source_name) : undefined;
        const dnNames = Array.isArray(args.delivery_notes) ? (args.delivery_notes as string[]) : [];
        const overrideReason = args.credit_override_reason ? String(args.credit_override_reason) : undefined;
        const modeOfPayment = String(args.mode_of_payment || 'Cash') as PaymentEntryDoc['mode_of_payment'];

        let customer = '';
        let customerName = '';
        let division: DivisionName = 'Trading';
        let poNo: string | undefined;
        let projectRef: string | undefined;
        let salesPerson = user.name;
        let paymentTerms = 'Net 30 Days';
        let groupByCategory = false;
        let printLang: 'en' | 'bilingual' = 'en';
        let items: SalesInvoiceDoc['items'] = [];
        let workStart = refDate;

        if (dnNames.length > 0) {
          const dns = this.db.docs['Delivery Note'].filter((d) => dnNames.includes(d.name));
          if (dns.length === 0) throw new Error('Selected Delivery Notes not found.');
          const first = dns[0];
          customer = first.customer;
          customerName = first.customer_name;
          division = first.division;
          printLang = first.print_lang;
          workStart = first.posting_date;
          items = dns.flatMap((d) =>
            d.items.map((l) => ({ ...l, delivery_note: d.name }))
          );
          const linkedSoName = first.items[0]?.against_sales_order;
          if (linkedSoName) {
            const so = this.db.docs['Sales Order'].find((s) => s.name === linkedSoName);
            if (so) {
              poNo = so.po_no;
              projectRef = so.project_ref;
              salesPerson = so.sales_person;
              paymentTerms = so.payment_terms;
              groupByCategory = so.group_by_category;
            }
          }
        } else if (sourceName) {
          const so = await this.getDoc('Sales Order', sourceName);
          customer = so.customer;
          customerName = so.customer_name;
          division = so.division;
          poNo = so.po_no;
          projectRef = so.project_ref;
          salesPerson = so.sales_person;
          paymentTerms = so.payment_terms;
          groupByCategory = so.group_by_category;
          printLang = so.print_lang;
          workStart = so.transaction_date;
          items = so.items.map((l) => ({ ...l, against_sales_order: so.name }));
        } else {
          throw new Error('Provide source_name (Sales Order) or delivery_notes.');
        }

        const cust = this.db.docs.Customer.find((c) => c.name === customer);
        const isCash = cust?.customer_group === 'Cash Customers';
        const total = sumLineItems(items);
        const peNo = isCash ? this.nextCounter('PE', 'PE-2026-') : undefined;

        const inv = await this.insertDoc('Sales Invoice', {
          docstatus: 1,
          customer,
          customer_name: customerName,
          customer_group: isCash ? 'Cash Customers' : 'Credit Customers',
          posting_date: refDate,
          due_date: isCash ? refDate : addDays(refDate, cust?.credit_days || 30),
          po_no: poNo,
          division,
          items,
          paid_amount: isCash ? total : 0,
          is_return: false,
          invoice_subject: projectRef || `${division} — Commercial Invoice`,
          project_ref_no: projectRef,
          demand_number: dnNames.length > 0 ? dnNames.join(', ') : undefined,
          work_start_date: workStart,
          work_finish_date: refDate,
          against_sales_order: sourceName || items[0]?.against_sales_order,
          delivery_notes: dnNames,
          receipt_no: peNo,
          payment_terms: isCash ? 'Cash on Delivery' : paymentTerms,
          sales_person: salesPerson,
          group_by_category: groupByCategory,
          print_lang: printLang,
          credit_override_by: overrideReason ? user.full_name : undefined,
          credit_override_reason: overrideReason,
        });

        if (isCash && peNo) {
          this.db.docs['Payment Entry'].unshift({
            name: peNo,
            docstatus: 1,
            payment_type: 'Receive',
            party_type: 'Customer',
            party: customer,
            party_name: customerName,
            posting_date: refDate,
            paid_amount: inv.grand_total,
            mode_of_payment: modeOfPayment,
            reference_no: peNo,
            division,
            references: [{ reference_doctype: 'Sales Invoice', reference_name: inv.name, allocated_amount: inv.grand_total }],
          });
        }

        for (const dnName of dnNames) {
          const dn = this.db.docs['Delivery Note'].find((d) => d.name === dnName);
          if (dn) dn.status = 'Completed';
        }
        if (inv.against_sales_order) this.recalcSalesOrderBilling(inv.against_sales_order);
        if (overrideReason) {
          this.appendAudit({
            division,
            module: 'Credit Control',
            action: 'Credit Block Override',
            reference_doctype: 'Sales Invoice',
            reference_name: inv.name,
            details: `Manager ${user.full_name} overrode credit block. Reason: ${overrideReason}`,
          });
        }
        this.persist(this.db);
        this.emit();
        return inv as R;
      }

      case 'pasco.api.convert_lead_to_quotation': {
        const lead = await this.getDoc('Lead', String(args.lead_name));
        let cust = this.db.docs.Customer.find(
          (c) => c.customer_name.toLowerCase() === lead.company_name.toLowerCase()
        );
        if (!cust) {
          cust = await this.insertDoc('Customer', {
            customer_name: lead.company_name,
            customer_type: 'Company',
            customer_group: 'Credit Customers',
            territory: 'Doha, Qatar',
            payment_terms: 'Net 30 Days',
            credit_days: 30,
            credit_limits: [{ company: COMPANY_NAME, credit_limit: 0 }],
            mobile_no: lead.mobile_no,
            email_id: lead.email_id,
            address_display: 'Doha, Qatar',
            contact_person: lead.lead_name,
            default_print_lang: 'bilingual',
            credit_approved: false,
          });
        }
        const divCode = DIVISION_NAME_TO_CODE[lead.division];
        const meta = company.divisions[divCode];
        const quote = await this.insertDoc('Quotation', {
          docstatus: 0,
          quotation_to: 'Customer',
          party_name: cust.name,
          customer_name: cust.customer_name,
          transaction_date: refDate,
          valid_till: addDays(refDate, meta.default_validity_days),
          division: lead.division,
          items: [
            {
              name: `qi-${Date.now()}`,
              item_code: `SVC-${divCode}`,
              item_name: lead.title,
              description: lead.notes || 'Scope as discussed with customer.',
              qty: 1,
              uom: 'ls',
              rate: lead.expected_value || 0,
              amount: lead.expected_value || 0,
            },
          ],
          status: 'Draft',
          terms: meta.default_terms,
          payment_terms: meta.default_payment_terms,
          contact_mobile: cust.mobile_no,
          contact_email: cust.email_id,
          address_display: cust.address_display,
          attention_name: lead.lead_name,
          attention_position: 'Procurement / Operations',
          attention_mobile: lead.mobile_no,
          revision_no: 0,
          signatory_name: 'Hashir Cheriya',
          signatory_designation: 'Operation Manager',
          project_ref: lead.title,
          sales_person: lead.lead_owner || user.name,
          group_by_category: divCode === 'CON' || divCode === 'FM',
          print_lang: cust.default_print_lang,
          revisions: [],
        });
        await this.updateDoc('Lead', lead.name, {
          status: 'Converted',
          converted_customer: cust.name,
          converted_quotation: quote.name,
        });
        this.emit();
        return { customer: cust, quotation: quote } as R;
      }

      case 'pasco.api.award_supplier_quotation': {
        const sq = await this.getDoc('Supplier Quotation', String(args.sq_name));
        const supplierId = String(args.supplier);
        const offer = sq.offers.find((o) => o.supplier === supplierId);
        if (!offer) throw new Error('Supplier offer not found.');
        const sup = this.db.docs.Supplier.find((s) => s.name === supplierId);
        const po = await this.insertDoc('Purchase Order', {
          docstatus: 0,
          supplier: supplierId,
          supplier_name: offer.supplier_name,
          division: sq.division,
          transaction_date: refDate,
          schedule_date: addDays(refDate, offer.delivery_days || 7),
          currency: offer.currency,
          conversion_rate: offer.conversion_rate,
          items: sq.items.map((l) => {
            const rate = offer.unit_rates_foreign[l.name] ?? l.estimated_rate;
            return {
              name: `poi-${Date.now()}-${l.name}`,
              item_code: l.item_code,
              item_name: l.item_name,
              qty: l.qty,
              received_qty: 0,
              uom: l.uom,
              rate,
              amount: rate * l.qty,
              base_rate: rate * offer.conversion_rate,
              base_amount: rate * l.qty * offer.conversion_rate,
            };
          }),
          workflow_state: 'Pending',
          status: 'Draft',
          lpo_subject: sq.project || `Supply against ${sq.material_request}`,
          supplier_attention: sup?.contact_person,
          supplier_quote_ref: offer.quote_ref || sq.name,
          supplier_quote_date: offer.quote_date || sq.transaction_date,
          delivery_note_text: 'Deliver to PASCO Main Store, Zone 71 Umm Salal, Doha, Qatar.',
          payment_terms: offer.payment_terms,
          notes: 'Original invoice with signed Delivery Note and LPO copy required.',
          supplier_quotation: sq.name,
          print_lang: 'en',
        });
        await this.updateDoc('Supplier Quotation', sq.name, {
          status: 'Awarded',
          docstatus: 1,
          awarded_supplier: supplierId,
          purchase_order: po.name,
        });
        const mr = this.db.docs['Material Request'].find((m) => m.name === sq.material_request);
        if (mr) mr.status = 'Ordered';
        this.persist(this.db);
        this.emit();
        return po as R;
      }

      case 'pasco.api.receive_purchase_order': {
        const po = await this.getDoc('Purchase Order', String(args.po_name));
        const warehouse = String(args.set_warehouse || 'Main Store - Umm Salal');
        const supDn = String(args.supplier_delivery_note || `DN-${Date.now().toString().slice(-4)}`);
        const qtys = (args.qtys || {}) as Record<string, number>;
        const serialsMap = (args.serials || {}) as Record<string, string[]>;

        const recItems: PurchaseReceiptDoc['items'] = [];
        for (const l of po.items) {
          const rem = Math.max(0, l.qty - l.received_qty);
          const q = qtys[l.name] !== undefined ? Math.min(rem, Number(qtys[l.name]) || 0) : rem;
          if (q <= 0) continue;
          const serialNos = serialsMap[l.name] || [];
          recItems.push({
            item_code: l.item_code,
            item_name: l.item_name,
            qty: q,
            uom: l.uom,
            rate_qar: l.base_rate,
            serial_nos: serialNos.length ? serialNos : undefined,
          });
          l.received_qty += q;

          const itm = this.db.docs.Item.find((i) => i.item_code === l.item_code);
          if (itm) {
            const prevQty = Object.values(itm.stock_by_warehouse).reduce((a, b) => a + b, 0);
            const prevVal = prevQty * itm.valuation_rate;
            const addQty = convertUnitQty(q, l.uom, itm.stock_uom) ?? q;
            const newQty = prevQty + addQty;
            if (newQty > 0) {
              itm.valuation_rate = Math.round(((prevVal + q * l.base_rate) / newQty) * 100) / 100;
            }
            itm.stock_by_warehouse[warehouse] = (itm.stock_by_warehouse[warehouse] || 0) + addQty;
          }
          for (const sn of serialNos) {
            if (!sn.trim()) continue;
            const exists = this.db.docs['Serial No'].some((s) => s.serial_no === sn.trim());
            if (!exists) {
              this.db.docs['Serial No'].unshift({
                name: sn.trim(),
                docstatus: 0,
                serial_no: sn.trim(),
                item_code: l.item_code,
                item_name: l.item_name,
                division: po.division,
                warehouse,
                status: 'Active',
                warranty_months: 36,
                warranty_claims: [],
              } as SerialNoDoc);
            }
          }
        }
        if (recItems.length === 0) throw new Error('Enter at least one quantity to receive.');

        const grn = await this.insertDoc('Purchase Receipt', {
          docstatus: 1,
          purchase_order: po.name,
          supplier: po.supplier,
          supplier_name: po.supplier_name,
          division: po.division,
          set_warehouse: warehouse,
          posting_date: refDate,
          supplier_delivery_note: supDn,
          received_by: user.full_name,
          items: recItems,
        });
        const allDone = po.items.every((l) => l.received_qty >= l.qty);
        await this.updateDoc('Purchase Order', po.name, {
          items: po.items,
          status: allDone ? 'To Bill' : 'To Receive and Bill',
        });
        this.emit();
        return grn as R;
      }

      case 'pasco.api.approve_stock_reconciliation': {
        const sr = await this.getDoc('Stock Reconciliation', String(args.name));
        for (const l of sr.items) {
          const itm = this.db.docs.Item.find((i) => i.item_code === l.item_code);
          if (itm) itm.stock_by_warehouse[sr.warehouse] = l.qty;
        }
        const updated = await this.updateDoc('Stock Reconciliation', sr.name, {
          docstatus: 1,
          workflow_state: 'Approved',
          approved_by: user.full_name,
          approved_on: refDate,
        });
        this.emit();
        return updated as R;
      }

      case 'pasco.api.transfer_stock': {
        const itemCode = String(args.item_code);
        const fromWh = String(args.from_warehouse);
        const toWh = String(args.to_warehouse);
        const qty = Number(args.qty) || 0;
        const itm = this.db.docs.Item.find((i) => i.item_code === itemCode);
        if (!itm) throw new Error('Item not found.');
        const avail = itm.stock_by_warehouse[fromWh] || 0;
        if (qty <= 0 || qty > avail) throw new Error(`Only ${avail} available in ${fromWh}.`);
        itm.stock_by_warehouse[fromWh] = avail - qty;
        itm.stock_by_warehouse[toWh] = (itm.stock_by_warehouse[toWh] || 0) + qty;
        this.appendAudit({
          division: itm.division,
          module: 'Stock',
          action: 'Stock Transfer',
          reference_doctype: 'Item',
          reference_name: itm.item_code,
          details: `Transferred ${qty} ${itm.stock_uom} from ${fromWh} to ${toWh}.`,
        });
        this.persist(this.db);
        this.emit('Item');
        return itm as R;
      }

      case 'pasco.api.generate_payroll_entry': {
        const month = String(args.posting_month || '2026-12');
        const label = String(args.label || 'December 2026');
        const exists = this.db.docs['Payroll Entry'].find((p) => p.posting_month === month);
        if (exists) throw new Error(`Payroll Entry for ${label} already exists.`);
        const slips = this.db.docs.Employee.filter((e) => e.status === 'Active').map((e) => {
          const comm = computeSalespersonCommission(e, this.db.docs['Sales Invoice']).commissionQAR;
          const eosg = calculateQatarEOSG(e, refDate).accrued;
          const net =
            e.basic_salary + e.housing_allowance + e.transport_allowance + e.food_allowance + comm;
          return {
            employee: e.name,
            employee_name: e.employee_name,
            arabic_name: e.arabic_name,
            division: e.division,
            qid_number: e.qid_number,
            bank_short_name: e.bank_short_name,
            iban: e.iban,
            working_days: 30,
            basic_salary: e.basic_salary,
            housing_allowance: e.housing_allowance,
            transport_allowance: e.transport_allowance,
            food_allowance: e.food_allowance,
            overtime_hours: 0,
            overtime_amount: 0,
            commission_amount: comm,
            deductions_amount: 0,
            advance_recovery: 0,
            net_pay: Math.round(net * 100) / 100,
            eosg_cumulative: eosg,
          };
        });
        const entry = await this.insertDoc('Payroll Entry', {
          name: `PAY-${month}`,
          docstatus: 0,
          posting_month: month,
          label,
          posting_date: refDate,
          status: 'Draft',
          slips,
        } as Partial<PayrollEntryDoc>);
        return entry as R;
      }

      case 'pasco.api.stamp_tally_batch': {
        const batchNo = this.nextCounter('TB', 'TB-2026-');
        const sinvs = (args.sales_invoices || []) as string[];
        const pinvs = (args.purchase_invoices || []) as string[];
        const pays = (args.payments || []) as string[];
        for (const id of sinvs) {
          const d = this.db.docs['Sales Invoice'].find((x) => x.name === id);
          if (d) d.tally_exported_batch = batchNo;
        }
        for (const id of pinvs) {
          const d = this.db.docs['Purchase Invoice'].find((x) => x.name === id);
          if (d) d.tally_exported_batch = batchNo;
        }
        for (const id of pays) {
          const d = this.db.docs['Payment Entry'].find((x) => x.name === id);
          if (d) d.tally_exported_batch = batchNo;
        }
        const batch = await this.insertDoc('Tally Export Batch', {
          name: batchNo,
          docstatus: 1,
          exported_at: new Date().toISOString(),
          exported_by: user.full_name,
          format: (args.format as 'XML' | 'CSV') || 'XML',
          sales_invoice_count: sinvs.length,
          purchase_invoice_count: pinvs.length,
          payment_count: pays.length,
          total_value: Number(args.total_value) || 0,
          file_name: String(args.file_name || `PASCO_TallyPrime_${refDate}.xml`),
        });
        this.emit();
        return batch as R;
      }

      case 'pasco.api.switch_demo_user': {
        const targetEmail = String(args.user);
        const found = this.db.docs.User.find((u) => u.name === targetEmail || u.email === targetEmail);
        if (!found) throw new Error('User not found.');
        this.db.logged_user = found.name;
        this.appendAudit({
          division: 'All',
          module: 'Security',
          action: 'Switched Active Role',
          reference_doctype: 'User',
          reference_name: found.name,
          details: `Switched session to ${found.full_name} (${found.roles.join(', ')}).`,
        });
        this.persist(this.db);
        this.emit();
        return { user: found.name, full_name: found.full_name, roles: found.roles } as R;
      }

      case 'pasco.api.export_backup': {
        return structuredClone(this.db) as R;
      }

      case 'pasco.api.import_backup': {
        const raw = args.snapshot as Partial<LocalDatabase>;
        if (!raw || raw.version !== 2 || !raw.docs || !Array.isArray(raw.docs.Customer)) {
          throw new Error('Backup JSON must be an ERPNext v16 PASCO snapshot (version 2).');
        }
        this.persist(raw as LocalDatabase);
        this.emit();
        return { ok: true } as R;
      }

      case 'pasco.api.reset_demo_data': {
        const fresh = createErpSeedDatabase();
        this.persist(fresh);
        this.emit();
        return { ok: true } as R;
      }

      default:
        throw new Error(`Unknown local method: ${method}`);
    }
  }

  async login(usr: string, _pwd: string): Promise<LoginResult> {
    const target =
      this.db.docs.User.find(
        (u) => u.email.toLowerCase() === usr.toLowerCase() || u.name.toLowerCase() === usr.toLowerCase()
      ) || this.db.docs.User[0];
    this.db.logged_user = target.name;
    try {
      window.sessionStorage.setItem(LOCAL_SESSION_KEY, target.name);
    } catch {
      // ignore
    }
    this.persist(this.db);
    this.emit();
    return { user: target.name, full_name: target.full_name, roles: [...target.roles] };
  }

  async logout(): Promise<void> {
    try {
      window.sessionStorage.removeItem(LOCAL_SESSION_KEY);
    } catch {
      // ignore
    }
    this.emit();
  }

  async getLoggedUser(): Promise<string | null> {
    try {
      const s = window.sessionStorage.getItem(LOCAL_SESSION_KEY);
      if (!s) return null;
      return this.db.logged_user || s;
    } catch {
      return null;
    }
  }

  async getRoles(): Promise<string[]> {
    return [...this.getActiveUser().roles];
  }
}

// ─── FRAPPE / ERPNEXT v16 REST DATA SERVICE ──────────────────────────────────

function readCsrfToken(): string {
  const w = window as unknown as { csrf_token?: string; frappe?: { csrf_token?: string } };
  if (w.csrf_token && w.csrf_token !== '{{ csrf_token }}') return w.csrf_token;
  if (w.frappe?.csrf_token) return w.frappe.csrf_token;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]');
  if (meta?.content) return meta.content;
  const match = document.cookie.match(/(?:^|;\s*)csrf_token=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : '';
}

export class FrappeDataService implements DataService {
  readonly backend = 'frappe' as const;
  private baseUrl: string;
  private listeners = new Set<(doctype?: string) => void>();

  constructor(baseUrl = '') {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  subscribe(listener: (doctype?: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(doctype?: string) {
    this.listeners.forEach((fn) => fn(doctype));
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers as Record<string, string> | undefined),
    };
    const csrf = readCsrfToken();
    if (csrf) headers['X-Frappe-CSRF-Token'] = csrf;

    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      credentials: 'include',
      headers,
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg =
        json._server_messages ||
        json.exception ||
        json.message ||
        `Frappe API error (${res.status})`;
      throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
    }
    return (json.data !== undefined ? json.data : json.message !== undefined ? json.message : json) as T;
  }

  async getList<K extends DocTypeName>(doctype: K, options?: GetListOptions): Promise<DoctypeMap[K][]> {
    const params = new URLSearchParams();
    params.set('fields', JSON.stringify(options?.fields && options.fields.length ? options.fields : ['*']));
    if (options?.filters && options.filters.length > 0) {
      params.set('filters', JSON.stringify(options.filters));
    }
    if (options?.orderBy) params.set('order_by', options.orderBy);
    params.set('limit_page_length', String(options?.limit ?? 200));
    if (options?.start) params.set('limit_start', String(options.start));
    return this.request<DoctypeMap[K][]>(
      `/api/resource/${encodeURIComponent(doctype)}?${params.toString()}`
    );
  }

  async getDoc<K extends DocTypeName>(doctype: K, name: string): Promise<DoctypeMap[K]> {
    return this.request<DoctypeMap[K]>(
      `/api/resource/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`
    );
  }

  async insertDoc<K extends DocTypeName>(doctype: K, doc: Partial<DoctypeMap[K]>): Promise<DoctypeMap[K]> {
    const created = await this.request<DoctypeMap[K]>(
      `/api/resource/${encodeURIComponent(doctype)}`,
      { method: 'POST', body: JSON.stringify(doc) }
    );
    this.emit(doctype);
    return created;
  }

  async updateDoc<K extends DocTypeName>(
    doctype: K,
    name: string,
    patch: Partial<DoctypeMap[K]>
  ): Promise<DoctypeMap[K]> {
    const updated = await this.request<DoctypeMap[K]>(
      `/api/resource/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`,
      { method: 'PUT', body: JSON.stringify(patch) }
    );
    this.emit(doctype);
    return updated;
  }

  async submitDoc<K extends DocTypeName>(doctype: K, name: string): Promise<DoctypeMap[K]> {
    const doc = await this.getDoc(doctype, name);
    const res = await this.request<DoctypeMap[K]>('/api/method/frappe.client.submit', {
      method: 'POST',
      body: JSON.stringify({ doc: { ...doc, doctype } }),
    });
    this.emit(doctype);
    return res;
  }

  async cancelDoc<K extends DocTypeName>(doctype: K, name: string): Promise<DoctypeMap[K]> {
    const res = await this.request<DoctypeMap[K]>('/api/method/frappe.client.cancel', {
      method: 'POST',
      body: JSON.stringify({ doctype, name }),
    });
    this.emit(doctype);
    return res;
  }

  async deleteDoc<K extends DocTypeName>(doctype: K, name: string): Promise<void> {
    await this.request<void>(
      `/api/resource/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`,
      { method: 'DELETE' }
    );
    this.emit(doctype);
  }

  async callMethod<R = unknown>(method: string, args?: Record<string, unknown>): Promise<R> {
    const res = await this.request<R>(`/api/method/${encodeURIComponent(method)}`, {
      method: 'POST',
      body: JSON.stringify(args || {}),
    });
    this.emit();
    return res;
  }

  async login(usr: string, pwd: string): Promise<LoginResult> {
    const res = await this.request<{ full_name?: string }>('/api/method/login', {
      method: 'POST',
      body: JSON.stringify({ usr, pwd }),
    });
    const user = (await this.getLoggedUser()) || usr;
    const roles = await this.getRoles();
    this.emit();
    return { user, full_name: res.full_name || user, roles };
  }

  async logout(): Promise<void> {
    await this.request('/api/method/logout', { method: 'POST' });
    this.emit();
  }

  async getLoggedUser(): Promise<string | null> {
    try {
      const user = await this.request<string>('/api/method/frappe.auth.get_logged_user');
      if (!user || user === 'Guest') return null;
      return user;
    } catch {
      return null;
    }
  }

  async getRoles(): Promise<string[]> {
    try {
      const roles = await this.request<string[]>('/api/method/frappe.core.doctype.user.user.get_roles');
      return Array.isArray(roles) ? roles : [];
    } catch {
      return [];
    }
  }
}

// ─── ACTIVE SINGLETON SELECTED BY VITE_DATA_BACKEND ──────────────────────────

const selectedBackend =
  (import.meta.env.VITE_DATA_BACKEND as string | undefined)?.toLowerCase() === 'frappe'
    ? 'frappe'
    : 'local';

const frappeBaseUrl = (import.meta.env.VITE_FRAPPE_BASE_URL as string | undefined) || '';

export const dataService: DataService =
  selectedBackend === 'frappe'
    ? new FrappeDataService(frappeBaseUrl)
    : new LocalDataService();

// ─── REACT HOOKS (useList, useDoc, useSave) ──────────────────────────────────

export function useList<K extends DocTypeName>(
  doctype: K,
  options?: GetListOptions,
  enabled = true
) {
  const [data, setData] = useState<DoctypeMap[K][]>([]);
  const [loading, setLoading] = useState<boolean>(enabled);
  const [error, setError] = useState<string | null>(null);

  const key = useMemo(
    () =>
      JSON.stringify({
        fields: options?.fields,
        filters: options?.filters,
        orderBy: options?.orderBy,
        limit: options?.limit,
        start: options?.start,
      }),
    [options?.fields, options?.filters, options?.orderBy, options?.limit, options?.start]
  );

  const optsRef = useRef(options);
  optsRef.current = options;

  const reload = useCallback(async () => {
    if (!enabled) return;
    try {
      const rows = await dataService.getList(doctype, optsRef.current);
      setData(rows);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [doctype, key, enabled]);

  useEffect(() => {
    let active = true;
    if (!enabled) {
      setLoading(false);
      return;
    }
    setLoading(true);
    dataService
      .getList(doctype, optsRef.current)
      .then((rows) => {
        if (active) {
          setData(rows);
          setError(null);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : String(err));
          setLoading(false);
        }
      });

    const unsub = dataService.subscribe((changed) => {
      if (!changed || changed === doctype) {
        dataService
          .getList(doctype, optsRef.current)
          .then((rows) => {
            if (active) setData(rows);
          })
          .catch(() => {});
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, [doctype, key, enabled]);

  return { data, loading, error, reload };
}

export function useDoc<K extends DocTypeName>(doctype: K, name: string | null | undefined) {
  const [data, setData] = useState<DoctypeMap[K] | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(name));
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!name) {
      setData(null);
      setLoading(false);
      return;
    }
    try {
      const doc = await dataService.getDoc(doctype, name);
      setData(doc);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [doctype, name]);

  useEffect(() => {
    let active = true;
    if (!name) {
      setData(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    dataService
      .getDoc(doctype, name)
      .then((doc) => {
        if (active) {
          setData(doc);
          setError(null);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : String(err));
          setLoading(false);
        }
      });

    const unsub = dataService.subscribe((changed) => {
      if (!changed || changed === doctype) {
        dataService
          .getDoc(doctype, name)
          .then((doc) => {
            if (active) setData(doc);
          })
          .catch(() => {});
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, [doctype, name]);

  return { data, loading, error, reload };
}

export function useSave<K extends DocTypeName>(doctype: K) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wrap = useCallback(async <R,>(fn: () => Promise<R>): Promise<R> => {
    setSaving(true);
    setError(null);
    try {
      return await fn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      throw err;
    } finally {
      setSaving(false);
    }
  }, []);

  const insert = useCallback(
    (doc: Partial<DoctypeMap[K]>) => wrap(() => dataService.insertDoc(doctype, doc)),
    [doctype, wrap]
  );

  const update = useCallback(
    (name: string, patch: Partial<DoctypeMap[K]>) =>
      wrap(() => dataService.updateDoc(doctype, name, patch)),
    [doctype, wrap]
  );

  const submit = useCallback(
    (name: string) => wrap(() => dataService.submitDoc(doctype, name)),
    [doctype, wrap]
  );

  const cancel = useCallback(
    (name: string) => wrap(() => dataService.cancelDoc(doctype, name)),
    [doctype, wrap]
  );

  const remove = useCallback(
    (name: string) => wrap(() => dataService.deleteDoc(doctype, name)),
    [doctype, wrap]
  );

  const call = useCallback(
    <R = unknown,>(method: string, args?: Record<string, unknown>) =>
      wrap(() => dataService.callMethod<R>(method, args)),
    [wrap]
  );

  return { insert, update, submit, cancel, remove, call, saving, error };
}

export type { PurchaseInvoiceDoc, SupplierQuotationDoc };
export { COMPANY_NAME };
