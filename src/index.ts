import app from "./app.js";
import config from "./config/index.js";
import { notifyOverdueOnboardingTasks } from "./services/onboarding.service.js";

app.get("/", async (_req, res) => {
  res.send("Server is running");
});

app.listen(config.port, () => {
  console.log(
    `Server running on http://localhost:${config.port} (${config.env})`
  );
  void notifyOverdueOnboardingTasks().catch((error) =>
    console.error("Could not check for overdue onboarding tasks:", error)
  );
  const onboardingReminderTimer = setInterval(() => {
    void notifyOverdueOnboardingTasks().catch((error) =>
      console.error("Could not check for overdue onboarding tasks:", error)
    );
  }, 15 * 60 * 1000);
  onboardingReminderTimer.unref();
});
