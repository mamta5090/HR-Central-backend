import {
  Router,
} from "express";

import {
 // forgetPassword,
  // register,
  // login,
  getMe,
  getUsers,
  login,
  passwordController,
 // resetPassword,
} from "../controllers/auth.controller.js";

import {
  authenticate,
} from "../middleware/auth.js";

const router = Router();

/*
POST /api/auth/register
*/
// router.post(
//   "/register",
//   register
// );

// /*
// POST /api/auth/login
// */
// router.post(
//   "/login",
//   login
// );

/*
GET /api/auth/me
*/

router.post("/login",login);
router.get(
  "/me",
  authenticate,
  getMe
);

router.get("/users",authenticate,getUsers);
//router.post("/forget-password", forgetPassword);


// router.post(
//   "/reset-password",
//   resetPassword
// );

router.post("/password", passwordController);
//router.post("/reset-password",resetPassword)

export default router;