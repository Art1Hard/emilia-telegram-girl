import OpenAI from "openai";
import { readFile } from "node:fs/promises";
import path from "node:path";
import nunjucks from "nunjucks";
import YAML from "yaml";
import {
	CharacterTone,
	ICharacterThought,
	IConversationMessage,
} from "./types";

const configDir = path.resolve("config");

const characterPath = path.join(configDir, "character.yaml");
const systemPromptPath = path.join(configDir, "system.j2");

const thinkPromptPath = path.join(configDir, "think.yaml");

async function loadSystemPrompt(thought: ICharacterThought): Promise<string> {
	const [configText, template] = await Promise.all([
		readFile(characterPath, "utf8"),
		readFile(systemPromptPath, "utf8"),
	]);

	const character = YAML.parse(configText);

	return nunjucks.renderString(template, {
		...character,

		state: {
			...character.state,
			emotion: thought.emotion,
			tone: thought.tone,
			goal: thought.goal,
		},

		reply_guidance: thought.reply_guidance,
		length: thought.length,
		facts: thought.facts,
		avoid: thought.avoid,
	});
}

async function loadThinkPrompt(): Promise<string> {
	return readFile(thinkPromptPath, "utf8");
}

const model = process.env.OPENAI_MODEL?.trim();

const ai = new OpenAI({
	apiKey: process.env.OPENAI_API_KEY || "local",
	baseURL: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
	timeout: 120_000,
	maxRetries: 1,
});

export async function generateReply(
	userMessage: string,
	history: IConversationMessage[],
	thought: ICharacterThought,
): Promise<string> {
	if (!model) {
		throw new Error("Не задан OPENAI_MODEL в .env");
	}

	const systemPrompt = await loadSystemPrompt(thought);

	const response = await ai.chat.completions.create({
		model,
		messages: [
			{ role: "system", content: systemPrompt },
			...history,
			{ role: "user", content: userMessage },
		],
		temperature: 0.75,
	});

	const answer = response.choices[0]?.message.content?.trim();

	if (!answer) {
		throw new Error("LLM вернула пустой ответ");
	}

	return answer;
}

export async function generateThought(
	userMessage: string,
	history: IConversationMessage[] = [],
): Promise<ICharacterThought> {
	if (!model) {
		throw new Error("Не задан OPENAI_MODEL в .env");
	}

	const thinkPrompt = await loadThinkPrompt();

	const response = await ai.chat.completions.create({
		model,
		messages: [
			{ role: "system", content: thinkPrompt },
			...history,
			{ role: "user", content: userMessage },
		],
		temperature: 0.4,
	});

	const content = response.choices[0]?.message.content?.trim();

	if (!content) {
		throw new Error("Модель не вернула анализ Эмилии");
	}

	let parsed: unknown;

	try {
		parsed = JSON.parse(content);
	} catch {
		throw new Error("Модель вернула некорректный JSON анализа Эмилии");
	}

	if (typeof parsed !== "object" || parsed === null) {
		throw new Error("JSON анализа Эмилии должен быть объектом");
	}

	const data = parsed as Record<string, unknown>;

	const validTones: CharacterTone[] = [
		"теплый",
		"радостный",
		"игривый",
		"нейтральный",
		"серьёзный",
		"раздражённый",
		"грустный",
		"возбуждённый",
		"смущённый",
	];

	const validLengths = ["короткий", "средний", "длинный"];

	const isStringArray = (value: unknown): value is string[] =>
		Array.isArray(value) && value.every((item) => typeof item === "string");

	if (
		typeof data.emotion !== "string" ||
		typeof data.tone !== "string" ||
		!validTones.includes(data.tone as CharacterTone) ||
		typeof data.goal !== "string" ||
		typeof data.reply_guidance !== "string" ||
		typeof data.length !== "string" ||
		!validLengths.includes(data.length) ||
		!isStringArray(data.facts) ||
		!isStringArray(data.avoid)
	) {
		throw new Error("JSON анализа Эмилии имеет неверную структуру");
	}

	return {
		emotion: data.emotion,
		tone: data.tone as CharacterTone,
		goal: data.goal,
		reply_guidance: data.reply_guidance,
		length: data.length as ICharacterThought["length"],
		facts: data.facts,
		avoid: data.avoid,
	};
}
