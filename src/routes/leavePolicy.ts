import express from 'express'
import { activatePolicyController, addPolicyRuleController, createLeavePolicyController, deactivatePolicyController, getLeavePoliciesController, getLeavePolicyController } from '../controllers/leavePolicy.controller.js';

const router=express.Router()
router.post(
  "/policies",
  createLeavePolicyController
);

router.get(
  "/policies",
  getLeavePoliciesController
);

router.get(
  "/policies/:id",
  getLeavePolicyController
);

router.post(
  "/policies/:policyId/rules",
  addPolicyRuleController
);

router.patch(
  "/policies/:id/activate",
  activatePolicyController
);

router.patch(
  "/policies/:id/deactivate",
  deactivatePolicyController
);