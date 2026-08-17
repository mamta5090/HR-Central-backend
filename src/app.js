import express from "express";
import cors from "cors";
import authRoutes from "./routes/auth.routes.js";
import userRoutes from "./routes/users.routes.js";
import { notFound, errorHandler } from "./middleware/error.js";
import Routes from './routes/index.js'

const app = express();

app.use(cors());
app.use(express.json());

app.get("/", (req, res) => {
  res.send("Server is running");
});

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

app.use("/api",Routes);


app.use(notFound);
app.use(errorHandler);

export default app;
