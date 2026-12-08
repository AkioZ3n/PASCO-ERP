import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Printer, X, Languages, Layers, QrCode } from 'lucide-react';
import { useSession } from '../../context/AppSessionContext';
import { useList } from '../../services/dataService';
import {
  DIVISION_NAME_TO_CODE,
  type CompanyDoc,
  type DeliveryNoteDoc,
  type DivisionName,
  type MaintenanceVisitDoc,
  type PayrollEntryDoc,
  type PrintJobCardDoc,
  type PurchaseInvoiceDoc,
  type PurchaseOrderDoc,
  type PurchaseReceiptDoc,
  type QuotationDoc,
  type QuotationItemRow,
  type SalesInvoiceDoc,
  type SalesOrderDoc,
  type WorkCategoryDoc,
} from '../../types/erpnext';
import {
  UOM_LABELS,
  amountToWords,
  encodeEInvoiceTlvBase64,
  formatDate,
  formatNum,
  formatQAR,
  groupLinesByCategory,
} from '../../utils/erpHelpers';
import { PascoGradientBar, PascoLogo, PASCO_IDENTITY } from '../brand/PascoLogo';

function IsoBadgeCluster() {
  return (
    <div className="flex items-center gap-1.5 shrink-0">
      <div className="border border-zinc-400 rounded px-1.5 py-1 text-center leading-none">
        <div className="text-[7px] font-bold tracking-wider text-zinc-700">ISO 9001</div>
        <div className="text-[6px] text-zinc-500 mt-0.5">QMS</div>
      </div>
      <div className="border border-zinc-400 rounded px-1.5 py-1 text-center leading-none">
        <div className="text-[7px] font-bold tracking-wider text-zinc-700">ISO 45001</div>
        <div className="text-[6px] text-zinc-500 mt-0.5">OH&amp;S</div>
      </div>
      <div className="border border-zinc-400 rounded px-1.5 py-1 text-center leading-none">
        <div className="text-[7px] font-bold tracking-wider text-[#B3121F]">IAF</div>
        <div className="text-[6px] text-zinc-500 mt-0.5">ACCREDITED</div>
      </div>
    </div>
  );
}

function LetterheadHeader({
  titleEn,
  titleAr,
  division,
  bilingual,
  company,
}: {
  titleEn: string;
  titleAr: string;
  division?: DivisionName;
  bilingual: boolean;
  company: CompanyDoc | null;
}) {
  const divCode = division ? DIVISION_NAME_TO_CODE[division] : undefined;
  const divMeta = divCode && company ? company.divisions[divCode] : undefined;
  return (
    <div className="flex items-start justify-between gap-4 pb-3 border-b-2 border-[#B3121F]">
      <div>
        <div className="text-[20px] font-extrabold tracking-tight text-[#B3121F] uppercase leading-tight">
          {titleEn}
        </div>
        {bilingual && (
          <div className="font-arabic text-[14px] font-bold text-zinc-700 mt-0.5" dir="rtl">
            {titleAr}
          </div>
        )}
        {division && (
          <div className="text-[11px] font-semibold text-zinc-600 mt-1">
            {division}
            {bilingual && divMeta ? (
              <span className="font-arabic text-zinc-500 mr-1.5"> · {divMeta.arabic_name}</span>
            ) : null}
          </div>
        )}
      </div>
      {/* Logo strictly top-right matching real PASCO letterhead */}
      <div className="shrink-0">
        <PascoLogo size="print" align="right" />
      </div>
    </div>
  );
}

function LetterheadFooter() {
  return (
    <div className="mt-auto pt-4 print-break-avoid">
      <div className="border-t border-zinc-300 pt-2.5 pb-2 flex items-center justify-between gap-3">
        <IsoBadgeCluster />
        <div className="flex-1 text-center leading-snug px-2">
          <div className="font-arabic text-[8.5px] font-semibold text-zinc-800" dir="rtl">
            {PASCO_IDENTITY.footerArabicLine}
          </div>
          <div className="text-[8px] text-zinc-700 font-medium mt-0.5">
            {PASCO_IDENTITY.footerEnglishLine}
          </div>
          <div className="text-[7.5px] text-zinc-500 mt-0.5">
            {PASCO_IDENTITY.footerContactLine}
          </div>
        </div>
        <div className="w-[92px] text-right text-[7.5px] text-zinc-500 shrink-0 leading-tight">
          <div>CR: {PASCO_IDENTITY.crNumber}</div>
          <div>TIN: {PASCO_IDENTITY.tinNumber}</div>
        </div>
      </div>
      <PascoGradientBar />
    </div>
  );
}

/** Shared table for Quotation / SO / Invoice lines with clean open-zero Inter `.amount-num` */
function CommercialLinesTable({
  items,
  categories,
  groupByCategory,
  bilingual,
  showPartNumber = false,
  headingLabel,
}: {
  items: QuotationItemRow[];
  categories: WorkCategoryDoc[];
  groupByCategory: boolean;
  bilingual: boolean;
  showPartNumber?: boolean;
  headingLabel?: string;
}) {
  const groups = groupByCategory ? groupLinesByCategory(items, categories) : null;
  let runningIdx = 0;

  const renderRow = (line: QuotationItemRow) => {
    runningIdx += 1;
    const uomInfo = UOM_LABELS[line.uom] || { label: line.uom, ar: line.uom };
    const lineAmt = line.amount ?? line.qty * line.rate;
    return (
      <tr key={line.name} className="border-b border-zinc-200 align-top">
        <td className="py-2 px-2 text-center text-[11px] text-zinc-600 amount-num">{runningIdx}</td>
        {showPartNumber && (
          <td className="py-2 px-2 text-[10.5px] text-zinc-700 amount-num whitespace-nowrap">
            {line.part_number || line.item_code || '—'}
          </td>
        )}
        <td className="py-2 px-2 text-[11px] text-zinc-900">
          <div className="font-semibold text-zinc-900">{line.item_name}</div>
          {line.description && (
            <div className="text-[10.5px] text-zinc-600 whitespace-pre-line mt-0.5 leading-snug">
              {line.description}
            </div>
          )}
          {!groupByCategory && line.work_category && (
            <div className="text-[9.5px] text-[#B3121F] font-semibold mt-0.5">
              Category: {line.work_category}
            </div>
          )}
        </td>
        <td className="py-2 px-2 text-center text-[11px] text-zinc-800 whitespace-nowrap">
          {uomInfo.label}
          {bilingual && <span className="block font-arabic text-[9px] text-zinc-500">{uomInfo.ar}</span>}
        </td>
        <td className="py-2 px-2 text-right text-[11px] text-zinc-900 amount-num whitespace-nowrap">
          {formatNum(line.qty, line.qty % 1 === 0 ? 0 : 2)}
        </td>
        <td className="py-2 px-2 text-right text-[11px] text-zinc-900 amount-num whitespace-nowrap">
          {formatQAR(line.rate, false)}
        </td>
        <td className="py-2 px-2 text-right text-[11px] font-semibold text-zinc-900 amount-num whitespace-nowrap">
          {formatQAR(lineAmt, false)}
        </td>
      </tr>
    );
  };

  return (
    <div className="mt-3">
      {headingLabel && (
        <div className="text-[11px] font-bold text-zinc-900 mb-1 underline underline-offset-2">
          {headingLabel}
        </div>
      )}
      <table className="w-full border-collapse border border-zinc-300">
        <thead>
          <tr className="bg-[#1C1C1F] text-white text-[10px] uppercase tracking-wider">
            <th className="py-2 px-2 text-center w-9 font-semibold">
              No.{bilingual && <span className="block font-arabic text-[8.5px] font-normal">م</span>}
            </th>
            {showPartNumber && (
              <th className="py-2 px-2 text-left w-24 font-semibold">
                Part No.{bilingual && <span className="block font-arabic text-[8.5px] font-normal">رقم الصنف</span>}
              </th>
            )}
            <th className="py-2 px-2 text-left font-semibold">
              Description / Scope of Work
              {bilingual && <span className="block font-arabic text-[8.5px] font-normal">البيان / نطاق العمل</span>}
            </th>
            <th className="py-2 px-2 text-center w-16 font-semibold">
              Unit{bilingual && <span className="block font-arabic text-[8.5px] font-normal">الوحدة</span>}
            </th>
            <th className="py-2 px-2 text-right w-16 font-semibold">
              Qty{bilingual && <span className="block font-arabic text-[8.5px] font-normal">الكمية</span>}
            </th>
            <th className="py-2 px-2 text-right w-24 font-semibold">
              Unit Price (QAR)
              {bilingual && <span className="block font-arabic text-[8.5px] font-normal">سعر الوحدة</span>}
            </th>
            <th className="py-2 px-2 text-right w-28 font-semibold">
              Total (QAR)
              {bilingual && <span className="block font-arabic text-[8.5px] font-normal">الإجمالي</span>}
            </th>
          </tr>
        </thead>
        <tbody>
          {groups
            ? groups.map((g) => (
                <React.Fragment key={g.categoryKey}>
                  <tr className="bg-red-50 border-y border-[#B3121F]/30">
                    <td
                      colSpan={showPartNumber ? 7 : 6}
                      className="py-1.5 px-2.5 text-[10.5px] font-bold text-[#B3121F] uppercase tracking-wide"
                    >
                      {g.categoryName}
                      {bilingual && (
                        <span className="font-arabic font-semibold text-zinc-700 mr-2 ml-2">
                          — {g.arabicName}
                        </span>
                      )}
                    </td>
                  </tr>
                  {g.lines.map(renderRow)}
                  <tr className="bg-zinc-50 border-b border-zinc-300">
                    <td
                      colSpan={showPartNumber ? 6 : 5}
                      className="py-1.5 px-2 text-right text-[10.5px] font-semibold text-zinc-700"
                    >
                      Subtotal — {g.categoryName}
                    </td>
                    <td className="py-1.5 px-2 text-right text-[10.5px] font-bold text-zinc-900 amount-num whitespace-nowrap">
                      {formatQAR(g.subtotal, false)}
                    </td>
                  </tr>
                </React.Fragment>
              ))
            : items.map(renderRow)}
        </tbody>
      </table>
    </div>
  );
}

export function PrintStudioModal() {
  const { printDoc, closePrint, company, referenceDate } = useSession();

  const { data: categories } = useList('Work Category', { limit: 100 }, Boolean(printDoc));
  const { data: customers } = useList('Customer', { limit: 200 }, Boolean(printDoc));
  const { data: suppliers } = useList('Supplier', { limit: 200 }, Boolean(printDoc));
  const { data: quotations } = useList('Quotation', { limit: 200 }, printDoc?.type === 'quotation');
  const { data: salesOrders } = useList('Sales Order', { limit: 200 }, printDoc?.type === 'sales_order');
  const { data: deliveryNotes } = useList('Delivery Note', { limit: 200 }, printDoc?.type === 'delivery_note');
  const { data: salesInvoices } = useList(
    'Sales Invoice',
    { limit: 300 },
    Boolean(
      printDoc &&
        ['sales_invoice', 'cash_receipt', 'credit_note', 'statement_of_account'].includes(printDoc.type)
    )
  );
  const { data: payments } = useList(
    'Payment Entry',
    { limit: 300 },
    Boolean(printDoc && ['cash_receipt', 'statement_of_account'].includes(printDoc.type))
  );
  const { data: purchaseOrders } = useList('Purchase Order', { limit: 200 }, printDoc?.type === 'lpo');
  const { data: purchaseReceipts } = useList('Purchase Receipt', { limit: 200 }, printDoc?.type === 'grn');
  const { data: purchaseInvoices } = useList(
    'Purchase Invoice',
    { limit: 200 },
    printDoc?.type === 'purchase_invoice'
  );
  const { data: payrollEntries } = useList('Payroll Entry', { limit: 50 }, printDoc?.type === 'payslip');
  const { data: printJobs } = useList('Print Job Card', { limit: 200 }, printDoc?.type === 'print_job');
  const { data: fmTickets } = useList('Maintenance Visit', { limit: 200 }, printDoc?.type === 'fm_ticket');

  const [bilingual, setBilingual] = useState(false);
  const [groupByCat, setGroupByCat] = useState(true);
  // Requirement E: QR code ONLY on invoices and OFF by default
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const isInvoiceType = Boolean(
    printDoc &&
      (printDoc.type === 'sales_invoice' ||
        printDoc.type === 'cash_receipt' ||
        printDoc.type === 'credit_note')
  );

  // Sync per-document defaults when switching documents
  useEffect(() => {
    setShowQr(false);
    if (!printDoc) return;
    if (printDoc.type === 'quotation') {
      const q = quotations.find((x) => x.name === printDoc.name);
      if (q) {
        setBilingual(q.print_lang === 'bilingual');
        setGroupByCat(q.group_by_category);
      }
    } else if (printDoc.type === 'sales_order') {
      const s = salesOrders.find((x) => x.name === printDoc.name);
      if (s) {
        setBilingual(s.print_lang === 'bilingual');
        setGroupByCat(s.group_by_category);
      }
    } else if (
      printDoc.type === 'sales_invoice' ||
      printDoc.type === 'cash_receipt' ||
      printDoc.type === 'credit_note'
    ) {
      const inv = salesInvoices.find((x) => x.name === printDoc.name);
      if (inv) {
        setBilingual(inv.print_lang === 'bilingual');
        setGroupByCat(inv.group_by_category);
      }
    } else if (printDoc.type === 'delivery_note') {
      const dn = deliveryNotes.find((x) => x.name === printDoc.name);
      if (dn) setBilingual(dn.print_lang === 'bilingual');
    } else if (printDoc.type === 'lpo') {
      const po = purchaseOrders.find((x) => x.name === printDoc.name);
      if (po) setBilingual(po.print_lang === 'bilingual');
    } else if (printDoc.type === 'print_job') {
      const j = printJobs.find((x) => x.name === printDoc.name);
      if (j) setBilingual(j.print_lang === 'bilingual');
    } else if (printDoc.type === 'fm_ticket') {
      const t = fmTickets.find((x) => x.name === printDoc.name);
      if (t) setBilingual(t.print_lang === 'bilingual');
    }
  }, [printDoc, quotations, salesOrders, salesInvoices, deliveryNotes, purchaseOrders, printJobs, fmTickets]);

  // Generate QR ONLY when it's an invoice AND the optional toolbar toggle is ON
  const activeInvoice = useMemo(() => {
    if (!isInvoiceType || !printDoc || !('name' in printDoc)) return null;
    return salesInvoices.find((x) => x.name === printDoc.name) || null;
  }, [isInvoiceType, printDoc, salesInvoices]);

  useEffect(() => {
    let alive = true;
    if (!isInvoiceType || !showQr || !activeInvoice) {
      setQrDataUrl('');
      return;
    }
    const tlv = encodeEInvoiceTlvBase64({
      sellerName: company?.company_name || PASCO_IDENTITY.legalName,
      crOrTaxNo: company?.cr_number || PASCO_IDENTITY.crNumber,
      timestampIso: `${activeInvoice.posting_date}T09:00:00Z`,
      totalQAR: activeInvoice.grand_total,
      taxQAR: 0,
      docNo: activeInvoice.name,
    });
    QRCode.toDataURL(tlv, { width: 120, margin: 1 })
      .then((url) => {
        if (alive) setQrDataUrl(url);
      })
      .catch(() => {
        if (alive) setQrDataUrl('');
      });
    return () => {
      alive = false;
    };
  }, [isInvoiceType, showQr, activeInvoice, company]);

  useEffect(() => {
    if (!printDoc) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePrint();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [printDoc, closePrint]);

  if (!printDoc) return null;

  const canGroup =
    printDoc.type === 'quotation' ||
    printDoc.type === 'sales_order' ||
    printDoc.type === 'sales_invoice' ||
    printDoc.type === 'credit_note';

  const renderBody = () => {
    if (printDoc.type === 'quotation') {
      const q: QuotationDoc | undefined = quotations.find((x) => x.name === printDoc.name);
      if (!q) return <div className="p-8 text-center text-zinc-500">Loading quotation…</div>;
      const showPart = q.items.some((l) => Boolean(l.part_number));
      const revLabel = q.revision_no > 0 ? `Rev ${q.revision_no}` : 'Rev 0';
      return (
        <div className="flex flex-col min-h-[268mm]">
          <LetterheadHeader
            titleEn="QUOTATION"
            titleAr="عرض سعر"
            division={q.division}
            bilingual={bilingual}
            company={company}
          />

          {/* Bordered Customer Information + Document Reference */}
          <div className="grid grid-cols-12 gap-3 mt-4 text-[11px]">
            <div className="col-span-7 border border-zinc-400 rounded-sm overflow-hidden">
              <div className="bg-zinc-100 border-b border-zinc-400 px-2.5 py-1 font-bold text-[10px] uppercase tracking-wider text-zinc-800 flex justify-between">
                <span>Customer Information</span>
                {bilingual && <span className="font-arabic">بيانات العميل</span>}
              </div>
              <div className="p-2.5 space-y-1 leading-snug">
                <div className="font-bold text-zinc-900 text-[12px]">{q.customer_name}</div>
                {q.address_display && <div className="text-zinc-600">{q.address_display}</div>}
                <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 pt-1 text-[10.5px]">
                  <div>
                    <span className="text-zinc-500">Attn: </span>
                    <span className="font-semibold text-zinc-800">{q.attention_name || '—'}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Position: </span>
                    <span className="text-zinc-800">{q.attention_position || '—'}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Mobile: </span>
                    <span className="text-zinc-800 amount-num">{q.attention_mobile || q.contact_mobile || '—'}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Email: </span>
                    <span className="text-zinc-800">{q.contact_email || '—'}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="col-span-5 border border-zinc-400 rounded-sm overflow-hidden">
              <div className="bg-[#B3121F] text-white border-b border-[#B3121F] px-2.5 py-1 font-bold text-[10px] uppercase tracking-wider flex justify-between">
                <span>Quotation Details</span>
                {bilingual && <span className="font-arabic">تفاصيل العرض</span>}
              </div>
              <table className="w-full text-[10.5px]">
                <tbody>
                  <tr className="border-b border-zinc-200">
                    <td className="px-2.5 py-1 text-zinc-500 font-medium">Quotation No.</td>
                    <td className="px-2.5 py-1 text-right font-bold text-zinc-900 amount-num">{q.name}</td>
                  </tr>
                  <tr className="border-b border-zinc-200">
                    <td className="px-2.5 py-1 text-zinc-500 font-medium">Revision</td>
                    <td className="px-2.5 py-1 text-right font-semibold text-[#B3121F] amount-num">{revLabel}</td>
                  </tr>
                  <tr className="border-b border-zinc-200">
                    <td className="px-2.5 py-1 text-zinc-500 font-medium">Date</td>
                    <td className="px-2.5 py-1 text-right text-zinc-900 amount-num">{formatDate(q.transaction_date)}</td>
                  </tr>
                  <tr className="border-b border-zinc-200">
                    <td className="px-2.5 py-1 text-zinc-500 font-medium">Valid Until</td>
                    <td className="px-2.5 py-1 text-right text-zinc-900 amount-num">{formatDate(q.valid_till)}</td>
                  </tr>
                  <tr>
                    <td className="px-2.5 py-1 text-zinc-500 font-medium">Payment Terms</td>
                    <td className="px-2.5 py-1 text-right text-zinc-900">{q.payment_terms}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Optional Demand / Equipment / Project Ref strip */}
          {(q.demand_number || q.equipment_name || q.engine_model || q.project_ref) && (
            <div className="mt-2.5 border border-zinc-300 bg-zinc-50 px-3 py-1.5 text-[10.5px] flex flex-wrap gap-x-6 gap-y-1">
              {q.project_ref && (
                <div>
                  <span className="text-zinc-500 font-semibold">Subject / Ref: </span>
                  <span className="text-zinc-900 font-semibold">{q.project_ref}</span>
                </div>
              )}
              {q.demand_number && (
                <div>
                  <span className="text-zinc-500 font-semibold">Demand No.: </span>
                  <span className="text-zinc-900 amount-num">{q.demand_number}</span>
                </div>
              )}
              {q.equipment_name && (
                <div>
                  <span className="text-zinc-500 font-semibold">Equipment: </span>
                  <span className="text-zinc-900">{q.equipment_name}</span>
                </div>
              )}
              {q.engine_model && (
                <div>
                  <span className="text-zinc-500 font-semibold">Model: </span>
                  <span className="text-zinc-900">{q.engine_model}</span>
                </div>
              )}
            </div>
          )}

          <CommercialLinesTable
            items={q.items}
            categories={categories}
            groupByCategory={groupByCat}
            bilingual={bilingual}
            showPartNumber={showPart}
            headingLabel="Scope of work:-"
          />

          {/* Totals box (NO QR code on Quotations!) */}
          <div className="mt-3 flex justify-end print-break-avoid">
            <table className="w-72 border-collapse border border-zinc-400 text-[11px]">
              <tbody>
                <tr className="border-b border-zinc-300">
                  <td className="px-3 py-1.5 text-zinc-600 font-medium">
                    Subtotal{bilingual && ' / المجموع الفرعي'}
                  </td>
                  <td className="px-3 py-1.5 text-right font-semibold text-zinc-900 amount-num">
                    {formatQAR(q.total)}
                  </td>
                </tr>
                {q.discount_amount > 0 && (
                  <tr className="border-b border-zinc-300">
                    <td className="px-3 py-1.5 text-zinc-600 font-medium">Discount</td>
                    <td className="px-3 py-1.5 text-right font-semibold text-zinc-900 amount-num">
                      - {formatQAR(q.discount_amount)}
                    </td>
                  </tr>
                )}
                <tr className="bg-[#B3121F] text-white">
                  <td className="px-3 py-2 font-bold uppercase text-[11px]">
                    Grand Total{bilingual && ' / الإجمالي'}
                  </td>
                  <td className="px-3 py-2 text-right font-extrabold text-[12.5px] amount-num">
                    {formatQAR(q.grand_total)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Amount in words */}
          <div className="mt-2.5 border border-zinc-300 bg-zinc-50 px-3 py-1.5 text-[10.5px]">
            <span className="font-bold text-zinc-700">Amount in Words: </span>
            <span className="text-zinc-900 font-medium">{q.in_words || amountToWords(q.grand_total, 'QAR')}</span>
          </div>

          {/* Terms & Conditions */}
          {q.terms && (
            <div className="mt-3 text-[10px] text-zinc-700 leading-relaxed print-break-avoid">
              <div className="font-bold text-zinc-900 uppercase tracking-wide mb-1">
                Terms &amp; Conditions{bilingual && <span className="font-arabic mr-2"> / الشروط والأحكام</span>}
              </div>
              <div className="whitespace-pre-line border-l-2 border-[#B3121F] pl-2.5">{q.terms}</div>
            </div>
          )}

          {/* Signatory */}
          <div className="mt-8 grid grid-cols-2 gap-8 text-[11px] print-break-avoid">
            <div>
              <div className="text-zinc-500 text-[10px] mb-9">For &amp; on behalf of Customer (Acceptance &amp; Stamp)</div>
              <div className="border-t border-zinc-400 pt-1 font-semibold text-zinc-800">{q.customer_name}</div>
              <div className="text-[10px] text-zinc-500">Name / Signature / Date</div>
            </div>
            <div className="text-right">
              <div className="text-zinc-500 text-[10px] mb-9">For {PASCO_IDENTITY.legalName}</div>
              <div className="border-t border-zinc-400 pt-1 font-bold text-zinc-900">
                {q.signatory_name || PASCO_IDENTITY.quoteSignatoryName}
              </div>
              <div className="text-[10px] text-zinc-600">
                {q.signatory_designation || PASCO_IDENTITY.quoteSignatoryTitle}
              </div>
            </div>
          </div>

          <LetterheadFooter />
        </div>
      );
    }

    if (printDoc.type === 'sales_order') {
      const so: SalesOrderDoc | undefined = salesOrders.find((x) => x.name === printDoc.name);
      if (!so) return <div className="p-8 text-center text-zinc-500">Loading sales order…</div>;
      const cust = customers.find((c) => c.name === so.customer);
      return (
        <div className="flex flex-col min-h-[268mm]">
          <LetterheadHeader
            titleEn="SALES ORDER"
            titleAr="أمر بيع"
            division={so.division}
            bilingual={bilingual}
            company={company}
          />
          <div className="grid grid-cols-2 gap-3 mt-4 text-[11px]">
            <div className="border border-zinc-400 p-2.5 rounded-sm space-y-0.5">
              <div className="text-[10px] font-bold uppercase text-zinc-500">Customer</div>
              <div className="font-bold text-zinc-900 text-[12px]">{so.customer_name}</div>
              <div className="text-zinc-600">{cust?.address_display || 'Doha, Qatar'}</div>
              <div className="text-zinc-600 amount-num">{cust?.mobile_no} · {cust?.email_id}</div>
            </div>
            <div className="border border-zinc-400 rounded-sm overflow-hidden">
              <table className="w-full text-[10.5px]">
                <tbody>
                  <tr className="border-b border-zinc-200">
                    <td className="px-2.5 py-1 text-zinc-500">Sales Order No.</td>
                    <td className="px-2.5 py-1 text-right font-bold amount-num">{so.name}</td>
                  </tr>
                  <tr className="border-b border-zinc-200">
                    <td className="px-2.5 py-1 text-zinc-500">Order Date</td>
                    <td className="px-2.5 py-1 text-right amount-num">{formatDate(so.transaction_date)}</td>
                  </tr>
                  <tr className="border-b border-zinc-200">
                    <td className="px-2.5 py-1 text-zinc-500">Delivery Date</td>
                    <td className="px-2.5 py-1 text-right amount-num">{formatDate(so.delivery_date)}</td>
                  </tr>
                  <tr className="border-b border-zinc-200">
                    <td className="px-2.5 py-1 text-zinc-500">Customer PO</td>
                    <td className="px-2.5 py-1 text-right amount-num">{so.po_no || '—'}</td>
                  </tr>
                  <tr>
                    <td className="px-2.5 py-1 text-zinc-500">Quotation Ref</td>
                    <td className="px-2.5 py-1 text-right amount-num">{so.quotation_ref || '—'}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          <CommercialLinesTable
            items={so.items}
            categories={categories}
            groupByCategory={groupByCat}
            bilingual={bilingual}
          />
          <div className="mt-3 flex justify-end">
            <table className="w-72 border border-zinc-400 text-[11px]">
              <tbody>
                <tr className="bg-[#B3121F] text-white">
                  <td className="px-3 py-2 font-bold uppercase">Order Total</td>
                  <td className="px-3 py-2 text-right font-extrabold amount-num">{formatQAR(so.grand_total)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="mt-2.5 border border-zinc-300 bg-zinc-50 px-3 py-1.5 text-[10.5px]">
            <span className="font-bold text-zinc-700">In Words: </span>
            <span>{so.in_words || amountToWords(so.grand_total, 'QAR')}</span>
          </div>
          <LetterheadFooter />
        </div>
      );
    }

    if (printDoc.type === 'delivery_note') {
      const dn: DeliveryNoteDoc | undefined = deliveryNotes.find((x) => x.name === printDoc.name);
      if (!dn) return <div className="p-8 text-center text-zinc-500">Loading delivery note…</div>;
      const cust = customers.find((c) => c.name === dn.customer);
      return (
        <div className="flex flex-col min-h-[268mm]">
          <LetterheadHeader
            titleEn="DELIVERY NOTE"
            titleAr="إشعار تسليم"
            division={dn.division}
            bilingual={bilingual}
            company={company}
          />
          <div className="grid grid-cols-2 gap-3 mt-4 text-[11px]">
            <div className="border border-zinc-400 p-2.5 rounded-sm space-y-0.5">
              <div className="text-[10px] font-bold uppercase text-zinc-500">Delivered To</div>
              <div className="font-bold text-zinc-900 text-[12px]">{dn.customer_name}</div>
              <div className="text-zinc-600">{cust?.address_display || 'Doha, Qatar'}</div>
              <div className="text-zinc-600">Receiver: {dn.receiver_name || '—'} {dn.receiver_contact ? `(${dn.receiver_contact})` : ''}</div>
            </div>
            <div className="border border-zinc-400 rounded-sm overflow-hidden">
              <table className="w-full text-[10.5px]">
                <tbody>
                  <tr className="border-b border-zinc-200">
                    <td className="px-2.5 py-1 text-zinc-500">Delivery Note No.</td>
                    <td className="px-2.5 py-1 text-right font-bold amount-num">{dn.name}</td>
                  </tr>
                  <tr className="border-b border-zinc-200">
                    <td className="px-2.5 py-1 text-zinc-500">Date</td>
                    <td className="px-2.5 py-1 text-right amount-num">{formatDate(dn.posting_date)}</td>
                  </tr>
                  <tr>
                    <td className="px-2.5 py-1 text-zinc-500">Dispatched From</td>
                    <td className="px-2.5 py-1 text-right">{dn.set_warehouse}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <table className="w-full border-collapse border border-zinc-300 mt-4 text-[11px]">
            <thead>
              <tr className="bg-[#1C1C1F] text-white text-[10px] uppercase">
                <th className="py-2 px-2 w-10 text-center">No.</th>
                <th className="py-2 px-2 text-left w-28">Item Code</th>
                <th className="py-2 px-2 text-left">Item Description</th>
                <th className="py-2 px-2 text-center w-20">Unit</th>
                <th className="py-2 px-2 text-right w-20">Qty Delivered</th>
              </tr>
            </thead>
            <tbody>
              {dn.items.map((l, idx) => (
                <tr key={l.name} className="border-b border-zinc-200 align-top">
                  <td className="py-2 px-2 text-center amount-num">{idx + 1}</td>
                  <td className="py-2 px-2 amount-num text-zinc-700">{l.item_code}</td>
                  <td className="py-2 px-2">
                    <div className="font-semibold text-zinc-900">{l.item_name}</div>
                    {l.description && <div className="text-[10px] text-zinc-600">{l.description}</div>}
                    {l.serial_nos && l.serial_nos.length > 0 && (
                      <div className="text-[10px] text-[#B3121F] font-semibold mt-0.5 amount-num">
                        Serials: {l.serial_nos.join(', ')}
                      </div>
                    )}
                  </td>
                  <td className="py-2 px-2 text-center">{UOM_LABELS[l.uom]?.label || l.uom}</td>
                  <td className="py-2 px-2 text-right font-bold amount-num">{formatNum(l.qty, l.qty % 1 === 0 ? 0 : 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <p className="text-[10px] text-zinc-600 mt-3 italic">
            Received the above goods/materials in good order and condition.
          </p>

          <div className="mt-10 grid grid-cols-2 gap-8 text-[11px] print-break-avoid">
            <div className="border border-dashed border-zinc-400 p-3 rounded-sm">
              <div className="text-[10px] font-bold text-zinc-700 uppercase mb-8">
                Dispatched By ({PASCO_IDENTITY.titleName})
              </div>
              <div className="border-t border-zinc-400 pt-1 text-[10px] text-zinc-600">
                Storekeeper Name / Signature / Date
              </div>
            </div>
            <div className="border border-dashed border-zinc-400 p-3 rounded-sm">
              <div className="text-[10px] font-bold text-zinc-700 uppercase mb-8">
                Received By (Customer Stamp &amp; Signature)
              </div>
              <div className="border-t border-zinc-400 pt-1 text-[10px] text-zinc-600">
                Receiver: {dn.receiver_name || '________________________'} · QID / Date
              </div>
            </div>
          </div>

          <LetterheadFooter />
        </div>
      );
    }

    if (
      printDoc.type === 'sales_invoice' ||
      printDoc.type === 'credit_note' ||
      printDoc.type === 'cash_receipt'
    ) {
      const inv: SalesInvoiceDoc | undefined = salesInvoices.find((x) => x.name === printDoc.name);
      if (!inv) return <div className="p-8 text-center text-zinc-500">Loading invoice…</div>;
      const cust = customers.find((c) => c.name === inv.customer);
      const isReceipt = printDoc.type === 'cash_receipt';
      const isCn = printDoc.type === 'credit_note' || inv.is_return;
      const payment = payments.find((p) => p.references.some((r) => r.reference_name === inv.name));

      return (
        <div className="flex flex-col min-h-[268mm]">
          <LetterheadHeader
            titleEn={isReceipt ? 'INVOICE & CASH RECEIPT' : isCn ? 'CREDIT NOTE' : 'INVOICE'}
            titleAr={isReceipt ? 'فاتورة وإيصال قبض' : isCn ? 'إشعار دائن' : 'فاتورة'}
            division={inv.division}
            bilingual={bilingual}
            company={company}
          />

          <div className="grid grid-cols-12 gap-3 mt-4 text-[11px]">
            <div className="col-span-7 border border-zinc-400 rounded-sm overflow-hidden">
              <div className="bg-zinc-100 border-b border-zinc-400 px-2.5 py-1 font-bold text-[10px] uppercase tracking-wider text-zinc-800 flex justify-between">
                <span>Bill To / Customer</span>
                {bilingual && <span className="font-arabic">الفاتورة إلى</span>}
              </div>
              <div className="p-2.5 space-y-0.5 leading-snug">
                <div className="font-bold text-[12px] text-zinc-900">{inv.customer_name}</div>
                {bilingual && cust?.arabic_name && (
                  <div className="font-arabic text-[11px] text-zinc-700" dir="rtl">{cust.arabic_name}</div>
                )}
                <div className="text-zinc-600">{cust?.address_display || 'Doha, Qatar'}</div>
                <div className="text-[10.5px] text-zinc-600 amount-num">
                  Tel: {cust?.mobile_no || '—'} · Email: {cust?.email_id || '—'}
                </div>
                {cust?.cr_number && (
                  <div className="text-[10.5px] text-zinc-600 amount-num">Customer CR: {cust.cr_number}</div>
                )}
              </div>
            </div>

            <div className="col-span-5 border border-zinc-400 rounded-sm overflow-hidden">
              <div className="bg-[#B3121F] text-white px-2.5 py-1 font-bold text-[10px] uppercase tracking-wider flex justify-between">
                <span>{isCn ? 'Credit Note Details' : 'Invoice Details'}</span>
                <span>CR {PASCO_IDENTITY.crNumber}</span>
              </div>
              <table className="w-full text-[10.5px]">
                <tbody>
                  <tr className="border-b border-zinc-200">
                    <td className="px-2.5 py-1 text-zinc-500">Document No.</td>
                    <td className="px-2.5 py-1 text-right font-bold amount-num">{inv.name}</td>
                  </tr>
                  {inv.receipt_no && (
                    <tr className="border-b border-zinc-200">
                      <td className="px-2.5 py-1 text-zinc-500">Receipt No.</td>
                      <td className="px-2.5 py-1 text-right font-semibold text-green-700 amount-num">{inv.receipt_no}</td>
                    </tr>
                  )}
                  <tr className="border-b border-zinc-200">
                    <td className="px-2.5 py-1 text-zinc-500">Invoice Date</td>
                    <td className="px-2.5 py-1 text-right amount-num">{formatDate(inv.posting_date)}</td>
                  </tr>
                  <tr className="border-b border-zinc-200">
                    <td className="px-2.5 py-1 text-zinc-500">Due Date</td>
                    <td className="px-2.5 py-1 text-right amount-num">{formatDate(inv.due_date)}</td>
                  </tr>
                  <tr className="border-b border-zinc-200">
                    <td className="px-2.5 py-1 text-zinc-500">Customer PO</td>
                    <td className="px-2.5 py-1 text-right amount-num">{inv.po_no || '—'}</td>
                  </tr>
                  <tr>
                    <td className="px-2.5 py-1 text-zinc-500">Payment Terms</td>
                    <td className="px-2.5 py-1 text-right">{inv.payment_terms}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Real PASCO invoice metadata strip */}
          <div className="mt-2.5 border border-zinc-300 bg-zinc-50 px-3 py-1.5 text-[10.5px] grid grid-cols-2 gap-x-6 gap-y-0.5">
            <div className="col-span-2">
              <span className="font-semibold text-zinc-500">Subject: </span>
              <span className="font-bold text-zinc-900">{inv.invoice_subject}</span>
            </div>
            {inv.project_ref_no && (
              <div>
                <span className="font-semibold text-zinc-500">Project Ref: </span>
                <span className="text-zinc-900 amount-num">{inv.project_ref_no}</span>
              </div>
            )}
            {inv.demand_number && (
              <div>
                <span className="font-semibold text-zinc-500">Demand / DN Ref: </span>
                <span className="text-zinc-900 amount-num">{inv.demand_number}</span>
              </div>
            )}
            {inv.work_start_date && (
              <div>
                <span className="font-semibold text-zinc-500">Work Start Date: </span>
                <span className="text-zinc-900 amount-num">{formatDate(inv.work_start_date)}</span>
              </div>
            )}
            {inv.work_finish_date && (
              <div>
                <span className="font-semibold text-zinc-500">Work Finish Date: </span>
                <span className="text-zinc-900 amount-num">{formatDate(inv.work_finish_date)}</span>
              </div>
            )}
          </div>

          <CommercialLinesTable
            items={inv.items}
            categories={categories}
            groupByCategory={groupByCat}
            bilingual={bilingual}
          />

          {/* Totals + Optional E-Invoice QR (OFF by default) */}
          <div className="mt-3 flex items-start justify-between gap-4 print-break-avoid">
            <div className="flex-1">
              {showQr && qrDataUrl ? (
                <div className="inline-flex items-center gap-3 border border-zinc-300 rounded p-2 bg-white">
                  <img src={qrDataUrl} alt="Invoice e-invoicing QR" className="w-20 h-20" />
                  <div className="text-[9.5px] text-zinc-600 leading-snug max-w-[170px]">
                    <div className="font-bold text-zinc-800">E-Invoice QR (TLV)</div>
                    <div>Seller CR: {PASCO_IDENTITY.crNumber}</div>
                    <div className="amount-num">Doc: {inv.name}</div>
                    <div className="amount-num">Total: {formatQAR(inv.grand_total)}</div>
                  </div>
                </div>
              ) : (
                <div className="border border-zinc-300 bg-zinc-50 p-2.5 rounded-sm text-[10px] text-zinc-700 max-w-md">
                  <div className="font-bold text-zinc-900 uppercase tracking-wide mb-1">
                    Bank Details (For Wire / Cheque Transfer)
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
                    <div><span className="text-zinc-500">Account Name:</span> {PASCO_IDENTITY.titleName}</div>
                    <div><span className="text-zinc-500">CR No.:</span> {PASCO_IDENTITY.crNumber}</div>
                    <div><span className="text-zinc-500">Bank Name:</span> ______________________</div>
                    <div><span className="text-zinc-500">IBAN:</span> ___________________________</div>
                  </div>
                </div>
              )}
            </div>

            <table className="w-72 border-collapse border border-zinc-400 text-[11px] shrink-0">
              <tbody>
                <tr className="border-b border-zinc-300">
                  <td className="px-3 py-1.5 text-zinc-600 font-medium">Subtotal</td>
                  <td className="px-3 py-1.5 text-right font-semibold text-zinc-900 amount-num">
                    {formatQAR(inv.total)}
                  </td>
                </tr>
                {inv.retention_amount && inv.retention_amount > 0 ? (
                  <tr className="border-b border-zinc-300">
                    <td className="px-3 py-1.5 text-zinc-600 font-medium">
                      Less Retention ({inv.retention_pct || 0}%)
                    </td>
                    <td className="px-3 py-1.5 text-right font-semibold text-zinc-900 amount-num">
                      - {formatQAR(inv.retention_amount)}
                    </td>
                  </tr>
                ) : null}
                <tr className="bg-[#B3121F] text-white">
                  <td className="px-3 py-2 font-bold uppercase text-[11px]">
                    {isCn ? 'Credit Total' : 'Total Due'}
                  </td>
                  <td className="px-3 py-2 text-right font-extrabold text-[12.5px] amount-num">
                    {formatQAR(inv.grand_total)}
                  </td>
                </tr>
                {!isCn && (
                  <>
                    <tr className="border-b border-zinc-200">
                      <td className="px-3 py-1 text-zinc-600 text-[10.5px]">Paid Amount</td>
                      <td className="px-3 py-1 text-right text-green-700 font-semibold amount-num text-[10.5px]">
                        {formatQAR(inv.paid_amount)}
                      </td>
                    </tr>
                    <tr className="bg-zinc-50">
                      <td className="px-3 py-1.5 font-bold text-zinc-900 text-[10.5px]">Balance Outstanding</td>
                      <td className="px-3 py-1.5 text-right font-bold text-[#B3121F] amount-num text-[10.5px]">
                        {formatQAR(inv.outstanding_amount)}
                      </td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-2.5 border border-zinc-300 bg-zinc-50 px-3 py-1.5 text-[10.5px]">
            <span className="font-bold text-zinc-700">Amount in Words: </span>
            <span className="text-zinc-900 font-medium">{inv.in_words || amountToWords(inv.grand_total, 'QAR')}</span>
          </div>

          {showQr && (
            <div className="mt-2.5 border border-zinc-300 p-2.5 rounded-sm text-[10px] text-zinc-700">
              <span className="font-bold text-zinc-900">Bank Details: </span>
              Account Name: {PASCO_IDENTITY.titleName} · CR {PASCO_IDENTITY.crNumber} · Bank / IBAN: ______________________________
            </div>
          )}

          {isReceipt && payment && (
            <div className="mt-3 border border-green-300 bg-green-50 p-2.5 rounded-sm text-[10.5px] text-green-900">
              <strong>Payment Received:</strong> {formatQAR(payment.paid_amount)} via {payment.mode_of_payment} (Ref:{' '}
              <span className="amount-num">{payment.reference_no}</span>) on{' '}
              <span className="amount-num">{formatDate(payment.posting_date)}</span>.
            </div>
          )}

          <div className="mt-8 grid grid-cols-2 gap-8 text-[11px] print-break-avoid">
            <div>
              <div className="text-zinc-500 text-[10px] mb-8">Received By (Customer Signature &amp; Stamp)</div>
              <div className="border-t border-zinc-400 pt-1 text-zinc-700 font-semibold">{inv.customer_name}</div>
            </div>
            <div className="text-right">
              <div className="text-zinc-500 text-[10px] mb-8">For {PASCO_IDENTITY.legalName}</div>
              <div className="border-t border-zinc-400 pt-1 text-zinc-900 font-bold">Authorised Signatory</div>
              <div className="text-[10px] text-zinc-500">Accounts Department · Doha, Qatar</div>
            </div>
          </div>

          <LetterheadFooter />
        </div>
      );
    }

    if (printDoc.type === 'lpo') {
      const po: PurchaseOrderDoc | undefined = purchaseOrders.find((x) => x.name === printDoc.name);
      if (!po) return <div className="p-8 text-center text-zinc-500">Loading LPO…</div>;
      const sup = suppliers.find((s) => s.name === po.supplier);
      return (
        <div className="flex flex-col min-h-[268mm]">
          <LetterheadHeader
            titleEn="LOCAL PURCHASE ORDER (LPO)"
            titleAr="أمر شراء محلي"
            division={po.division}
            bilingual={bilingual}
            company={company}
          />

          <div className="grid grid-cols-12 gap-3 mt-4 text-[11px]">
            <div className="col-span-7 border border-zinc-400 rounded-sm overflow-hidden">
              <div className="bg-zinc-100 border-b border-zinc-400 px-2.5 py-1 font-bold text-[10px] uppercase tracking-wider text-zinc-800">
                Supplier Information
              </div>
              <div className="p-2.5 space-y-0.5 leading-snug">
                <div className="font-bold text-[12px] text-zinc-900">{po.supplier_name}</div>
                <div className="text-zinc-600">{sup?.country || 'Qatar'}</div>
                <div className="text-[10.5px] text-zinc-700">
                  Attn: <span className="font-semibold">{po.supplier_attention || sup?.contact_person || '—'}</span>
                </div>
                <div className="text-[10.5px] text-zinc-600 amount-num">
                  Tel: {sup?.mobile_no || '—'} · Email: {sup?.email_id || '—'}
                </div>
              </div>
            </div>
            <div className="col-span-5 border border-zinc-400 rounded-sm overflow-hidden">
              <div className="bg-[#B3121F] text-white px-2.5 py-1 font-bold text-[10px] uppercase tracking-wider">
                LPO Reference
              </div>
              <table className="w-full text-[10.5px]">
                <tbody>
                  <tr className="border-b border-zinc-200">
                    <td className="px-2.5 py-1 text-zinc-500">LPO No.</td>
                    <td className="px-2.5 py-1 text-right font-bold amount-num">{po.name}</td>
                  </tr>
                  <tr className="border-b border-zinc-200">
                    <td className="px-2.5 py-1 text-zinc-500">Date</td>
                    <td className="px-2.5 py-1 text-right amount-num">{formatDate(po.transaction_date)}</td>
                  </tr>
                  <tr className="border-b border-zinc-200">
                    <td className="px-2.5 py-1 text-zinc-500">Required By</td>
                    <td className="px-2.5 py-1 text-right amount-num">{formatDate(po.schedule_date)}</td>
                  </tr>
                  <tr className="border-b border-zinc-200">
                    <td className="px-2.5 py-1 text-zinc-500">Quote Ref</td>
                    <td className="px-2.5 py-1 text-right amount-num">
                      {po.supplier_quote_ref || '—'}
                      {po.supplier_quote_date ? ` (${formatDate(po.supplier_quote_date)})` : ''}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-2.5 py-1 text-zinc-500">Currency</td>
                    <td className="px-2.5 py-1 text-right font-semibold">{po.currency}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="mt-2.5 border border-zinc-300 bg-zinc-50 px-3 py-1.5 text-[10.5px] space-y-0.5">
            <div>
              <span className="font-semibold text-zinc-500">Subject: </span>
              <span className="font-bold text-zinc-900">{po.lpo_subject}</span>
            </div>
            <div>
              <span className="font-semibold text-zinc-500">PASCO Contact: </span>
              <span className="text-zinc-800 amount-num">
                {PASCO_IDENTITY.lpoContactPerson} · {PASCO_IDENTITY.lpoContactPhone} · {PASCO_IDENTITY.lpoContactEmail}
              </span>
            </div>
          </div>

          <table className="w-full border-collapse border border-zinc-300 mt-3 text-[11px]">
            <thead>
              <tr className="bg-[#1C1C1F] text-white text-[10px] uppercase">
                <th className="py-2 px-2 w-10 text-center">No.</th>
                <th className="py-2 px-2 text-left">Item / Specification</th>
                <th className="py-2 px-2 text-center w-16">Unit</th>
                <th className="py-2 px-2 text-right w-16">Qty</th>
                <th className="py-2 px-2 text-right w-28">Unit Rate ({po.currency})</th>
                <th className="py-2 px-2 text-right w-28">Amount ({po.currency})</th>
              </tr>
            </thead>
            <tbody>
              {po.items.map((l, idx) => (
                <tr key={l.name} className="border-b border-zinc-200 align-top">
                  <td className="py-2 px-2 text-center amount-num">{idx + 1}</td>
                  <td className="py-2 px-2">
                    <div className="font-semibold text-zinc-900">{l.item_name}</div>
                    {l.description && <div className="text-[10px] text-zinc-600">{l.description}</div>}
                    <div className="text-[9.5px] text-zinc-500 amount-num">Code: {l.item_code}</div>
                  </td>
                  <td className="py-2 px-2 text-center">{UOM_LABELS[l.uom]?.label || l.uom}</td>
                  <td className="py-2 px-2 text-right amount-num">{formatNum(l.qty, l.qty % 1 === 0 ? 0 : 2)}</td>
                  <td className="py-2 px-2 text-right amount-num">{formatNum(l.rate, 2)}</td>
                  <td className="py-2 px-2 text-right font-semibold amount-num">{formatNum(l.amount, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Totals (NO QR on LPOs!) */}
          <div className="mt-3 flex justify-end print-break-avoid">
            <table className="w-72 border-collapse border border-zinc-400 text-[11px]">
              <tbody>
                <tr className="bg-[#B3121F] text-white">
                  <td className="px-3 py-2 font-bold uppercase">Total ({po.currency})</td>
                  <td className="px-3 py-2 text-right font-extrabold amount-num">
                    {po.currency} {formatNum(po.total_foreign, 2)}
                  </td>
                </tr>
                {po.currency !== 'QAR' && (
                  <tr className="bg-zinc-50">
                    <td className="px-3 py-1 text-[10px] text-zinc-600">Equivalent QAR (@ {po.conversion_rate})</td>
                    <td className="px-3 py-1 text-right font-semibold text-zinc-900 amount-num text-[10.5px]">
                      {formatQAR(po.grand_total)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-2.5 border border-zinc-300 bg-zinc-50 px-3 py-1.5 text-[10.5px]">
            <span className="font-bold text-zinc-700">Amount in Words: </span>
            <span>{po.in_words || amountToWords(po.total_foreign, po.currency)}</span>
          </div>

          <div className="mt-3 text-[10px] text-zinc-700 space-y-1">
            <div><strong>Payment Terms:</strong> {po.payment_terms}</div>
            {po.delivery_note_text && <div><strong>Delivery Instructions:</strong> {po.delivery_note_text}</div>}
            {po.notes && <div><strong>Notes:</strong> {po.notes}</div>}
          </div>

          {/* 4-column PASCO LPO Approval Signature Block */}
          <div className="mt-8 grid grid-cols-4 gap-3 text-center text-[10px] print-break-avoid">
            {[
              { role: 'Prepared By', name: 'Nazeem Salim', title: 'Procurement' },
              { role: 'Checked By', name: 'Mohammed Fabeer', title: 'Finance & Admin' },
              { role: 'Reviewed By', name: 'Hashir Cheriya', title: 'Operation Manager' },
              { role: 'Approved By', name: 'Steve Stamps', title: 'Management' },
            ].map((sig) => (
              <div key={sig.name} className="border border-zinc-300 rounded-sm p-2.5 flex flex-col justify-between h-24">
                <div className="text-[9px] uppercase font-semibold text-zinc-500">{sig.role}</div>
                <div className="border-t border-zinc-400 pt-1">
                  <div className="font-bold text-zinc-900">{sig.name}</div>
                  <div className="text-[8.5px] text-zinc-500">{sig.title}</div>
                </div>
              </div>
            ))}
          </div>

          <LetterheadFooter />
        </div>
      );
    }

    if (printDoc.type === 'grn') {
      const grn: PurchaseReceiptDoc | undefined = purchaseReceipts.find((x) => x.name === printDoc.name);
      if (!grn) return <div className="p-8 text-center text-zinc-500">Loading GRN…</div>;
      return (
        <div className="flex flex-col min-h-[268mm]">
          <LetterheadHeader titleEn="GOODS RECEIVED NOTE" titleAr="سند استلام بضاعة" division={grn.division} bilingual={bilingual} company={company} />
          <div className="mt-4 grid grid-cols-2 gap-3 text-[11px] border border-zinc-300 p-3">
            <div><strong>GRN No.:</strong> <span className="amount-num">{grn.name}</span></div>
            <div><strong>Date:</strong> <span className="amount-num">{formatDate(grn.posting_date)}</span></div>
            <div><strong>Supplier:</strong> {grn.supplier_name}</div>
            <div><strong>LPO Ref:</strong> <span className="amount-num">{grn.purchase_order}</span></div>
            <div><strong>Warehouse:</strong> {grn.set_warehouse}</div>
            <div><strong>Supplier DN:</strong> <span className="amount-num">{grn.supplier_delivery_note}</span></div>
          </div>
          <table className="w-full border-collapse border border-zinc-300 mt-4 text-[11px]">
            <thead>
              <tr className="bg-[#1C1C1F] text-white text-[10px] uppercase">
                <th className="py-2 px-2 text-left">Item</th>
                <th className="py-2 px-2 text-center">Unit</th>
                <th className="py-2 px-2 text-right">Qty Received</th>
                <th className="py-2 px-2 text-right">Rate (QAR)</th>
              </tr>
            </thead>
            <tbody>
              {grn.items.map((l, i) => (
                <tr key={i} className="border-b border-zinc-200">
                  <td className="py-2 px-2">
                    <div className="font-semibold">{l.item_name}</div>
                    {l.serial_nos?.length ? <div className="text-[10px] text-[#B3121F] amount-num">Serials: {l.serial_nos.join(', ')}</div> : null}
                  </td>
                  <td className="py-2 px-2 text-center">{UOM_LABELS[l.uom]?.label || l.uom}</td>
                  <td className="py-2 px-2 text-right amount-num">{formatNum(l.qty, 2)}</td>
                  <td className="py-2 px-2 text-right amount-num">{formatQAR(l.rate_qar, false)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-8 text-[11px]">Received by: <strong>{grn.received_by}</strong></div>
          <LetterheadFooter />
        </div>
      );
    }

    if (printDoc.type === 'purchase_invoice') {
      const pi: PurchaseInvoiceDoc | undefined = purchaseInvoices.find((x) => x.name === printDoc.name);
      if (!pi) return <div className="p-8 text-center text-zinc-500">Loading purchase invoice…</div>;
      return (
        <div className="flex flex-col min-h-[268mm]">
          <LetterheadHeader titleEn="PURCHASE INVOICE VOUCHER" titleAr="فاتورة مشتريات" division={pi.division} bilingual={bilingual} company={company} />
          <div className="mt-4 grid grid-cols-2 gap-3 text-[11px] border border-zinc-300 p-3">
            <div><strong>Voucher No.:</strong> <span className="amount-num">{pi.name}</span></div>
            <div><strong>Posting Date:</strong> <span className="amount-num">{formatDate(pi.posting_date)}</span></div>
            <div><strong>Supplier:</strong> {pi.supplier_name}</div>
            <div><strong>Supplier Bill No.:</strong> <span className="amount-num">{pi.bill_no}</span></div>
            <div><strong>LPO Ref:</strong> <span className="amount-num">{pi.purchase_order}</span></div>
            <div><strong>3-Way Match:</strong> {pi.match_status}</div>
          </div>
          <table className="w-full border border-zinc-400 mt-4 text-[11px]">
            <tbody>
              <tr className="border-b border-zinc-200"><td className="p-2.5">Goods / Services Subtotal</td><td className="p-2.5 text-right amount-num">{formatQAR(pi.subtotal)}</td></tr>
              <tr className="border-b border-zinc-200"><td className="p-2.5">Landed Cost / Freight</td><td className="p-2.5 text-right amount-num">{formatQAR(pi.landed_cost_amount)}</td></tr>
              <tr className="bg-[#B3121F] text-white font-bold"><td className="p-2.5">Grand Total</td><td className="p-2.5 text-right amount-num">{formatQAR(pi.grand_total)}</td></tr>
              <tr className="border-b border-zinc-200"><td className="p-2.5">Paid Amount</td><td className="p-2.5 text-right text-green-700 amount-num">{formatQAR(pi.paid_amount)}</td></tr>
              <tr className="bg-zinc-50 font-bold"><td className="p-2.5">Balance Payable</td><td className="p-2.5 text-right text-[#B3121F] amount-num">{formatQAR(pi.outstanding_amount)}</td></tr>
            </tbody>
          </table>
          <LetterheadFooter />
        </div>
      );
    }

    if (printDoc.type === 'statement_of_account') {
      const cust = customers.find((c) => c.name === printDoc.customer);
      if (!cust) return <div className="p-8 text-center text-zinc-500">Loading statement…</div>;
      const cInvs = salesInvoices
        .filter((i) => i.customer === cust.name && i.docstatus !== 2)
        .sort((a, b) => a.posting_date.localeCompare(b.posting_date));
      const cPays = payments
        .filter((p) => p.party === cust.name && p.docstatus !== 2)
        .sort((a, b) => a.posting_date.localeCompare(b.posting_date));

      type Row = { date: string; ref: string; desc: string; debit: number; credit: number };
      const ledger: Row[] = [
        ...cInvs.map((i) => ({
          date: i.posting_date,
          ref: i.name,
          desc: i.is_return ? `Credit Note — ${i.invoice_subject}` : `Invoice — ${i.invoice_subject}`,
          debit: i.is_return ? 0 : i.grand_total,
          credit: i.is_return ? i.grand_total : 0,
        })),
        ...cPays.map((p) => ({
          date: p.posting_date,
          ref: p.name,
          desc: `Payment (${p.mode_of_payment} · ${p.reference_no})`,
          debit: 0,
          credit: p.paid_amount,
        })),
      ].sort((a, b) => a.date.localeCompare(b.date));

      let running = 0;
      return (
        <div className="flex flex-col min-h-[268mm]">
          <LetterheadHeader titleEn="STATEMENT OF ACCOUNT" titleAr="كشف حساب عميل" bilingual={bilingual} company={company} />
          <div className="mt-4 border border-zinc-400 p-3 text-[11px] flex justify-between">
            <div>
              <div className="font-bold text-[13px] text-zinc-900">{cust.customer_name}</div>
              <div className="text-zinc-600">{cust.address_display}</div>
              <div className="text-zinc-600 amount-num">{cust.mobile_no} · {cust.email_id}</div>
            </div>
            <div className="text-right">
              <div><strong>Statement Date:</strong> <span className="amount-num">{formatDate(referenceDate)}</span></div>
              <div><strong>Terms:</strong> {cust.payment_terms}</div>
              <div><strong>Credit Limit:</strong> <span className="amount-num">{formatQAR(cust.credit_limits?.[0]?.credit_limit || 0)}</span></div>
            </div>
          </div>
          <table className="w-full border-collapse border border-zinc-300 mt-4 text-[10.5px]">
            <thead>
              <tr className="bg-[#1C1C1F] text-white text-[9.5px] uppercase">
                <th className="py-2 px-2 text-left">Date</th>
                <th className="py-2 px-2 text-left">Reference</th>
                <th className="py-2 px-2 text-left">Description</th>
                <th className="py-2 px-2 text-right">Debit (QAR)</th>
                <th className="py-2 px-2 text-right">Credit (QAR)</th>
                <th className="py-2 px-2 text-right">Balance (QAR)</th>
              </tr>
            </thead>
            <tbody>
              {ledger.map((r, i) => {
                running = Math.round((running + r.debit - r.credit) * 100) / 100;
                return (
                  <tr key={i} className="border-b border-zinc-200">
                    <td className="py-1.5 px-2 amount-num">{formatDate(r.date)}</td>
                    <td className="py-1.5 px-2 font-semibold amount-num">{r.ref}</td>
                    <td className="py-1.5 px-2">{r.desc}</td>
                    <td className="py-1.5 px-2 text-right amount-num">{r.debit ? formatQAR(r.debit, false) : '—'}</td>
                    <td className="py-1.5 px-2 text-right text-green-700 amount-num">{r.credit ? formatQAR(r.credit, false) : '—'}</td>
                    <td className="py-1.5 px-2 text-right font-semibold amount-num">{formatQAR(running, false)}</td>
                  </tr>
                );
              })}
              <tr className="bg-zinc-100 font-bold">
                <td colSpan={5} className="py-2 px-2 text-right uppercase">Closing Balance Due</td>
                <td className="py-2 px-2 text-right text-[#B3121F] amount-num">{formatQAR(running)}</td>
              </tr>
            </tbody>
          </table>
          <LetterheadFooter />
        </div>
      );
    }

    if (printDoc.type === 'payslip') {
      const run: PayrollEntryDoc | undefined = payrollEntries.find((p) => p.name === printDoc.payrollEntry);
      const slip = run?.slips.find((s) => s.employee === printDoc.employee);
      if (!run || !slip) return <div className="p-8 text-center text-zinc-500">Loading payslip…</div>;
      const gross = slip.basic_salary + slip.housing_allowance + slip.transport_allowance + slip.food_allowance + slip.overtime_amount + slip.commission_amount;
      const ded = slip.deductions_amount + slip.advance_recovery;
      return (
        <div className="flex flex-col min-h-[268mm]">
          <LetterheadHeader titleEn={`SALARY SLIP — ${run.label}`} titleAr="قسيمة راتب شهرية" division={slip.division} bilingual={bilingual} company={company} />
          <div className="mt-4 grid grid-cols-2 gap-3 text-[11px] border border-zinc-300 p-3">
            <div><strong>Employee:</strong> {slip.employee_name}</div>
            <div><strong>QID:</strong> <span className="amount-num">{slip.qid_number}</span></div>
            <div><strong>Division:</strong> {slip.division}</div>
            <div><strong>Bank / IBAN:</strong> <span className="amount-num">{slip.bank_short_name} · {slip.iban}</span></div>
            <div><strong>Working Days:</strong> <span className="amount-num">{slip.working_days}</span></div>
            <div><strong>Accrued EOSG (Art. 54):</strong> <span className="amount-num">{formatQAR(slip.eosg_cumulative)}</span></div>
          </div>
          <div className="grid grid-cols-2 gap-4 mt-4 text-[11px]">
            <table className="border border-zinc-300">
              <thead><tr className="bg-[#1C1C1F] text-white"><th className="p-2 text-left">Earnings</th><th className="p-2 text-right">QAR</th></tr></thead>
              <tbody>
                <tr className="border-b border-zinc-200"><td className="p-2">Basic Salary</td><td className="p-2 text-right amount-num">{formatQAR(slip.basic_salary, false)}</td></tr>
                <tr className="border-b border-zinc-200"><td className="p-2">Housing Allowance</td><td className="p-2 text-right amount-num">{formatQAR(slip.housing_allowance, false)}</td></tr>
                <tr className="border-b border-zinc-200"><td className="p-2">Transport Allowance</td><td className="p-2 text-right amount-num">{formatQAR(slip.transport_allowance, false)}</td></tr>
                <tr className="border-b border-zinc-200"><td className="p-2">Food Allowance</td><td className="p-2 text-right amount-num">{formatQAR(slip.food_allowance, false)}</td></tr>
                <tr className="border-b border-zinc-200"><td className="p-2">Overtime ({slip.overtime_hours} hrs)</td><td className="p-2 text-right amount-num">{formatQAR(slip.overtime_amount, false)}</td></tr>
                <tr className="border-b border-zinc-200"><td className="p-2">Sales Commission</td><td className="p-2 text-right amount-num">{formatQAR(slip.commission_amount, false)}</td></tr>
                <tr className="bg-zinc-100 font-bold"><td className="p-2">Gross Earnings</td><td className="p-2 text-right amount-num">{formatQAR(gross)}</td></tr>
              </tbody>
            </table>
            <table className="border border-zinc-300 self-start">
              <thead><tr className="bg-[#1C1C1F] text-white"><th className="p-2 text-left">Deductions</th><th className="p-2 text-right">QAR</th></tr></thead>
              <tbody>
                <tr className="border-b border-zinc-200"><td className="p-2">Deductions</td><td className="p-2 text-right amount-num">{formatQAR(slip.deductions_amount, false)}</td></tr>
                <tr className="border-b border-zinc-200"><td className="p-2">Advance Recovery</td><td className="p-2 text-right amount-num">{formatQAR(slip.advance_recovery, false)}</td></tr>
                <tr className="bg-zinc-100 font-bold"><td className="p-2">Total Deductions</td><td className="p-2 text-right amount-num">{formatQAR(ded)}</td></tr>
                <tr className="bg-[#B3121F] text-white font-bold"><td className="p-2.5">Net Pay (WPS)</td><td className="p-2.5 text-right amount-num">{formatQAR(slip.net_pay)}</td></tr>
              </tbody>
            </table>
          </div>
          <LetterheadFooter />
        </div>
      );
    }

    if (printDoc.type === 'print_job') {
      const job: PrintJobCardDoc | undefined = printJobs.find((j) => j.name === printDoc.name);
      if (!job) return <div className="p-8 text-center text-zinc-500">Loading job card…</div>;
      const matCost = job.materials_used.reduce((a, m) => a + m.amount, 0);
      return (
        <div className="flex flex-col min-h-[268mm]">
          <LetterheadHeader titleEn="PRODUCTION JOB CARD" titleAr="بطاقة أمر طباعة" division={job.division} bilingual={bilingual} company={company} />
          <div className="mt-4 grid grid-cols-2 gap-3 text-[11px] border border-zinc-300 p-3">
            <div><strong>Job No.:</strong> <span className="amount-num">{job.name}</span></div>
            <div><strong>Due Date:</strong> <span className="amount-num">{formatDate(job.due_date)}</span></div>
            <div><strong>Customer:</strong> {job.customer_name}</div>
            <div><strong>Sales Order:</strong> <span className="amount-num">{job.sales_order || '—'}</span></div>
            <div><strong>Title:</strong> {job.title}</div>
            <div><strong>Artwork Status:</strong> {job.artwork_status}</div>
            <div><strong>Size:</strong> {job.size}</div>
            <div><strong>Material:</strong> {job.material} (Qty: <span className="amount-num">{job.quantity}</span>)</div>
            <div className="col-span-2"><strong>Specifications:</strong> {job.specifications}</div>
          </div>
          <div className="mt-4 text-[11px]">
            <div className="font-bold uppercase text-zinc-700 mb-1">Job Costing Summary</div>
            <table className="w-full border border-zinc-300">
              <tbody>
                <tr className="border-b border-zinc-200"><td className="p-2">Materials Issued from Stock</td><td className="p-2 text-right amount-num">{formatQAR(matCost)}</td></tr>
                <tr className="border-b border-zinc-200"><td className="p-2">Labour Cost</td><td className="p-2 text-right amount-num">{formatQAR(job.labour_cost)}</td></tr>
                <tr className="border-b border-zinc-200"><td className="p-2">Outsourced Printing</td><td className="p-2 text-right amount-num">{formatQAR(job.outsourced_cost)}</td></tr>
                <tr className="bg-zinc-100 font-bold"><td className="p-2">Total Job Cost</td><td className="p-2 text-right amount-num">{formatQAR(matCost + job.labour_cost + job.outsourced_cost)}</td></tr>
              </tbody>
            </table>
          </div>
          <LetterheadFooter />
        </div>
      );
    }

    if (printDoc.type === 'fm_ticket') {
      const tkt: MaintenanceVisitDoc | undefined = fmTickets.find((t) => t.name === printDoc.name);
      if (!tkt) return <div className="p-8 text-center text-zinc-500">Loading work order…</div>;
      return (
        <div className="flex flex-col min-h-[268mm]">
          <LetterheadHeader titleEn="FM WORK ORDER" titleAr="أمر عمل صيانة" division={tkt.division} bilingual={bilingual} company={company} />
          <div className="mt-4 grid grid-cols-2 gap-3 text-[11px] border border-zinc-300 p-3">
            <div><strong>Ticket No.:</strong> <span className="amount-num">{tkt.name}</span></div>
            <div><strong>Contract:</strong> <span className="amount-num">{tkt.maintenance_contract}</span></div>
            <div><strong>Customer:</strong> {tkt.customer_name}</div>
            <div><strong>Site:</strong> {tkt.site}</div>
            <div><strong>Category:</strong> {tkt.work_category || 'General'}</div>
            <div><strong>Priority:</strong> {tkt.priority}</div>
            <div><strong>Technician:</strong> {tkt.technician}</div>
            <div><strong>Opened:</strong> <span className="amount-num">{formatDate(tkt.opening_date)}</span></div>
            <div className="col-span-2"><strong>Reported Issue:</strong> {tkt.complaint}</div>
          </div>
          {tkt.materials_used.length > 0 && (
            <table className="w-full border border-zinc-300 mt-4 text-[11px]">
              <thead><tr className="bg-[#1C1C1F] text-white"><th className="p-2 text-left">Material Used</th><th className="p-2 text-right">Qty</th></tr></thead>
              <tbody>
                {tkt.materials_used.map((m, i) => (
                  <tr key={i} className="border-b border-zinc-200">
                    <td className="p-2">{m.item_name}</td>
                    <td className="p-2 text-right amount-num">{m.qty} {UOM_LABELS[m.uom]?.label || m.uom}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="mt-10 grid grid-cols-2 gap-8 text-[11px]">
            <div className="border-t border-zinc-400 pt-1">Technician: {tkt.technician}</div>
            <div className="border-t border-zinc-400 pt-1">Client Sign-off: {tkt.sign_off_name || '__________________'}</div>
          </div>
          <LetterheadFooter />
        </div>
      );
    }

    return null;
  };

  return (
    <div className="fixed inset-0 z-[60] bg-zinc-900/75 flex flex-col print-only-root">
      {/* Toolbar (hidden when printing) */}
      <div className="no-print bg-[#1C1C1F] text-[#E4E4E7] px-4 py-2.5 flex items-center justify-between gap-3 flex-wrap border-b border-zinc-800 shrink-0">
        <div className="flex items-center gap-3">
          <span className="text-[13px] font-semibold text-white">PASCO Print Studio</span>
          <span className="text-[11px] text-zinc-400 hidden sm:inline">A4 Official Letterhead · Open-Zero Inter</span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setBilingual((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] font-medium border cursor-pointer transition-colors ${
              bilingual
                ? 'bg-[#B3121F] border-[#B3121F] text-white'
                : 'bg-zinc-800 border-zinc-700 text-zinc-200 hover:bg-zinc-700'
            }`}
          >
            <Languages className="w-3.5 h-3.5" />
            <span>{bilingual ? 'EN / العربية' : 'English'}</span>
          </button>

          {canGroup && (
            <button
              type="button"
              onClick={() => setGroupByCat((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] font-medium border cursor-pointer transition-colors ${
                groupByCat
                  ? 'bg-zinc-700 border-zinc-500 text-white'
                  : 'bg-zinc-800 border-zinc-700 text-zinc-300 hover:bg-zinc-700'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{groupByCat ? 'Grouped by category' : 'Flat table'}</span>
            </button>
          )}

          {/* Optional QR code toggle ONLY on invoices (OFF by default) */}
          {isInvoiceType && (
            <button
              type="button"
              onClick={() => setShowQr((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] font-medium border cursor-pointer transition-colors ${
                showQr
                  ? 'bg-[#B3121F] border-[#B3121F] text-white'
                  : 'bg-zinc-800 border-zinc-700 text-zinc-300 hover:bg-zinc-700'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>{showQr ? 'QR: Shown' : 'QR: Off'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold bg-[#B3121F] hover:bg-[#7A0A12] text-white cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / Save PDF</span>
          </button>

          <button
            type="button"
            onClick={closePrint}
            aria-label="Close print preview"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable A4 Preview Canvas */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-8 flex justify-center">
        <div className="print-sheet bg-white w-[210mm] min-h-[297mm] p-[12mm] shadow-2xl rounded-sm text-zinc-900">
          {renderBody()}
        </div>
      </div>
    </div>
  );
}
