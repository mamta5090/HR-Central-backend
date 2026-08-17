import { Router } from "express";
import authRoute from "./auth.routes.js";
import usersRoute from "./users.routes.js";
import departmentRoute from "./department.js";

const route = Router();

route.use("/auth", authRoute);
route.use("/users", usersRoute);
route.use("/departments", departmentRoute);

export default route;
