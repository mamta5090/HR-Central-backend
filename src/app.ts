import express, { type Application } from "express";
import cors from "cors";
import { notFound, errorHandler } from "./middleware/error.js";
import Routes from "./routes/index.js";

const app: Application = express();

app.use(cors());
app.use(express.json());

app.get("/", (_req, res) => {
  res.send("Server is running");
});

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/api", Routes);

app.use(notFound);
app.use(errorHandler);

export default app;
