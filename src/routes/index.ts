import { Router } from "express";
import authRoute from "./auth.routes.js";
import usersRoute from "./users.routes.js";
import departmentRoute from "./department.js";
import employeeRoutes from './employee.route.js'
import designationsRoute from './designations.js'

const route = Router();

route.use("/auth", authRoute);
route.use("/users", usersRoute);
route.use("/departments", departmentRoute);
route.use("/employees",employeeRoutes);
route.use("/designations",designationsRoute)

export default route;
