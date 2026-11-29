"use client";
import { useId, useState } from "react";
import { Alert, Button, DatePicker, Input, Modal, Select } from "@/components/ui";
import { prepareCounterCollection, type PaymentPart } from "@/lib/pharmacyPayment";
import { money } from "./pharmacyWorkspace";

export interface CounterPaymentAllocation { parts: PaymentPart[]; tender: string; totalPaise: number; customerId: string | null }
export function PharmacyCounterPaymentEditor({ locationId, totalPaise, customerId, initial, onClose, onApply, allowBankMethods = false }: {
  locationId: string; totalPaise: number; customerId: string | null; initial: CounterPaymentAllocation | null; onClose: () => void; onApply: (value: CounterPaymentAllocation) => void; allowBankMethods?: boolean;
}) {
  const methodOptions = allowBankMethods
    ? [{ value: "cash", label: "Cash" }, { value: "upi", label: "UPI" }, { value: "card", label: "Card" }, { value: "bank", label: "Bank transfer" }, { value: "neft_rtgs", label: "NEFT / RTGS" }, { value: "cheque", label: "Cheque" }]
    : [{ value: "cash", label: "Cash" }, { value: "upi", label: "UPI" }, { value: "card", label: "Card" }];
  const [parts, setParts] = useState<PaymentPart[]>(() => initial?.parts || [{ componentId: crypto.randomUUID(), amount: (totalPaise / 100).toFixed(2), paymentMethod: allowBankMethods ? "bank" : "cash", referenceNumber: "" }]);
  const [tender, setTender] = useState(initial?.tender || (totalPaise / 100).toFixed(2));
  const payment = prepareCounterCollection({ locationId, paymentRevision: 0, balanceDue: totalPaise / 100, customerSnapshot: { anonymous: !customerId } }, parts, tender, !customerId, allowBankMethods);
  const edit = (index: number, field: keyof PaymentPart, value: string) => setParts(previous => previous.map((part, n) => n === index ? { ...part, [field]: value, ...(field === "paymentMethod" ? { referenceNumber: "", chequeDate: "", bankName: "" } : {}) } : part));
  const formId = useId();
  return <Modal open presentation="sheet" title="Split / part payment" description={`Bill total ${money(totalPaise / 100)}`} onClose={onClose} size="md" footer={<><Button type="button" size="sm" variant="outline" onClick={onClose}>Cancel</Button><Button size="sm" type="submit" form={formId} disabled={!payment.input}>Use these payments</Button></>}><form id={formId} className="space-y-3" onSubmit={event => { event.preventDefault(); if (payment.input) onApply({ parts, tender, totalPaise, customerId }); }}>
    <p className="text-xs text-text-secondary">Verify each receipt before saving the bill.</p>
    {!customerId && <Alert variant="info" title="Walk-in customer">Select a recorded customer first if any amount will remain due.</Alert>}
    {parts.map((part, index) => <fieldset className="space-y-2.5 rounded-xl border border-border/70 bg-surface-alt/25 p-3" key={part.componentId}><div className="flex items-center justify-between gap-2"><legend className="text-xs font-semibold text-text">Payment {index + 1}</legend><Button type="button" variant="ghost" size="xs" disabled={parts.length === 1} onClick={() => setParts(previous => previous.filter((_, n) => n !== index))}>Remove payment {index + 1}</Button></div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2"><Select size="sm" label={`Payment ${index + 1} method`} value={part.paymentMethod} onChange={e => edit(index, "paymentMethod", e.target.value)} options={methodOptions} /><Input size="sm" label={`Payment ${index + 1} amount (INR)`} type="number" min="0.01" step="0.01" value={part.amount} onChange={e => edit(index, "amount", e.target.value)} /></div>
      {part.paymentMethod !== "cash" && <Input size="sm" label={`Payment ${index + 1} verified reference`} minLength={3} maxLength={200} required value={part.referenceNumber} onChange={e => edit(index, "referenceNumber", e.target.value)} />}
      {part.paymentMethod === "cheque" && <div className="grid grid-cols-1 gap-2 sm:grid-cols-2"><DatePicker size="sm" label={`Payment ${index + 1} cheque date`} value={part.chequeDate || ""} onChange={value => edit(index, "chequeDate", value)} /><Input size="sm" label={`Payment ${index + 1} bank name`} maxLength={120} value={part.bankName || ""} onChange={e => edit(index, "bankName", e.target.value)} /></div>}
      {["bank", "neft_rtgs"].includes(part.paymentMethod) && <Input size="sm" label={`Payment ${index + 1} bank / branch`} maxLength={120} value={part.bankName || ""} onChange={e => edit(index, "bankName", e.target.value)} />}
    </fieldset>)}
    <Button type="button" variant="outline" size="sm" disabled={parts.length >= 10} onClick={() => setParts(previous => [...previous, { componentId: crypto.randomUUID(), amount: payment.remaining && payment.remaining > 0 ? (payment.remaining / 100).toFixed(2) : "", paymentMethod: "upi", referenceNumber: "" }])}>Add payment method</Button>
    {payment.cash > 0 && <Input size="sm" label="Split cash received (INR)" type="number" min="0" step="0.01" value={tender} onChange={e => setTender(e.target.value)} hint="Enter the cash handed over; extra cash is returned as change." />}
    <dl className="space-y-1.5 rounded-xl border border-border/70 bg-surface-alt/50 p-3 text-xs tabular-nums"><div className="flex justify-between"><dt className="text-text-secondary">Payment</dt><dd className="font-semibold text-text">{money(payment.total / 100)}</dd></div><div className="flex justify-between"><dt className="text-text-secondary">Remaining customer credit</dt><dd className="font-medium text-text">{money(Math.max(0, payment.remaining || 0) / 100)}</dd></div><div className="flex justify-between border-t border-border/60 pt-1.5"><dt className="text-text-secondary">Cash change</dt><dd className="font-semibold text-text">{payment.change === null ? "—" : money(payment.change / 100)}</dd></div></dl>
    {payment.problem && <Alert variant="warning" title="Check payment allocation">{payment.problem}</Alert>}
  </form></Modal>;
}
