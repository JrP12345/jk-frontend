"use client";

import type { RefObject } from "react";
import { AlertTriangle, Send } from "lucide-react";
import { Alert, Button, Checkbox, Input, Select, cn } from "@/components/ui";
import Modal from "@/components/queue/QueueDialog";
import { patientName as canonicalPatientName } from "@/lib/locationWorkflow";

interface QueuePatientRef {
  name?: string;
  userId?: { name?: string };
}

interface QueueModalAppointment {
  id: string;
  tokenNumber: number;
  patientId?: QueuePatientRef | any;
}

interface QueueActionModalsProps {
  bodyClassName?: string;
  // Break modal
  isBreakModalOpen: boolean;
  onCloseBreakModal: () => void;
  isTogglingBreak: boolean;
  breakMinutes: number;
  onBreakMinutesChange: (mins: number) => void;
  breakReasonInput: string;
  onBreakReasonChange: (reason: string) => void;
  onStartBreak: () => void;
  // STAT priority modal
  statModalOpen: boolean;
  onCloseStatModal: () => void;
  apptToStatEmergency: QueueModalAppointment | null;
  emergencyReason: string;
  onEmergencyReasonChange: (reason: string) => void;
  statEmergencyLoading: boolean;
  onConfirmStatEmergency: () => void;
  // Active consultation conflict modal
  conflictModalOpen: boolean;
  onCloseConflictModal: () => void;
  conflictDoctorName: string;
  callingNext: boolean;
  onCompleteAndCallNext: () => void;
  // Resend live tracker modal
  isResendTrackerModalOpen: boolean;
  onCloseResendTrackerModal: () => void;
  resendingTracker: boolean;
  resendTrackerAppt: QueueModalAppointment | null;
  resendError: string;
  resendErrorRef: RefObject<HTMLDivElement | null>;
  resendPhone: string;
  onResendPhoneChange: (phone: string) => void;
  resendLocked: boolean;
  onResendTrackerSubmit: () => void;
  // Standby park modal
  isParkModalOpen: boolean;
  onCloseParkModal: () => void;
  parkingAppt: QueueModalAppointment | null;
  parkReason: string;
  onParkReasonChange: (reason: string) => void;
  submittingPark: boolean;
  onParkPatient: () => void;
  // Investigation requisition modal
  isInvestigationModalOpen: boolean;
  onCloseInvestigationModal: () => void;
  investigationAppt: QueueModalAppointment | null;
  commonLabTests: readonly string[];
  selectedLabTests: string[];
  onToggleLabTest: (test: string) => void;
  investigationNotes: string;
  onInvestigationNotesChange: (notes: string) => void;
  isSubmittingInvestigation: boolean;
  onSendToInvestigation: () => void;
  // Resend Rx modal
  isResendRxModalOpen: boolean;
  onCloseResendRxModal: () => void;
  resendingRx: boolean;
  resendRxAppt: QueueModalAppointment | null;
  resendRxChannel: string;
  resendRxPhone: string;
  onResendRxPhoneChange: (phone: string) => void;
  resendRxLocked: boolean;
  resendRxReviewed: boolean;
  onResendRxReviewedChange: (reviewed: boolean) => void;
  onResendRxSubmit: () => void;
}

/** Operational modals for queue breaks, emergency triage, standby, investigations, and messaging. */
export function QueueActionModals({
  bodyClassName,
  isBreakModalOpen,
  onCloseBreakModal,
  isTogglingBreak,
  breakMinutes,
  onBreakMinutesChange,
  breakReasonInput,
  onBreakReasonChange,
  onStartBreak,
  statModalOpen,
  onCloseStatModal,
  apptToStatEmergency,
  emergencyReason,
  onEmergencyReasonChange,
  statEmergencyLoading,
  onConfirmStatEmergency,
  conflictModalOpen,
  onCloseConflictModal,
  conflictDoctorName,
  callingNext,
  onCompleteAndCallNext,
  isResendTrackerModalOpen,
  onCloseResendTrackerModal,
  resendingTracker,
  resendTrackerAppt,
  resendError,
  resendErrorRef,
  resendPhone,
  onResendPhoneChange,
  resendLocked,
  onResendTrackerSubmit,
  isParkModalOpen,
  onCloseParkModal,
  parkingAppt,
  parkReason,
  onParkReasonChange,
  submittingPark,
  onParkPatient,
  isInvestigationModalOpen,
  onCloseInvestigationModal,
  investigationAppt,
  commonLabTests,
  selectedLabTests,
  onToggleLabTest,
  investigationNotes,
  onInvestigationNotesChange,
  isSubmittingInvestigation,
  onSendToInvestigation,
  isResendRxModalOpen,
  onCloseResendRxModal,
  resendingRx,
  resendRxAppt,
  resendRxChannel,
  resendRxPhone,
  onResendRxPhoneChange,
  resendRxLocked,
  resendRxReviewed,
  onResendRxReviewedChange,
  onResendRxSubmit,
}: QueueActionModalsProps) {
  return (
    <>
      <Modal
        bodyClassName={bodyClassName}
        open={isBreakModalOpen}
        onClose={onCloseBreakModal}
        title="Take a break"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={onCloseBreakModal}
              disabled={isTogglingBreak}
              className="font-semibold min-h-[44px] w-full sm:w-auto justify-center"
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={onStartBreak}
              loading={isTogglingBreak}
              className="font-bold bg-warning hover:bg-warning text-background min-h-[44px] w-full sm:w-auto justify-center"
            >
              Start Break ({breakMinutes}m)
            </Button>
          </>
        }
      >
        <div className="space-y-4 pt-2">
          <p className="text-xs text-text-muted">
            This will pause queue calls and display a soothing informational notice on the <strong>Waiting Room TV</strong> so patients are informed of your expected return.
          </p>

          <div>
            <label className="text-xs font-bold text-text mb-1.5 block">Expected Break Duration</label>
            <div className="grid grid-cols-2 xs:grid-cols-4 gap-2">
              {[10, 15, 20, 30].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => onBreakMinutesChange(mins)}
                  className={cn(
                    "py-2.5 px-3 rounded-xl border text-xs font-bold transition-all text-center cursor-pointer min-h-[44px] flex items-center justify-center",
                    breakMinutes === mins
                      ? "border-warning bg-warning/15 text-warning-text dark:text-warning-text ring-2 ring-warning/20"
                      : "border-border hover:bg-surface-hover text-text-secondary"
                  )}
                >
                  {mins} mins
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-text mb-1.5 block">Reason / Intermission Note</label>
            <Select
              value={breakReasonInput}
              onChange={(e) => onBreakReasonChange(e.target.value)}
              options={[
                { value: "Tea / Short Refreshment", label: "☕ Tea / Short Refreshment" },
                { value: "Emergency Ward Round", label: "🚨 Emergency Ward Round" },
                { value: "Lunch Intermission", label: "🍽️ Lunch Intermission" },
                { value: "Case Review / Discussion", label: "📋 Case Review / Discussion" },
              ]}
            />
          </div>

          <div className="p-3 rounded-xl bg-warning/10 border border-warning/20 text-[11px] text-warning-text dark:text-warning-text flex items-center gap-2">
            <span>ℹ️</span>
            <span>Patients in waiting lounge will be notified via TV chime and display banner.</span>
          </div>
        </div>
      </Modal>

      <Modal
        bodyClassName={bodyClassName}
        open={statModalOpen}
        onClose={onCloseStatModal}
        title="STAT priority"
        size="md"
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onCloseStatModal}
              className="min-h-[44px] w-full sm:w-auto justify-center"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              loading={statEmergencyLoading}
              onClick={onConfirmStatEmergency}
              className="bg-danger hover:bg-danger text-background font-bold cursor-pointer min-h-[44px] w-full sm:w-auto justify-center"
            >
              🚨 Confirm STAT Priority
            </Button>
          </>
        }
      >
        <div className="space-y-4 pt-1">
          <div className="p-3.5 bg-danger/10 border border-danger/30 rounded-xl text-xs space-y-1 text-danger-text dark:text-danger-text">
            <p className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-danger-text dark:text-danger-text" />
              STAT Emergency Line Interruption
            </p>
            <p>
              This action interrupts the scheduled queue sequence for Token #{apptToStatEmergency?.tokenNumber} (
              {canonicalPatientName(apptToStatEmergency?.patientId)}), moving them to Position 0 (Stat Next) and sounding the waiting room emergency alert.
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-text mb-1">Emergency Triage Reason / Medical Indication</label>
            <Input
              placeholder="e.g. Acute chest pain, respiratory distress, severe trauma"
              value={emergencyReason}
              onChange={(e) => onEmergencyReasonChange(e.target.value)}
              required
            />
          </div>
        </div>
      </Modal>

      <Modal
        bodyClassName={bodyClassName}
        open={conflictModalOpen}
        onClose={onCloseConflictModal}
        title="Active visit in progress"
        size="sm"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={onCloseConflictModal}
              className="font-semibold min-h-[44px] w-full sm:w-auto justify-center"
            >
              Keep Current & Dismiss
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={onCompleteAndCallNext}
              loading={callingNext}
              className="font-bold bg-primary-600 hover:bg-primary-700 min-h-[44px] w-full sm:w-auto justify-center"
            >
              Complete & Call Next
            </Button>
          </>
        }
      >
        <div className="space-y-4 pt-1 font-sans text-xs">
          <div className="p-3.5 rounded-xl bg-warning/10 border border-warning/25 text-warning-text dark:text-warning-text flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-warning-text shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-sm">Consultation Active</p>
              <p className="mt-1 leading-relaxed">
                Dr. {conflictDoctorName} currently has an ongoing consultation with a patient in room.
                Platform safety rules mandate exactly one active consultation at a time.
              </p>
            </div>
          </div>

          <p className="text-text-secondary leading-relaxed">
            Would you like to auto-complete the previous consultation and summon the next waiting patient now?
            Save and sign required clinical notes first. This explicit close does not save or sign unsaved notes.
          </p>
        </div>
      </Modal>

      <Modal
        bodyClassName={bodyClassName}
        open={isResendTrackerModalOpen}
        busy={resendingTracker}
        onClose={onCloseResendTrackerModal}
        title={`Resend Live Queue Tracker (Token #${resendTrackerAppt?.tokenNumber})`}
        size="sm"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={onCloseResendTrackerModal}
              disabled={resendingTracker}
              className="font-semibold min-h-[44px] w-full sm:w-auto justify-center"
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={onResendTrackerSubmit}
              loading={resendingTracker}
              disabled={!resendPhone.trim() || resendingTracker}
              className="font-bold bg-success hover:bg-success text-background min-h-[44px] w-full sm:w-auto justify-center"
            >
              <Send className="w-3.5 h-3.5 mr-1.5" />
              {resendLocked ? "Retry submitted tracker" : "Queue Live Tracker"}
            </Button>
          </>
        }
      >
        <div className="space-y-4 pt-1 font-sans text-xs">
          <div className="p-3.5 rounded-xl bg-success/10 border border-success/25 text-success-text dark:text-success-text flex items-start gap-2.5">
            <Send className="w-5 h-5 text-success-text shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-sm">Live Token Tracking Link</p>
              <p className="mt-0.5 leading-relaxed">
                Queues a link for the current authorized patient recipient after checking consent. Delivery is reported separately.
              </p>
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-text-secondary font-medium">Patient:</span>{" "}
            <strong className="text-text">
              {resendTrackerAppt?.patientId?.userId?.name ||
                (resendTrackerAppt?.patientId && typeof resendTrackerAppt.patientId === "object"
                  ? (resendTrackerAppt.patientId as any).name
                  : "Patient")}
            </strong>
            <span className="text-text-muted mx-2">&bull;</span>
            <span className="text-text-secondary font-medium">Token:</span>{" "}
            <strong className="text-text">#{resendTrackerAppt?.tokenNumber}</strong>
          </div>

          {resendError && (
            <div ref={resendErrorRef} tabIndex={-1}>
              <Alert variant="error">{resendError}</Alert>
            </div>
          )}
          <p>WhatsApp uses the current authorized recipient and purpose-specific consent.</p>

          <div className="space-y-1.5">
            <Input
              label="Recipient Mobile Phone"
              type="tel"
              placeholder="+919876543210"
              value={resendPhone}
              disabled={resendLocked || resendingTracker}
              onChange={(e) => onResendPhoneChange(e.target.value)}
              className="text-xs"
            />
            <p className="text-[11px] text-text-muted">
              Use the current patient recipient. Reception must review contact corrections before sending to a different number.
            </p>
          </div>
        </div>
      </Modal>

      <Modal
        bodyClassName={bodyClassName}
        open={isParkModalOpen}
        onClose={onCloseParkModal}
        title={`Move Token #${parkingAppt?.tokenNumber} to Standby`}
        size="sm"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={onCloseParkModal}
              className="font-semibold min-h-[44px] w-full sm:w-auto justify-center"
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={onParkPatient}
              loading={submittingPark}
              className="font-bold bg-warning hover:bg-warning text-background min-h-[44px] w-full sm:w-auto justify-center"
            >
              Hold in Standby
            </Button>
          </>
        }
      >
        <div className="space-y-4 pt-1 font-sans text-xs">
          <p className="text-text-secondary leading-relaxed">
            Move <strong>{canonicalPatientName(parkingAppt?.patientId)}</strong> to Standby. This will temporarily hold their token without blocking the queue. When they return, you can resume them directly as <strong>Next Up</strong>.
          </p>

          <div className="space-y-1.5">
            <label className="font-semibold text-text">Reason for Standby *</label>
            <Select
              value={parkReason}
              onChange={(e) => onParkReasonChange(e.target.value)}
              options={[
                { value: "Stepped out for lab / diagnostic tests", label: "🧪 Stepped out for lab / diagnostic tests" },
                { value: "Did not respond to summon", label: "📢 Did not respond to summon" },
                { value: "Restroom / Cafeteria", label: "🚶 Stepped out (Restroom / Cafeteria)" },
                { value: "Billing / Pharmacy clearance", label: "💳 At billing or pharmacy" },
                { value: "Other / Personal delay", label: "⏳ Other temporary delay" },
              ]}
            />
          </div>
        </div>
      </Modal>

      <Modal
        bodyClassName={bodyClassName}
        open={isInvestigationModalOpen}
        onClose={onCloseInvestigationModal}
        title={`Send Token #${investigationAppt?.tokenNumber} for Diagnostic Investigation`}
        size="md"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={onCloseInvestigationModal} className="min-h-[44px] w-full sm:w-auto justify-center">
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={onSendToInvestigation}
              loading={isSubmittingInvestigation}
              className="hover:bg-primary font-bold min-h-[44px] w-full sm:w-auto justify-center"
            >
              <span>🔬</span> Send for Tests & Free Room
            </Button>
          </>
        }
      >
        <div className="space-y-4 p-1">
          <p className="text-xs text-text-muted leading-relaxed">
            This patient will be placed on <strong>Standby</strong> while lab tests/investigations are conducted. The consultation room will be freed immediately for the next patient. When they return with reports, click <strong>Resume for Report Review</strong> to call them Next Up without duplicate fees.
          </p>

          <div className="space-y-2">
            <label className="text-xs font-bold text-text">Select Diagnostic Lab Investigations</label>
            <div className="flex flex-wrap gap-1.5">
              {commonLabTests.map((test) => {
                const isSelected = selectedLabTests.includes(test);
                return (
                  <button
                    key={test}
                    type="button"
                    onClick={() => onToggleLabTest(test)}
                    className={cn(
                      "px-2.5 py-1 text-xs rounded-xl font-medium border transition-all cursor-pointer",
                      isSelected
                        ? "bg-primary text-brand-mist border-accent shadow-xs"
                        : "bg-surface-alt hover:bg-surface border-border text-text-secondary"
                    )}
                  >
                    {isSelected ? "✓ " : "+ "}
                    {test}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <Input
              type="text"
              placeholder="e.g. STAT Fasting sample, urgent lipid panel, fever workup"
              value={investigationNotes}
              onChange={(e) => onInvestigationNotesChange(e.target.value)}
              label="Additional Requisition Notes / Clinical Instructions"
              size="sm"
            />
          </div>
        </div>
      </Modal>

      <Modal
        bodyClassName={bodyClassName}
        open={isResendRxModalOpen}
        onClose={onCloseResendRxModal}
        title="Send prescription"
        description={
          resendRxAppt
            ? `Send official electronic prescription with medicines, dosage schedule, and direct printable PDF to ${
                resendRxAppt.patientId?.userId?.name || (resendRxAppt.patientId as any)?.name || "Patient"
              } (Token #${resendRxAppt.tokenNumber}).`
            : "Send official electronic prescription to patient."
        }
        size="md"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={onCloseResendRxModal}
              disabled={resendingRx}
              className="font-semibold cursor-pointer min-h-[44px] w-full sm:w-auto justify-center"
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={onResendRxSubmit}
              disabled={!resendRxReviewed}
              loading={resendingRx}
              className="bg-success hover:bg-success text-background font-bold flex items-center gap-1.5 cursor-pointer min-h-[44px] w-full sm:w-auto justify-center"
            >
              <Send className="w-3.5 h-3.5" />
              {resendRxLocked ? "Retry submitted prescription message" : "Queue reviewed prescription"}
            </Button>
          </>
        }
      >
        <div className="space-y-4 pt-2">
          <div className="p-3 rounded-2xl bg-success/10 border border-success/20 text-xs space-y-1">
            <div className="font-bold text-success-text dark:text-success-text flex items-center gap-1.5">
              <span>📄</span> Official Digital Rx WhatsApp Delivery
            </div>
            <p className="text-success-text/80 dark:text-success-text/80 text-[11px]">
              The existing prescription is queued for the reviewed patient recipient. Provider acceptance, delivery and read states are recorded separately.
            </p>
          </div>

          <div>
            <label className="text-xs font-bold text-text mb-1.5 block">Delivery Channel</label>
            <p className="text-sm">WhatsApp, subject to current recorded consent.</p>
          </div>

          <div>
            <label className="text-xs font-bold text-text mb-1.5 block">
              Recipient Mobile Number ({resendRxChannel.toUpperCase()})
            </label>
            <Input
              disabled={resendRxLocked || resendingRx}
              value={resendRxPhone}
              onChange={(e) => onResendRxPhoneChange(e.target.value)}
              placeholder="e.g. 9876543210 (10 digits)"
              className="font-mono text-sm"
            />
            <p className="text-[10px] text-text-muted mt-1">
              Leave blank to use the current organization contact. Correct changed contacts through the patient record before sending.
            </p>
          </div>

          <Checkbox
            disabled={resendRxLocked || resendingRx}
            checked={resendRxReviewed}
            onChange={(event) => onResendRxReviewedChange(event.target.checked)}
            label="I reviewed the selected patient and current prescription recipient."
          />
        </div>
      </Modal>
    </>
  );
}
