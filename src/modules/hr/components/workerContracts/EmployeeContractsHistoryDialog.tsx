import { useMemo } from "react";
import { Badge, Button, Modal } from "../../../../shared/ui";
import type { ContractPolicy } from "../../services/contractPolicyStore";
import { LOG_LABEL, contractsOfEmployee, listContracts, logOfEmployee } from "../../services/workerContractsStore";
import { STATUS_LABEL, contractStatus, displayRemainingDays, expiringThresholdDays, toRow } from "../../services/workerContractsView";
import { money, slash } from "../../services/workerContractPrint";
import { tdClass as baseTd, thClass as baseTh } from "../ledgerStyles";

interface Props {
  employeeId: string;
  employeeName: string;
  policy: ContractPolicy;
  today: string;
  onClose: () => void;
  onOpen: (contractId: string) => void;
}

const TONE = { draft: "slate", pending: "sky", terminated: "rose", renewed: "violet", active: "emerald", expiring: "amber", expired: "slate" } as const;

/** سجل عقود الموظف المحدد: الحالية والسابقة والمجددة والمنتهية، مع تواريخ التعديلات والتجديدات. داخل الشاشة نفسها (نافذة) لا شاشة مستقلة. */
export default function EmployeeContractsHistoryDialog({ employeeId, employeeName, policy, today, onClose, onOpen }: Props) {
  const contracts = useMemo(() => contractsOfEmployee(employeeId), [employeeId]);
  const numberOf = useMemo(() => new Map(listContracts().map((c) => [c.id, c.contractNumber])), []);
  const log = useMemo(() => logOfEmployee(employeeId).filter((e) => e.action !== "create" && e.action !== "submit"), [employeeId]);
  const threshold = expiringThresholdDays(policy);
  const th = `${baseTh} text-(length:--ui-font-size-table-header)`;
  const td = `${baseTd} text-center text-(length:--ui-font-size-table-cell)`;

  return (
    <Modal open onClose={onClose} size="full" title="سجل العقود للموظف" subtitle={employeeName} footer={<Button variant="primary" onClick={onClose}>إغلاق</Button>}>
      <div className="flex flex-col gap-(--ui-section-gap)">
        <div className="overflow-auto rounded-(--ui-radius-lg) border border-slate-200 dark:border-slate-800">
          <table className="w-full min-w-[820px] border-collapse">
            <thead>
              <tr>
                {["رقم العقد", "نوع العقد", "البداية", "النهاية", "المتبقي", "الراتب الأساسي", "الحالة", "الارتباط", ""].map((h, i) => <th key={i} scope="col" className={th}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {contracts.length === 0 && <tr><td colSpan={9} className="py-10 text-center text-slate-500">لا توجد عقود لهذا الموظف.</td></tr>}
              {contracts.map((c) => {
                const row = toRow(c);
                const st = contractStatus(row, today, threshold);
                const left = displayRemainingDays(row, today);
                return (
                  <tr key={c.id} className="border-y border-slate-200/80 dark:border-slate-700/70">
                    <td className={`${td} tabular-nums`}><span dir="ltr">{c.contractNumber}</span></td>
                    <td className={td}>{c.typeName}</td>
                    <td className={`${td} tabular-nums`}><span dir="ltr">{slash(c.startDate)}</span></td>
                    <td className={`${td} tabular-nums`}>{c.endDate ? <span dir="ltr">{slash(c.endDate)}</span> : "—"}</td>
                    <td className={`${td} tabular-nums`}>{left !== null ? `${left} يوم` : "—"}</td>
                    <td className={`${td} tabular-nums`}><span dir="ltr">{money(c.baseSalary)}</span></td>
                    <td className={td}><Badge tone={TONE[st]}>{STATUS_LABEL[st]}</Badge></td>
                    <td className={td}>
                      {c.renewedFromId && <div>جُدِّد من <span dir="ltr">{numberOf.get(c.renewedFromId) ?? "—"}</span></div>}
                      {c.renewedToId && <div>جُدِّد إلى <span dir="ltr">{numberOf.get(c.renewedToId) ?? "—"}</span></div>}
                      {!c.renewedFromId && !c.renewedToId && "—"}
                    </td>
                    <td className={td}><Button variant="outline" size="sm" onClick={() => onOpen(c.id)}>عرض</Button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <section aria-label="تواريخ التعديلات والتجديدات">
          <h4 className="mb-(--ui-space-2) text-(length:--ui-font-size-subsection-title) font-(weight:--ui-font-weight-semibold)">التعديلات والتجديدات والإنهاءات</h4>
          {log.length === 0 && <p className="text-(length:--ui-font-size-helper) text-slate-500">لا توجد عمليات مسجلة.</p>}
          <ul className="flex flex-col gap-(--ui-space-1)">
            {[...log].reverse().map((e) => (
              <li key={e.id} className="flex flex-wrap gap-x-(--ui-space-3) text-(length:--ui-font-size-control)">
                <b>{LOG_LABEL[e.action]}</b>
                <span dir="ltr" className="tabular-nums text-slate-500">{e.at.slice(0, 16).replace("T", " ")}</span>
                <span dir="ltr">{e.contractNumber}</span>
                <span className="text-slate-600 dark:text-slate-300">بواسطة {e.by || "—"}</span>
                {e.note && <span className="text-slate-600 dark:text-slate-300">— {e.note}</span>}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Modal>
  );
}
