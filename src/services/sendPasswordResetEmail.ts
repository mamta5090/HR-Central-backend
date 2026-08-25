import sgMail from "@sendgrid/mail";

sgMail.setApiKey(
  process.env.SENDGRID_API_KEY!
);

type PasswordResetEmailProps = {
  name: string;
  email: string;
  resetUrl: string;
};

export const sendPasswordResetEmail = async ({
  name,
  email,
  resetUrl,
}: PasswordResetEmailProps): Promise<void> => {

  await sgMail.send({
    to: email,

    from: {
      email: process.env.SENDGRID_FROM_EMAIL!,
      name: "HRM",
    },

    subject: "Password Reset Request",

    html: `
      <!DOCTYPE html>

      <html>
      <head>
        <meta charset="UTF-8" />
        <title>Password Reset</title>
      </head>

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
                      padding:35px;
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
                      We have received your request to
                      reset your password.
                    </p>

                    <p
                      style="
                        font-size:14px;
                        line-height:1.7;
                      "
                    >
                      Click the button below to set
                      a new password.
                    </p>

                    <!-- BUTTON -->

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
                        color:#6b7280;
                      "
                    >
                      Or copy and paste this link into
                      your browser:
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
                        style="
                          color:#0BA5F5;
                        "
                      >
                        ${resetUrl}
                      </a>

                    </p>

                    <p
                      style="
                        margin-top:25px;
                        font-size:13px;
                        color:#6b7280;
                      "
                    >
                      This password reset link will
                      expire in 24 hours.
                    </p>

                    <p
                      style="
                        margin-top:25px;
                        font-size:13px;
                        color:#4b5563;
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