import { Request, Response } from "express";
import crypto from "crypto";
import sgMail from "../config/";
import { prisma } from "../config/prisma";

export const forgetPassword = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { loginId } = req.body;

    if (!loginId?.trim()) {
      res.status(400).json({
        success: false,
        message: "Login ID is required",
      });
      return;
    }

    const user = await prisma.user.findFirst({
      where: {
        loginId: loginId.trim(),
        role: "EMPLOYEE",
      },
    });

    // Don't reveal whether the employee exists
    if (!user) {
      res.status(200).json({
        success: true,
        message:
          "If the Login ID exists, a password reset link has been sent to the registered email.",
      });
      return;
    }

    // Generate raw token
    const rawToken = crypto.randomBytes(32).toString("hex");

    // Hash token before storing in DB
    const hashedToken = crypto
      .createHash("sha256")
      .update(rawToken)
      .digest("hex");

    // Token expires in 24 hours
    const expiresAt = new Date(
      Date.now() + 24 * 60 * 60 * 1000
    );

    await prisma.user.update({
      where: {
        id: user.id,
      },
      data: {
        resetPasswordToken: hashedToken,
        resetPasswordExpires: expiresAt,
      },
    });

    // Raw token goes ONLY into email
    const resetUrl =
      `${process.env.FRONTEND_URL}/resetPassword?token=${rawToken}`;

    await sgMail.send({
      to: user.email,
      from: {
        email: process.env.SENDGRID_FROM_EMAIL!,
        name: "HRM",
      },
      subject: "Password Reset",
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
                        Dear ${user.name},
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

    res.status(200).json({
      success: true,
      message:
        "If the Login ID exists, a password reset link has been sent to the registered email.",
    });
  } catch (error) {
    console.error("Forget password error:", error);

    res.status(500).json({
      success: false,
      message: "Something went wrong",
    });
  }
};