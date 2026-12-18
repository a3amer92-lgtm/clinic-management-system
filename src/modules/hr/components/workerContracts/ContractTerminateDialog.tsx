import { useMemo, useState } from "react";
import { Button, Modal, Textarea } from "../../../../shared/ui";
import { useAuth } from "../../../../auth/AuthContext";
import { terminateContract, type WorkerContract } from "../../services/workerContractsStore";
import { slash } from "../../services/workerContractPrint";
import { DateField, Grid, ReadonlyField, Section } from "./contractUi";

interface Props {
  contract: WorkerContract;
  today: string;
  onClose: () => void;
  onTerminated: (c: WorkerContract, message: string) => void;
}

/** إنهاء عقد: بيانات العقد، تاريخ وسبب الإنهاء، وتأكيد صريح. السجل التاريخي يبقى محفوظاً. */
export default function ContractTerminateDialog({ contract, today, onClose, onTerminated }: Props) {
  const { user } = useAuth();
  const actor = useMemo(() => ({ username: user?.username ?? "", name: user?.name ?? "", role: user?.role ?? "" }), [user]);
  const clamp = (d: string) => (d < contract.startDate ? contract.startDate : contract.endDate && d > contract.endDate ? contract.endDate : d);
  const [date, setDate] = useState(clamp(today));
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState("");

  function confirm() {
    const res = terminateContract(contract.id, { date, reason }, actor, today);
    if (!res.ok) { setFields(res.fields ?? {}); setError(res.error); return; }
    onTerminated(res.value, `تم إنهاء العقد ${contract.contractNumber} بتاريخ ${slash(date)}.`);
  }

  return (
    <Modal open onClose={onClose} size="xl" closeOnBackdrop={false} title={`إنهاء العقد ${contract.contractNumber}`} subtitle={contract.employeeName}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>إلغاء</Button>
          <Button variant="danger" onClick={confirm} disabled={!confirmed}>إنهاء العقد</Button>
        </>
      }>
      <div className="flex flex-col gap-(--ui-section-gap)">
        {error && <p role="alert" className="rounded-(--ui-radius-md) border border-rose-200 bg-rose-50 px-(--ui-space-3) py-(--ui-space-2) text-(length:--ui-font-size-helper) text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">{error}</p>}
        <Section title="بيانات العقد">
          <Grid>
            <ReadonlyField label="نوع العقد" value={contract.typeName} />
            <ReadonlyField label="تاريخ البداية" value={slash(contract.startDate)} />
            <ReadonlyField label="تاريخ النهاية" value={contract.endDate ? slash(contract.endDate) : "غير محدد المدة"} />
            <ReadonlyField label="المسمى الوظيفي" value={contract.jobTitle} />
          </Grid>
        </Section>
        <Section title="بيانات الإنهاء">
          <div className="max-w-xs">
            <DateField label="تاريخ الإنهاء" required value={date} min={contract.startDate} max={contract.endDate ?? undefined} error={fields.date} onChange={setDate} />
          </div>
          <Textarea label="سبب الإنهاء" required value={reason} rows={3} error={fields.reason} onChange={(e) => setReason(e.target.value)} />
        </Section>
        <label className="flex items-center gap-(--ui-space-2) text-(length:--ui-font-size-control)">
          <input type="checkbox" className="h-4 w-4 accent-primary-700" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          أؤكد إنهاء هذا العقد، ويبقى سجله محفوظاً
        </label>
      </div>
    </Modal>
  );
}
