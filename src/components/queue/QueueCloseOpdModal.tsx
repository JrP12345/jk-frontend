"use client";

import { Button, LogoLoader, Select } from "@/components/ui";
import Modal from "@/components/queue/QueueDialog";

interface QueueCloseOpdModalProps {
  open: boolean;
  onClose: () => void;
  bodyClassName?: string;
  loadingSummary: boolean;
  submitting: boolean;
  summary: any | null;
  standbyAction: "keep_unresolved" | "cancel";
  onStandbyActionChange: (value: "keep_unresolved" | "cancel") => void;
  waitingAction: "cancel" | "keep_unresolved";
  onWaitingActionChange: (value: "cancel" | "keep_unresolved") => void;
  onConfirmClose: () => void;
}

/** End-of-shift OPD reconciliation modal summarizing completed, standby, and waiting patients. */
export function QueueCloseOpdModal({
  open,
  onClose,
  bodyClassName,
  loadingSummary,
  submitting,
  summary,
  standbyAction,
  onStandbyActionChange,
  waitingAction,
  onWaitingActionChange,
  onConfirmClose,
}: QueueCloseOpdModalProps) {
  return (
    <Modal
      bodyClassName={bodyClassName}
      open={open}
      onClose={onClose}
      title="Close OPD session"
      size="lg"
      footer={
        !loadingSummary && (
          <>
            <Button variant="ghost" size="sm" onClick={onClose} className="min-h-[44px] w-full sm:w-auto justify-center">
              Keep OPD Open
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={onConfirmClose}
              loading={submitting}
              className="bg-danger hover:bg-danger text-background font-bold min-h-[44px] w-full sm:w-auto justify-center"
            >
              <span>🛑</span> Confirm & Close OPD Shift
            </Button>
          </>
        )
      }
    >
      <div className="space-y-5 p-1">
        {loadingSummary ? (
          <div className="py-12 text-center space-y-2">
            <LogoLoader size="sm" label="Loading queue reconciliation summary..." />
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-surface-alt border border-border text-center">
                <p className="text-[10px] uppercase font-bold text-text-muted">Completed</p>
                <p className="text-xl font-black text-success-text">{summary?.counts?.completed ?? 0}</p>
              </div>
              <div className="p-3 rounded-xl bg-surface-alt border border-border text-center">
                <p className="text-[10px] uppercase font-bold text-text-muted">In Consultation</p>
                <p className="text-xl font-black text-accent">{summary?.counts?.inConsultation ?? 0}</p>
              </div>
              <div className="p-3 rounded-xl bg-warning/10 border border-warning/30 text-center">
                <p className="text-[10px] uppercase font-bold text-warning-text dark:text-warning-text">Unresumed Standby</p>
                <p className="text-xl font-black text-warning-text">{summary?.counts?.standby ?? 0}</p>
              </div>
              <div className="p-3 rounded-xl bg-surface-alt border border-border text-center">
                <p className="text-[10px] uppercase font-bold text-text-muted">Unserved Waiting</p>
                <p className="text-xl font-black text-danger-text">{summary?.counts?.waiting ?? 0}</p>
              </div>
            </div>

            {(summary?.counts?.inConsultation ?? 0) > 0 && (
              <p role="status" className="text-xs text-warning-text">
                Consultations still in progress will remain open for clinician review after closing this shift.
              </p>
            )}

            <div className="p-4 rounded-2xl border border-border bg-surface-alt space-y-2.5">
              <h4 className="text-xs font-bold text-text">
                1. Standby Patients ({summary?.counts?.standby ?? 0} stranded)
              </h4>
              <p className="text-[11px] text-text-muted">
                Patients who stepped out need individual follow-up before their outcome is recorded.
              </p>
              <Select
                label="Standby outcome"
                value={standbyAction}
                onChange={(event) => onStandbyActionChange(event.target.value as "keep_unresolved" | "cancel")}
                options={[
                  { value: "keep_unresolved", label: "Keep unresolved for individual review" },
                  { value: "cancel", label: "Cancel appointments; review invoices separately" },
                ]}
              />
            </div>

            <div className="p-4 rounded-2xl border border-border bg-surface-alt space-y-2.5">
              <h4 className="text-xs font-bold text-text">
                2. Unserved Waiting Patients ({summary?.counts?.waiting ?? 0} remaining)
              </h4>
              <p className="text-[11px] text-text-muted">
                Registered patients who were not called before concluding consultations for today.
              </p>
              <Select
                label="Waiting outcome"
                value={waitingAction}
                onChange={(event) => onWaitingActionChange(event.target.value as "keep_unresolved" | "cancel")}
                options={[
                  { value: "keep_unresolved", label: "Keep unresolved for individual review" },
                  { value: "cancel", label: "Cancel appointments; review invoices separately" },
                ]}
              />
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
