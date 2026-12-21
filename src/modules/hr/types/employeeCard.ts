/** صف في جدول الخصومات والاستحقاقات (الجانب الأيسر السفلي من كارت الموظف). */
export interface EmployeeCardLine {
  /** مفتاح ثابت للسطر. */
  id: string;
  /** السبب كما هو مكتوب في التصميم المعتمد. */
  reason: string;
  amount: string;
  checked: boolean;
}

/**
 * البيانات الإضافية لكارت الموظف — تُحفظ مع كل موظف (بمعرّفه) بجانب بيانات HrEmployee.
 * كل القيم نصية كما تُكتب في الحقول (التحويل الرقمي يتم عند الحساب فقط).
 * الاسم وكود ZK وصفة «طبيب» تُحفظ في HrEmployee نفسه (مصدر واحد للحقيقة).
 */
export interface EmployeeCardData {
  /** الكود. */
  code: string;
  active: boolean;
  /** الاسم شهري. */
  monthlyName: string;
  /** المجموعة الأولى من أزرار الاختيار: موقّنة | طبيب | متدرب | تقرير. */
  kind: "regular" | "doctor" | "trainee" | "report";
  /** زر الاختيار المنفرد «تقرير» في السطر الثاني. */
  reportOnly: boolean;
  attendanceCard: string;
  fingerCode: string;
  attendAndLeave: boolean;

  address: string;
  mobile: string;
  birthDate: string;
  age: string;
  nationalId: string;
  nationalIdDate: string;
  qualification: string;
  qualificationDate: string;
  /** «مسية» و«خرية» (العمود الأوسط). */
  misya: string;
  khariya: string;
  /** العمود الأيسر بترتيب التصميم: ديانل نبباري / ديانة جنسية / مصرية بسكام. */
  field1: string;
  field2: string;
  field3: string;
  insuranceNumber: string;
  judicialOrder: string;

  // البيانات الوظيفية
  workStart: string;
  workEnd: string;
  insuranceStart: string;
  unit: string;
  /** معرّف الوحدة من شاشة الوحدات؛ unit يحتفظ باسمها (تقرأه شاشات أخرى). */
  unitId: string;
  section: string;
  /** معرّف القسم من شاشة الأقسام؛ section يحتفظ باسمه (تقرأه شاشات أخرى). */
  sectionId: string;
  jobTitle: string;
  /** معرّف المسمى من شاشة المسميات الوظيفية. */
  jobTitleId: string;
  parentDept: string;
  directManager: string;
  otherWorkplace: string;
  salaryDue: string;
  email: string;
  sectionSystem: string;
  attendanceSystem: string;
  leaveSystem: string;
  /** معرّف نظام الإجازات المربوط؛ leaveSystem يحتفظ باسمه. */
  leaveSystemId: string;
  /** نظام الاستئذان (اسمه)، ومعرّفه في permissionSystemId. */
  permissionSystem: string;
  permissionSystemId: string;
  lateSystem: string;
  /** معرّف نظام التأخير المربوط؛ lateSystem يحتفظ باسمه. */
  lateSystemId: string;
  dueSystem: string;

  // تفاصيل الحساب والمرتبات
  /** معرّف نظام المرتب المرتبط بالموظف. */
  salarySystemId: string;
  /** مشتقة من نظام المرتب (basisFromName) وتُزامَن عند الحفظ؛ لا حقل لاختيارها في الكارت. "" = بلا نظام. */
  salaryBasis: "" | "basic" | "hours";
  salaryAmount: string;
  /** قيمة الساعة الخاصة بالموظف. */
  hourlyRate: string;
  /** قيمة كل شيفت. */
  shiftValueA: string;
  shiftValueB: string;
  shiftValueC: string;
  /** سعر ساعة خاص بالشيفت؛ الفارغ يتبع hourlyRate. */
  shiftRateA: string;
  shiftRateB: string;
  shiftRateC: string;
  /** معرّفات الشيفتات المسجلة (ليتبع الاسم أي تعديل عليه). */
  shiftIds?: string[];
  /** قيم الكارت قبل نقل قيم نظام المرتب إليه (للحفظ فقط). */
  salaryBeforeMigration?: Record<string, string>;
  /** أسماء الشيفتات. */
  shiftA: string;
  shiftB: string;
  shiftC: string;
  monthlyWorkDays: string;
  dailyWorkHours: string;
  factorOfficialLeave: string;
  factorHoliday: string;
  maariya: string;
  deductFromSalary: boolean;
  insuranceLabelField: string;
  deductInsurance: boolean;
  fixedTimeFactor: string;
  normalLeaveBalance: string;
  forcedLeaveBalance: string;
  sickDays: string;

  // الجانب الأيسر
  privateSystemCode: boolean;
  group: string;
  groupAmount: string;
  receptionRole: string;
  leaveDays: string;
  autoLoginMin: string;
  loginUser: string;
  loginPassword: string;
  dateFrom: string;
  dateTo: string;
  spcc: string;
  topMngm: boolean;
  siteKeyPerson: boolean;
  /** السماح لصاحب الحساب بالدخول للنظام (شاشة قائمة المستخدمين). غير موجود = مسموح، فلا يتأثر أي كارت قديم. */
  loginAllowed?: boolean;
  /** (قديم، لم يعد يمنح صلاحيات) نسخة شاشات ثابتة من إصدار سابق؛ وجودها فقط يعني أن الحساب مُعدّ للدخول. */
  userScreens?: string[];
  /** مجموعات الصلاحيات المرتبط بها المستخدم (علاقة UserPermissionGroups). الصلاحيات تُحسب منها ديناميكيًا. وجودها = حساب مُعدّ للدخول. */
  userGroupIds?: string[];
  /** تجزئة كلمة السر (PBKDF2-SHA256 + salt). عند وجودها يُترك loginPassword فارغًا. */
  userPasswordHash?: string;
  /** أكبر نسبة خصم مسموحة للمستخدم (نص رقمي 0–100). */
  userMaxDiscount?: string;
  /** الفروع المسموح للمستخدم بالعمل عليها + فرعه الرئيسي (معرّفات من الهيكل التنظيمي). */
  userBranchIds?: string[];
  userMainBranchId?: string;
  /** آخر تسجيل دخول فعلي (ISO). */
  lastLoginAt?: string;
  /** الكارت أُنشئ من شاشة المستخدمين ببيانات مختصرة وينقصه إكمال الحقول الإلزامية من شاشة الكارت. */
  cardIncomplete?: boolean;

  lines: EmployeeCardLine[];
  /** بنود محفوظة سابقاً لم تعد ضمن قائمة البنود الحالية: لا تُعرض، وتُحفظ فقط حتى لا تضيع مبالغها. */
  archivedLines?: EmployeeCardLine[];
  /**
   * قيم البنود المعرَّفة في شاشة «بنود المرتبات» (غير الأساسية) لهذا الموظف، مفتاحها معرّف التعريف (pi_*).
   * تبقى محفوظة حتى لو عُطّل البند أو خرج الموظف من نطاقه (قيم تاريخية لا تُحذف).
   * البنود الأساسية الـ 11 تبقى في lines كما هي.
   */
  itemValues?: Record<string, { amount: string; checked: boolean }>;
  notes: string;
}
