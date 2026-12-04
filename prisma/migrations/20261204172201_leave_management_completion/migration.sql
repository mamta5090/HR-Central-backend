CREATE TYPE "LeaveApprovalAction" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED', 'CANCELLED');

ALTER TABLE "LeaveRequest"
ADD COLUMN "approvalRemarks" TEXT;

CREATE TABLE "LeaveApprovalHistory" (
    "id" TEXT NOT NULL,
    "leaveRequestId" TEXT NOT NULL,
    "actorId" TEXT,
    "action" "LeaveApprovalAction" NOT NULL,
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LeaveApprovalHistory_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "LeaveApprovalHistory_leaveRequestId_createdAt_idx"
ON "LeaveApprovalHistory"("leaveRequestId", "createdAt");
CREATE INDEX "LeaveApprovalHistory_actorId_idx"
ON "LeaveApprovalHistory"("actorId");

ALTER TABLE "LeaveApprovalHistory"
ADD CONSTRAINT "LeaveApprovalHistory_leaveRequestId_fkey"
FOREIGN KEY ("leaveRequestId") REFERENCES "LeaveRequest"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "LeaveApprovalHistory"
ADD CONSTRAINT "LeaveApprovalHistory_actorId_fkey"
FOREIGN KEY ("actorId") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "LeaveType"
    ("id", "name", "code", "category", "isPaid", "allowHalfDay",
     "requiresApproval", "requiresDocument", "canEmployeeApply", "isActive", "updatedAt")
VALUES
    ('leave-type-casual-v1', 'Casual Leave', 'CL', 'PERSONAL', TRUE, TRUE, TRUE, FALSE, TRUE, TRUE, CURRENT_TIMESTAMP),
    ('leave-type-sick-v1', 'Sick Leave', 'SL', 'SICK', TRUE, TRUE, TRUE, FALSE, TRUE, TRUE, CURRENT_TIMESTAMP),
    ('leave-type-earned-v1', 'Earned Leave', 'EL', 'EARNED', TRUE, TRUE, TRUE, FALSE, TRUE, TRUE, CURRENT_TIMESTAMP),
    ('leave-type-unpaid-v1', 'Unpaid Leave', 'LWP', 'LOSS_OF_PAY', FALSE, TRUE, TRUE, FALSE, TRUE, TRUE, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;
