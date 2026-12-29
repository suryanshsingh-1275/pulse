import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { ChatOpenAI } from "@langchain/openai";
import { env } from "../../config/env";

export function isAiConfigured(): boolean {
  return Boolean(env.AI_API_KEY && env.AI_API_KEY.trim().length > 0);
}

export function getAiProviderInfo() {
  return {
    configured: isAiConfigured(),
    provider: env.AI_PROVIDER,
    model:
      env.AI_MODEL ||
      (env.AI_PROVIDER === "gemini"
        ? "gemini-2.0-flash"
        : env.AI_PROVIDER === "groq"
          ? "llama-3.3-70b-versatile"
          : "gpt-4o-mini"),
  };
}

export function getChatModel(): BaseChatModel | null {
  const apiKey = env.AI_API_KEY?.trim();
  if (!apiKey) return null;

  const { model, provider } = getAiProviderInfo();
  if (provider === "gemini") {
    return new ChatGoogleGenerativeAI({
      apiKey,
      model,
      temperature: 0.1,
      maxOutputTokens: 1500,
    });
  }

  if (provider === "groq") {
    return new ChatOpenAI({
      apiKey,
      model,
      temperature: 0.1,
      maxTokens: 1500,
      configuration: { baseURL: "https://api.groq.com/openai/v1" },
    });
  }

  return new ChatOpenAI({
    apiKey,
    model,
    temperature: 0.1,
    maxTokens: 1500,
  });
}
