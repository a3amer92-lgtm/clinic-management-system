/** حالة الاتصال بجهاز البصمة. */
export type ZkConnectionStatus = "idle" | "connecting" | "connected" | "disconnected";

/** إعدادات الاتصال الفعلي بالجهاز (يدخلها المستخدم). */
export interface ZkConnectionParams {
  ip: string;
  port: number;
}

/** نتيجة اختبار الاتصال. */
export interface ZkTestResult {
  ok: boolean;
  message: string;
  deviceName?: string;
  serialNumber?: string;
}

/** سجل خام كما يعيده الجسر (zk-bridge) من الجهاز — بدون أي تخمين. */
export interface ZkRawRecord {
  /** كود المستخدم المسجل على الجهاز. */
  zkCode: string;
  /** وقت الحركة كما هو مسجل في الجهاز (ISO محلي بدون منطقة زمنية). */
  recordTime: string;
  /** معرّف السجل من الجهاز إن توفر. */
  deviceRecordId?: string;
  /** نوع الحركة كما يوفره الجهاز (قد يكون غير متاح). */
  punchType?: string;
}

export interface ZkPullResult {
  records: ZkRawRecord[];
  deviceName?: string;
  serialNumber?: string;
}

export type PunchKind = "in" | "out" | "unknown";

/** سجل بصمة معروض في الجدول. */
export interface AttendanceRecord {
  /** مفتاح منع التكرار. */
  key: string;
  zkCode: string;
  recordTime: string;
  /** وقت قراءة السجل من الجهاز (وقت السحب). */
  readAt: string;
  punch: PunchKind;
  /** القيمة الفعلية القادمة من الجهاز إن لم تكن حضور/انصراف. */
  punchRaw?: string;
  deviceLabel: string;
  employeeId: string | null;
  employeeName: string | null;
  note: string;
  /** سجل تجريبي — لا يُرحَّل أبداً. */
  isDemo: boolean;
}

export interface MergeSummary {
  added: number;
  duplicates: number;
}

/** موظف في نظام الموارد البشرية مرتبط بكود ZK. */
export interface HrEmployee {
  id: string;
  name: string;
  /** الكود الذي يظهر به الموظف في جهاز البصمة. */
  zkCode: string;
  /** الشيفتات المسندة للموظف مع أيام عمل كل شيفت (يحل محل shiftId). */
  shiftAssignments?: HrShiftAssignment[];
  /** @deprecated حقل قديم (شيفت واحد) — يُرحَّل تلقائياً إلى shiftAssignments ولا يُكتب بعد الآن. */
  shiftId?: string;
  /** حقول قديمة (قبل أنظمة الحضور) — تُحفظ كما هي ولا تُعرض. */
  shiftStart?: string;
  shiftEnd?: string;
  /** تصنيف الموظف (مثل: موظف اتصالات) — يُستخدم في التقارير. */
  classification?: string;
  /** طبيب: تُضمَّن/تُستثنى حركاته في التقارير حسب خيار «حركات الأطباء». */
  isDoctor?: boolean;
  createdAt: string;
}

/** يوم عمل داخل نظام حضور. */
export interface HrShiftDay {
  /** 0=السبت … 6=الجمعة */
  day: number;
  /** اسم الوردية (مثل: الصباحية). */
  shiftName: string;
  checkIn: string;
  checkOut: string;
  /** مشتق تلقائياً: الانصراف < الحضور ← اليوم التالي (انظر services/shiftTime.ts). لا يُختار يدوياً. */
  checkOutNextDay: boolean;
  autoOvertime: boolean;
  overtimeFactor: number;
}

/** نظام حضور (مجموعة أيام عمل بمواعيدها). */
export interface HrShiftSystem {
  id: string;
  name: string;
  /** معتمد: لا يظهر عند إسناد الموظفين إلا الأنظمة المعتمدة. */
  approved: boolean;
  /** ضبط أوتو لاتجاه الحركة (إعداد محفوظ). */
  autoDirection: boolean;
  /** لون التمييز (مفتاح من SHIFT_COLOR_KEYS) يُمنح تلقائياً؛ اختياري لتوافق البيانات القديمة. */
  color?: string;
  days: HrShiftDay[];
}

/** إسناد نظام حضور (شيفت) لموظف بأيام عمل محددة من أيام النظام. */
export interface HrShiftAssignment {
  shiftId: string;
  /** 0=السبت … 6=الجمعة — أيام عمل الموظف على هذا الشيفت (جزء من أيام النظام). */
  days: number[];
}

/** يوم شيفت مُسند فعلياً لموظف (بعد دمج الإسناد مع جدول النظام). */
export interface ScheduledDay extends HrShiftDay {
  systemId: string;
  systemName: string;
}
