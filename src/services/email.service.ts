import sgMail from "@sendgrid/mail";

const apiKey =
  process.env.SENDGRID_API_KEY;

if (!apiKey) {
  throw new Error(
    "SENDGRID_API_KEY is not configured"
  );
}

sgMail.setApiKey(apiKey);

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