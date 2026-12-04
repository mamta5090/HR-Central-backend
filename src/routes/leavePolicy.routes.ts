import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  createLeavePolicyController,
  getLeavePoliciesController,
  getLeavePolicyController,
  updateLeavePolicyController,
  addPolicyRuleController,
  removePolicyRuleController,
  activatePolicyController,
  deactivatePolicyController,
} from "../controllers/leavePolicy.controller.js";

const router = Router();

router.use(authenticate);
router.use(authorize("ADMIN", "HR"));

router.post("/policies", createLeavePolicyController);
router.get("/policies", getLeavePoliciesController);
router.get("/policies/:id", getLeavePolicyController);
router.put("/policies/:id", updateLeavePolicyController);
router.post("/policies/:policyId/rules", addPolicyRuleController);
router.delete("/policies/:policyId/rules/:ruleId", removePolicyRuleController);
router.patch("/policies/:id/activate", activatePolicyController);
router.patch("/policies/:id/deactivate", deactivatePolicyController);

export default router;
