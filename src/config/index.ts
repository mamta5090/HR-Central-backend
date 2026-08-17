import "dotenv/config";

const config = {
  env: (process.env.NODE_ENV || "development") as string,
  port: parseInt(process.env.PORT!, 10) || 5000,
  jwt: {
    secret: process.env.JWT_SECRET!,
    expiresIn: (process.env.JWT_EXPIRES_IN || "7d") as string,
  },
};

if (!config.jwt.secret) {
  throw new Error("JWT_SECRET is missing. Set it in the .env file.");
}

export default config;
