import sgMail from "@sendgrid/mail";

const configureSendGrid = (): void => {
  const apiKey = process.env.SENDGRID_API_KEY;

  if (!apiKey) {
    throw new Error("SENDGRID_API_KEY is not configured");
  }

  sgMail.setApiKey(apiKey);
};

/* =========================================================
   SEND PASSWORD RESET LINK
========================================================= */

export const sendPasswordResetEmail = async ({
  name,
  email,
  resetUrl,
}: {
  name: string;
  email: string;
  resetUrl: string;
}): Promise<void> => {
  const fromEmail =
    process.env.SENDGRID_FROM_EMAIL;

  if (!fromEmail) {
    throw new Error(
      "SENDGRID_FROM_EMAIL is not configured"
    );
  }

  configureSendGrid();

  const fromName =
    process.env.SENDGRID_FROM_NAME ||
    "HRM System";

  await sgMail.send({
    to: email,

    from: {
      email: fromEmail,
      name: fromName,
    },

    subject:
      "Password Reset - HRM",

    text: `
Hello ${name},

We have received your request to reset your password.

Click the link below to set a new password:

${resetUrl}

This link will expire in 24 hours.

Regards,
HRM Team
`,

    html: `
      <!DOCTYPE html>

      <html>
      <body
        style="
          margin:0;
          padding:40px 20px;
          background:#eef3f7;
          font-family:Arial,Helvetica,sans-serif;
        "
      >

        <table
          width="100%"
          cellpadding="0"
          cellspacing="0"
        >
          <tr>
            <td align="center">

              <table
                width="600"
                cellpadding="0"
                cellspacing="0"
                style="
                  max-width:600px;
                  background:#ffffff;
                  border-radius:18px;
                  overflow:hidden;
                "
              >

                <!-- HEADER -->

                <tr>
                  <td
                    style="
                      background:#0BA5F5;
                      padding:35px 30px;
                      text-align:center;
                    "
                  >
                    <h1
                      style="
                        margin:0;
                        color:#ffffff;
                        font-size:28px;
                        font-weight:600;
                      "
                    >
                      Password Reset
                    </h1>
                  </td>
                </tr>

                <!-- CONTENT -->

                <tr>
                  <td
                    style="
                      padding:40px;
                      color:#374151;
                    "
                  >

                    <h3
                      style="
                        margin-top:0;
                        color:#1f2937;
                      "
                    >
                      Dear ${name},
                    </h3>

                    <p
                      style="
                        font-size:14px;
                        line-height:1.7;
                      "
                    >
                      We have received your request to reset
                      your password.
                    </p>

                    <p
                      style="
                        font-size:14px;
                        line-height:1.7;
                      "
                    >
                      Click the button below to set a new
                      password.
                    </p>

                    <div
                      style="
                        text-align:center;
                        margin:30px 0;
                      "
                    >

                      <a
                        href="${resetUrl}"
                        style="
                          display:inline-block;
                          background:#0BA5F5;
                          color:#ffffff;
                          text-decoration:none;
                          padding:14px 28px;
                          border-radius:7px;
                          font-size:14px;
                          font-weight:600;
                        "
                      >
                        Reset your password →
                      </a>

                    </div>

                    <p
                      style="
                        font-size:13px;
                        line-height:1.6;
                        color:#6b7280;
                      "
                    >
                      Or copy and paste the following link
                      into your browser:
                    </p>

                    <p
                      style="
                        font-size:12px;
                        line-height:1.6;
                        word-break:break-all;
                      "
                    >
                      <a
                        href="${resetUrl}"
                        style="color:#0BA5F5;"
                      >
                        ${resetUrl}
                      </a>
                    </p>

                    <p
                      style="
                        font-size:13px;
                        color:#6b7280;
                        margin-top:25px;
                      "
                    >
                      This link will expire in 24 hours.
                    </p>

                    <p
                      style="
                        font-size:13px;
                        color:#4b5563;
                        margin-top:25px;
                      "
                    >
                      Warm Regards,<br />
                      HRM Team
                    </p>

                  </td>
                </tr>

                <!-- FOOTER -->

                <tr>
                  <td
                    style="
                      background:#0BA5F5;
                      padding:20px;
                      text-align:center;
                      color:#ffffff;
                      font-size:12px;
                    "
                  >
                    Powered by HRM
                  </td>
                </tr>

              </table>

            </td>
          </tr>
        </table>

      </body>
      </html>
    `,
  });
};

/* =========================================================
   SEND LEAVE REQUEST NOTIFICATION
========================================================= */

export const sendLeaveRequestEmail = async ({
  employeeName,
  employeeEmail,
  leaveType,
  fromDate,
  toDate,
  totalDays,
  reason,
  contactDetails,
  documentUrl,
  fromSession,
  toSession,
  recipientEmails,
  ccRecipients,
}: {
  employeeName: string;
  employeeEmail: string;
  leaveType: string;
  fromDate: string;
  toDate: string;
  totalDays: number;
  reason: string;
  contactDetails?: string;
  documentUrl?: string;
  fromSession: string;
  toSession: string;
  recipientEmails: string[];
  ccRecipients?: string[];
}): Promise<void> => {
  const fromEmail = process.env.SENDGRID_FROM_EMAIL;

  if (!fromEmail) {
    throw new Error("SENDGRID_FROM_EMAIL is not configured");
  }

  configureSendGrid();

  const fromName = process.env.SENDGRID_FROM_NAME || "HRM System";

  // Sanitize CC list - validate all emails
  const validCcRecipients = (ccRecipients || []).filter((email) =>
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  );

  // Remove duplicates and exclude recipient emails from CC
  const uniqueCc = [...new Set(validCcRecipients)].filter(
    (email) => !recipientEmails.includes(email)
  );

  const sgMailData: any = {
    to: recipientEmails,
    from: {
      email: fromEmail,
      name: fromName,
    },
    subject: `Leave Request - ${leaveType} by ${employeeName}`,
    text: `
Leave Request Notification

Employee: ${employeeName} (${employeeEmail})
Leave Type: ${leaveType}
From: ${fromDate} (${fromSession === "FULL_DAY" ? "Full Day" : fromSession === "FIRST_HALF" ? "First Half" : "Second Half"})
To: ${toDate} (${toSession === "FULL_DAY" ? "Full Day" : toSession === "FIRST_HALF" ? "First Half" : "Second Half"})
Total Days: ${totalDays}
Reason: ${reason}
${contactDetails ? `Emergency Contact: ${contactDetails}\n` : ""}${documentUrl ? `Supporting Document: ${documentUrl}\n` : ""}
Please review and take appropriate action.

Regards,
HRM System
`,
    html: `
      <!DOCTYPE html>
      <html>
      <body style="margin:0;padding:40px 20px;background:#eef3f7;font-family:Arial,Helvetica,sans-serif;">
        <table width="100%" cellpadding="0" cellspacing="0">
          <tr>
            <td align="center">
              <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:18px;overflow:hidden;">

                <!-- HEADER -->
                <tr>
                  <td style="background:#0BA5F5;padding:35px 30px;text-align:center;">
                    <h1 style="margin:0;color:#ffffff;font-size:28px;font-weight:600;">Leave Request</h1>
                  </td>
                </tr>

                <!-- CONTENT -->
                <tr>
                  <td style="padding:40px;color:#374151;">
                    <h3 style="margin-top:0;color:#1f2937;">New Leave Application</h3>

                    <p style="font-size:14px;line-height:1.7;">
                      <strong>${employeeName}</strong> (${employeeEmail}) has submitted a leave request.
                    </p>

                    <table width="100%" cellpadding="12" cellspacing="0" style="margin:20px 0;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden;">
                      <tr style="background:#f9fafb;">
                        <td style="font-size:13px;color:#6b7280;width:140px;border-bottom:1px solid #e5e7eb;"><strong>Leave Type</strong></td>
                        <td style="font-size:13px;color:#1f2937;border-bottom:1px solid #e5e7eb;">${leaveType}</td>
                      </tr>
                      <tr>
                        <td style="font-size:13px;color:#6b7280;border-bottom:1px solid #e5e7eb;"><strong>From</strong></td>
                        <td style="font-size:13px;color:#1f2937;border-bottom:1px solid #e5e7eb;">${fromDate} (${fromSession === "FULL_DAY" ? "Full Day" : fromSession === "FIRST_HALF" ? "First Half (Morning)" : "Second Half (Afternoon)"})</td>
                      </tr>
                      <tr style="background:#f9fafb;">
                        <td style="font-size:13px;color:#6b7280;border-bottom:1px solid #e5e7eb;"><strong>To</strong></td>
                        <td style="font-size:13px;color:#1f2937;border-bottom:1px solid #e5e7eb;">${toDate} (${toSession === "FULL_DAY" ? "Full Day" : toSession === "FIRST_HALF" ? "First Half (Morning)" : "Second Half (Afternoon)"})</td>
                      </tr>
                      <tr>
                        <td style="font-size:13px;color:#6b7280;border-bottom:1px solid #e5e7eb;"><strong>Total Days</strong></td>
                        <td style="font-size:13px;color:#1f2937;border-bottom:1px solid #e5e7eb;">${totalDays}</td>
                      </tr>
                      <tr style="background:#f9fafb;">
                        <td style="font-size:13px;color:#6b7280;border-bottom:1px solid #e5e7eb;"><strong>Reason</strong></td>
                        <td style="font-size:13px;color:#1f2937;border-bottom:1px solid #e5e7eb;">${reason}</td>
                      </tr>
                      ${contactDetails ? `
                      <tr>
                        <td style="font-size:13px;color:#6b7280;"><strong>Emergency Contact</strong></td>
                        <td style="font-size:13px;color:#1f2937;">${contactDetails}</td>
                      </tr>
                      ` : ""}
                      ${documentUrl ? `
                      <tr style="background:#f9fafb;">
                        <td style="font-size:13px;color:#6b7280;border-bottom:1px solid #e5e7eb;"><strong>Supporting Document</strong></td>
                        <td style="font-size:13px;border-bottom:1px solid #e5e7eb;"><a href="${documentUrl}" style="color:#0BA5F5;text-decoration:none;">View Document</a></td>
                      </tr>
                      ` : ""}
                    </table>

                    <p style="font-size:13px;color:#6b7280;margin-top:25px;">
                      Please review and take appropriate action on this leave request.
                    </p>

                    <p style="font-size:13px;color:#4b5563;margin-top:25px;">
                      Warm Regards,<br />
                      HRM Team
                    </p>
                  </td>
                </tr>

                <!-- FOOTER -->
                <tr>
                  <td style="background:#0BA5F5;padding:20px;text-align:center;color:#ffffff;font-size:12px;">
                    Powered by HRM
                  </td>
                </tr>

              </table>
            </td>
          </tr>
        </table>
      </body>
      </html>
    `,
  };

  // Add CC recipients if any valid ones exist
  if (uniqueCc.length > 0) {
    sgMailData.cc = uniqueCc;
  }

  await sgMail.send(sgMailData);
};

/* =========================================================
   SEND EMPLOYEE LOGIN ID
========================================================= */

export const sendEmployeeLoginIdEmail = async ({
  name,
  email,
  loginId,
}: {
  name: string;
  email: string;
  loginId: string;
}): Promise<void> => {
  const fromEmail =
    process.env.SENDGRID_FROM_EMAIL;

  if (!fromEmail) {
    throw new Error(
      "SENDGRID_FROM_EMAIL is not configured"
    );
  }

  configureSendGrid();

  const fromName =
    process.env.SENDGRID_FROM_NAME ||
    "HRM System";

  await sgMail.send({
    to: email,

    from: {
      email: fromEmail,
      name: fromName,
    },

    subject:
      "Welcome to HRM - Your Login ID",

    text: `
Hello ${name},

Your employee account has been created successfully.

Your HRM Login ID is:

${loginId}

Please use this Login ID to access the HRM system.

Since this is your first login, you will be asked to set your password.

Regards,
HRM Team
`,

    html: `
      <div
        style="
          font-family: Arial, sans-serif;
          max-width: 600px;
          margin: 0 auto;
          padding: 30px;
          color: #333;
        "
      >

        <h2>
          Welcome to HRM, ${name}!
        </h2>

        <p>
          Your employee account has been
          created successfully.
        </p>

        <p>
          Your HRM Login ID is:
        </p>

        <div
          style="
            background: #f5f5f5;
            padding: 20px;
            border-radius: 8px;
            text-align: center;
            margin: 20px 0;
          "
        >
          <span
            style="
              font-size: 28px;
              font-weight: bold;
              letter-spacing: 2px;
            "
          >
            ${loginId}
          </span>
        </div>

        <p>
          Please use this Login ID to access
          the HRM system.
        </p>

        <p>
          Since this is your first login,
          you will be asked to set your password.
        </p>

        <p>
          Regards,<br />
          <strong>HRM Team</strong>
        </p>

      </div>
    `,
  });
};

export const sendOnboardingEmail = async ({
  to,
  subject,
  message,
}: {
  to: string | string[];
  subject: string;
  message: string;
}): Promise<void> => {
  const recipients = [...new Set((Array.isArray(to) ? to : [to]).filter((email) =>
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ))];
  if (!recipients.length) return;

  const fromEmail = process.env.SENDGRID_FROM_EMAIL;
  if (!fromEmail) throw new Error("SENDGRID_FROM_EMAIL is not configured");
  configureSendGrid();

  const fromName = process.env.SENDGRID_FROM_NAME || "HRM System";
  await sgMail.send({
    to: recipients,
    from: { email: fromEmail, name: fromName },
    subject,
    text: message,
  });
};