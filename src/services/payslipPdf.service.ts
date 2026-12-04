import type { PayrollRecord } from "../generated/prisma/client.js";

const pdfText = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/[^\x20-\x7e]/g, "?")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");

const amount = (currency: string, value: unknown) =>
  `${currency} ${Number(value).toFixed(2)}`;

export const generatePayslipPdf = (record: PayrollRecord): Buffer => {
  const company = record.companySnapshot as {
    companyName?: string;
    companyAddress?: string | null;
    taxRegistrationId?: string | null;
    currencyCode?: string;
  };
  const employeeSnapshot =
    typeof record.employeeSnapshot === "object" &&
    record.employeeSnapshot !== null &&
    !Array.isArray(record.employeeSnapshot)
      ? record.employeeSnapshot
      : {};
  const snapshotText = (key: string) => {
    const value = employeeSnapshot[key];
    return typeof value === "string" ? value : "-";
  };
  const currency = company.currencyCode || "INR";
  const monthLabel = new Date(Date.UTC(record.year, record.month - 1, 1))
    .toLocaleString("en", { month: "long", timeZone: "UTC" });
  const lines = [
    company.companyName || "Company",
    company.companyAddress || "",
    company.taxRegistrationId ? `Tax registration: ${company.taxRegistrationId}` : "",
    `Payslip: ${monthLabel} ${record.year}`,
    "",
    `Employee: ${snapshotText("name")}`,
    `Employee ID: ${snapshotText("loginId")}`,
    `Email: ${snapshotText("email")}`,
    `Department: ${snapshotText("department")}`,
    `Designation: ${snapshotText("designation")}`,
    `Salary structure: ${record.salaryStructureName}`,
    "",
    "EARNINGS",
    `Basic salary: ${amount(currency, record.basicSalary)}`,
    `HRA: ${amount(currency, record.hra)}`,
    `Allowances: ${amount(currency, record.allowances)}`,
    `Bonus: ${amount(currency, record.bonus)}`,
    `Gross salary: ${amount(currency, record.grossSalary)}`,
    "",
    "DEDUCTIONS",
    `PF: ${amount(currency, record.pfDeduction)}`,
    `Professional tax: ${amount(currency, record.professionalTax)}`,
    `Other deductions: ${amount(currency, record.otherDeductions)}`,
    `Unpaid leave: ${amount(currency, record.unpaidLeaveDeduction)}`,
    `Attendance: ${amount(currency, record.attendanceDeduction)}`,
    `Total deductions: ${amount(currency, record.totalDeductions)}`,
    "",
    `Net salary: ${amount(currency, record.netSalary)}`,
    `Scheduled work days: ${Number(record.scheduledWorkDays)}`,
    `Attendance: ${Number(record.attendanceDays)}  |  Paid leave: ${Number(record.paidLeaveDays)}`,
    `Unpaid leave: ${Number(record.unpaidLeaveDays)}  |  Absence: ${Number(record.absentDays)}`,
    `Status: ${record.status}`,
  ].filter((line) => line.length > 0);

  const content = [
    "BT",
    "/F1 16 Tf",
    "50 790 Td",
    `(${pdfText(lines[0] || "Payslip")}) Tj`,
    "/F1 10 Tf",
    ...lines.slice(1).map((line) => `0 -22 Td (${pdfText(line)}) Tj`),
    "ET",
  ].join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(content, "ascii")} >>\nstream\n${content}\nendstream`,
  ];
  let document = "%PDF-1.4\n";
  const offsets = [0];
  for (let index = 0; index < objects.length; index++) {
    offsets.push(Buffer.byteLength(document, "ascii"));
    document += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(document, "ascii");
  document += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    document += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  document += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(document, "ascii");
};
