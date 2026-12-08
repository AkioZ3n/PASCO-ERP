// ─── ERPNEXT v16 / FRAPPE DOMAIN TYPES (SNAKE_CASE) ──────────────────────────
// Every document identifier is "name".
// docstatus: 0 = Draft, 1 = Submitted, 2 = Cancelled.

export type DocStatus = 0 | 1 | 2;

export type DivisionCode = 'CON' | 'FM' | 'ADV' | 'TRD' | 'PWR';

export type DivisionName =
  | 'Construction & Renovations'
  | 'Facility Management'
  | 'Advertising, Branding & Printing'
  | 'Trading'
  | 'Power Solutions';

export const DIVISION_CODES: DivisionCode[] = ['CON', 'FM', 'ADV', 'TRD', 'PWR'];

export const DIVISION_NAMES: DivisionName[] = [
  'Construction & Renovations',
  'Facility Management',
  'Advertising, Branding & Printing',
  'Trading',
  'Power Solutions',
];

export const DIVISION_CODE_TO_NAME: Record<DivisionCode, DivisionName> = {
  CON: 'Construction & Renovations',
  FM: 'Facility Management',
  ADV: 'Advertising, Branding & Printing',
  TRD: 'Trading',
  PWR: 'Power Solutions',
};

export const DIVISION_NAME_TO_CODE: Record<DivisionName, DivisionCode> = {
  'Construction & Renovations': 'CON',
  'Facility Management': 'FM',
  'Advertising, Branding & Printing': 'ADV',
  Trading: 'TRD',
  'Power Solutions': 'PWR',
};

export function toDivisionCode(val?: string): DivisionCode | 'ALL' {
  if (!val || val === 'ALL' || val === 'All') return 'ALL';
  if (val in DIVISION_CODE_TO_NAME) return val as DivisionCode;
  if (val in DIVISION_NAME_TO_CODE) return DIVISION_NAME_TO_CODE[val as DivisionName];
  return 'ALL';
}

export function toDivisionName(code: DivisionCode): DivisionName {
  return DIVISION_CODE_TO_NAME[code];
}

export interface FrappeBaseDoc {
  name: string;
  doctype?: string;
  docstatus: DocStatus;
  creation?: string;
  modified?: string;
  owner?: string;
}

export interface FileAttachment {
  name: string;
  file_name: string;
  file_type: string;
  size_label: string;
  uploaded_on: string;
  uploaded_by: string;
  file_url?: string;
  data_url?: string;
}

export type CurrencyCode = 'QAR' | 'USD' | 'INR';

export type UomCode = 'kg' | 'bag_8' | 'bag_10' | 'bag_25' | 'pcs' | 'm' | 'm2' | 'ls' | 'unit' | 'hr';

export type ModeOfPayment = 'Cash' | 'Bank Transfer' | 'Card' | 'Cheque';

export interface DivisionMeta {
  code: DivisionCode;
  division_name: DivisionName;
  short_name: string;
  arabic_name: string;
  tagline: string;
  default_payment_terms: string;
  default_validity_days: number;
  default_terms: string;
  quote_prefix: string;
  so_prefix: string;
  dn_prefix: string;
  inv_prefix: string;
  cn_prefix: string;
}

// ─── ERPNEXT ROLES & USER ────────────────────────────────────────────────────

export type ErpRole =
  | 'System Manager'
  | 'Managing Director'
  | 'Accounts Manager'
  | 'Sales Manager'
  | 'Sales User'
  | 'Purchase Manager'
  | 'Purchase User'
  | 'Stock Manager'
  | 'Stock User'
  | 'Projects Manager'
  | 'Projects User'
  | 'HR Manager'
  | 'HR User'
  | 'Manufacturing User';

export type PermissionAction =
  | 'approve_lpo'
  | 'override_credit'
  | 'approve_credit_terms'
  | 'approve_stock_adjustment'
  | 'approve_expense'
  | 'approve_leave'
  | 'override_floor_price'
  | 'manage_categories'
  | 'manage_users'
  | 'run_payroll'
  | 'export_tally'
  | 'record_payment'
  | 'manage_backups';

export interface UserDoc extends FrappeBaseDoc {
  full_name: string;
  role_title: string;
  email: string;
  mobile_no: string;
  roles: string[];
  allowed_divisions: DivisionName[];
  remote_access_approved: boolean;
  enabled: boolean;
}

// ─── COMPANY SETTINGS ────────────────────────────────────────────────────────

export interface CompanyDoc extends FrappeBaseDoc {
  company_name: string;
  arabic_name: string;
  cr_number: string;
  tin_number: string;
  entity_no: string;
  establishment_id: string;
  payer_bank_short_name: string;
  payer_iban: string;
  po_box: string;
  address_display: string;
  arabic_address: string;
  phone_no: string;
  email: string;
  website: string;
  default_currency: 'QAR';
  reference_date: string;
  divisions: Record<DivisionCode, DivisionMeta>;
  counters: Record<string, number>;
}

// ─── WORK CATEGORY ───────────────────────────────────────────────────────────

export interface WorkCategoryDoc extends FrappeBaseDoc {
  category_name: string;
  arabic_name: string;
  division: 'Construction & Renovations' | 'Facility Management';
  enabled: boolean;
}

// ─── AUDIT LOG ───────────────────────────────────────────────────────────────

export interface AuditLogDoc extends FrappeBaseDoc {
  timestamp: string;
  user: string;
  user_name: string;
  role_title: string;
  division: DivisionName | 'All';
  module: string;
  action: string;
  reference_doctype?: string;
  reference_name: string;
  details: string;
}

// ─── CRM: LEAD & TENDER ──────────────────────────────────────────────────────

export type LeadStatus = 'Open' | 'Qualified' | 'Proposal' | 'Negotiation' | 'Converted' | 'Do Not Contact';

export interface LeadDoc extends FrappeBaseDoc {
  title: string;
  company_name: string;
  lead_name: string;
  mobile_no: string;
  email_id: string;
  division: DivisionName;
  status: LeadStatus;
  source: 'Direct Call' | 'QatarEnergy Portal' | 'Referral' | 'Website' | 'Walk-in' | 'LinkedIn';
  expected_value: number;
  next_contact_date: string;
  lead_owner: string;
  notes: string;
  converted_customer?: string;
  converted_quotation?: string;
}

export type TenderStatus = 'Open' | 'Submitted' | 'Won' | 'Lost';

export interface TenderDoc extends FrappeBaseDoc {
  tender_no: string;
  title: string;
  portal: string;
  customer: string;
  division: DivisionName;
  submission_due: string;
  status: TenderStatus;
  estimated_value: number;
  bid_bond?: number;
  docs_checklist: Array<{ label: string; submitted: boolean }>;
  notes: string;
  attachments: FileAttachment[];
}

// ─── CUSTOMER & CREDIT CONTROL ───────────────────────────────────────────────

export interface CustomerCreditLimitRow {
  company: string;
  credit_limit: number;
}

export interface CustomerDoc extends FrappeBaseDoc {
  customer_name: string;
  arabic_name?: string;
  customer_type: 'Company' | 'Individual';
  customer_group: 'Credit Customers' | 'Cash Customers';
  territory: string;
  payment_terms: string;
  credit_days: number;
  credit_limits: CustomerCreditLimitRow[];
  mobile_no: string;
  email_id: string;
  address_display: string;
  contact_person: string;
  cr_number?: string;
  default_print_lang: 'en' | 'bilingual';
  // Custom Qatar KYC fields (exact requested snake_case names)
  cr_copy?: FileAttachment;
  computer_card?: FileAttachment;
  signatory_qid?: FileAttachment;
  credit_application?: FileAttachment;
  cr_expiry?: string;
  computer_card_expiry?: string;
  signatory_qid_expiry?: string;
  credit_approved: boolean;
  credit_approved_by?: string;
  credit_approved_on?: string;
}

// ─── SELLING CHILD TABLE ROWS ────────────────────────────────────────────────

export interface QuotationItemRow {
  name: string;
  item_code: string;
  item_name: string;
  description: string;
  qty: number;
  uom: UomCode;
  rate: number;
  amount: number;
  work_category?: string;
  part_number?: string;
  section?: string;
}

export interface SalesOrderItemRow extends QuotationItemRow {
  delivered_qty?: number;
  billed_qty?: number;
  serial_nos?: string[];
}

export interface DeliveryNoteItemRow extends QuotationItemRow {
  against_sales_order?: string;
  so_detail?: string;
  serial_nos?: string[];
}

export interface SalesInvoiceItemRow extends QuotationItemRow {
  against_sales_order?: string;
  delivery_note?: string;
  serial_nos?: string[];
}

export interface QuotationRevisionSnapshot {
  revision_no: number;
  revised_on: string;
  revised_by: string;
  note: string;
  grand_total: number;
  items: QuotationItemRow[];
}

// ─── SELLING DOCTYPES ────────────────────────────────────────────────────────

export interface QuotationDoc extends FrappeBaseDoc {
  quotation_to: 'Customer' | 'Lead';
  party_name: string;
  customer_name: string;
  transaction_date: string;
  valid_till: string;
  division: DivisionName;
  items: QuotationItemRow[];
  total: number;
  discount_amount: number;
  grand_total: number;
  in_words: string;
  status: 'Draft' | 'Open' | 'Replied' | 'Ordered' | 'Lost' | 'Cancelled';
  terms: string;
  tc_name?: string;
  payment_terms: string;
  contact_mobile: string;
  contact_email: string;
  address_display: string;
  // Custom letterhead fields
  attention_name: string;
  attention_position: string;
  attention_mobile: string;
  demand_number?: string;
  equipment_name?: string;
  engine_model?: string;
  revision_no: number;
  signatory_name: string;
  signatory_designation: string;
  // Supporting workflow fields
  project_ref?: string;
  sales_person: string;
  group_by_category: boolean;
  print_lang: 'en' | 'bilingual';
  revisions: QuotationRevisionSnapshot[];
}

export interface SalesOrderDoc extends FrappeBaseDoc {
  customer: string;
  customer_name: string;
  transaction_date: string;
  delivery_date: string;
  po_no?: string;
  division: DivisionName;
  items: SalesOrderItemRow[];
  total: number;
  grand_total: number;
  in_words: string;
  per_delivered: number;
  per_billed: number;
  status: 'Draft' | 'To Deliver and Bill' | 'To Bill' | 'To Deliver' | 'Completed' | 'Cancelled';
  quotation_ref?: string;
  project_ref?: string;
  sales_person: string;
  payment_terms: string;
  group_by_category: boolean;
  print_lang: 'en' | 'bilingual';
}

export interface DeliveryNoteDoc extends FrappeBaseDoc {
  customer: string;
  customer_name: string;
  posting_date: string;
  division: DivisionName;
  set_warehouse: string;
  items: DeliveryNoteItemRow[];
  total: number;
  grand_total: number;
  receiver_name: string;
  receiver_contact?: string;
  status: 'Draft' | 'To Bill' | 'Completed' | 'Cancelled';
  print_lang: 'en' | 'bilingual';
}

export interface SalesInvoiceDoc extends FrappeBaseDoc {
  customer: string;
  customer_name: string;
  customer_group: 'Credit Customers' | 'Cash Customers';
  posting_date: string;
  due_date: string;
  po_no?: string;
  division: DivisionName;
  items: SalesInvoiceItemRow[];
  total: number;
  retention_pct?: number;
  retention_amount?: number;
  grand_total: number;
  in_words: string;
  paid_amount: number;
  outstanding_amount: number;
  is_return: boolean;
  return_against?: string;
  status: 'Draft' | 'Unpaid' | 'Partly Paid' | 'Paid' | 'Overdue' | 'Return' | 'Cancelled';
  // Custom letterhead fields
  invoice_subject: string;
  project_ref_no?: string;
  demand_number?: string;
  work_start_date?: string;
  work_finish_date?: string;
  // Supporting workflow fields
  against_sales_order?: string;
  delivery_notes: string[];
  receipt_no?: string;
  payment_terms: string;
  sales_person: string;
  group_by_category: boolean;
  print_lang: 'en' | 'bilingual';
  credit_override_by?: string;
  credit_override_reason?: string;
  tally_exported_batch?: string;
}

export interface PaymentEntryReferenceRow {
  reference_doctype: 'Sales Invoice';
  reference_name: string;
  allocated_amount: number;
}

export interface PaymentEntryDoc extends FrappeBaseDoc {
  payment_type: 'Receive';
  party_type: 'Customer';
  party: string;
  party_name: string;
  posting_date: string;
  paid_amount: number;
  mode_of_payment: ModeOfPayment;
  reference_no: string;
  division: DivisionName;
  references: PaymentEntryReferenceRow[];
  tally_exported_batch?: string;
}

// ─── STOCK & ITEMS ───────────────────────────────────────────────────────────

export interface WarehouseDoc extends FrappeBaseDoc {
  warehouse_name: string;
  warehouse_type: 'Main' | 'Site' | 'Transit';
  location: string;
}

export interface ItemDoc extends FrappeBaseDoc {
  item_code: string;
  item_name: string;
  item_group: string;
  division: DivisionName;
  stock_uom: UomCode;
  is_stock_item: boolean;
  description: string;
  has_serial_no?: boolean;
  has_batch_no?: boolean;
  reorder_level: number;
  valuation_rate: number;
  min_selling_rate: number;
  standard_rate: number;
  stock_by_warehouse: Record<string, number>;
}

export interface WarrantyClaimRow {
  name: string;
  claim_date: string;
  issue: string;
  resolution?: string;
  status: 'Open' | 'Resolved';
}

export interface SerialNoDoc extends FrappeBaseDoc {
  serial_no: string;
  item_code: string;
  item_name: string;
  division: DivisionName;
  warehouse: string;
  status: 'Active' | 'Delivered' | 'Installed' | 'Under Warranty';
  customer?: string;
  customer_name?: string;
  sales_invoice?: string;
  purchase_receipt?: string;
  warranty_start_date?: string;
  warranty_expiry_date?: string;
  warranty_months: number;
  installation_site?: string;
  commissioning_date?: string;
  warranty_claims: WarrantyClaimRow[];
}

export interface StockReconciliationItemRow {
  item_code: string;
  item_name: string;
  uom: UomCode;
  current_qty: number;
  qty: number;
  variance_qty: number;
  valuation_rate: number;
}

export interface StockReconciliationDoc extends FrappeBaseDoc {
  warehouse: string;
  posting_date: string;
  workflow_state: 'Pending' | 'Approved' | 'Rejected';
  approved_by?: string;
  approved_on?: string;
  items: StockReconciliationItemRow[];
}

// ─── BUYING DOCTYPES ─────────────────────────────────────────────────────────

export interface SupplierDoc extends FrappeBaseDoc {
  supplier_name: string;
  supplier_group: string;
  country: string;
  default_currency: CurrencyCode;
  payment_terms: string;
  contact_person: string;
  mobile_no: string;
  email_id: string;
}

export interface MaterialRequestItemRow {
  name: string;
  item_code: string;
  item_name: string;
  qty: number;
  uom: UomCode;
  estimated_rate: number;
}

export interface MaterialRequestDoc extends FrappeBaseDoc {
  division: DivisionName;
  project?: string;
  transaction_date: string;
  schedule_date: string;
  requested_by: string;
  status: 'Draft' | 'Pending' | 'RFQ Sent' | 'Ordered' | 'Cancelled';
  items: MaterialRequestItemRow[];
}

export interface SupplierOfferRow {
  supplier: string;
  supplier_name: string;
  quote_ref?: string;
  quote_date?: string;
  currency: CurrencyCode;
  conversion_rate: number;
  delivery_days: number;
  payment_terms: string;
  unit_rates_foreign: Record<string, number>;
  total_foreign: number;
  total_qar: number;
  notes?: string;
}

export interface SupplierQuotationDoc extends FrappeBaseDoc {
  division: DivisionName;
  material_request: string;
  project?: string;
  transaction_date: string;
  status: 'Open' | 'Compared' | 'Awarded' | 'Cancelled';
  items: MaterialRequestItemRow[];
  offers: SupplierOfferRow[];
  awarded_supplier?: string;
  purchase_order?: string;
}

export interface PurchaseOrderItemRow {
  name: string;
  item_code: string;
  item_name: string;
  description?: string;
  qty: number;
  received_qty: number;
  uom: UomCode;
  rate: number; // in PO currency
  amount: number; // in PO currency
  base_rate: number; // in QAR
  base_amount: number; // in QAR
}

export type LpoWorkflowState = 'Draft' | 'Pending' | 'Approved' | 'Rejected';

export interface PurchaseOrderDoc extends FrappeBaseDoc {
  supplier: string;
  supplier_name: string;
  division: DivisionName;
  transaction_date: string;
  schedule_date: string;
  currency: CurrencyCode;
  conversion_rate: number;
  items: PurchaseOrderItemRow[];
  total_foreign: number;
  grand_total: number; // in QAR
  in_words: string;
  workflow_state: LpoWorkflowState;
  status: 'Draft' | 'To Receive and Bill' | 'To Bill' | 'Completed' | 'Cancelled';
  // Custom letterhead LPO fields
  lpo_subject: string;
  supplier_attention?: string;
  supplier_quote_ref?: string;
  supplier_quote_date?: string;
  delivery_note_text?: string;
  payment_terms: string;
  notes?: string;
  supplier_quotation?: string;
  approved_by?: string;
  approved_on?: string;
  print_lang: 'en' | 'bilingual';
}

export interface PurchaseReceiptItemRow {
  item_code: string;
  item_name: string;
  qty: number;
  uom: UomCode;
  rate_qar: number;
  serial_nos?: string[];
}

export interface PurchaseReceiptDoc extends FrappeBaseDoc {
  purchase_order: string;
  supplier: string;
  supplier_name: string;
  division: DivisionName;
  set_warehouse: string;
  posting_date: string;
  supplier_delivery_note: string;
  received_by: string;
  items: PurchaseReceiptItemRow[];
}

export interface PurchaseInvoiceDoc extends FrappeBaseDoc {
  purchase_order: string;
  purchase_receipt?: string;
  supplier: string;
  supplier_name: string;
  division: DivisionName;
  bill_no: string;
  posting_date: string;
  due_date: string;
  subtotal: number;
  landed_cost_amount: number;
  grand_total: number;
  paid_amount: number;
  outstanding_amount: number;
  match_status: 'Matched' | 'Variance';
  status: 'Unpaid' | 'Partly Paid' | 'Paid' | 'Cancelled';
  tally_exported_batch?: string;
}

// ─── OPERATIONS DOCTYPES ─────────────────────────────────────────────────────

export interface ProgressBillingRow {
  name: string;
  cert_no: string;
  posting_date: string;
  description: string;
  pct_claimed: number;
  gross_amount: number;
  retention_held: number;
  net_billed: number;
  sales_invoice?: string;
  retention_released: boolean;
}

export interface VariationOrderRow {
  name: string;
  vo_no: string;
  title: string;
  work_category?: string;
  amount: number;
  status: 'Pending' | 'Approved' | 'Rejected';
}

export interface ProjectDoc extends FrappeBaseDoc {
  project_name: string;
  customer: string;
  customer_name: string;
  division: DivisionName;
  sales_order?: string;
  expected_start_date: string;
  expected_end_date: string;
  contract_value: number;
  retention_pct: number;
  budget_materials: number;
  budget_labour: number;
  budget_subcontractor: number;
  actual_materials: number;
  actual_labour: number;
  actual_subcontractor: number;
  status: 'Open' | 'On Hold' | 'Completed';
  progress_billings: ProgressBillingRow[];
  variations: VariationOrderRow[];
}

export interface MaintenanceContractDoc extends FrappeBaseDoc {
  customer: string;
  customer_name: string;
  division: DivisionName;
  period_type: 'Monthly' | 'Quarterly' | 'Yearly' | 'Custom';
  start_date: string;
  end_date: string;
  next_billing_date: string;
  billing_amount: number;
  sites: string[];
  scope: string;
  status: 'Active' | 'Expiring' | 'Expired';
  invoices_generated: string[];
}

export interface MaintenanceVisitDoc extends FrappeBaseDoc {
  maintenance_contract: string;
  customer: string;
  customer_name: string;
  division: DivisionName;
  site: string;
  work_category?: string;
  priority: 'Emergency' | 'High' | 'Normal';
  opening_date: string;
  completion_date?: string;
  complaint: string;
  technician: string;
  materials_used: Array<{ item_code?: string; item_name: string; qty: number; uom: UomCode }>;
  sign_off_name?: string;
  status: 'Open' | 'In Progress' | 'Completed';
  print_lang: 'en' | 'bilingual';
}

export interface PrintJobCardDoc extends FrappeBaseDoc {
  title: string;
  customer: string;
  customer_name: string;
  division: DivisionName;
  sales_order?: string;
  due_date: string;
  size: string;
  material: string;
  quantity: number;
  specifications: string;
  artwork_status: 'Pending' | 'Approved' | 'Revision';
  artwork_file?: FileAttachment;
  artwork_approved_by?: string;
  artwork_approved_on?: string;
  materials_used: Array<{ item_code: string; item_name: string; qty: number; uom: UomCode; amount: number }>;
  labour_cost: number;
  outsourced_cost: number;
  status: 'Awaiting Artwork' | 'In Production' | 'Ready' | 'Delivered';
  print_lang: 'en' | 'bilingual';
}

export interface LandedCostShipmentItemRow {
  item_code: string;
  item_name: string;
  weight_kg: number;
  fob_foreign: number;
  expected_selling_per_kg: number;
}

export interface LandedCostShipmentDoc extends FrappeBaseDoc {
  purchase_order: string;
  supplier: string;
  supplier_name: string;
  division: DivisionName;
  origin_country: string;
  currency: 'INR' | 'USD';
  conversion_rate: number;
  etd: string;
  eta: string;
  freight_qar: number;
  customs_qar: number;
  clearing_qar: number;
  handling_qar: number;
  status: 'In Transit' | 'Clearing' | 'Landed';
  items: LandedCostShipmentItemRow[];
}

export interface PowerInstallationDoc extends FrappeBaseDoc {
  serial_no: string;
  customer: string;
  customer_name: string;
  division: DivisionName;
  site: string;
  technician: string;
  scheduled_date: string;
  commissioned_date?: string;
  checklist: Array<{ label: string; done: boolean }>;
  sign_off_name?: string;
  status: 'Scheduled' | 'In Progress' | 'Commissioned';
}

// ─── HR, PAYROLL & EXPENSES (FRAPPE HR NAMES) ────────────────────────────────

export interface EmployeeDoc extends FrappeBaseDoc {
  employee_name: string;
  arabic_name?: string;
  designation: string;
  division: DivisionName;
  project?: string;
  nationality: string;
  date_of_joining: string;
  status: 'Active' | 'On Leave' | 'Left';
  basic_salary: number;
  housing_allowance: number;
  transport_allowance: number;
  food_allowance: number;
  bank_short_name: string;
  iban: string;
  qid_number: string;
  qid_expiry: string;
  passport_number: string;
  passport_expiry: string;
  visa_expiry?: string;
  licence_number?: string;
  licence_expiry?: string;
  annual_leave_balance: number;
  air_ticket_due_date: string;
  commission_rate_pct?: number;
  user_id?: string;
  attachments: Record<string, FileAttachment | undefined>;
}

export interface JobApplicantDoc extends FrappeBaseDoc {
  applicant_name: string;
  designation: string;
  division: DivisionName;
  phone: string;
  email_id: string;
  nationality: string;
  status: 'Open' | 'Interview' | 'Offer' | 'Accepted' | 'Rejected';
  interview_notes: string;
  offer_salary?: number;
  cv_file?: FileAttachment;
}

export interface LeaveApplicationDoc extends FrappeBaseDoc {
  employee: string;
  employee_name: string;
  division: DivisionName;
  leave_type: 'Annual' | 'Sick' | 'Emergency' | 'Unpaid';
  from_date: string;
  to_date: string;
  total_leave_days: number;
  reason: string;
  status: 'Open' | 'Approved' | 'Rejected';
  approved_by?: string;
}

export interface SalarySlipRow {
  employee: string;
  employee_name: string;
  arabic_name?: string;
  division: DivisionName;
  qid_number: string;
  bank_short_name: string;
  iban: string;
  working_days: number;
  basic_salary: number;
  housing_allowance: number;
  transport_allowance: number;
  food_allowance: number;
  overtime_hours: number;
  overtime_amount: number;
  commission_amount: number;
  deductions_amount: number;
  advance_recovery: number;
  net_pay: number;
  eosg_cumulative: number;
}

export interface PayrollEntryDoc extends FrappeBaseDoc {
  posting_month: string; // YYYY-MM
  label: string;
  posting_date: string;
  status: 'Draft' | 'Submitted';
  slips: SalarySlipRow[];
  wps_generated_on?: string;
}

export interface ExpenseClaimDoc extends FrappeBaseDoc {
  employee: string;
  employee_name: string;
  division: DivisionName;
  project: string;
  posting_date: string;
  expense_type: 'Fuel' | 'Site Purchase' | 'Petty Cash' | 'Travel' | 'Office' | 'Outsourced Service';
  description: string;
  total_claimed_amount: number;
  receipt_file?: FileAttachment;
  status: 'Pending' | 'Approved' | 'Paid' | 'Rejected';
  approved_by?: string;
  approved_on?: string;
}

export interface PettyCashEntryDoc extends FrappeBaseDoc {
  custodian: string;
  posting_date: string;
  entry_type: 'Opening' | 'Top-up' | 'Disbursement';
  division: DivisionName;
  description: string;
  amount: number;
  reference_no: string;
}

export interface TallyExportBatchDoc extends FrappeBaseDoc {
  exported_at: string;
  exported_by: string;
  format: 'XML' | 'CSV';
  sales_invoice_count: number;
  purchase_invoice_count: number;
  payment_count: number;
  total_value: number;
  file_name: string;
}

// ─── DOCTYPE REGISTRY ────────────────────────────────────────────────────────

export interface DoctypeMap {
  Company: CompanyDoc;
  User: UserDoc;
  'Work Category': WorkCategoryDoc;
  'Audit Log': AuditLogDoc;
  Lead: LeadDoc;
  Tender: TenderDoc;
  Customer: CustomerDoc;
  Item: ItemDoc;
  Warehouse: WarehouseDoc;
  'Serial No': SerialNoDoc;
  'Stock Reconciliation': StockReconciliationDoc;
  Quotation: QuotationDoc;
  'Sales Order': SalesOrderDoc;
  'Delivery Note': DeliveryNoteDoc;
  'Sales Invoice': SalesInvoiceDoc;
  'Payment Entry': PaymentEntryDoc;
  Supplier: SupplierDoc;
  'Material Request': MaterialRequestDoc;
  'Supplier Quotation': SupplierQuotationDoc;
  'Purchase Order': PurchaseOrderDoc;
  'Purchase Receipt': PurchaseReceiptDoc;
  'Purchase Invoice': PurchaseInvoiceDoc;
  Project: ProjectDoc;
  'Maintenance Contract': MaintenanceContractDoc;
  'Maintenance Visit': MaintenanceVisitDoc;
  'Print Job Card': PrintJobCardDoc;
  'Landed Cost Shipment': LandedCostShipmentDoc;
  'Power Installation': PowerInstallationDoc;
  Employee: EmployeeDoc;
  'Job Applicant': JobApplicantDoc;
  'Leave Application': LeaveApplicationDoc;
  'Payroll Entry': PayrollEntryDoc;
  'Expense Claim': ExpenseClaimDoc;
  'Petty Cash Entry': PettyCashEntryDoc;
  'Tally Export Batch': TallyExportBatchDoc;
}

export type DocTypeName = keyof DoctypeMap;

// ─── NAVIGATION & PRINT PAYLOADS ─────────────────────────────────────────────

export type NavSectionId =
  | 'overview'
  // SALES
  | 'crm'
  | 'tenders'
  | 'quotations'
  | 'sales_orders'
  | 'delivery_notes'
  | 'invoices'
  | 'customers'
  // BUYING & STOCK
  | 'pr_rfq'
  | 'lpos'
  | 'stock'
  // OPERATIONS
  | 'op_con'
  | 'op_fm'
  | 'op_adv'
  | 'op_pwr'
  | 'op_trd'
  // PEOPLE & ADMIN
  | 'hr'
  | 'expenses'
  | 'reports'
  | 'admin';

export type PrintDocPayload =
  | { type: 'quotation'; name: string }
  | { type: 'sales_order'; name: string }
  | { type: 'delivery_note'; name: string }
  | { type: 'sales_invoice'; name: string }
  | { type: 'cash_receipt'; name: string }
  | { type: 'credit_note'; name: string }
  | { type: 'lpo'; name: string }
  | { type: 'grn'; name: string }
  | { type: 'purchase_invoice'; name: string }
  | { type: 'payslip'; payrollEntry: string; employee: string }
  | { type: 'statement_of_account'; customer: string }
  | { type: 'print_job'; name: string }
  | { type: 'fm_ticket'; name: string };
