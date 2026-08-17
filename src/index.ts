import app from "./app.js";
import config from "./config/index.js";

app.get("/", async (_req, res) => {
  res.send("Server is running");
});

app.listen(config.port, () => {
  console.log(
    `Server running on http://localhost:${config.port} (${config.env})`
  );
});
