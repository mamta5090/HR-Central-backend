import { Router } from "express";
import authRoute from "./auth.routes.js";
import usersRoute from "./users.routes.js";
import departmentRoute from "./department.js";
import employeeRoutes from "./employee.route.js";
import designationsRoute from "./designations.js";
import leaveTypeRoutes from "./leave.routes.js";
import leavePolicyRoutes from "./leavePolicy.routes.js";
import policyAssignmentRoutes from "./policyAssignment.routes.js";
import leaveBalanceRoutes from "./leaveBalance.routes.js";
import leaveRequestRoutes from "./leaveRequest.routes.js";
import holidayRoutes from "./holiday.routes.js";
import uploadRoutes from "./upload.routes.js";
import leaveCalendarPdfRoutes from "./leaveCalendarPdf.routes.js";
import attendanceRoutes from "./attendance.routes.js";
import payrollRoutes from "./payroll.routes.js";

const route = Router();

route.use("/auth", authRoute);
route.use("/users", usersRoute);
route.use("/departments", departmentRoute);
route.use("/employees", employeeRoutes);
route.use("/designations", designationsRoute);
route.use("/leave", leaveTypeRoutes);
route.use("/leave", leaveRequestRoutes);
route.use("/leave", leaveBalanceRoutes);
route.use("/leave", leavePolicyRoutes);
route.use("/leave", policyAssignmentRoutes);
route.use("/holidays", holidayRoutes);
route.use("/upload", uploadRoutes);
route.use("/leave-calendar-pdf", leaveCalendarPdfRoutes);
route.use("/attendance", attendanceRoutes);
route.use("/payroll", payrollRoutes);

export default route;
