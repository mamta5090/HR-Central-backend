import prisma from "../config/prisma.js";

async function main() {
  const currentYear = new Date().getFullYear();

  // Check active policies
  const policies = await prisma.leavePolicy.findMany({
    where: { isActive: true, year: currentYear },
    include: { rules: true, assignments: true },
  });
  console.log("Active policies:", policies.length);
  for (const p of policies) {
    console.log(`  Policy: ${p.name} | Rules: ${p.rules.length} | Assignments: ${p.assignments.length}`);
    for (const a of p.assignments) {
      console.log(`    Assignment: ${a.type} → ${a.employeeId || a.departmentId || a.designationId || "ALL"}`);
    }
  }

  // Check employees
  const employees = await prisma.user.findMany({
    where: { role: "EMPLOYEE", status: true },
    select: { id: true, name: true, departmentId: true, designationId: true },
  });
  console.log("\nEmployees:", employees.length);

  // Initialize balances for all employees
  let totalCreated = 0;
  for (const emp of employees) {
    const balances = await prisma.employeeLeaveBalance.findMany({
      where: { employeeId: emp.id, year: currentYear },
    });
    console.log(`  ${emp.name}: ${balances.length} balances`);

    if (balances.length === 0) {
      // Find policies that apply
      for (const policy of policies) {
        let applies = false;
        for (const assignment of policy.assignments) {
          if (assignment.type === "ALL_EMPLOYEES") { applies = true; break; }
          if (assignment.type === "EMPLOYEE" && assignment.employeeId === emp.id) { applies = true; break; }
          if (assignment.type === "DEPARTMENT" && assignment.departmentId === emp.departmentId) { applies = true; break; }
          if (assignment.type === "DESIGNATION" && assignment.designationId === emp.designationId) { applies = true; break; }
        }
        if (applies) {
          for (const rule of policy.rules) {
            const allocation = Number(rule.allocation);
            const existing = await prisma.employeeLeaveBalance.findUnique({
              where: {
                employeeId_leaveTypeId_year: {
                  employeeId: emp.id,
                  leaveTypeId: rule.leaveTypeId,
                  year: currentYear,
                },
              },
            });
            if (!existing) {
              await prisma.employeeLeaveBalance.create({
                data: {
                  employeeId: emp.id,
                  leaveTypeId: rule.leaveTypeId,
                  year: currentYear,
                  allocated: allocation,
                  remaining: allocation,
                },
              });
              totalCreated++;
              console.log(`    ✅ Created balance: ${rule.leaveTypeId} = ${allocation} days`);
            }
          }
        }
      }
    }
  }

  console.log(`\nDone! Created ${totalCreated} balance records.`);
  await prisma.$disconnect();
}

main().catch(console.error);
