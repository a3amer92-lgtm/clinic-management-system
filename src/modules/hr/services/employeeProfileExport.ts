/** تجهيز كارت/تقرير الموظف للطباعة وللتصدير (Excel/CSV) من أقسام جاهزة. */

export interface ReportSection {
  title: string;
  rows?: [string, string][];
  table?: { head: string[]; body: string[][] };
}

export interface ReportDoc {
  title: string;
  subtitle: string;
  sections: ReportSection[];
}

const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function reportToHtml(doc: ReportDoc, photo?: string): string {
  const sections = doc.sections.map((s) => `
    <section>
      <h2>${esc(s.title)}</h2>
      ${s.rows ? `<table class="kv">${s.rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v || "—")}</td></tr>`).join("")}</table>` : ""}
      ${s.table ? `<table class="grid"><thead><tr>${s.table.head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
        <tbody>${s.table.body.length ? s.table.body.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")
          : `<tr><td colspan="${s.table.head.length}">لا توجد سجلات</td></tr>`}</tbody></table>` : ""}
    </section>`).join("");
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(doc.title)}</title>
<style>
  @page { size: A4; margin: 12mm; }
  body { font-family: "IBM Plex Sans", "IBM Plex Sans Arabic", Tahoma, "Segoe UI", Arial, sans-serif; color: #1e293b; font-size: 12px; }
  header { display: flex; align-items: center; gap: 14px; border-bottom: 2px solid #2554C7; padding-bottom: 8px; margin-bottom: 10px; }
  header img { width: 70px; height: 70px; border-radius: 50%; object-fit: cover; border: 1px solid #cbd5e1; }
  h1 { font-size: 18px; margin: 0; } .sub { color: #64748b; margin-top: 3px; }
  section { break-inside: avoid; margin-bottom: 10px; }
  h2 { font-size: 13px; margin: 0 0 4px; color: #2554C7; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #cbd5e1; padding: 4px 8px; text-align: right; }
  .kv th { width: 28%; background: #f1f5f9; font-weight: 600; }
  .grid th { background: #ecfeff; text-align: center; } .grid td { text-align: center; }
</style></head><body>
<header>${photo ? `<img src="${photo}" alt="">` : ""}<div><h1>${esc(doc.title)}</h1><div class="sub">${esc(doc.subtitle)}</div></div></header>
${sections}</body></html>`;
}

/** طباعة عبر iframe مخفي (لا تتأثر بحاجب النوافذ المنبثقة ولا تغيّر الصفحة الحالية). */
export function printHtml(html: string): void {
  const iframe = document.createElement("iframe");
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  document.body.appendChild(iframe);
  const w = iframe.contentWindow;
  if (!w) { iframe.remove(); return; }
  w.document.open();
  w.document.write(html);
  w.document.close();
  const run = () => {
    w.focus();
    w.print();
    setTimeout(() => iframe.remove(), 1000);
  };
  if (w.document.readyState === "complete") setTimeout(run, 150);
  else iframe.onload = () => setTimeout(run, 150);
}

const csvCell = (v: string): string => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** CSV بترميز UTF-8 مع BOM ليفتحه Excel بالعربية صحيحاً. */
export function reportToCsv(doc: ReportDoc): string {
  const lines: string[] = [csvCell(doc.title), csvCell(doc.subtitle), ""];
  for (const s of doc.sections) {
    lines.push(csvCell(s.title));
    if (s.rows) for (const [k, v] of s.rows) lines.push([k, v].map(csvCell).join(","));
    if (s.table) {
      lines.push(s.table.head.map(csvCell).join(","));
      for (const r of s.table.body) lines.push(r.map(csvCell).join(","));
    }
    lines.push("");
  }
  return `\uFEFF${lines.join("\r\n")}`;
}

export function downloadText(content: string, filename: string, mime = "text/csv;charset=utf-8"): void {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** تصغير صورة الموظف لتبقى خفيفة في التخزين المحلي (≤ 256px). */
export function resizeImage(file: File, max = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("تعذّر قراءة الصورة.")); };
    img.src = url;
  });
}
