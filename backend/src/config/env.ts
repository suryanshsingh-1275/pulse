import "dotenv/config";
import { z } from "zod";


const DEFAULT_JWT_SECRET = "change-me-to-a-long-random-secret-in-production-32-chars";
const EXAMPLE_JWT_SECRET = "change-me-to-a-long-random-secret-min-32-chars-!!";

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "staging", "production", "test"]).default("development"),
    PORT: z.coerce.number().int().positive().default(4000),
    MONGO_URI: z.string().min(1).default("mongodb://localhost:27017/pulse"),
    REDIS_URL: z.string().min(1).default("redis://localhost:6379"),
    JWT_SECRET: z.string().min(32).default(DEFAULT_JWT_SECRET),
    JWT_EXPIRES_IN: z.string().default("7d"),
    CLIENT_URL: z.string().url().default("http://localhost:5173"),
    TELEMETRY_TTL_DAYS: z.coerce.number().int().positive().default(30),
    AI_PROVIDER: z.enum(["gemini", "openai", "groq"]).default("gemini"),
    AI_API_KEY: z.string().optional(),
    AI_MODEL: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production") {
      if (
        !process.env.JWT_SECRET ||
        data.JWT_SECRET === DEFAULT_JWT_SECRET ||
        data.JWT_SECRET === EXAMPLE_JWT_SECRET
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["JWT_SECRET"],
          message: "JWT_SECRET must be set to a strong, non-default secret in production",
        });
      }
    }
  });

const parsed = schema.safeParse(process.env);
if (!parsed.success && process.env.NODE_ENV !== "test") {
  console.error("[env] Invalid environment variables:");
  for (const issue of parsed.error.issues) {
    console.error(`  ${issue.path.join(".")}: ${issue.message}`);
  }
  process.exit(1);
}

// In test mode, use defaults if validation fails
export const env = parsed.success ? parsed.data : schema.parse({});
