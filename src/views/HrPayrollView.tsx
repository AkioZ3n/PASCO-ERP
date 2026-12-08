import React, { useMemo, useState } from 'react';
import { Download, Printer, Plus, Check, X, AlertTriangle } from 'lucide-react';
import { useSession } from '../context/AppSessionContext';
import { dataService, useList, useSave } from '../services/dataService';
import type { EmployeeDoc, FileAttachment } from '../types/erpnext';
import {
  calculateQatarEOSG,
  formatDate,
  formatQAR,
  generateAndDownloadWpsSif,
  getExpiryBand,
} from '../utils/erpHelpers';
import {
  Button,
  Card,
  DivisionText,
  Drawer,
  FileAttachButton,
  KpiCard,
  PageHeader,
  StatusIndicator,
  SubTabs,
} from '../components/ui/Primitives';

export function HrPayrollView() {
  const { activeUser, company, referenceDate, matchesDivision, can, openPrint, notify } = useSession();

  const { data: employees } = useList('Employee', { orderBy: 'employee_name asc', limit: 200 });
  const { data: payrolls } = useList('Payroll Entry', { orderBy: 'posting_month desc', limit: 50 });
  const { data: leaves } = useList('Leave Application', { orderBy: 'from_date desc', limit: 200 });
  const { data: applicants } = useList('Job Applicant', { limit: 100 });

  const empSave = useSave('Employee');
  const leaveSave = useSave('Leave Application');
  const appSave = useSave('Job Applicant');
  const paySave = useSave('Payroll Entry');

  const [tab, setTab] = useState<'employees' | 'payroll' | 'leave' | 'recruitment'>('employees');
  const [selectedEmpName, setSelectedEmpName] = useState<string | null>(null);
  const [activeRunName, setActiveRunName] = useState<string>('');

  const filteredEmployees = useMemo(
    () => employees.filter((e) => matchesDivision(e.division)),
    [employees, matchesDivision]
  );

  const filteredLeaves = useMemo(
    () => leaves.filter((l) => matchesDivision(l.division)),
    [leaves, matchesDivision]
  );

  const filteredApplicants = useMemo(
    () => applicants.filter((a) => matchesDivision(a.division)),
    [applicants, matchesDivision]
  );

  const selectedEmp: EmployeeDoc | null = useMemo(
    () => employees.find((e) => e.name === selectedEmpName) || null,
    [employees, selectedEmpName]
  );

  const activeRun = useMemo(
    () => payrolls.find((p) => p.name === activeRunName) || payrolls[0] || null,
    [payrolls, activeRunName]
  );

  const stats = useMemo(() => {
    const monthlyPayroll = filteredEmployees.reduce(
      (a, e) => a + e.basic_salary + e.housing_allowance + e.transport_allowance + e.food_allowance,
      0
    );
    const totalEosg = filteredEmployees.reduce((a, e) => a + calculateQatarEOSG(e, referenceDate).accrued, 0);
    let expiringDocs = 0;
    filteredEmployees.forEach((e) => {
      [e.qid_expiry, e.passport_expiry, e.licence_expiry].forEach((d) => {
        const b = getExpiryBand(d, referenceDate);
        if (b.band !== 'none' && b.band !== 'ok') expiringDocs += 1;
      });
    });
    return {
      headcount: filteredEmployees.length,
      monthlyPayroll,
      totalEosg,
      expiringDocs,
    };
  }, [filteredEmployees, referenceDate]);

  const attachEmpDoc = async (emp: EmployeeDoc, key: string, file: FileAttachment) => {
    await empSave.update(emp.name, {
      attachments: { ...emp.attachments, [key]: file },
    });
    notify(`Attached ${file.file_name} to ${emp.employee_name}.`, 'success');
  };

  const generateDecPayroll = async () => {
    try {
      const entry = await dataService.callMethod<{ name: string }>('pasco.api.generate_payroll_entry', {
        posting_month: '2026-12',
        label: 'December 2026',
      });
      setActiveRunName(entry.name);
      notify('Generated December 2026 Payroll Entry (with Trading commissions & EOSG).', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to generate payroll', 'warning');
    }
  };

  const downloadWps = async () => {
    if (!company || !activeRun) return;
    const fileName = generateAndDownloadWpsSif(company, activeRun);
    await paySave.update(activeRun.name, { wps_generated_on: referenceDate });
    notify(`Downloaded QCB WPS SIF file: ${fileName}`, 'success');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="HR & Payroll (Frappe HR)"
        subtitle="Qatar employee files, 30/15/7-day document expiry alerts, QCB WPS SIF salary export, and Art. 54 end-of-service gratuity."
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard label="Active employees" value={stats.headcount} sub="Filtered by global division" />
        <KpiCard label="Monthly fixed payroll" value={formatQAR(stats.monthlyPayroll, false)} sub="Basic + allowances (QAR)" />
        <KpiCard label="Accrued EOSG provision" value={formatQAR(stats.totalEosg, false)} sub="Qatar Labour Law Art. 54" />
        <KpiCard label="Expiring docs (≤30d)" value={stats.expiringDocs} tone={stats.expiringDocs > 0 ? 'urgent' : 'success'} sub="QID, passport & driving licence" />
      </div>

      <SubTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'employees', label: 'Employees & Documents', count: filteredEmployees.length },
          { id: 'payroll', label: 'Payroll & WPS SIF', count: payrolls.length },
          { id: 'leave', label: 'Leave Applications', count: filteredLeaves.length },
          { id: 'recruitment', label: 'Recruitment', count: filteredApplicants.length },
        ]}
      />

      {tab === 'employees' && (
        <Card title="Employee Directory" noPad>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                  <th className="py-2.5 px-4">Employee</th>
                  <th className="py-2.5 px-3">Division</th>
                  <th className="py-2.5 px-3">QID Expiry</th>
                  <th className="py-2.5 px-3">Passport Expiry</th>
                  <th className="py-2.5 px-3 text-right">Monthly Gross</th>
                  <th className="py-2.5 px-3 text-right">EOSG Provision</th>
                  <th className="py-2.5 px-4 text-right">File</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {filteredEmployees.map((e) => {
                  const gross = e.basic_salary + e.housing_allowance + e.transport_allowance + e.food_allowance;
                  const eosg = calculateQatarEOSG(e, referenceDate);
                  const qidBand = getExpiryBand(e.qid_expiry, referenceDate);
                  const ppBand = getExpiryBand(e.passport_expiry, referenceDate);
                  return (
                    <tr key={e.name} className="hover:bg-zinc-50/70">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-zinc-900">{e.employee_name}</div>
                        <div className="text-[11px] text-zinc-500">{e.designation} · {e.nationality}</div>
                      </td>
                      <td className="py-3 px-3"><DivisionText code={e.division} /></td>
                      <td className="py-3 px-3 text-[12px] amount-num">
                        <span className={qidBand.band !== 'ok' && qidBand.band !== 'none' ? 'text-[#B3121F] font-semibold inline-flex items-center gap-1' : 'text-zinc-700'}>
                          {qidBand.band !== 'ok' && qidBand.band !== 'none' && <AlertTriangle className="w-3 h-3" />}
                          {formatDate(e.qid_expiry)}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-[12px] amount-num">
                        <span className={ppBand.band !== 'ok' && ppBand.band !== 'none' ? 'text-amber-700 font-semibold' : 'text-zinc-700'}>
                          {formatDate(e.passport_expiry)}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-semibold amount-num">{formatQAR(gross)}</td>
                      <td className="py-3 px-3 text-right amount-num text-zinc-700">{formatQAR(eosg.accrued)}</td>
                      <td className="py-3 px-4 text-right">
                        <Button variant="outline" size="xs" onClick={() => setSelectedEmpName(e.name)}>
                          Open File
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

      {tab === 'payroll' && (
        <Card
          title={activeRun ? `Payroll Entry — ${activeRun.label}` : 'Payroll Runs'}
          subtitle={activeRun ? `${activeRun.slips.length} salary slips · Status: ${activeRun.status}` : ''}
          action={
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={activeRun?.name || ''}
                onChange={(e) => setActiveRunName(e.target.value)}
                className="text-[12px] border border-[#E4E4E7] rounded-lg px-2.5 py-1.5 bg-white"
              >
                {payrolls.map((p) => (
                  <option key={p.name} value={p.name}>{p.label} ({p.status})</option>
                ))}
              </select>
              {can('run_payroll') && (
                <>
                  <Button variant="outline" size="sm" onClick={generateDecPayroll}>
                    <Plus className="w-3.5 h-3.5" />
                    Generate Dec 2026
                  </Button>
                  <Button variant="primary" size="sm" onClick={downloadWps}>
                    <Download className="w-3.5 h-3.5" />
                    Download WPS SIF
                  </Button>
                </>
              )}
            </div>
          }
          noPad
        >
          {activeRun && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[12.5px]">
                <thead>
                  <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                    <th className="py-2.5 px-4">Employee</th>
                    <th className="py-2.5 px-3">Division</th>
                    <th className="py-2.5 px-3 text-right">Basic</th>
                    <th className="py-2.5 px-3 text-right">Allowances</th>
                    <th className="py-2.5 px-3 text-right">OT / Comm.</th>
                    <th className="py-2.5 px-3 text-right">Net Pay (QAR)</th>
                    <th className="py-2.5 px-4 text-right">Payslip</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E4E7]">
                  {activeRun.slips
                    .filter((s) => matchesDivision(s.division))
                    .map((s) => (
                      <tr key={s.employee}>
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-zinc-900">{s.employee_name}</div>
                          <div className="text-[11px] text-zinc-500 amount-num">{s.bank_short_name} · QID {s.qid_number}</div>
                        </td>
                        <td className="py-2.5 px-3"><DivisionText code={s.division} /></td>
                        <td className="py-2.5 px-3 text-right amount-num">{formatQAR(s.basic_salary, false)}</td>
                        <td className="py-2.5 px-3 text-right amount-num">
                          {formatQAR(s.housing_allowance + s.transport_allowance + s.food_allowance, false)}
                        </td>
                        <td className="py-2.5 px-3 text-right amount-num text-green-700">
                          {s.overtime_amount + s.commission_amount > 0
                            ? formatQAR(s.overtime_amount + s.commission_amount, false)
                            : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold amount-num text-zinc-900">
                          {formatQAR(s.net_pay)}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => openPrint({ type: 'payslip', payrollEntry: activeRun.name, employee: s.employee })}
                          >
                            <Printer className="w-3 h-3" />
                            Slip
                          </Button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'leave' && (
        <Card title="Leave Applications" noPad>
          <table className="w-full text-left border-collapse text-[13px]">
            <thead>
              <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                <th className="py-2.5 px-4">Employee</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Dates</th>
                <th className="py-2.5 px-3 text-right">Days</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E4E7]">
              {filteredLeaves.map((l) => (
                <tr key={l.name}>
                  <td className="py-3 px-4 font-semibold">{l.employee_name}</td>
                  <td className="py-3 px-3">{l.leave_type}</td>
                  <td className="py-3 px-3 amount-num text-zinc-600">{formatDate(l.from_date)} → {formatDate(l.to_date)}</td>
                  <td className="py-3 px-3 text-right amount-num">{l.total_leave_days}</td>
                  <td className="py-3 px-3">
                    <StatusIndicator label={l.status} tone={l.status === 'Approved' ? 'success' : l.status === 'Open' ? 'warning' : 'danger'} />
                  </td>
                  <td className="py-3 px-4 text-right space-x-1">
                    {l.status === 'Open' && can('approve_leave') && (
                      <>
                        <Button
                          variant="primary"
                          size="xs"
                          onClick={async () => {
                            await leaveSave.update(l.name, { status: 'Approved', docstatus: 1, approved_by: activeUser?.full_name });
                            notify(`Approved leave ${l.name}.`, 'success');
                          }}
                        >
                          <Check className="w-3 h-3" />
                        </Button>
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={async () => {
                            await leaveSave.update(l.name, { status: 'Rejected' });
                            notify(`Rejected leave ${l.name}.`, 'warning');
                          }}
                        >
                          <X className="w-3 h-3" />
                        </Button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'recruitment' && (
        <Card title="Recruitment Candidates (Job Applicants)" noPad>
          <table className="w-full text-left border-collapse text-[13px]">
            <thead>
              <tr className="bg-zinc-50 border-b border-[#E4E4E7] text-[11px] font-semibold uppercase text-zinc-500">
                <th className="py-2.5 px-4">Candidate</th>
                <th className="py-2.5 px-3">Role / Division</th>
                <th className="py-2.5 px-3">Interview Notes</th>
                <th className="py-2.5 px-3">Stage</th>
                <th className="py-2.5 px-4 text-right">Update</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E4E7]">
              {filteredApplicants.map((a) => (
                <tr key={a.name}>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-zinc-900">{a.applicant_name}</div>
                    <div className="text-[11px] text-zinc-500 amount-num">{a.nationality} · {a.phone}</div>
                  </td>
                  <td className="py-3 px-3">
                    <div>{a.designation}</div>
                    <DivisionText code={a.division} />
                  </td>
                  <td className="py-3 px-3 text-[12px] text-zinc-600 max-w-xs">{a.interview_notes}</td>
                  <td className="py-3 px-3">
                    <StatusIndicator label={a.status} tone={a.status === 'Accepted' ? 'success' : a.status === 'Offer' ? 'info' : 'warning'} />
                  </td>
                  <td className="py-3 px-4 text-right">
                    <select
                      value={a.status}
                      onChange={(e) => appSave.update(a.name, { status: e.target.value as typeof a.status })}
                      className="text-[12px] border border-[#E4E4E7] rounded-md px-2 py-1 bg-white"
                    >
                      <option value="Open">Open</option>
                      <option value="Interview">Interview</option>
                      <option value="Offer">Offer</option>
                      <option value="Accepted">Accepted</option>
                      <option value="Rejected">Rejected</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Employee File Drawer */}
      <Drawer
        open={Boolean(selectedEmp)}
        onClose={() => setSelectedEmpName(null)}
        title={selectedEmp?.employee_name || ''}
        subtitle={selectedEmp ? `${selectedEmp.name} · ${selectedEmp.designation}` : ''}
      >
        {selectedEmp && (
          <div className="space-y-4 text-[12.5px]">
            <div className="grid grid-cols-2 gap-3 bg-zinc-50 border border-[#E4E4E7] rounded-xl p-3.5">
              <div><span className="text-zinc-500 block text-[11px]">QID Number</span><strong className="amount-num">{selectedEmp.qid_number}</strong></div>
              <div><span className="text-zinc-500 block text-[11px]">Joined</span><strong className="amount-num">{formatDate(selectedEmp.date_of_joining)}</strong></div>
              <div><span className="text-zinc-500 block text-[11px]">Annual Leave Balance</span><strong className="amount-num">{selectedEmp.annual_leave_balance} days</strong></div>
              <div><span className="text-zinc-500 block text-[11px]">Air Ticket Due</span><strong className="amount-num">{formatDate(selectedEmp.air_ticket_due_date)}</strong></div>
              <div><span className="text-zinc-500 block text-[11px]">EOSG Accrued (Art. 54)</span><strong className="amount-num text-[#B3121F]">{formatQAR(calculateQatarEOSG(selectedEmp, referenceDate).accrued)}</strong></div>
              <div><span className="text-zinc-500 block text-[11px]">Monthly Provision</span><strong className="amount-num">{formatQAR(calculateQatarEOSG(selectedEmp, referenceDate).monthlyProvision)}</strong></div>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-600">Employee Documents</div>
              {(['cv', 'qid', 'passport', 'visa', 'contract', 'licence', 'certificates'] as const).map((slot) => (
                <div key={slot} className="border border-[#E4E4E7] rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                  <span className="capitalize font-medium text-zinc-800">{slot}</span>
                  <FileAttachButton
                    compact
                    file={selectedEmp.attachments?.[slot]}
                    uploadedBy={activeUser?.full_name || 'HR'}
                    onAttach={(f) => attachEmpDoc(selectedEmp, slot, f)}
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
