import React, { useMemo, useState } from 'react';
import { Plus, ArrowLeftRight, Check, X, Search, Download } from 'lucide-react';
import { useSession } from '../context/AppSessionContext';
import { dataService, useList, useSave } from '../services/dataService';
import { DIVISION_NAMES, type DivisionName, type UomCode } from '../types/erpnext';
import {
  UOM_LABELS,
  convertUnitQty,
  downloadCsv,
  formatDate,
  formatNum,
  formatQAR,
  getItemTotalStock,
} from '../utils/erpHelpers';
import {
  Button,
  Card,
  DivisionText,
  Drawer,
  INPUT_CLS,
  KpiCard,
  LABEL_CLS,
  Modal,
  PageHeader,
  SELECT_CLS,
  StatusIndicator,
  SubTabs,
} from '../components/ui/Primitives';

export function InventoryView() {
  const { referenceDate, matchesDivision, allowedDivisions, selectedDivisionName, can, notify } = useSession();

  const { data: items } = useList('Item', { orderBy: 'item_name asc', limit: 400 });
  const { data: warehouses } = useList('Warehouse', { limit: 50 });
  const { data: serials } = useList('Serial No', { limit: 200 });
  const { data: recons } = useList('Stock Reconciliation', { orderBy: 'posting_date desc', limit: 100 });
  const itemSave = useSave('Item');
  const reconSave = useSave('Stock Reconciliation');

  const [tab, setTab] = useState<'items' | 'serials' | 'reconciliations'>('items');
  const [query, setQuery] = useState('');
  const [unitPreview, setUnitPreview] = useState<'base' | 'bag_8' | 'bag_10' | 'bag_25'>('base');
  const [addOpen, setAddOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);

  const [newItem, setNewItem] = useState({
    item_code: '',
    item_name: '',
    item_group: 'Trading Goods',
    division: (selectedDivisionName || allowedDivisions[0] || 'Trading') as DivisionName,
    stock_uom: 'kg' as UomCode,
    is_stock_item: true,
    reorder_level: '100',
    valuation_rate: '10',
    min_selling_rate: '12',
    standard_rate: '15',
    opening_qty: '0',
    opening_wh: 'Main Store - Umm Salal',
    description: '',
  });

  const [xfer, setXfer] = useState({
    item_code: '',
    from_warehouse: 'Main Store - Umm Salal',
    to_warehouse: 'Lusail Site Store',
    qty: '10',
  });

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((it) => {
      if (!matchesDivision(it.division)) return false;
      if (!q) return true;
      return (
        it.item_code.toLowerCase().includes(q) ||
        it.item_name.toLowerCase().includes(q) ||
        it.item_group.toLowerCase().includes(q)
      );
    });
  }, [items, matchesDivision, query]);

  const filteredSerials = useMemo(
    () => serials.filter((s) => matchesDivision(s.division)),
    [serials, matchesDivision]
  );

  const stats = useMemo(() => {
    const stockItems = filteredItems.filter((i) => i.is_stock_item);
    const totalVal = stockItems.reduce((a, i) => a + getItemTotalStock(i) * i.valuation_rate, 0);
    const lowStock = stockItems.filter(
      (i) => i.reorder_level > 0 && getItemTotalStock(i, true) <= i.reorder_level
    ).length;
    const pendingRecon = recons.filter((r) => r.workflow_state === 'Pending').length;
    return { count: filteredItems.length, totalVal, lowStock, pendingRecon };
  }, [filteredItems, recons]);

  const handleAddItem = async () => {
    if (!newItem.item_code.trim() || !newItem.item_name.trim()) {
      notify('Enter both Item Code and Name.', 'error');
      return;
    }
    const openQty = Number(newItem.opening_qty) || 0;
    await itemSave.insert({
      docstatus: 0,
      item_code: newItem.item_code.trim().toUpperCase(),
      item_name: newItem.item_name.trim(),
      item_group: newItem.item_group.trim() || 'General',
      division: newItem.division,
      stock_uom: newItem.stock_uom,
      is_stock_item: newItem.is_stock_item,
      description: newItem.description.trim(),
      reorder_level: Number(newItem.reorder_level) || 0,
      valuation_rate: Number(newItem.valuation_rate) || 0,
      min_selling_rate: Number(newItem.min_selling_rate) || 0,
      standard_rate: Number(newItem.standard_rate) || 0,
      stock_by_warehouse: openQty > 0 ? { [newItem.opening_wh]: openQty } : {},
    });
    setAddOpen(false);
    notify(`Added item ${newItem.item_code.toUpperCase()}.`, 'success');
  };

  const handleTransfer = async () => {
    try {
      await dataService.callMethod('pasco.api.transfer_stock', {
        item_code: xfer.item_code,
        from_warehouse: xfer.from_warehouse,
        to_warehouse: xfer.to_warehouse,
        qty: Number(xfer.qty) || 0,
      });
      setTransferOpen(false);
      notify('Stock transfer posted.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Transfer failed', 'error');
    }
  };

  const exportCsv = () => {
    downloadCsv(
      ['Item Code', 'Item Name', 'Group', 'Division', 'UOM', 'Total Stock', 'Avg Cost QAR', 'Min Selling QAR', 'Standard Rate QAR', 'Stock Value QAR'],
      filteredItems.map((i) => {
        const tot = getItemTotalStock(i);
        return [
          i.item_code,
          i.item_name,
          i.item_group,
          i.division,
          i.stock_uom,
          tot,
          i.valuation_rate,
          i.min_selling_rate,
          i.standard_rate,
          Math.round(tot * i.valuation_rate * 100) / 100,
        ];
      }),
      `PASCO_Stock_${referenceDate}.csv`
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Stock & Items"
        subtitle="Unified average-cost inventory across Main Store, site stores, and goods in transit with live kg / bag conversions."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={exportCsv}>
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const firstStock = filteredItems.find((i) => i.is_stock_item);
                setXfer({
                  item_code: firstStock?.item_code || '',
                  from_warehouse: warehouses[0]?.name || 'Main Store - Umm Salal',
                  to_warehouse: warehouses[1]?.name || 'Lusail Site Store',
                  qty: '10',
                });
                setTransferOpen(true);
              }}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              Transfer Stock
            </Button>
            <Button variant="primary" size="sm" onClick={() => setAddOpen(true)}>
              <Plus className="w-3.5 h-3.5" />
              New Item
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard label="Total items" value={stats.count} sub={`${warehouses.length} active warehouses`} />
        <KpiCard label="Valuation (QAR)" value={formatQAR(stats.totalVal, false)} sub="Weighted average cost" />
        <KpiCard label="Low stock alerts" value={stats.lowStock} tone={stats.lowStock > 0 ? 'urgent' : 'success'} sub="At or below reorder level" />
        <KpiCard label="Stock counts pending" value={stats.pendingRecon} tone={stats.pendingRecon > 0 ? 'warning' : 'default'} sub="Awaiting adjustment approval" />
      </div>

      <SubTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'items', label: 'Items & Multi-Warehouse Stock', count: filteredItems.length },
          { id: 'serials', label: 'Serial Numbers', count: filteredSerials.length },
          { id: 'reconciliations', label: 'Stock Taking & Adjustments', count: recons.length },
        ]}
      />

      {tab === 'items' && (
        <Card
          title="Master Item Catalogue"
          action={
            <div className="flex items-center gap-2 flex-wrap">
              <div className="inline-flex rounded-lg border border-[#E4E4E7] overflow-hidden text-[11.5px]">
                {(
                  [
                    { id: 'base', label: 'Base UOM' },
                    { id: 'bag_8', label: '8 kg' },
                    { id: 'bag_10', label: '10 kg' },
                    { id: 'bag_25', label: '25 kg' },
                  ] as const
                ).map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setUnitPreview(u.id)}
                    className={`px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                      unitPreview === u.id
                        ? 'bg-[#B3121F] text-white'
                        : 'bg-white text-zinc-600 hover:bg-zinc-50'
                    }`}
                  >
                    {u.label}
                  </button>
                ))}
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search item code…"
                  className="pl-8 pr-3 py-1.5 text-[12px] rounded-lg border border-[#E4E4E7] bg-white w-48 focus:border-[#B3121F] outline-none"
                />
              </div>
            </div>
          }
          noPad
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                  <th className="py-2.5 px-4">Item</th>
                  <th className="py-2.5 px-3">Division</th>
                  <th className="py-2.5 px-3 text-right">On Hand</th>
                  <th className="py-2.5 px-3">Warehouses</th>
                  <th className="py-2.5 px-3 text-right">Avg Cost</th>
                  <th className="py-2.5 px-3 text-right">Floor / Selling</th>
                  <th className="py-2.5 px-4 text-right">Value (QAR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {filteredItems.map((it) => {
                  const totalBase = getItemTotalStock(it);
                  const onHandExTransit = getItemTotalStock(it, true);
                  const isLow = it.is_stock_item && it.reorder_level > 0 && onHandExTransit <= it.reorder_level;
                  const conv =
                    unitPreview !== 'base' ? convertUnitQty(totalBase, it.stock_uom, unitPreview) : null;
                  const displayQty = conv != null ? conv : totalBase;
                  const displayUom =
                    conv != null && unitPreview !== 'base'
                      ? UOM_LABELS[unitPreview].label
                      : UOM_LABELS[it.stock_uom]?.label || it.stock_uom;

                  return (
                    <tr key={it.name} className="hover:bg-zinc-50/70">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-zinc-900">{it.item_name}</div>
                        <div className="text-[11px] text-zinc-500 amount-num">
                          {it.item_code} · {it.item_group}
                        </div>
                      </td>
                      <td className="py-3 px-3"><DivisionText code={it.division} /></td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        {it.is_stock_item ? (
                          <div>
                            <span className={`font-bold amount-num ${isLow ? 'text-[#B3121F]' : 'text-zinc-900'}`}>
                              {formatNum(displayQty, displayQty % 1 === 0 ? 0 : 1)} {displayUom}
                            </span>
                            {isLow && <div className="text-[10px] font-semibold text-[#B3121F]">Reorder ≤ {it.reorder_level}</div>}
                          </div>
                        ) : (
                          <span className="text-[11.5px] text-zinc-400">Service</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-[11px] text-zinc-600">
                        {Object.entries(it.stock_by_warehouse)
                          .filter(([, q]) => q > 0)
                          .map(([w, q]) => `${w.split(' - ')[0]}: ${formatNum(q)}`)
                          .join(' · ') || '—'}
                      </td>
                      <td className="py-3 px-3 text-right amount-num text-zinc-700">{formatQAR(it.valuation_rate)}</td>
                      <td className="py-3 px-3 text-right amount-num text-[12px]">
                        <span className="text-zinc-500">{formatQAR(it.min_selling_rate, false)}</span>
                        <span className="text-zinc-300 mx-1">/</span>
                        <span className="font-semibold text-zinc-900">{formatQAR(it.standard_rate, false)}</span>
                      </td>
                      <td className="py-3 px-4 text-right font-bold amount-num text-zinc-900">
                        {it.is_stock_item ? formatQAR(totalBase * it.valuation_rate, false) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'serials' && (
        <Card title="Tracked Serial Numbers (Power Solutions BESS)" noPad>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                  <th className="py-2.5 px-4">Serial No.</th>
                  <th className="py-2.5 px-3">Item</th>
                  <th className="py-2.5 px-3">Warehouse / Customer</th>
                  <th className="py-2.5 px-3">Warranty Expiry</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {filteredSerials.map((s) => (
                  <tr key={s.name}>
                    <td className="py-3 px-4 font-semibold amount-num text-zinc-900">{s.serial_no}</td>
                    <td className="py-3 px-3 text-zinc-800">{s.item_name}</td>
                    <td className="py-3 px-3 text-zinc-600">{s.customer_name || s.warehouse}</td>
                    <td className="py-3 px-3 amount-num text-zinc-600">{formatDate(s.warranty_expiry_date)}</td>
                    <td className="py-3 px-4">
                      <StatusIndicator
                        label={s.status}
                        tone={s.status === 'Active' ? 'info' : s.status === 'Installed' ? 'success' : 'warning'}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'reconciliations' && (
        <div className="space-y-4">
          {recons.map((sr) => (
            <Card
              key={sr.name}
              title={`${sr.name} — ${sr.warehouse}`}
              subtitle={`Count date ${formatDate(sr.posting_date)}`}
              action={
                <div className="flex items-center gap-2">
                  <StatusIndicator
                    label={sr.workflow_state}
                    tone={sr.workflow_state === 'Approved' ? 'success' : sr.workflow_state === 'Pending' ? 'warning' : 'danger'}
                  />
                  {sr.workflow_state === 'Pending' && can('approve_stock_adjustment') && (
                    <>
                      <Button
                        variant="primary"
                        size="xs"
                        onClick={async () => {
                          await dataService.callMethod('pasco.api.approve_stock_reconciliation', { name: sr.name });
                          notify(`Approved stock adjustment ${sr.name}.`, 'success');
                        }}
                      >
                        <Check className="w-3 h-3" />
                        Approve
                      </Button>
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={async () => {
                          await reconSave.update(sr.name, { workflow_state: 'Rejected' });
                          notify(`Rejected ${sr.name}.`, 'warning');
                        }}
                      >
                        <X className="w-3 h-3" />
                      </Button>
                    </>
                  )}
                </div>
              }
              noPad
            >
              <table className="w-full text-left border-collapse text-[12.5px]">
                <thead>
                  <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                    <th className="py-2 px-4">Item</th>
                    <th className="py-2 px-3 text-right">System Qty</th>
                    <th className="py-2 px-3 text-right">Counted Qty</th>
                    <th className="py-2 px-3 text-right">Variance</th>
                    <th className="py-2 px-4 text-right">Value Impact</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E4E7]">
                  {sr.items.map((l) => (
                    <tr key={l.item_code}>
                      <td className="py-2.5 px-4 font-medium">{l.item_name}</td>
                      <td className="py-2.5 px-3 text-right amount-num">{l.current_qty} {l.uom}</td>
                      <td className="py-2.5 px-3 text-right amount-num font-semibold">{l.qty} {l.uom}</td>
                      <td className={`py-2.5 px-3 text-right amount-num font-bold ${l.variance_qty < 0 ? 'text-[#B3121F]' : 'text-green-700'}`}>
                        {l.variance_qty > 0 ? '+' : ''}{l.variance_qty} {l.uom}
                      </td>
                      <td className="py-2.5 px-4 text-right amount-num">
                        {formatQAR(l.variance_qty * l.valuation_rate)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          ))}
        </div>
      )}

      {/* New Item Drawer */}
      <Drawer
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add New Item"
        footer={
          <>
            <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button variant="primary" disabled={itemSave.saving} onClick={handleAddItem}>Save Item</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={LABEL_CLS}>Item Code *</label>
              <input type="text" value={newItem.item_code} onChange={(e) => setNewItem({ ...newItem, item_code: e.target.value })} placeholder="TRD-RAG-004" className={INPUT_CLS} />
            </div>
            <div>
              <label className={LABEL_CLS}>Item Group</label>
              <input type="text" value={newItem.item_group} onChange={(e) => setNewItem({ ...newItem, item_group: e.target.value })} className={INPUT_CLS} />
            </div>
          </div>
          <div>
            <label className={LABEL_CLS}>Item Name *</label>
            <input type="text" value={newItem.item_name} onChange={(e) => setNewItem({ ...newItem, item_name: e.target.value })} className={INPUT_CLS} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={LABEL_CLS}>Division</label>
              <select value={newItem.division} onChange={(e) => setNewItem({ ...newItem, division: e.target.value as DivisionName })} className={SELECT_CLS}>
                {DIVISION_NAMES.filter((d) => allowedDivisions.includes(d)).map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Stock UOM</label>
              <select value={newItem.stock_uom} onChange={(e) => setNewItem({ ...newItem, stock_uom: e.target.value as UomCode })} className={SELECT_CLS}>
                {(Object.keys(UOM_LABELS) as UomCode[]).map((u) => (
                  <option key={u} value={u}>{UOM_LABELS[u].label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Avg Cost (QAR)</label>
              <input type="number" step="0.01" value={newItem.valuation_rate} onChange={(e) => setNewItem({ ...newItem, valuation_rate: e.target.value })} className={INPUT_CLS} />
            </div>
            <div>
              <label className={LABEL_CLS}>Min Floor Price (QAR)</label>
              <input type="number" step="0.01" value={newItem.min_selling_rate} onChange={(e) => setNewItem({ ...newItem, min_selling_rate: e.target.value })} className={INPUT_CLS} />
            </div>
            <div>
              <label className={LABEL_CLS}>Standard Rate (QAR)</label>
              <input type="number" step="0.01" value={newItem.standard_rate} onChange={(e) => setNewItem({ ...newItem, standard_rate: e.target.value })} className={INPUT_CLS} />
            </div>
            <div>
              <label className={LABEL_CLS}>Reorder Level</label>
              <input type="number" value={newItem.reorder_level} onChange={(e) => setNewItem({ ...newItem, reorder_level: e.target.value })} className={INPUT_CLS} />
            </div>
            <div>
              <label className={LABEL_CLS}>Opening Qty</label>
              <input type="number" value={newItem.opening_qty} onChange={(e) => setNewItem({ ...newItem, opening_qty: e.target.value })} className={INPUT_CLS} />
            </div>
            <div>
              <label className={LABEL_CLS}>Opening Warehouse</label>
              <select value={newItem.opening_wh} onChange={(e) => setNewItem({ ...newItem, opening_wh: e.target.value })} className={SELECT_CLS}>
                {warehouses.map((w) => <option key={w.name} value={w.name}>{w.warehouse_name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className={LABEL_CLS}>Description</label>
            <textarea rows={2} value={newItem.description} onChange={(e) => setNewItem({ ...newItem, description: e.target.value })} className={INPUT_CLS} />
          </div>
        </div>
      </Drawer>

      {/* Transfer Stock Modal */}
      <Modal
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        title="Transfer Stock Between Warehouses"
        footer={
          <>
            <Button variant="outline" onClick={() => setTransferOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleTransfer}>Post Transfer</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className={LABEL_CLS}>Item</label>
            <select value={xfer.item_code} onChange={(e) => setXfer({ ...xfer, item_code: e.target.value })} className={SELECT_CLS}>
              {filteredItems.filter((i) => i.is_stock_item).map((i) => (
                <option key={i.item_code} value={i.item_code}>{i.item_code} — {i.item_name}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={LABEL_CLS}>From Warehouse</label>
              <select value={xfer.from_warehouse} onChange={(e) => setXfer({ ...xfer, from_warehouse: e.target.value })} className={SELECT_CLS}>
                {warehouses.map((w) => <option key={w.name} value={w.name}>{w.warehouse_name}</option>)}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>To Warehouse</label>
              <select value={xfer.to_warehouse} onChange={(e) => setXfer({ ...xfer, to_warehouse: e.target.value })} className={SELECT_CLS}>
                {warehouses.map((w) => <option key={w.name} value={w.name}>{w.warehouse_name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className={LABEL_CLS}>Quantity (Base UOM)</label>
            <input type="number" min="1" value={xfer.qty} onChange={(e) => setXfer({ ...xfer, qty: e.target.value })} className={INPUT_CLS} />
          </div>
        </div>
      </Modal>
    </div>
  );
}
